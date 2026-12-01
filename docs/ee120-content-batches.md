# Signals and systems content batches

Skill graph for the course box `ee120`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Signals and systems. The selector label is `Signals and Systems (Berkeley EE 120)`. Topic order follows the Fall 2026 calendar, taught by Babak Ayazifar. The dated calendar titles the meetings through modulation. The policies page of the same term lists the remaining topics in order: sampling, the z-transform, and the Laplace transform. Holidays, review meetings, and exams are not skills.
- **After:** 57 skills in the box. 32 are new. 25 are skills already in the tree, placed here because this calendar teaches the same claim.
- **Schedule check:** 18 titled meetings plus the three remaining topics, 21 content meetings, about 2.7 skills each. Every box has 5 to 8 skills. No syllabus found: none.

## Topic boxes

| box | title | skills |
|---|---|---|
| `ee120/dt-lti` | Discrete-time signals and systems | `discrete-unit-sample`, `memoryless-system`, `signal-as-vector` (reused), `lti-def` (reused), `impulse-conv` (reused), `finite-convolution` (reused), `causal-lti` (reused) |
| `ee120/frequency` | Frequency response and BIBO stability | `lti-eigenfunction`, `dt-frequency-response`, `dt-bibo`, `freq-char` (reused), `freq-resp-lti` (reused) |
| `ee120/ct-signals` | Continuous-time signals | `dirac-delta`, `step-resp` (reused), `signal-inner-product`, `ct-frequency-response`, `ct-bibo`, `lti-circuits` (reused) |
| `ee120/state` | State and feedback | `delay-adder-gain`, `integrator-adder-gain`, `state-space-model` (reused), `discrete-state-model` (reused), `lti-mech` (reused), `fb-intro` (reused), `loop-gain` (reused) |
| `ee120/series` | Fourier series | `fourier-coefficients` (reused), `complex-fourier-series`, `periodic-steady-state`, `dtfs-coefficients` (reused), `dtfs-reconstruction` (reused), `dtfs-parseval` (reused), `fast-fourier-transform` |
| `ee120/fourier` | Fourier transforms | `ctft`, `ctft-convolution`, `ctft-conjugate-symmetry`, `dtft`, `dtft-convolution`, `fourier-shift`, `modulation`, `time-frequency-uncertainty` |
| `ee120/sampling` | Sampling | `impulse-train-sampling`, `sampling-theorem`, `sinc-reconstruction`, `frequency-aliasing`, `decimation` |
| `ee120/z` | The z-transform | `z-transform`, `z-sided-region`, `z-transform-convolution`, `inverse-z-transform`, `discrete-time` (reused) |
| `ee120/laplace` | Laplace transforms and Bode plots | `laplace` (reused), `laplace-region-of-convergence`, `tf` (reused), `pole-zero` (reused), `bode` (reused), `ss-to-tf` (reused), `lti-stability` (reused) |

## Reused skills

Linear time-invariant systems, convolution, causality, a signal as a vector, frequency response read from a model, the step response, circuit and mechanical examples, state models, feedback and loop gain, the real Fourier coefficients, the discrete harmonic coefficients and their reconstruction and Parseval identity, the one-sided Laplace transform, transfer functions, poles and zeros, Bode plots, the state-space to transfer-function step, discrete-time stability inside the unit circle, and pole stability are already skills. This course adds the eigenfunction property, both BIBO sum and integral tests, the Dirac delta, the signal inner product, block realizations, the complex series, the periodic steady state, the fast transform, both Fourier transforms and the product and shift theorems, modulation, the uncertainty bound, sampling and aliasing, and the regions of the z-transform and the bilateral Laplace transform.

`lti-stability` stays the pole, eigenvalue, and Routh test. It does not gain the region-of-convergence skill. The impulse-response tests are `dt-bibo` and `ct-bibo`. `sinusoid-resp` stays the phasor special case and does not gain the everlasting-exponential skill. `bode` does not gain the continuous-time frequency-response integral. The name `aliasing` stays a program binding. Spectral overlap is `frequency-aliasing`.

## Outside prerequisites

