# Signals, dynamics, and information content batches

Skill graph for the course box `ee66`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Signals, dynamics, and information. The selector label is `Introduction to Signals, Dynamics, and Information (Berkeley EE 66)`. The catalog description is signals, systems, optimization, controls, and machine learning grounded in linear algebra. Topic order follows the Spring 2026 lecture list of the course this number replaces, taught by the same instructor: vectors and signals, inner products, the Cauchy-Schwarz and triangle inequalities, periodicity and complex exponentials, a discrete harmonic expansion, least squares, a link matrix and ranking, eigenvalues, change of basis, the singular value decomposition and principal components, input-output models, a discrete state update, and continuous-time linear systems. One lecture is marked only as to be determined and is not a skill.
- **After:** 30 skills in the box. 16 are new. 14 are skills already in the tree, placed here because this course teaches them.
- **Schedule check:** the lecture list has about fifteen distinct topics, several of them repeated across two or more meetings, over a fifteen-week term. Eleven of those topics are skills already in the tree, so they are reused rather than copied. The new skills are the signal-as-a-list reading, periodicity, the five facts of the discrete harmonic expansion, the link matrix and its ranking, the singular expansion, and the discrete state update. That is 30 skills in the box. The count is under 50 because the schedule's linear-algebra and systems meetings are skills this tree already has.

## Topic boxes

| box | title | skills |
|---|---|---|
| `ee66/signals` | Signals and inner products | `vectors-and-linear-combinations`, `signal-as-vector`, `inner-products`, `cauchy-schwarz-inequality`, `discrete-periodicity`, `cx-exp` |
| `ee66/fourier` | Discrete harmonic expansions | `dtfs-coefficients`, `dtfs-reconstruction`, `dtfs-shift`, `dtfs-conjugate-symmetry`, `dtfs-parseval` |
| `ee66/fitting` | Least squares and ranking | `orthogonal-projection`, `linear-least-squares`, `least-squares-data-fitting`, `adjacency-matrix`, `link-eigenvector`, `pagerank-iteration`, `eigenvalues-diagonalization` |
| `ee66/decomposition` | Change of basis and singular vectors | `change-of-basis`, `singular-value-decomposition`, `svd-expansion`, `low-rank-approximation`, `principal-component-analysis` |
| `ee66/lti` | Linear time-invariant models | `lti-def`, `impulse-conv`, `finite-convolution`, `causal-lti`, `discrete-state-model`, `discrete-free-response`, `discrete-forced-response` |

The triangle inequality is the step already owned by `cauchy-schwarz-inequality`, so it is not a second skill. The continuous Fourier coefficients stay in linear algebra. The power iteration on a Rayleigh quotient stays the optimization skill and is not the ranking update.

## Reused skills

`vectors-and-linear-combinations`, `inner-products`, and `cauchy-schwarz-inequality` are the opening linear-algebra meetings. `cx-exp` is the complex exponential. `orthogonal-projection`, `linear-least-squares`, and `least-squares-data-fitting` are the least-squares meetings. `eigenvalues-diagonalization` is the eigenanalysis meeting. `change-of-basis`, `singular-value-decomposition`, `low-rank-approximation`, and `principal-component-analysis` are the singular-vector meetings. `lti-def` and `impulse-conv` are the input-output model. `lin-algebra-review` stays the short reminder and is not this course's meeting-by-meeting list.

## Outside prerequisites

The norm axioms, the continuous Fourier coefficient, and the continuous state differential equation stay outside this box. The discrete state update uses the continuous state model as the pattern it discretizes. The ranking vector uses the eigenvalue. The singular expansion uses the factorization that already exists.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `low-rank-approximation` | `svd-expansion` | A rank limit drops terms from the singular expansion. |

`power-method-eigenvector` is not a prerequisite of the ranking iteration. That skill is the Rayleigh-quotient reading of the same matrix product.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `signal-as-vector` | A signal as a vector | `vectors-and-linear-combinations` |
| `discrete-periodicity` | Periodicity of a discrete signal | `signal-as-vector` |
| `dtfs-coefficients` | Harmonic coefficients of a periodic sequence | `discrete-periodicity`, `cx-exp`, `inner-products` |
| `dtfs-reconstruction` | Rebuilding a periodic sequence | `dtfs-coefficients` |
| `dtfs-shift` | A shift in a discrete harmonic expansion | `dtfs-reconstruction` |
| `dtfs-conjugate-symmetry` | Conjugate symmetry of real sequences | `dtfs-coefficients` |
| `dtfs-parseval` | Energy split across harmonic coefficients | `dtfs-reconstruction` |

### B2

| id | title | prereqs |
|---|---|---|
| `adjacency-matrix` | The adjacency matrix of a graph | `matrix-vector-product` |
| `link-eigenvector` | The ranking eigenvector | `adjacency-matrix`, `eigenvalues-diagonalization` |
| `pagerank-iteration` | Iterating a ranking | `link-eigenvector` |
| `svd-expansion` | The singular expansion | `singular-value-decomposition` |
| `finite-convolution` | A finite convolution sum | `impulse-conv`, `signal-as-vector` |
| `causal-lti` | An impulse response with no anticipation | `lti-def`, `impulse-conv` |
| `discrete-state-model` | A discrete state update | `state-space-model`, `matrix-vector-product` |
| `discrete-free-response` | The state with the input held at zero | `discrete-state-model`, `eigenvalues-diagonalization` |
| `discrete-forced-response` | How past inputs build the state | `discrete-free-response` |

Recommended videos are added in later content batches. This change leaves the field off.
