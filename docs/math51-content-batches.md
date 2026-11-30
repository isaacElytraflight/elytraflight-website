# Calculus I content batches

Skill graph for the course box `math51`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers. A skill is eligible for a content batch only when every prerequisite is already playable or sits in an earlier batch, or earlier in the same batch's listed order.

## Course summary

- **Course:** Calculus I. The selector label is `Calculus I (Berkeley Math 51)`. The box title is the topic only. Scope is the department outline for Math 51 (formerly 1A), chapters 1 through 6, in the weekly order of the Fall 2024 lecture schedule.
- **Before this split:** 22 skills in the box (21 coming soon, plus `local-linear-approximation`).
- **After:** 50 skills. The original ids whose topics the outline still assigns stay, each narrowed to one testable idea.
- **Schedule check:** the outline assigns 38 hours across those six chapters, and the lecture schedule is about 25 weeks of topics from functions through volumes of revolution. A lecture that is one theorem stays one skill. A lecture that packs several rules (limit laws, differentiation rules, L'Hôpital) is one skill per rule. Hyperbolic functions, shells, arc length, and work are outside this schedule, so they are not in the box. Disks and washers and the area between curves are, because the schedule reaches them. That is 50 skills.

## Topic boxes

| box | title | skills |
|---|---|---|
| `math51/functions` | Functions | `function-families`, `basic-function-classes`, `trigonometric-functions`, `inverse-functions`, `exponential-logarithm-functions` |
| `math51/limits` | Limits | `limits-and-limit-laws`, `one-sided-limits`, `infinite-limits`, `squeeze-theorem`, `epsilon-delta-limit`, `function-continuity`, `intermediate-value-theorem`, `limits-at-infinity` |
| `math51/derivatives` | Derivatives | `derivative-definition`, `derivative-as-rate`, `derivative-function`, `differentiation-rules`, `product-rule`, `quotient-rule`, `chain-rule` |
| `math51/transcendental` | Transcendental derivatives | `exponential-derivatives`, `transcendental-derivatives`, `logarithmic-derivatives`, `inverse-function-derivative`, `inverse-trig-derivatives`, `implicit-differentiation` |
| `math51/applications` | Applications of the derivative | `related-rates`, `local-linear-approximation`, `extrema-derivative-tests`, `closed-interval-method`, `rolle-theorem`, `mean-value-theorem`, `first-derivative-test`, `second-derivative-test` |
| `math51/shape` | Shape and optimization | `curve-shape`, `curve-sketching`, `lhopital-rule`, `indeterminate-forms`, `single-variable-optimization`, `newton-method-scalar` |
| `math51/integrals` | The definite integral | `antiderivatives`, `riemann-sums`, `definite-integral`, `accumulation-function`, `fundamental-theorem-of-calculus` |
| `math51/integral-formulas` | Applications of the integral | `net-change-theorem`, `substitution-rule`, `area-between-curves`, `volumes-by-slicing`, `volumes-of-revolution` |

## Reused skills

`local-linear-approximation` sits in Applications of the derivative. The tangent-line approximation is already that skill. It still requires `derivative-definition`.

## Reverse wiring

These edges still point at the narrowed skill of the same id, because that id kept the idea the later skill needs.

| existing skill | prerequisite | why |
|---|---|---|
| `local-linear-approximation` | `derivative-definition` | The tangent line is built from the derivative at a point. |
| `newton-root-finding` | `newton-method-scalar` | The scalar tangent iteration comes before the Jacobian step. |
| `fundamental-theorem-along-segment` | `fundamental-theorem-of-calculus` | The segment form uses the evaluation theorem, not the accumulation function. |
| `directional-derivative` | `derivative-definition` | A directional derivative is an ordinary derivative along a line. |
| `jacobian-chain-rule` | `chain-rule` | The single-variable rule is the lighter composition rule. |
| `taylor-exact-mean-value` | `mean-value-theorem` | The exact expansion places the remainder with the mean value theorem, not with Rolle's theorem alone. |
| `first-order-optimality` | `extrema-derivative-tests` | A zero derivative at an interior minimum is the critical-point fact. |
| `ode-model` | `derivative-definition` | An ordinary differential equation is a statement about derivatives. |
| `differentiability-multivariable` | `local-linear-approximation` | Differentiability in several variables is the existence of that linear approximation. |

`single-variable-optimization` does not become a prerequisite of `optimization-problem-formulation`.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `function-families` | Families of functions | none |
| `basic-function-classes` | Basic classes of functions | `function-families` |
| `trigonometric-functions` | Trigonometric functions | `function-families` |
| `inverse-functions` | Inverse functions | `function-families` |
| `exponential-logarithm-functions` | Exponential and logarithmic functions | `inverse-functions` |
| `limits-and-limit-laws` | Limits and the limit laws | `function-families` |
| `one-sided-limits` | One-sided limits | `limits-and-limit-laws` |
| `infinite-limits` | Infinite limits | `one-sided-limits` |
| `squeeze-theorem` | The squeeze theorem | `limits-and-limit-laws` |
| `epsilon-delta-limit` | The precise definition of a limit | `limits-and-limit-laws` |
| `function-continuity` | Continuity | `limits-and-limit-laws` |
| `intermediate-value-theorem` | The intermediate value theorem | `function-continuity` |
| `derivative-definition` | The derivative at a point | `function-continuity` |
| `derivative-function` | The derivative as a function | `derivative-definition` |
| `differentiation-rules` | Power and sum rules | `derivative-definition` |
| `product-rule` | The product rule | `differentiation-rules` |
| `quotient-rule` | The quotient rule | `product-rule` |
| `transcendental-derivatives` | Rates of sine and cosine | `quotient-rule`, `trigonometric-functions` |
| `chain-rule` | The chain rule | `differentiation-rules` |
| `exponential-derivatives` | Derivatives of exponential functions | `chain-rule`, `exponential-logarithm-functions` |
| `logarithmic-derivatives` | Derivatives of logarithms | `exponential-derivatives`, `product-rule` |
| `inverse-function-derivative` | Derivative of an inverse | `inverse-functions`, `differentiation-rules` |
| `inverse-trig-derivatives` | Derivatives of arcsine and arctangent | `inverse-function-derivative`, `transcendental-derivatives` |
| `implicit-differentiation` | Implicit differentiation | `chain-rule`, `product-rule`, `quotient-rule` |

### B2

| id | title | prereqs |
|---|---|---|
| `derivative-as-rate` | Rates of change | `derivative-definition` |
| `related-rates` | Related rates | `implicit-differentiation`, `product-rule`, `quotient-rule` |
| `rolle-theorem` | Rolle's theorem | `derivative-definition`, `function-continuity` |
| `mean-value-theorem` | The mean value theorem | `rolle-theorem` |
| `extrema-derivative-tests` | Critical points | `differentiation-rules`, `mean-value-theorem` |
| `closed-interval-method` | Absolute extrema on a closed interval | `extrema-derivative-tests` |
| `first-derivative-test` | The first derivative test | `extrema-derivative-tests` |
| `curve-shape` | Concavity and inflection | `first-derivative-test` |
| `second-derivative-test` | The second derivative test | `curve-shape` |
| `limits-at-infinity` | Limits at infinity | `limits-and-limit-laws` |
| `lhopital-rule` | L'Hôpital's rule | `transcendental-derivatives`, `limits-at-infinity` |
| `indeterminate-forms` | Other indeterminate forms | `lhopital-rule`, `logarithmic-derivatives` |
| `single-variable-optimization` | Applied optimization in one variable | `first-derivative-test`, `closed-interval-method` |
| `newton-method-scalar` | Newton's method for a scalar equation | `differentiation-rules`, `local-linear-approximation` |
| `antiderivatives` | Antiderivatives | `differentiation-rules` |
| `riemann-sums` | Approximating area | `limits-and-limit-laws` |
| `definite-integral` | The definite integral | `riemann-sums`, `antiderivatives` |
| `accumulation-function` | The accumulation function | `definite-integral`, `derivative-definition` |
| `fundamental-theorem-of-calculus` | The fundamental theorem of calculus | `accumulation-function` |
| `net-change-theorem` | The net change theorem | `fundamental-theorem-of-calculus` |
| `substitution-rule` | Substitution in an integral | `fundamental-theorem-of-calculus`, `chain-rule` |
| `area-between-curves` | Area between curves | `definite-integral`, `fundamental-theorem-of-calculus` |
| `curve-sketching` | Sketching a graph from its derivatives | `curve-shape`, `limits-at-infinity` |
| `volumes-by-slicing` | Volumes by slicing | `definite-integral` |
| `volumes-of-revolution` | Disks and washers | `volumes-by-slicing` |

Recommended videos are added in later content batches. This change leaves the field off.
