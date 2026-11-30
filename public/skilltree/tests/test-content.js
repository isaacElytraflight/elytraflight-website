/**
 * Content integrity for the v2 skill graph, banks, explainers, and collections.
 * Run from anywhere: node public/skilltree/tests/test-content.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..', '..');
const SRC = path.join(REPO, 'skilltree');
const PUB = path.join(REPO, 'public', 'skilltree');

const { migrateRetiredProgress } = require('../migrate.js');

const graph = JSON.parse(fs.readFileSync(path.join(SRC, 'ee105_skills_draft.json'), 'utf8'));
const collections = JSON.parse(fs.readFileSync(path.join(SRC, 'collections.json'), 'utf8'));
const skills = graph.skills;
const retired = graph.retired || {};
const skillIds = new Set(skills.map(s => s.id));
const retiredIds = new Set(Object.keys(retired));
const CORES = ['lti-def', 'cx-exp', 'impulse-conv', 'step-resp', 'sinusoid-resp', 'freq-char', 'tf', 'pole-zero', 'bode', 'fb-intro', 'loop-gain', 'fb-errors', 'stability'];
const EE_APPS = ['lti-circuits', 'freq-resp-circuits', 'bode-circuits', 'fb-amp', 'fb-amp-errors', 'amp-compensation'];
const ME_APPS = ['lti-mech', 'loop-margin-design'];

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
    passed++;
  } catch (e) {
    console.log(`✗ ${name}`);
    console.error('  ', e.message);
    failed++;
  }
}

function readJsonDir(dir) {
  const out = {};
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    out[file.replace(/\.json$/, '')] = data;
  }
  return out;
}

console.log("\n=== Elytraflight's Skill Tree content integrity ===\n");

test('graph is version 4 with 684 live skills and 16 retired ids', () => {
  assert.strictEqual(graph.version, 4);
  assert.strictEqual(skills.length, 684);
  assert.strictEqual(retiredIds.size, 16);
  assert.strictEqual(retired.margins, 'stability');
  assert.strictEqual(new Set(skills.map(s => s.id)).size, 684, 'skill ids are unique');
  const soon = skills.filter(s => s.status === 'coming-soon');
  assert.deepStrictEqual(soon.map(s => s.id).sort(), [
    'absolute-convergence',
    'accumulation-function',
    'adc-thresholds',
    'adjacency-matrix',
    'alternating-series',
    'amperes-law',
    'amperes-law-applications',
    'angular-momentum',
    'angular-momentum-conservation',
    'antiderivatives',
    'arc-length-graphs',
    'area-between-curves',
    'barrier-tunneling',
    'basic-function-classes',
    'basis-of-a-subspace',
    'bernoulli-principle',
    'biot-savart',
    'blackbody-spectrum',
    'bohr-postulates',
    'buoyant-force',
    'calorimetry',
    'capacitance',
    'capacitor-energy',
    'capacitors-in-parallel',
    'capacitors-in-series',
    'carnot-efficiency',
    'causal-lti',
    'center-of-mass-motion',
    'centripetal-acceleration',
    'centripetal-force',
    'chain-rule',
    'change-of-basis',
    'change-of-variables',
    'chromatic-dispersion',
    'circuit-power',
    'circular-orbits',
    'closed-interval-method',
    'cmos-inverter',
    'column-space',
    'complex-eigenvalues',
    'compton-scattering',
    'conservative-vector-fields',
    'constant-acceleration',
    'constant-force-work',
    'continuity-several-variables',
    'continuous-charge-field',
    'coordinate-vectors',
    'coulombs-law',
    'cramers-rule',
    'cross-product',
    'curl-and-divergence',
    'curvature-and-motion',
    'curve-shape',
    'curve-sketching',
    'cylindrical-spherical',
    'damped-oscillations',
    'de-broglie-wavelength',
    'definite-integral',
    'derivative-as-rate',
    'derivative-definition',
    'derivative-function',
    'determinant-cofactors',
    'determinant-product-rule',
    'determinant-row-reduction',
    'determinant-volume',
    'diagonalization-criterion',
    'dielectrics',
    'differential-equations-intro',
    'differentiation-rules',
    'dimension',
    'direct-comparison',
    'discrete-forced-response',
    'discrete-free-response',
    'discrete-periodicity',
    'discrete-state-model',
    'displacement-current',
    'distance-to-planes',
    'divergence-of-vector-field',
    'divergence-test',
    'divergence-theorem',
    'doppler-effect',
    'dot-product',
    'double-integrals',
    'double-integrals-general',
    'double-integrals-polar',
    'double-slit-interference',
    'double-slit-spacing',
    'dtfs-coefficients',
    'dtfs-conjugate-symmetry',
    'dtfs-parseval',
    'dtfs-reconstruction',
    'dtfs-shift',
    'elastic-collisions',
    'electric-charge',
    'electric-current',
    'electric-dipole',
    'electric-field',
    'electric-flux',
    'electric-potential',
    'electromagnetic-spectrum',
    'electron-diffraction',
    'em-wave-amplitudes',
    'em-wave-speed',
    'em-wave-structure',
    'energy-momentum-relation',
    'entropy',
    'epsilon-delta-limit',
    'equipartition',
    'equivalence-principle',
    'euler-method',
    'expectation-value',
    'exponential-derivatives',
    'exponential-growth-decay',
    'exponential-logarithm-functions',
    'extrema-derivative-tests',
    'faradays-law',
    'finite-convolution',
    'first-derivative-test',
    'first-law',
    'flow-lines',
    'fluid-pressure',
    'flux-integrals',
    'forced-resonance',
    'fourier-coefficients',
    'fourier-extensions',
    'fourier-series-operations',
    'free-body-diagram',
    'function-continuity',
    'function-families',
    'fundamental-theorem-of-calculus',
    'gauss-law',
    'gauss-law-symmetry',
    'geometric-series',
    'gram-schmidt-process',
    'graph-surface-area',
    'graphs-and-level-curves',
    'gravitational-potential',
    'gravitational-redshift',
    'greens-flux',
    'greens-theorem',
    'hall-effect',
    'heat-conduction',
    'heat-engines',
    'higher-order-to-system',
    'huygens-principle',
    'hydrogen-energy-levels',
    'hydrogen-spectrum',
    'ideal-gas-law',
    'ideal-opamp-constraints',
    'implicit-differentiation',
    'improper-integrals',
    'improper-integrals-unbounded',
    'impulse-momentum',
    'indeterminate-forms',
    'index-of-refraction',
    'inductance',
    'inductor-energy',
    'inelastic-collisions',
    'inertial-frames',
    'infinite-limits',
    'infinite-series',
    'infinite-well-energies',
    'infinite-well-wavefunctions',
    'initial-value-problems',
    'integral-remainder-estimate',
    'integrating-factor',
    'integration-by-parts',
    'integrator-opamp',
    'intermediate-value-theorem',
    'inverse-function-derivative',
    'inverse-functions',
    'inverse-trig-derivatives',
    'invertible-matrix-theorem',
    'kinetic-friction',
    'kinetic-theory-pressure',
    'kirchhoff-junction',
    'kirchhoff-loop',
    'lagrange-multipliers',
    'latent-heat',
    'lateral-magnification',
    'law-of-reflection',
    'lc-oscillations',
    'length-contraction',
    'lens-combinations',
    'lenz-law',
    'level-curves-and-surfaces',
    'lhopital-rule',
    'light-speed-postulate',
    'limit-comparison',
    'limits-and-limit-laws',
    'limits-at-infinity',
    'line-integrals',
    'linear-independence',
    'linear-phase-portrait',
    'linear-polarization',
    'linear-system-complex-modes',
    'linear-system-real-modes',
    'linear-systems',
    'linear-transformations',
    'lines-and-planes',
    'link-eigenvector',
    'logarithmic-derivatives',
    'logistic-equation',
    'lorentz-force',
    'lorentz-transformation',
    'magnetic-dipole-torque',
    'malus-law',
    'matrix-algebra',
    'matrix-inverse',
    'matrix-relative-to-bases',
    'matrix-vector-product',
    'maxwell-equations',
    'mean-value-theorem',
    'mechanical-energy',
    'midpoint-rule',
    'minkowski-interval',
    'moment-of-inertia',
    'moments-of-inertia',
    'momentum-conservation',
    'mos-switch',
    'motional-emf',
    'multivariable-extrema',
    'multivariable-limits-continuity',
    'near-earth-gravity',
    'net-change-theorem',
    'newton-first-law',
    'newton-gravitation',
    'newton-method-scalar',
    'newton-second-law',
    'newton-third-law',
    'noninverting-closed-loop-gain',
    'null-space',
    'numerical-integration',
    'ohms-law',
    'one-dimensional-motion',
    'one-sided-limits',
    'one-to-one-linear-maps',
    'onto-linear-maps',
    'operators-and-observables',
    'orthogonal-expansion',
    'orthogonal-projection',
    'orthogonal-sets',
    'oscillator-energy',
    'pagerank-iteration',
    'parallel-axis-theorem',
    'parametric-arc-length',
    'parametric-curves',
    'parametric-derivatives',
    'parametric-solution-sets',
    'parametric-surfaces',
    'partial-fractions-integration',
    'photoelectric-effect',
    'planar-components',
    'planck-relation',
    'planes-in-space',
    'polar-arc-length',
    'polar-area',
    'polar-coordinates',
    'polar-slope',
    'potential-energy',
    'potential-functions',
    'potential-gradient',
    'potential-step-scattering',
    'power-series',
    'power-series-operations',
    'poynting-vector',
    'principal-ray-diagram',
    'principle-of-relativity',
    'process-work',
    'product-rule',
    'projectile-motion',
    'prototype-partial-equations',
    'quadratic-forms',
    'quadric-surfaces',
    'quotient-rule',
    'radiation-pressure',
    'rank-and-nullity',
    'rank-nullity-theorem',
    'ratio-test',
    'rationalizing-substitutions',
    'ray-model-of-light',
    'rayleigh-criterion',
    'rc-switch-model',
    'rc-transient',
    'real-virtual-images',
    'reduced-row-echelon-form',
    'related-rates',
    'relativistic-doppler',
    'relativistic-dynamics',
    'relativistic-energy',
    'relativistic-momentum',
    'relativistic-velocity-addition',
    'relativity-of-simultaneity',
    'resistivity',
    'resistor-dac',
    'resistors-in-parallel',
    'resistors-in-series',
    'rest-energy',
    'riemann-sums',
    'rl-transient',
    'rolle-theorem',
    'root-test',
    'rotational-kinematics',
    'rotational-second-law',
    'row-echelon-form',
    'rutherford-nucleus',
    'scalar-triple-product',
    'schrodinger-equation',
    'secant-tangent-integrals',
    'second-derivative-test',
    'second-derivative-test-two-variables',
    'second-law',
    'second-order-homogeneous',
    'separable-differential-equations',
    'sequences-and-series',
    'series-convergence-tests',
    'series-solutions-odes',
    'signal-as-vector',
    'similar-matrices',
    'similar-matrix-spectrum',
    'simple-harmonic-motion',
    'simple-pendulum',
    'simpson-rule',
    'single-slit-diffraction',
    'single-variable-optimization',
    'slope-fields-euler',
    'snells-law',
    'solid-centroids',
    'sound-intensity',
    'sound-waves',
    'space-coordinate-systems',
    'space-curve-length',
    'span-of-vectors',
    'specific-heat',
    'spherical-coordinates',
    'squeeze-theorem',
    'standard-matrix',
    'standing-waves',
    'static-equilibrium',
    'static-friction',
    'stationary-states',
    'stokes-theorem',
    'string-harmonics',
    'subspaces',
    'substitution-rule',
    'summing-opamp',
    'surface-integrals',
    'svd-expansion',
    'tangential-velocity',
    'taylor-remainder',
    'taylor-series',
    'taylor-series-combinations',
    'temperature-kinetic-energy',
    'thermal-expansion',
    'thin-lens-equation',
    'time-dilation',
    'torque',
    'total-internal-reflection',
    'transcendental-derivatives',
    'traveling-waves',
    'trigonometric-functions',
    'trigonometric-integrals',
    'trigonometric-substitution',
    'triple-integrals',
    'twin-paradox',
    'uncertainty-principle',
    'undetermined-coefficients',
    'unit-vectors',
    'variable-force-work',
    'variation-of-parameters',
    'vector-fields',
    'vector-line-integrals',
    'vector-space-axioms',
    'vector-valued-functions',
    'vectors-and-linear-combinations',
    'vectors-in-space',
    'volume-flow-rate',
    'volumes-by-slicing',
    'volumes-of-revolution',
    'wave-particle-duality',
    'wave-speed-string',
    'wave-superposition',
    'wavefunction-probability',
    'work-energy-theorem'
  ]);
  const byId = Object.fromEntries(skills.map(s => [s.id, s]));
  assert.strictEqual(byId['lin-algebra-review'].name, 'Linear algebra review');
  assert.strictEqual(byId['lin-algebra-review'].id, 'lin-algebra-review');
  for (const id of ['rn-important-subsets', 'spectral-decomposition', 'positive-definite-matrices', 'singular-value-decomposition', 'rayleigh-quotient', 'inner-products', 'vector-norms-lp', 'cauchy-schwarz-inequality', 'induced-matrix-norms', 'frobenius-schatten-norms', 'open-closed-sets', 'compact-sets', 'level-sets-contours', 'convex-sets', 'directional-derivative', 'gradient-partial-derivatives', 'differentiability-multivariable', 'hessian-matrix', 'jacobian-chain-rule', 'matrix-calculus-gradients', 'fundamental-theorem-along-segment', 'taylor-approximation-multivariable', 'taylor-exact-mean-value', 'convex-functions', 'convexity-first-order', 'convexity-second-order', 'finite-difference-derivatives', 'computational-graphs', 'ad-forward-mode', 'ad-reverse-mode', 'hessian-vector-products-ad', 'backprop-neural-network', 'optimization-problem-formulation', 'graphical-2d-optimization', 'optimization-problem-classes', 'local-global-minima', 'existence-of-minimizers', 'first-order-optimality', 'second-order-optimality', 'stationary-point-classification', 'convex-optimality-global', 'quadratic-function-minimization', 'lp-standard-form', 'lp-graphical-solution', 'polyhedra-extreme-points', 'basic-feasible-solutions', 'simplex-feasible-directions', 'simplex-method-iteration', 'simplex-phase-one', 'lagrangian-duality-lower-bounds', 'lagrange-multiplier-equality', 'kkt-conditions', 'lp-duality-kkt', 'projection-affine-halfspace-kkt', 'linear-least-squares', 'least-squares-data-fitting', 'nonlinear-least-squares', 'circle-fitting-least-squares', 'svm-quadratic-program', 'descent-directions', 'descent-method-framework', 'convergence-rates', 'exact-line-search-quadratic', 'armijo-backtracking', 'gradient-zigzag', 'condition-number-gradient-rate', 'lipschitz-gradient', 'descent-lemma', 'sufficient-decrease-lemma', 'gradient-method-convergence', 'gauss-newton-method', 'levenberg-marquardt', 'incremental-gradient-methods', 'kalman-recursive-least-squares', 'extended-kalman-filter', 'newton-root-finding', 'newton-method-optimization', 'newton-local-quadratic-convergence', 'newton-globalization', 'wolfe-conditions', 'quasi-newton-secant', 'bfgs-update', 'gram-schmidt-orthogonalization', 'q-conjugate-directions', 'conjugate-gradient-method', 'heavy-ball-method', 'nesterov-accelerated-gradient', 'optimality-over-convex-set', 'projection-onto-convex-set', 'gradient-projection-method', 'scaled-gradient-projection', 'affine-scaling-method', 'primal-dual-interior-point', 'frank-wolfe-conditional-gradient', 'power-method-eigenvector', 'calculus-of-variations', 'largest-inscribed-ellipsoid', 'trajectory-optimization']) {
    assert.strictEqual(byId[id].status, undefined, id + ' has a bank and is not coming soon');
  }
  for (const id of ['feedforward', 'freq-resp-lti', 'gen-gain-phase', 'linearization', 'lti-stability', 'perf-specs-freq', 'pid-impl', 'pid-tuning', 'realization', 'uncertainty', 'windup']) {
    assert.strictEqual(byId[id].status, undefined, id + ' has a bank and is not coming soon');
  }
  for (const id of ['loop-shaping', 'lyapunov', 'observability', 'reachability', 'robust-stability', 'root-locus', 'sys-id', 'time-delay']) {
    assert.strictEqual(byId[id].status, undefined, id + ' has a bank and is not coming soon');
  }
  for (const id of ['adaptive', 'fund-limits', 'observer', 'robust-perf', 'state-feedback']) {
    assert.strictEqual(byId[id].status, undefined, id + ' has a bank and is not coming soon');
  }
  for (const id of ['fb-linearization', 'gain-scheduling', 'gen-controller', 'integral-action', 'kalman', 'kalman-optimal-observer', 'lqr', 'mpc', 'separation', 'gaussian-random-vectors']) {
    assert.strictEqual(byId[id].status, undefined, id + ' has a bank and is not coming soon');
  }
  assert.strictEqual(byId['kalman'].name, 'Kalman filter');
  assert.deepStrictEqual(byId['kalman'].prereqs, ['lin-algebra-review', 'gaussian-random-vectors', 'discrete-time']);
  assert.deepStrictEqual(byId['gaussian-random-vectors'].prereqs, ['lin-algebra-review']);
  assert.deepStrictEqual(byId['kalman-optimal-observer'].prereqs, ['kalman', 'observer']);
  assert.ok(byId['kalman-recursive-least-squares'].prereqs.includes('kalman'));
  assert.strictEqual(byId['kalman-recursive-least-squares'].status, undefined);
  assert.deepStrictEqual(byId['extended-kalman-filter'].prereqs, ['kalman-recursive-least-squares']);
  assert.strictEqual(byId['extended-kalman-filter'].status, undefined);
});

test('every retired id points at a live survivor and is not itself live', () => {
  for (const [oldId, survivorId] of Object.entries(retired)) {
    assert.strictEqual(skillIds.has(oldId), false, oldId + ' is still a live skill');
    assert.strictEqual(skillIds.has(survivorId), true, oldId + ' -> missing ' + survivorId);
    assert.strictEqual(retiredIds.has(survivorId), false, survivorId + ' is also retired');
  }
});

test('playable skills have quiz banks and coming-soon skills do not', () => {
  const banks = readJsonDir(path.join(SRC, 'bank'));
  assert.strictEqual(Object.keys(banks).length, 300);
  const soon = skills.filter(s => s.status === 'coming-soon');
  assert.strictEqual(soon.length, 384, 'coming-soon skills');
  for (const skill of skills) {
    const bank = banks[skill.id];
    if (skill.status === 'coming-soon') {
      assert(!bank, skill.id + ' is coming soon and must not have a question bank');
      continue;
    }
    assert(bank, 'missing bank for ' + skill.id);
    assert.strictEqual(bank.skill_id, skill.id);
    assert(Array.isArray(bank.questions) && bank.questions.length > 0, skill.id + ' bank is empty');
    assert(bank.questions.some(q => q.round === 1), skill.id + ' has no round-1 questions');
  }
  for (const id of Object.keys(banks)) {
    assert(skillIds.has(id), 'bank for unknown skill ' + id);
    assert(!retiredIds.has(id), 'bank for retired skill ' + id);
  }
});

test('playable skills have explainers and coming-soon skills do not', () => {
  const explainers = readJsonDir(path.join(SRC, 'explainers'));
  assert.strictEqual(Object.keys(explainers).length, 300);
  for (const skill of skills) {
    const exp = explainers[skill.id];
    if (skill.status === 'coming-soon') {
      assert(!exp, skill.id + ' is coming soon and must not have an explainer');
      continue;
    }
    assert(exp, 'missing explainer for ' + skill.id);
    assert.strictEqual(exp.id, skill.id);
    assert(Array.isArray(exp.sections) && exp.sections.length > 0, skill.id + ' explainer is empty');
  }
  for (const id of Object.keys(explainers)) {
    assert(skillIds.has(id), 'explainer for unknown skill ' + id);
    assert(!retiredIds.has(id), 'explainer for retired skill ' + id);
  }
});

test('half-circuit prerequisites match the skills its questions assume', () => {
  const byId = Object.fromEntries(skills.map(s => [s.id, s]));
  assert.deepStrictEqual(byId['half-circuit'].prereqs, [
    'diff-intro',
    'cs-analysis',
    'degeneration',
    'ss-model',
    'lti-def'
  ]);
  assert.deepStrictEqual(byId['diff-intro'].prereqs, ['degeneration']);
  assert.deepStrictEqual(byId['diff-dc'].prereqs, ['diff-intro']);
  assert.deepStrictEqual(byId['cmrr'].prereqs, ['half-circuit', 'mirror']);
  assert.deepStrictEqual(byId['mirror-load'].prereqs, ['diff-intro', 'mirror', 'half-circuit']);
});

test('every prerequisite resolves to a live skill and the graph is acyclic', () => {
  const visiting = new Set();
  const visited = new Set();
  function walk(id, stack) {
    assert(skillIds.has(id), 'missing skill ' + id);
    if (visited.has(id)) return;
    assert(!visiting.has(id), 'cycle: ' + stack.concat(id).join(' -> '));
    visiting.add(id);
    const skill = skills.find(s => s.id === id);
    assert(Array.isArray(skill.prereqs), id + ' has no prereqs array');
    for (const pre of skill.prereqs) {
      assert(!retiredIds.has(pre), id + ' prerequisite ' + pre + ' is retired');
      assert(skillIds.has(pre), id + ' prerequisite ' + pre + ' does not resolve');
      walk(pre, stack.concat(id));
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const skill of skills) walk(skill.id, []);
  assert.strictEqual(visited.size, skills.length);
});

function topLevelBoxes(boxes) {
  const childIds = new Set();
  for (const box of boxes) for (const child of box.children || []) childIds.add(child);
  return boxes.filter(box => !childIds.has(box.id));
}

function skillsInBox(box, byId) {
  const out = new Set(box.skills || []);
  for (const child of box.children || []) {
    const nested = byId[child];
    assert(nested, 'missing child box ' + child);
    for (const id of skillsInBox(nested, byId)) out.add(id);
  }
  return out;
}

test('collections reference no retired ids and every skill sits in a top-level box', () => {
  const byId = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  const seen = new Set();
  for (const box of collections.boxes) {
    assert(!retiredIds.has(box.id), 'box id is a retired skill id: ' + box.id);
    for (const sid of box.skills || []) {
      assert(skillIds.has(sid), box.id + ' lists unknown skill ' + sid);
      assert(!retiredIds.has(sid), box.id + ' lists retired skill ' + sid);
      seen.add(sid);
    }
    for (const child of box.children || []) {
      assert(byId[child], box.id + ' child ' + child + ' does not resolve');
      assert(!retiredIds.has(child), box.id + ' child ' + child + ' is a retired skill id');
    }
  }
  for (const id of skillIds) assert(seen.has(id), 'live skill missing from collections: ' + id);

  const tops = topLevelBoxes(collections.boxes);
  const topIds = tops.map(box => box.id);
  assert.deepStrictEqual(topIds, ['ee105-ucb', 'me132', 'am08', 'nlo-tugraz', 'eecs127', 'math51', 'math52', 'math53', 'math54', 'physics7a', 'physics7b', 'physics7c', 'ee66', 'ee64']);
  const nlo = tops.find(box => box.id === 'nlo-tugraz');
  assert.strictEqual(nlo.title, 'Nonlinear optimization');
  assert.strictEqual(nlo.tab_title, 'Nonlinear Optimization (TU Graz)');
  assert.strictEqual(nlo.kind, 'course');
  assert.strictEqual(nlo.children.length, 12);
  const me132 = tops.find(box => box.id === 'me132');
  const am08 = tops.find(box => box.id === 'am08');
  assert.strictEqual(me132.title, 'Dynamic systems and feedback');
  assert.strictEqual(me132.tab_title, 'Dynamic Systems and Feedback (Berkeley ME 132)');
  assert.strictEqual(me132.kind, 'course');
  assert.strictEqual(me132.children.length, 9);
  assert.strictEqual(am08.title, 'Feedback Systems');
  assert.strictEqual(am08.tab_title, 'Feedback Systems (Generic)');
  assert.strictEqual(am08.kind, 'textbook');
  assert.strictEqual(am08.children.length, 13);
  assert(!me132.children.includes('am08') && !am08.children.includes('me132'), 'the two new boxes must stay independent');

  const covered = new Set();
  for (const top of tops) {
    const members = skillsInBox(top, byId);
    const chapters = (top.children || []).map(id => byId[id]);
    const seenInTop = new Set();
    for (const chapter of chapters) {
      for (const sid of chapter.skills || []) {
        assert(!seenInTop.has(sid), sid + ' is in two chapters of ' + top.id);
        seenInTop.add(sid);
      }
    }
    for (const sid of members) covered.add(sid);
  }
  for (const id of skillIds) assert(covered.has(id), 'skill missing from every top-level box: ' + id);
  assert.strictEqual(skillsInBox(me132, byId).size, 62);
  assert.strictEqual(skillsInBox(am08, byId).size, 77);
  assert.strictEqual(skillsInBox(nlo, byId).size, 105);
  const nloChapters = collections.boxes.filter(box => (box.skills || []).includes('lin-algebra-review')).map(box => box.id).sort();
  assert.deepStrictEqual(nloChapters, ['am08/ch99', 'eecs127/linear-algebra', 'me132/m6', 'nlo-tugraz/l2']);
  for (const shared of ['tf', 'bode', 'fb-intro', 'stability']) {
    const boxes = collections.boxes.filter(box => (box.skills || []).includes(shared)).map(box => box.id);
    assert(boxes.some(id => id.startsWith('ee105-')), shared + ' should stay in EE 105');
    assert(boxes.some(id => id.startsWith('me132/')), shared + ' should appear in ME 132');
    assert(boxes.some(id => id.startsWith('am08/')), shared + ' should appear in Feedback Systems');
  }
  for (const eeOnly of ['rc-lpf', ...EE_APPS]) {
    const boxes = collections.boxes.filter(box => (box.skills || []).includes(eeOnly)).map(box => box.id);
    assert(boxes.some(id => id.startsWith('ee105-')), eeOnly + ' should stay in EE 105');
    assert(!boxes.some(id => id.startsWith('me132/') || id.startsWith('am08/')), eeOnly + ' is EE-only: ' + boxes.join(','));
  }
  const chapterOf = {
    'lti-circuits': 'ee105-ch1',
    'freq-resp-circuits': ['ee105-ch1', 'ee64/bode'],
    'bode-circuits': ['ee105-ch2', 'ee64/bode'],
    'fb-amp': 'ee105-ch17',
    'fb-amp-errors': 'ee105-ch17',
    'amp-compensation': 'ee105-ch17',
    'lti-mech': ['me132/m2', 'am08/ch2'],
    'loop-margin-design': ['me132/m5', 'am08/ch9']
  };
  for (const [sid, homes] of Object.entries(chapterOf)) {
    const boxes = collections.boxes.filter(box => (box.skills || []).includes(sid)).map(box => box.id).sort();
    assert.deepStrictEqual(boxes, [].concat(homes).sort(), sid + ' boxes ' + boxes.join(','));
  }
});

test('margins progress merges into stability and new application skills start at zero', () => {
  const input = {
    version: 1,
    savedAt: 5,
    skills: {
      margins: { tier: 3, lastPracticed: 20, history: [{ t: 4, passed: true }] },
      stability: { tier: 1, lastPracticed: 10, history: [{ t: 2, passed: false }] },
      bode: { tier: 2, lastPracticed: 8, history: [] }
    }
  };
  const { progress, changed } = migrateRetiredProgress(input, retired);
  assert.strictEqual(changed, true);
  assert.strictEqual(progress.skills.margins, undefined);
  assert.strictEqual(progress.skills.stability.tier, 3);
  assert.strictEqual(progress.skills.stability.lastPracticed, 20);
  assert.deepStrictEqual(progress.skills.stability.history.map(h => h.t), [2, 4]);
  assert.strictEqual(progress.skills.bode.tier, 2);
  for (const id of [...EE_APPS, ...ME_APPS]) {
    assert.strictEqual(progress.skills[id], undefined, id + ' starts with no progress record');
  }
  const again = migrateRetiredProgress(progress, retired);
  assert.strictEqual(again.changed, false);
});

test('from the ME 132 box, no core skill prerequisite closure contains an EE-only skill', () => {
  const byId = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  const me = skillsInBox(byId.me132, byId);
  const ee = skillsInBox(byId['ee105-ucb'], byId);
  const eeOnly = new Set([...ee].filter(id => !me.has(id)));
  const prereqs = Object.fromEntries(skills.map(s => [s.id, s.prereqs]));
  function closure(id) {
    const out = new Set();
    const stack = prereqs[id].slice();
    while (stack.length) {
      const pre = stack.pop();
      if (out.has(pre)) continue;
      out.add(pre);
      for (const next of prereqs[pre]) stack.push(next);
    }
    return out;
  }
  for (const id of CORES) {
    assert(me.has(id), id + ' is in the ME 132 box');
    const leak = [...closure(id)].filter(pre => eeOnly.has(pre));
    assert.deepStrictEqual(leak, [], id + ' closure includes an EE-only skill: ' + leak.join(', '));
  }
});

test('no retired id is referenced by the built app payload', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.json'), 'utf8'));
  const built = JSON.parse(fs.readFileSync(path.join(PUB, manifest.skills.file), 'utf8'));
  assert.deepStrictEqual(built.retired, retired);
  const builtIds = built.skills.map(s => s.id);
  assert.strictEqual(builtIds.length, 684);
  assert.strictEqual(Object.keys(built.banks).length, 300);
  assert.strictEqual(Object.keys(built.explainers).length, 300);
  for (const id of builtIds) {
    assert(!retiredIds.has(id), 'built graph still contains ' + id);
    const skill = built.skills.find(s => s.id === id);
    for (const pre of skill.prereqs) {
      assert(builtIds.includes(pre), id + ' prereq ' + pre + ' missing from built graph');
      assert(!retiredIds.has(pre), id + ' prereq ' + pre + ' is retired');
    }
    if (skill.status === 'coming-soon') {
      assert(!built.banks[id], 'coming-soon skill has a built bank: ' + id);
      assert(!built.explainers[id], 'coming-soon skill has a built explainer: ' + id);
      continue;
    }
    assert(built.banks[id], 'built manifest missing bank for ' + id);
    assert(fs.existsSync(path.join(PUB, built.banks[id].file)), 'missing ' + built.banks[id].file);
    assert(built.explainers[id], 'built manifest missing explainer for ' + id);
    assert(fs.existsSync(path.join(PUB, built.explainers[id].file)), 'missing ' + built.explainers[id].file);
  }
  for (const id of Object.keys(built.banks)) assert(!retiredIds.has(id), 'built bank for retired ' + id);
  const builtCollections = JSON.parse(fs.readFileSync(path.join(PUB, manifest.collections.file), 'utf8'));
  const builtById = Object.fromEntries(builtCollections.boxes.map(box => [box.id, box]));
  const builtTops = topLevelBoxes(builtCollections.boxes).map(box => box.id);
  assert.deepStrictEqual(builtTops, ['ee105-ucb', 'me132', 'am08', 'nlo-tugraz', 'eecs127', 'math51', 'math52', 'math53', 'math54', 'physics7a', 'physics7b', 'physics7c', 'ee66', 'ee64']);
  const covered = new Set();
  for (const topId of builtTops) for (const sid of skillsInBox(builtById[topId], builtById)) covered.add(sid);
  for (const id of builtIds) assert(covered.has(id), 'built skill missing from top-level boxes: ' + id);
  for (const box of builtCollections.boxes) {
    for (const sid of box.skills || []) {
      assert(builtIds.includes(sid), 'built collection lists unknown ' + sid);
      assert(!retiredIds.has(sid), 'built collection lists retired ' + sid);
    }
  }
});

test('course selector labels are the fourteen allowlisted names', () => {
  const labels = {
    'ee105-ucb': 'Microelectronic Devices and Circuits (Berkeley EE 105)',
    me132: 'Dynamic Systems and Feedback (Berkeley ME 132)',
    am08: 'Feedback Systems (Generic)',
    'nlo-tugraz': 'Nonlinear Optimization (TU Graz)',
    eecs127: 'Optimization Models in Engineering (Berkeley EECS 127)',
    math51: 'Calculus I (Berkeley Math 51)',
    math52: 'Calculus II (Berkeley Math 52)',
    math53: 'Multivariable Calculus (Berkeley Math 53)',
    math54: 'Linear Algebra and Differential Equations (Berkeley Math 54)',
    physics7a: 'Physics for Scientists and Engineers: Mechanics (Berkeley Physics 7A)',
    physics7b: 'Physics for Scientists and Engineers: Heat, Electricity, and Magnetism (Berkeley Physics 7B)',
    physics7c: 'Physics for Scientists and Engineers: Electromagnetic Waves, Optics, Relativity, and Quantum Physics (Berkeley Physics 7C)',
    ee66: 'Introduction to Signals, Dynamics, and Information (Berkeley EE 66)',
    ee64: 'Introduction to Circuits and Devices (Berkeley EE 64)'
  };
  const byId = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  for (const [id, label] of Object.entries(labels)) {
    assert.strictEqual(byId[id].tab_title, label, id);
    assert(!/\b(Berkeley|Graz|Stanford|EECS)\b|\b(?:EE|ME)\s+\d+/.test(byId[id].title), byId[id].title);
  }
  const shell = fs.readFileSync(path.join(REPO, 'public', 'skilltree', 'skilltree.js'), 'utf8');
  assert(!shell.includes('EECS 127'), 'the course label lives on the box, not in the app shell');
  assert.strictEqual(byId['nlo-tugraz'].tab_title, labels['nlo-tugraz']);
  assert.strictEqual(byId.eecs127.tab_title, labels.eecs127);
  const allow = fs.readFileSync(path.join(REPO, 'tools', 'skilltree-content', 'reference_allowlist.txt'), 'utf8');
  for (const label of Object.values(labels)) assert(allow.includes(label), 'allowlist missing ' + label);
  const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.json'), 'utf8'));
  const built = JSON.parse(fs.readFileSync(path.join(PUB, manifest.collections.file), 'utf8'));
  const builtById = Object.fromEntries(built.boxes.map(box => [box.id, box]));
  for (const [id, label] of Object.entries(labels)) {
    assert.strictEqual(builtById[id].tab_title, label, 'built ' + id);
  }
});

test('series block-diagram alt text matches the number of blocks drawn', () => {
  const bank = JSON.parse(fs.readFileSync(path.join(SRC, 'bank', 'block-diagram.json'), 'utf8'));
  const counted = { 2: /\bTwo\b/, 3: /\bThree\b/ };
  for (const q of bank.questions) {
    if (!q.figure) continue;
    const boxes = (q.figure.match(/<rect\b/g) || []).length;
    if (boxes < 2) continue;
    assert(counted[boxes], q.id + ' draws an uncounted ' + boxes + ' blocks');
    assert(counted[boxes].test(q.figure_alt), q.id + ' draws ' + boxes + ' blocks but alt is ' + q.figure_alt);
    if (boxes !== 2) assert(!/\bTwo\b/.test(q.figure_alt), q.id + ' alt still says two blocks');
  }
  for (const id of ['block-diagram-r3-q3', 'block-diagram-r4-q3']) {
    const q = bank.questions.find(item => item.id === id);
    assert.strictEqual(q.version, 2, id + ' alt edit should bump the question version');
    assert.strictEqual((q.figure.match(/<rect\b/g) || []).length, 3, id);
  }
});

function svgTexts(svg) {
  return [...svg.matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*>([^<]*)<\/text>/g)]
    .map(m => ({ x: Number(m[1]), y: Number(m[2]), t: m[3] }));
}

function svgCircles(svg) {
  return [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)]
    .map(m => ({ x: Number(m[1]), y: Number(m[2]), r: Number(m[3]) }));
}

function svgLines(svg) {
  return [...svg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
    .map(m => ({ x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) }));
}

test('feedback labels, signs, and disturbance topology match the stems', () => {
  const skills = ['block-diagram', 'first-order-sys', 'onoff-pid-intro'];
  const banks = skills.map(id =>
    JSON.parse(fs.readFileSync(path.join(SRC, 'bank', id + '.json'), 'utf8')));
  const questions = banks.flatMap(bank => bank.questions);
  const explainers = skills.map(id =>
    JSON.parse(fs.readFileSync(path.join(SRC, 'explainers', id + '.json'), 'utf8')));
  const figures = [
    ...questions.filter(q => q.figure).map(q => ({ id: q.id, svg: q.figure, alt: q.figure_alt || '', version: q.version })),
    ...explainers.flatMap(exp => exp.sections.filter(s => s.figure_svg).map(s => ({
      id: exp.id + ' explainer', svg: s.figure_svg, alt: s.figure_alt || '', version: exp.version,
    }))),
  ];
  const loops = figures.filter(item => /subtract|added at the input|disturbance/.test(item.alt) && /<circle\b/.test(item.svg));
  assert(loops.length >= 8, 'expected the feedback figures from the banks and explainers');
  for (const item of loops) {
    const texts = svgTexts(item.svg);
    const circles = svgCircles(item.svg);
    const junction = circles.reduce((a, b) => (a.x < b.x ? a : b));
    const label = name => texts.find(t => t.t === name);
    const ref = label('r');
    const err = label('e');
    if (ref) assert(ref.x < junction.x, item.id + ' puts r on the wrong side of the summer');
    if (err) assert(err.x > junction.x, item.id + ' puts the error before the summer');
    const returnSign = texts.find(t => (t.t === '−' || t.t === '+') && t.y > junction.y + 8 && Math.abs(t.x - junction.x) < 40);
    const referenceSign = texts.find(t => t.t === '+' && t.y < junction.y - 4 && Math.abs(t.x - junction.x) < 40);
    assert(referenceSign, item.id + ' does not mark the reference input with a plus');
    const upward = svgLines(item.svg).some(ln =>
      Math.abs(ln.x1 - junction.x) < 1.5 && Math.abs(ln.x2 - junction.x) < 1.5 && ln.y1 > ln.y2);
    assert(upward, item.id + ' return arrow does not enter the summer');
    if (/subtract/.test(item.alt)) {
      assert(returnSign && returnSign.t === '−', item.id + ' return is not marked minus');
    }
    if (/added at the input/.test(item.alt)) {
      assert(returnSign && returnSign.t === '+', item.id + ' return is not marked plus');
      assert(!texts.some(t => t.t === '−'), item.id + ' positive loop still shows a minus');
    }
    if (/disturbance/.test(item.alt)) {
      assert(circles.length >= 2 && label('d'), item.id + ' does not draw the output disturbance');
      const rects = [...item.svg.matchAll(/<rect x="([^"]+)"/g)].map(m => Number(m[1]));
      const outputSummer = Math.max(...circles.map(c => c.x));
      assert(outputSummer > Math.max(...rects), item.id + ' adds the disturbance before the forward blocks');
    }
  }
  const walk = [...questions, ...banks.flatMap(bank => bank.retired_questions || [])]
    .find(q => q.id === 'block-diagram-r2-q3');
  assert.strictEqual(walk.version, 3);
  assert(svgTexts(walk.figure).some(t => t.t === 'e'));
  assert(svgTexts(walk.figure).some(t => t.t === 'r'));
  for (const id of ['block-diagram-r3-q2', 'block-diagram-r4-q2', 'onoff-pid-intro-r2-q3']) {
    const q = questions.find(item => item.id === id);
    assert(/disturbance/.test(q.figure_alt), id);
    assert.ok(q.version >= 2, id);
  }
  for (const exp of explainers) {
    if (exp.id === 'first-order-sys') continue;
    assert.ok(exp.version >= 3, exp.id + ' explainer figure should be version 3');
  }
});

test('a disturbance wire has one arrowhead, not two', () => {
  const banks = ['block-diagram', 'onoff-pid-intro'].map(id =>
    JSON.parse(fs.readFileSync(path.join(SRC, 'bank', id + '.json'), 'utf8')));
  const questions = banks.flatMap(bank => bank.questions);
  const expected = {
    'block-diagram-r3-q2': 3,
    'block-diagram-r4-q2': 4,
    'onoff-pid-intro-r2-q3': 4,
  };
  for (const [id, version] of Object.entries(expected)) {
    const q = questions.find(item => item.id === id);
    const tips = [...q.figure.matchAll(/<polygon points="([^"]+)"/g)].map(m => {
      const [x, y] = m[1].split(/[\s,]+/).map(Number);
      return { x, y };
    });
    const mainY = tips.map(t => t.y).sort((a, b) => a - b)[Math.floor(tips.length / 2)];
    const horiz = tips.filter(t => Math.abs(t.y - mainY) < 1.5).map(t => t.x).sort((a, b) => a - b);
    for (let i = 1; i < horiz.length; i++) {
      assert(horiz[i] - horiz[i - 1] >= 40, id + ' has arrowheads ' + (horiz[i] - horiz[i - 1]) + 'px apart');
    }
    assert.strictEqual(q.version, version, id);
  }
});

test('PID terms split from one signal and their outputs add', () => {
  const bank = JSON.parse(fs.readFileSync(path.join(SRC, 'bank', 'onoff-pid-intro.json'), 'utf8'));
  const q = bank.questions.find(item => item.id === 'onoff-pid-intro-r4-q3');
  const rects = [...q.figure.matchAll(/<rect x="([^"]+)" y="([^"]+)"/g)].map(m => ({ x: m[1], y: m[2] }));
  assert.strictEqual(new Set(rects.map(r => r.y)).size, 3, 'the three terms should sit on different rows');
  assert.strictEqual(new Set(rects.map(r => r.x)).size, 1, 'the three terms should share a column');
  const left = Math.min(...rects.map(r => Number(r.x)));
  const fan = svgLines(q.figure).some(ln => ln.x1 === ln.x2 && ln.x1 < left && ln.y1 !== ln.y2);
  assert(fan, 'the three terms should split from one signal');
  assert(/add/.test(q.figure_alt));
  assert(!/in a row/.test(q.figure_alt));
  assert(!/>e<\/text>/.test(q.figure), 'the figure should not name the error and give away the choice');
  assert.strictEqual(q.version, 3);
});

const expr = require('../expr.js');

test('symbolic grader accepts equivalent expressions and rejects others', () => {
  const q = {
    answer: 'l^2 - t*l + d',
    tolerance: 1e-3,
    variables: [
      { name: 'l', min: -4, max: 4 },
      { name: 't', min: -5, max: 5 },
      { name: 'd', min: -4, max: 4 }
    ]
  };
  const rng = () => 0.37;
  assert.strictEqual(expr.grade(q, 'l**2 - t*l + d', rng).ok, true);
  assert.strictEqual(expr.grade(q, '(l - t)*l + d', rng).ok, true);
  assert.strictEqual(expr.grade(q, '2*l', rng).ok, false);
  assert.strictEqual(expr.grade(q, 'sin(', rng).invalid, true);
  assert.strictEqual(expr.evaluate(expr.parse('sin(pi/2)', []), {}), 1);
  assert.strictEqual(expr.evaluate(expr.parse('2x^2', ['x']), { x: 3 }), 18);
  assert.strictEqual(expr.evaluate(expr.parse('-2^2', []), {}), -4);
  assert.strictEqual(expr.evaluate(expr.parse('2^3^2', []), {}), 512);
  assert.strictEqual(expr.evaluate(expr.parse('ln(e)', []), {}), 1);
});

test('video card subtitle follows the endorsed flag', () => {
  const src = fs.readFileSync(path.join(PUB, 'skilltree.js'), 'utf8');
  const start = src.indexOf('const YT_ID = /^[A-Za-z0-9_-]{11}$/;');
  const end = src.indexOf('\nfunction renderPanel()');
  assert(start !== -1 && end > start, 'video card source');
  const el = (tag, props, ...kids) => ({ tag, props: props || {}, kids });
  const recommendedVideoCard = new Function('el', src.slice(start, end) + '\nreturn recommendedVideoCard;')(el);
  const kicker = video => {
    const card = recommendedVideoCard(video);
    assert(card, 'expected a card');
    const copy = card.kids.find(node => node.props.class === 'video-copy');
    const span = copy.kids.flat(Infinity).find(node => node.props && node.props.class === 'video-kicker');
    return span.props.text;
  };
  const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  assert.strictEqual(kicker({ url }), 'Relevant 3rd party video (not endorsed)');
  assert.strictEqual(kicker({ url, endorsed: false }), 'Relevant 3rd party video (not endorsed)');
  assert.strictEqual(kicker({ url, endorsed: true }), 'Recommended 3rd party video');
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
