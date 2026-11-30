# Mechanics and waves content batches

Skill graph for the course box `physics7a`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Mechanics and wave motion. The selector label is `Physics for Scientists and Engineers: Mechanics (Berkeley Physics 7A)`. The catalog description is mechanics and wave motion. Topic order follows a Fall 2021 lecture list, checked against a Fall 2019 lecture list: kinematics, forces, work and energy, gravitation, momentum, rotation, statics and fluids, oscillations, waves, and sound.
- **After:** 54 skills in the box. 50 are new. Four vector skills already in the tree are placed here because this course teaches them.
- **Schedule check:** the lecture list is about fifteen weeks, with three meetings a week and several weeks spent staying on one topic. Kinematics is one week and five new skills. Forces, friction, and circular motion are two weeks and seven skills. Work and energy are two weeks and five skills. Gravitation is one week and four skills. Momentum and collisions are one week and five skills. Rotation, including angular momentum, is two weeks and eight new skills. Statics and fluids are two weeks and five skills. Oscillations are two meetings and three skills. Waves and sound are the closing weeks and eight skills. Damped and driven oscillators stay in Calculus II: this lecture list names oscillations and does not name damping or resonance, so those skills are not copied. That is 54 skills.

## Topic boxes

| box | title | skills |
|---|---|---|
| `physics7a/kinematics` | Kinematics | `vectors-in-space`, `unit-vectors`, `one-dimensional-motion`, `constant-acceleration`, `planar-components`, `projectile-motion`, `centripetal-acceleration` |
| `physics7a/forces` | Forces | `free-body-diagram`, `newton-first-law`, `newton-second-law`, `newton-third-law`, `static-friction`, `kinetic-friction`, `centripetal-force` |
| `physics7a/energy` | Work and energy | `dot-product`, `constant-force-work`, `variable-force-work`, `work-energy-theorem`, `potential-energy`, `mechanical-energy` |
| `physics7a/gravity` | Gravitation | `newton-gravitation`, `gravitational-potential`, `near-earth-gravity`, `circular-orbits` |
| `physics7a/momentum` | Momentum | `impulse-momentum`, `momentum-conservation`, `inelastic-collisions`, `elastic-collisions`, `center-of-mass-motion` |
| `physics7a/rotation` | Rigid-body rotation | `cross-product`, `rotational-kinematics`, `tangential-velocity`, `torque`, `moment-of-inertia`, `rotational-second-law`, `parallel-axis-theorem` |
| `physics7a/angular` | Angular momentum | `angular-momentum`, `angular-momentum-conservation` |
| `physics7a/fluids` | Statics and fluids | `static-equilibrium`, `fluid-pressure`, `buoyant-force`, `volume-flow-rate`, `bernoulli-principle` |
| `physics7a/oscillations` | Oscillations | `simple-harmonic-motion`, `oscillator-energy`, `simple-pendulum` |
| `physics7a/waves` | Waves and sound | `traveling-waves`, `wave-speed-string`, `wave-superposition`, `standing-waves`, `string-harmonics`, `sound-waves`, `sound-intensity`, `doppler-effect` |

## Reused skills

`vectors-in-space` and `unit-vectors` are the vector lecture inside kinematics. `dot-product` is the tool for work. `cross-product` is the tool for torque. Their banks, where they have them, are unchanged. `damped-oscillations` and `forced-resonance` stay in Calculus II only.

## Outside prerequisites

Calculus skills stay outside this box. The harmonic oscillator uses the homogeneous second-order equation. The work of a varying force uses the definite integral and does not require the later line-integral skill.

## Reverse wiring