Complex exponentials, inner products, the Cauchy-Schwarz inequality, improper integrals, and the one-sided Laplace transform come from earlier courses. Convolution and the state models are the existing cores.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `freq-char` | `lti-eigenfunction` | A frequency response is the eigenfunction gain of an everlasting exponential. |
| `freq-resp-lti` | `ct-frequency-response` | The state-space and transfer-function gain is that integral when the imaginary axis is in the region of convergence. |
| `freq-resp-circuits` | `ct-frequency-response` | A circuit frequency response is the same gain, read on an RC example. |
| `discrete-time` | `sampling-theorem`, `z-transform` | A difference equation is what remains after sampling, and its transform is the z-transform. |
| `step-resp` | `dirac-delta` | The continuous-time step is the running integral of the delta. |

`lti-stability` does not gain `laplace-region-of-convergence`. That skill is poles, eigenvalues, and Routh, not the strip. `bode` does not gain `ct-frequency-response`.

## Overlap with the other two courses

Nothing in this box is an estimation or a learning skill. The probability course and the learning course do not get a second Fourier transform. The density of a sum uses the existing convolution skill as its neutral core.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `discrete-unit-sample` | The discrete unit sample | (none) |
| `memoryless-system` | Memoryless systems | `lti-def`, `discrete-unit-sample` |
| `lti-eigenfunction` | Complex exponentials as eigenfunctions | `lti-def`, `cx-exp`, `impulse-conv` |
| `dt-frequency-response` | Discrete-time frequency response | `lti-eigenfunction` |
| `dt-bibo` | Discrete-time BIBO stability | `impulse-conv`, `cauchy-schwarz-inequality`, `discrete-unit-sample` |
| `dirac-delta` | The Dirac delta | `improper-integrals` |
| `signal-inner-product` | Inner product of signals | `inner-products`, `improper-integrals` |
| `ct-frequency-response` | Continuous-time frequency response | `lti-eigenfunction`, `dirac-delta` |
| `ct-bibo` | Continuous-time BIBO stability | `impulse-conv`, `dirac-delta`, `cauchy-schwarz-inequality` |

### B2

| id | title | prereqs |
|---|---|---|
| `delay-adder-gain` | Delay, add, and scale | `discrete-state-model`, `finite-convolution` |
| `integrator-adder-gain` | Integrate, add, and scale | `state-space-model` |
| `complex-fourier-series` | Complex Fourier series | `fourier-coefficients`, `cx-exp` |
| `periodic-steady-state` | Steady state of a periodic input | `complex-fourier-series`, `ct-frequency-response`, `lti-stability` |
| `fast-fourier-transform` | The fast Fourier transform | `dtfs-coefficients` |
| `ctft` | The continuous-time Fourier transform | `signal-inner-product`, `cx-exp`, `laplace` |
| `ctft-convolution` | Convolution and the continuous-time transform | `ctft`, `impulse-conv` |
| `ctft-conjugate-symmetry` | Conjugate symmetry of a real signal | `ctft` |

### B3

| id | title | prereqs |
|---|---|---|
| `dtft` | The discrete-time Fourier transform | `dt-frequency-response`, `signal-as-vector` |
| `dtft-convolution` | Convolution and the discrete-time transform | `dtft`, `finite-convolution` |
| `fourier-shift` | A shift in the Fourier transform | `ctft`, `dtft` |
| `modulation` | Amplitude modulation | `ctft` |
| `time-frequency-uncertainty` | Time-frequency uncertainty | `ctft` |
| `impulse-train-sampling` | Sampling with an impulse train | `dirac-delta`, `ctft` |
| `sampling-theorem` | The sampling theorem | `impulse-train-sampling` |
| `sinc-reconstruction` | Sinc reconstruction | `sampling-theorem` |

### B4

| id | title | prereqs |
|---|---|---|
| `frequency-aliasing` | Overlapping spectral copies | `impulse-train-sampling` |
| `decimation` | Keeping every Mth sample | `dtft` |
| `z-transform` | The z-transform | `dt-frequency-response`, `cx-exp` |
| `z-sided-region` | Which side the sequence lives on | `z-transform` |
| `z-transform-convolution` | Products of z-transforms | `z-transform`, `finite-convolution` |
| `inverse-z-transform` | Inverting a rational z-transform | `z-sided-region` |
| `laplace-region-of-convergence` | The bilateral Laplace strip | `laplace`, `tf` |

Recommended videos are added in later content batches. This change leaves the field off.
