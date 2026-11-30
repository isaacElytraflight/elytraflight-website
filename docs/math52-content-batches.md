# Calculus II content batches

Skill graph for the course box `math52`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). The 19 new skills stay coming soon: no banks and no explainers in this change. A skill is eligible for a content batch only when every prerequisite is already playable or sits in an earlier batch, or earlier in the same batch's listed order.

## Course summary

- **Course:** Calculus II. The selector label is `Calculus II (Generic)`. The box title is the topic only.
- **Box:** `math52` ("Calculus II", top-level). Five topic sub-boxes. No sub-box is named for a week, a lecture, a chapter, or a text.
- **Scope:** the coverage lists recorded as `calculus-scope` in `docs/sources.md`, used only to decide which skills exist. Wording in names and summaries is original.
- **Totals:** 19 new skills, all coming soon. No existing skill is placed in this box. Prerequisite skills from Calculus I stay outside the box. Two batches, B1–B2.

## Topic boxes

| box | title | skills |
|---|---|---|
| `math52/applications` | Applications of integration | `volumes-of-revolution`, `arc-length-graphs`, `work-integrals`, `moments-and-centroids` |
| `math52/techniques` | Techniques of integration | `integration-by-parts`, `trigonometric-integrals`, `trigonometric-substitution`, `partial-fractions-integration`, `improper-integrals`, `numerical-integration` |
| `math52/differential-equations` | First-order differential equations | `slope-fields-euler`, `separable-differential-equations`, `integrating-factor` |
| `math52/series` | Sequences and series | `sequences-and-series`, `series-convergence-tests`, `power-series`, `taylor-series` |
| `math52/plane-curves` | Parametric and polar curves | `parametric-curves`, `polar-coordinates` |

## Outside prerequisites

`definite-integral`, `derivative-definition`, `substitution-rule`, `transcendental-derivatives`, `chain-rule`, `limits-and-limit-laws`, `limits-at-infinity`, and `function-families` are Calculus I skills. This course uses them and does not list them in the box.

## Folded or left out

- Substitution stays in Calculus I as `substitution-rule`. Parts, trigonometric products, trigonometric substitution, and partial fractions start here.
- Second-order linear equations are not this course. They belong with the later linear-algebra and differential-equations course.
- `first-order-sys` stays out. It reads a pole and a time constant. `integrating-factor` solves a scalar linear equation. No edge between them.
- `taylor-series` is a single-variable series. `taylor-approximation-multivariable` is the local polynomial in several variables and stays out of this box. No edge from the series to that polynomial: the polynomial does not need an infinite series.
- Parametric curves and polar coordinates are taught here. Multivariable calculus uses them as outside prerequisites and does not copy them into its box.

## Cross-course overlap

- **Distinct, no gate hit:** `integrating-factor` versus `first-order-sys`; `taylor-series` versus `taylor-approximation-multivariable` and versus `taylor-exact-mean-value`; `substitution-rule` versus `trigonometric-substitution` and versus `change-of-variables`; `improper-integrals` versus `laplace`. The Laplace transform is an improper integral of a transform, so `laplace` gains `improper-integrals` as a prerequisite. The skills stay different.
- **Arc length:** `arc-length-graphs` is the length of a graph and a surface of revolution. `curvature-and-motion` in the next course is curvature and the tangential and normal parts of acceleration. The space-curve skill lists the graph-length skill as a prerequisite.

## Reverse wiring

| existing skill | added prerequisite | why |
|---|---|---|
| `laplace` | `improper-integrals` | The transform integrates over an infinite interval. |

`cx-exp` does not gain `taylor-series`. That skill uses Euler's identity as an algebraic fact about the complex exponential, not as a series derivation.

## Skills

### B1: Applications and techniques of integration (10 skills)

| id | title | scope | prereqs |
|---|---|---|---|
| `volumes-of-revolution` | Volumes of solids of revolution | Disks, washers, and cylindrical shells | `definite-integral` |
| `arc-length-graphs` | Arc length and surface area | Length of a graph and area of a surface of revolution | `definite-integral`, `derivative-definition` |
| `work-integrals` | Work and variable force | Work of a variable force, including a spring and a fluid | `definite-integral` |
| `moments-and-centroids` | Mass and centers of mass | Moments and the center of mass of a rod or a plate | `definite-integral` |
| `integration-by-parts` | Integration by parts | The product rule run backwards | `substitution-rule`, `transcendental-derivatives` |
| `trigonometric-integrals` | Integrals of trigonometric products | Products of sines and cosines | `substitution-rule`, `transcendental-derivatives` |
| `trigonometric-substitution` | Trigonometric substitution | A square root of a quadratic replaced by a trigonometric function | `trigonometric-integrals` |
| `partial-fractions-integration` | Partial fractions | A rational function split into simpler fractions | `substitution-rule`, `function-families` |
| `improper-integrals` | Improper integrals | Infinite intervals and unbounded integrands | `definite-integral`, `limits-at-infinity` |
| `numerical-integration` | Numerical integration | Midpoint, trapezoid, and Simpson sums | `definite-integral` |

### B2: Differential equations, series, and plane curves (9 skills)

| id | title | scope | prereqs |
|---|---|---|---|
| `slope-fields-euler` | Slope fields and Euler's method | The direction picture and a stepping approximation | `derivative-definition` |
| `separable-differential-equations` | Separable differential equations | Separation of variables, growth, decay, and the logistic equation | `substitution-rule`, `slope-fields-euler`, `transcendental-derivatives` |
| `integrating-factor` | Integrating factors | A first-order linear equation turned into a product rule | `separable-differential-equations`, `transcendental-derivatives` |
| `sequences-and-series` | Sequences and series | Sequence limits, partial sums, geometric series, the divergence test | `limits-and-limit-laws` |
| `series-convergence-tests` | Tests for series convergence | Integral, comparison, ratio, root, and alternating tests; absolute and conditional convergence | `sequences-and-series`, `improper-integrals` |
| `power-series` | Power series | Radius and interval of convergence, and term-by-term operations | `series-convergence-tests` |
| `taylor-series` | Taylor and Maclaurin series | Taylor polynomials, the series, and a remainder bound | `power-series`, `differentiation-rules` |
| `parametric-curves` | Parametric curves | Slope, speed, and arc length of a parametrized plane curve | `derivative-definition`, `chain-rule`, `transcendental-derivatives`, `definite-integral` |
| `polar-coordinates` | Polar coordinates | Conversion, slope, and area in polar coordinates | `parametric-curves`, `transcendental-derivatives`, `definite-integral` |

Each later content batch needs at least 25% deep questions. For the usual 12-question bank that is 3. Recommended videos are added in those batches. This change leaves the field off.
