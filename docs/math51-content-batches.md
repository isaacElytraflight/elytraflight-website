# Calculus I content batches

Skill graph for the course box `math51`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). The 21 new skills stay coming soon: no banks and no explainers in this change. A skill is eligible for a content batch only when every prerequisite is already playable or sits in an earlier batch, or earlier in the same batch's listed order.

## Course summary

- **Course:** Calculus I. The selector label is `Calculus I (Generic)`. The box title is the topic only.
- **Box:** `math51` ("Calculus I", top-level). Four topic sub-boxes. No sub-box is named for a week, a lecture, a chapter, or a text.
- **Scope:** the coverage lists recorded as `calculus-scope` in `docs/sources.md`, used only to decide which skills exist. Wording in names and summaries is original.
- **Totals:** 21 new skills, all coming soon. One existing skill is placed in the box because this course teaches it. Two batches, B1–B2.

## Topic boxes

| box | title | skills |
|---|---|---|
| `math51/functions` | Functions and limits | `function-families`, `limits-and-limit-laws`, `epsilon-delta-limit`, `function-continuity` |
| `math51/derivatives` | Derivatives | `derivative-definition`, `differentiation-rules`, `chain-rule`, `transcendental-derivatives`, `implicit-differentiation`, `related-rates` |
| `math51/applications` | Applications of the derivative | `local-linear-approximation`, `mean-value-theorem`, `extrema-derivative-tests`, `limits-at-infinity`, `curve-shape`, `lhopital-rule`, `single-variable-optimization`, `newton-method-scalar` |
| `math51/integrals` | The definite integral | `antiderivatives`, `definite-integral`, `fundamental-theorem-of-calculus`, `substitution-rule` |

## Reused skills

| id | where it sits here |
|---|---|
| `local-linear-approximation` | Applications of the derivative |

The tangent-line approximation is already that skill. It stays in the other boxes that teach it. This course adds `derivative-definition` as a prerequisite.

## Folded or left out

- Hyperbolic sine and cosine are extra derivative rules inside `transcendental-derivatives`, not a separate skill.
- The area between two graphs, and the average value of a function on an interval, live in `definite-integral`.
- Volumes, arc length, work, and series are the next course. They are outside prerequisites there, not copied into this box.
- The heavier root finder `newton-root-finding` stays out. It uses a Jacobian. `newton-method-scalar` is the one-variable tangent iteration, and it is now a prerequisite of the heavier skill.

## Cross-course overlap

Checked against the whole graph and against Calculus II and multivariable calculus.

- **Reused, not copied:** `local-linear-approximation`.
- **Distinct, recorded:** `fundamental-theorem-of-calculus` and `fundamental-theorem-along-segment` in `docs/dedupe-decisions.json`. The single-variable theorem is the prerequisite of the segment form. The segment skill stays in the optimization box.
- **Kept separate, with an edge from the later skill back to the new one:** `newton-method-scalar` versus `newton-root-finding` and versus `newton-method-optimization`. The scalar tangent iteration does not use a Jacobian or a minimization step. `chain-rule` versus `jacobian-chain-rule`. The single-variable rule is the prerequisite of the Jacobian product. `mean-value-theorem` versus `taylor-exact-mean-value`. The one-variable statement is the prerequisite of the exact expansion. `extrema-derivative-tests` versus `first-order-optimality` and versus `stationary-point-classification`. The one-variable tests are the prerequisite of the first-order necessary condition. `function-continuity` versus the carrier continuity equation `continuity`. Different ideas, no edge.
- **No edge:** `single-variable-optimization` does not become a prerequisite of `optimization-problem-formulation`. One maximizes a function of one variable. The other names a decision, an objective, and a feasible set.

## Reverse wiring

