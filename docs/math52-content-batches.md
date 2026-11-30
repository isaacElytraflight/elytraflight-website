# Calculus II content batches

Skill graph for the course box `math52`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Calculus II. The selector label is `Calculus II (Berkeley Math 52)`. Scope is the department outline for Math 52 (formerly 1B): techniques of integration with the tables section skipped, arc length only from the further-applications chapter, infinite sequences and series, first-order equations, and second-order linear equations.
- **Before this split:** 19 skills in the box.
- **After:** 44 skills, counting the existing complex-exponential skill this course reuses. Original ids whose topics the outline still assigns stay, each narrowed to one testable idea.
- **Schedule check:** the outline is 38 hours. The 12-hour series block is already one skill per test, including the tail estimate, the radius, and the Taylor remainder. The 8-hour second-order block is one skill per solution method plus damping, resonance, and series solutions. Work, hydrostatic force, centroids of rods and plates, shells, and parametric and polar curves are not in this outline, so they are not in the box. Forty-four skills is a little over one per assigned hour. Splitting a one-method lecture again would duplicate it, which is why the count stays under 50.

## Topic boxes

| box | title | skills |
|---|---|---|
| `math52/techniques` | Techniques of integration | `integration-by-parts`, `trigonometric-integrals`, `secant-tangent-integrals`, `trigonometric-substitution`, `partial-fractions-integration`, `rationalizing-substitutions`, `arc-length-graphs` |
| `math52/numerical` | Improper and numerical integrals | `improper-integrals`, `improper-integrals-unbounded`, `numerical-integration`, `midpoint-rule`, `simpson-rule` |
| `math52/series` | Sequences and series | `sequences-and-series`, `infinite-series`, `geometric-series`, `divergence-test`, `series-convergence-tests`, `integral-remainder-estimate` |
| `math52/convergence` | Convergence tests | `direct-comparison`, `limit-comparison`, `alternating-series`, `absolute-convergence`, `ratio-test`, `root-test` |
| `math52/power` | Power series | `power-series`, `power-series-operations`, `taylor-series`, `taylor-remainder`, `taylor-series-combinations` |
| `math52/differential-equations` | First-order differential equations | `differential-equations-intro`, `initial-value-problems`, `slope-fields-euler`, `euler-method`, `separable-differential-equations`, `exponential-growth-decay`, `logistic-equation`, `integrating-factor` |
| `math52/second-order` | Second-order differential equations | `cx-exp`, `second-order-homogeneous`, `undetermined-coefficients`, `variation-of-parameters`, `damped-oscillations`, `forced-resonance`, `series-solutions-odes` |

## Outside prerequisites

Calculus I skills stay outside this box. `cx-exp` is reused in the second-order box: the lecture on complex numbers and complex exponentials is already that skill, and its bank is unchanged. Parametric and polar curves are Math 53.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `laplace` | `improper-integrals` | The transform integrates over an infinite interval, which is the narrowed skill. |

`cx-exp` does not gain `taylor-series`. `first-order-sys` does not gain `separable-differential-equations` or `integrating-factor`.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `arc-length-graphs` | Arc length of a graph | `definite-integral`, `derivative-definition` |
| `integration-by-parts` | Integration by parts | `substitution-rule`, `product-rule`, `exponential-derivatives`, `logarithmic-derivatives`, `transcendental-derivatives` |
| `trigonometric-integrals` | Powers of sine and cosine | `substitution-rule`, `transcendental-derivatives` |
| `secant-tangent-integrals` | Powers of secant and tangent | `trigonometric-integrals` |
| `trigonometric-substitution` | Trigonometric substitution | `trigonometric-integrals` |
| `partial-fractions-integration` | Partial fractions | `substitution-rule`, `function-families` |
| `rationalizing-substitutions` | Rationalizing substitutions | `partial-fractions-integration`, `substitution-rule` |
| `improper-integrals` | Integrals over infinite intervals | `definite-integral`, `limits-at-infinity` |
| `improper-integrals-unbounded` | Integrals of unbounded functions | `improper-integrals` |
| `numerical-integration` | The trapezoid rule | `definite-integral` |
| `midpoint-rule` | The midpoint rule | `riemann-sums` |
| `simpson-rule` | Simpson's rule | `numerical-integration` |

### B2

| id | title | prereqs |
|---|---|---|
| `sequences-and-series` | Sequences | `limits-and-limit-laws` |
| `infinite-series` | Infinite series | `sequences-and-series` |
| `geometric-series` | Geometric series | `infinite-series` |
| `divergence-test` | The divergence test | `infinite-series` |
| `series-convergence-tests` | The integral test | `infinite-series`, `improper-integrals` |
| `integral-remainder-estimate` | Estimating a tail with an integral | `series-convergence-tests` |
| `direct-comparison` | The direct comparison test | `series-convergence-tests` |
| `limit-comparison` | The limit comparison test | `direct-comparison` |
| `alternating-series` | Alternating series | `infinite-series` |
| `absolute-convergence` | Absolute and conditional convergence | `alternating-series`, `direct-comparison` |
| `ratio-test` | The ratio test | `absolute-convergence` |
| `root-test` | The root test | `ratio-test` |
| `power-series` | Radius of convergence | `ratio-test` |
| `power-series-operations` | Term-by-term calculus of series | `power-series` |
| `taylor-series` | Taylor polynomials and series | `power-series`, `differentiation-rules` |
| `taylor-remainder` | The Taylor remainder | `taylor-series` |
| `taylor-series-combinations` | Building a series from a known series | `taylor-series` |
| `differential-equations-intro` | What a differential equation says | `derivative-definition` |
| `initial-value-problems` | Initial value problems | `differential-equations-intro` |
| `slope-fields-euler` | Slope fields | `derivative-definition` |
| `euler-method` | Euler's method | `slope-fields-euler` |
| `separable-differential-equations` | Separable equations | `substitution-rule`, `slope-fields-euler`, `transcendental-derivatives` |
| `exponential-growth-decay` | Exponential growth and decay | `separable-differential-equations`, `exponential-derivatives` |
| `logistic-equation` | The logistic equation | `separable-differential-equations` |
| `integrating-factor` | Integrating factors | `separable-differential-equations`, `exponential-derivatives`, `product-rule` |
| `second-order-homogeneous` | Homogeneous second-order equations | `integrating-factor`, `cx-exp` |
| `undetermined-coefficients` | Undetermined coefficients | `second-order-homogeneous` |
| `variation-of-parameters` | Variation of parameters | `undetermined-coefficients` |
| `damped-oscillations` | Damped free oscillations | `second-order-homogeneous` |
| `forced-resonance` | Forced oscillations and resonance | `damped-oscillations`, `undetermined-coefficients` |
| `series-solutions-odes` | Series solutions of differential equations | `second-order-homogeneous`, `power-series` |

Recommended videos are added in later content batches. This change leaves the field off.