See the table in `docs/math54-content-batches.md`. The edges that start from this course are `ode-model` on `newton-second-law` and `lti-mech` on `simple-harmonic-motion`.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `one-dimensional-motion` | Motion on a line | `derivative-as-rate`, `definite-integral`, `unit-vectors` |
| `constant-acceleration` | Constant acceleration | `one-dimensional-motion` |
| `planar-components` | Independent components of motion | `one-dimensional-motion`, `vectors-in-space` |
| `projectile-motion` | Projectile motion | `planar-components`, `constant-acceleration` |
| `centripetal-acceleration` | Centripetal acceleration | `planar-components` |
| `free-body-diagram` | Free-body diagrams | `vectors-in-space` |
| `newton-first-law` | Newton's first law | `free-body-diagram` |
| `newton-second-law` | Newton's second law | `newton-first-law`, `one-dimensional-motion` |
| `newton-third-law` | Newton's third law | `newton-second-law` |
| `static-friction` | Static friction | `newton-second-law` |
| `kinetic-friction` | Kinetic friction | `static-friction` |
| `centripetal-force` | Force in uniform circular motion | `newton-second-law`, `centripetal-acceleration` |
| `constant-force-work` | Work of a constant force | `dot-product`, `newton-second-law` |
| `variable-force-work` | Work of a varying force | `constant-force-work`, `definite-integral` |
| `work-energy-theorem` | The work-energy theorem | `variable-force-work` |
| `potential-energy` | Potential energy | `work-energy-theorem`, `antiderivatives` |
| `mechanical-energy` | Conservation of mechanical energy | `potential-energy` |

### B2

| id | title | prereqs |
|---|---|---|
| `newton-gravitation` | Newton's law of gravitation | `newton-third-law`, `vectors-in-space` |
| `gravitational-potential` | Interaction energy of two masses | `newton-gravitation`, `potential-energy` |
| `near-earth-gravity` | Weight near the Earth | `gravitational-potential` |
| `circular-orbits` | Circular orbits | `newton-gravitation`, `centripetal-force` |
| `impulse-momentum` | Impulse and momentum | `newton-second-law`, `definite-integral` |
| `momentum-conservation` | Conservation of momentum | `impulse-momentum`, `newton-third-law` |
| `inelastic-collisions` | Inelastic collisions | `momentum-conservation` |
| `elastic-collisions` | Elastic collisions | `inelastic-collisions`, `mechanical-energy` |
| `center-of-mass-motion` | Motion of the center of mass | `momentum-conservation` |
| `rotational-kinematics` | Rotational kinematics | `one-dimensional-motion` |
| `tangential-velocity` | Speed and distance from the axis | `rotational-kinematics`, `centripetal-acceleration` |
| `torque` | Torque | `cross-product`, `newton-second-law` |
| `moment-of-inertia` | Moment of inertia of a rigid body | `rotational-kinematics` |
| `rotational-second-law` | Newton's second law for rotation | `moment-of-inertia`, `torque` |
| `parallel-axis-theorem` | The parallel-axis theorem | `moment-of-inertia` |

### B3

| id | title | prereqs |
|---|---|---|
| `angular-momentum` | Angular momentum of a rigid body | `rotational-second-law`, `impulse-momentum` |
| `angular-momentum-conservation` | Conservation of angular momentum | `angular-momentum` |
| `static-equilibrium` | Equilibrium of a rigid body | `torque`, `newton-first-law` |
| `fluid-pressure` | Pressure in a liquid at rest | `newton-second-law`, `static-equilibrium` |
| `buoyant-force` | Buoyant force | `fluid-pressure` |
| `volume-flow-rate` | Steady flow through a pipe | `fluid-pressure` |
| `bernoulli-principle` | Bernoulli's principle | `volume-flow-rate`, `mechanical-energy` |
| `simple-harmonic-motion` | Simple harmonic motion | `newton-second-law`, `second-order-homogeneous`, `trigonometric-functions` |
| `oscillator-energy` | Energy of a harmonic oscillator | `simple-harmonic-motion`, `mechanical-energy` |
| `simple-pendulum` | The simple pendulum | `simple-harmonic-motion`, `near-earth-gravity` |
| `traveling-waves` | Traveling waves | `trigonometric-functions`, `one-dimensional-motion` |
| `wave-speed-string` | Wave speed on a string | `traveling-waves`, `newton-second-law` |
| `wave-superposition` | Superposition of waves | `traveling-waves` |
| `standing-waves` | Standing waves | `wave-superposition` |
| `string-harmonics` | Harmonics of a string | `standing-waves`, `wave-speed-string` |
| `sound-waves` | Sound waves | `traveling-waves` |
| `sound-intensity` | Sound intensity | `sound-waves` |
| `doppler-effect` | The Doppler effect | `sound-waves` |

Recommended videos are added in later content batches. This change leaves the field off.