| existing skill | added prerequisite | why |
|---|---|---|
| `local-linear-approximation` | `derivative-definition` | The tangent line is built from the derivative. |
| `newton-root-finding` | `newton-method-scalar` | The scalar tangent iteration comes before the Jacobian step. |
| `fundamental-theorem-along-segment` | `fundamental-theorem-of-calculus` | The segment form is the single-variable theorem along a segment. |
| `directional-derivative` | `derivative-definition` | A directional derivative is an ordinary derivative along a line. |
| `jacobian-chain-rule` | `chain-rule` | The single-variable rule is the lighter composition rule. |
| `taylor-exact-mean-value` | `mean-value-theorem` | The exact expansion places the remainder with the mean value theorem. |
| `first-order-optimality` | `extrema-derivative-tests` | A zero derivative at an interior minimum is the one-variable case. |
| `ode-model` | `derivative-definition` | An ordinary differential equation is a statement about derivatives. |
| `differentiability-multivariable` | `local-linear-approximation` | Differentiability in several variables is the existence of that linear approximation. |

`differentiability-multivariable` is not in this box. The added prerequisite is the skill this course teaches.

## Skills

### B1: Functions, limits, and derivatives (8 skills)

| id | title | scope | prereqs |
|---|---|---|---|
| `function-families` | Families of functions | Formulas, composition, inverses, and the standard families of graphs | none |
| `limits-and-limit-laws` | Limits and the limit laws | Graphical and algebraic limits, one-sided limits, the squeeze theorem | `function-families` |
| `epsilon-delta-limit` | The precise definition of a limit | An input tolerance for every output tolerance | `limits-and-limit-laws` |
| `function-continuity` | Continuity and the intermediate value theorem | Continuity, holes and jumps, existence of a root | `limits-and-limit-laws` |
| `derivative-definition` | The derivative as a limit | Difference quotient, slope, instantaneous rate | `function-continuity` |
| `differentiation-rules` | Differentiation rules | Sum, power, product, and quotient | `derivative-definition` |
| `chain-rule` | The chain rule | Outer derivative times inner derivative | `differentiation-rules` |
| `transcendental-derivatives` | Derivatives of transcendental functions | Trigonometric, exponential, logarithmic, inverse trigonometric, and hyperbolic rules | `differentiation-rules`, `chain-rule` |

`epsilon-delta-limit` is not on the path into later skills. The later derivative skills use the limit laws and continuity.

### B2: Applications of the derivative and the integral (13 skills)

| id | title | scope | prereqs |
|---|---|---|---|
| `implicit-differentiation` | Implicit differentiation | Slope of a curve defined by an equation | `chain-rule`, `transcendental-derivatives` |
| `related-rates` | Related rates | One known rate converted by an equation | `implicit-differentiation` |
| `mean-value-theorem` | The mean value theorem | Rolle's theorem and a matching tangent slope | `derivative-definition`, `function-continuity` |
| `extrema-derivative-tests` | Extrema and derivative tests | Critical points, both derivative tests, absolute extrema on a closed interval | `differentiation-rules`, `mean-value-theorem` |
| `limits-at-infinity` | Limits at infinity and asymptotes | Horizontal and vertical asymptotes | `limits-and-limit-laws` |
| `curve-shape` | Shape of a graph | Increase, decrease, concavity, inflection | `extrema-derivative-tests`, `limits-at-infinity` |
| `lhopital-rule` | L'Hôpital's rule | Zero-over-zero and infinity-over-infinity quotients | `transcendental-derivatives`, `limits-at-infinity` |
| `single-variable-optimization` | Applied optimization in one variable | A word problem reduced to one variable on an interval | `extrema-derivative-tests`, `curve-shape` |
| `newton-method-scalar` | Newton's method for a scalar equation | Repeated tangent steps toward a root | `differentiation-rules`, `local-linear-approximation` |
| `antiderivatives` | Antiderivatives | The family of functions with a given derivative | `differentiation-rules` |
| `definite-integral` | The definite integral | Riemann sums, net area, area between graphs | `limits-and-limit-laws`, `antiderivatives` |
| `fundamental-theorem-of-calculus` | The fundamental theorem of calculus | The accumulation function and evaluation by an antiderivative | `definite-integral`, `derivative-definition` |
| `substitution-rule` | Substitution in an integral | The chain rule run backwards, including definite integrals | `fundamental-theorem-of-calculus`, `chain-rule` |

Each later content batch needs at least 25% deep questions. For the usual 12-question bank that is 3, among symbolic, ordering, find-the-error, and multi-select. Recommended videos are added in those batches. This change leaves the field off.
