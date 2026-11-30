# Multivariable calculus content batches

Skill graph for the course box `math53`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). The 23 new skills stay coming soon: no banks and no explainers in this change. A skill is eligible for a content batch only when every prerequisite is already playable or sits in an earlier batch, or earlier in the same batch's listed order.

## Course summary

- **Course:** Multivariable calculus. The selector label is `Multivariable Calculus (Berkeley Math 53)`. The box title is the topic only.
- **Box:** `math53` ("Multivariable calculus", top-level). Five topic sub-boxes. No sub-box is named for a week, a lecture, a chapter, or a text.
- **Scope:** the coverage lists recorded as `calculus-scope` in `docs/sources.md`, used only to decide which skills exist. Wording in names and summaries is original.
- **Totals:** 23 new skills, all coming soon. Six existing derivative skills are placed in the box because this course teaches them. Three batches, B1–B3.

## Topic boxes

| box | title | skills |
|---|---|---|
| `math53/vectors` | Vectors and geometry | `vectors-in-space`, `dot-product`, `cross-product`, `lines-and-planes` |
| `math53/curves` | Curves in space | `vector-valued-functions`, `curvature-and-motion` |
| `math53/functions` | Functions of several variables | `graphs-and-level-curves`, `multivariable-limits-continuity`, `directional-derivative`, `gradient-partial-derivatives`, `differentiability-multivariable`, `hessian-matrix`, `jacobian-chain-rule`, `taylor-approximation-multivariable`, `multivariable-extrema`, `lagrange-multipliers` |
| `math53/multiple-integrals` | Multiple integrals | `double-integrals`, `double-integrals-polar`, `triple-integrals`, `cylindrical-spherical`, `change-of-variables` |
| `math53/vector-calculus` | Vector calculus | `vector-fields`, `line-integrals`, `conservative-vector-fields`, `curl-and-divergence`, `greens-theorem`, `surface-integrals`, `stokes-theorem`, `divergence-theorem` |

## Reused skills

These already exist. They are placed here because this course teaches them. The existing prerequisite order is unchanged: the directional derivative still comes before the gradient, because that is the order the playable banks assume.

| id | where it sits here |
|---|---|
| `directional-derivative` | Functions of several variables |
| `gradient-partial-derivatives` | Functions of several variables |
| `differentiability-multivariable` | Functions of several variables |
| `hessian-matrix` | Functions of several variables |
| `jacobian-chain-rule` | Functions of several variables |
| `taylor-approximation-multivariable` | Functions of several variables |

## Outside the box

Not placed here, because the existing skill is a heavier method this course does not teach, or because another course already teaches it:

- `parametric-curves` and `polar-coordinates` stay in Calculus II. `vector-valued-functions`, `double-integrals-polar`, and `cylindrical-spherical` list them as prerequisites.
- `local-linear-approximation` stays in Calculus I. `taylor-approximation-multivariable` already requires it.
- `matrix-calculus-gradients` differentiates \(x^T A x\). This course does not.
- `taylor-exact-mean-value` is the exact remainder used in optimization. This course stops at the Taylor polynomial.
- `fundamental-theorem-along-segment` writes increments along a straight segment. `conservative-vector-fields` is the path-independent theorem for a gradient field. The segment skill is not a prerequisite of the path theorem, so this course is not pulled through the Hessian.
- `level-sets-contours` is sublevel sets. `graphs-and-level-curves` is the graph, the traces, and the level sets. The optimization skill gains the calculus skill as a prerequisite.
- `lagrange-multiplier-equality` includes the failure of the multiplier rule when constraint gradients are dependent. `lagrange-multipliers` only sets the gradients parallel and solves. The heavier skill gains the lighter one.
- `rn-important-subsets`, `vector-norms-lp`, and `inner-products` stay out. `dot-product` is the geometric product. It is now a prerequisite of `inner-products` and of `rn-important-subsets`. `vector-norms-lp` already requires `rn-important-subsets`, so the Euclidean length sits in its closure without a second edge.
- `newton-root-finding` and `calculus-of-variations` stay out.
- Second-order linear differential equations are not this course.

`directional-derivative` still requires `rn-important-subsets`, which now requires `dot-product`. That optimization skill stays a starred outside prerequisite. It is not copied into this box.

## Cross-course overlap

- **Reused, not copied:** the six derivative skills in the table above.
- **Distinct, with the lighter skill as a prerequisite of the heavier one:** `lagrange-multipliers` versus `lagrange-multiplier-equality`; `graphs-and-level-curves` versus `level-sets-contours`; `dot-product` versus `inner-products`; `chain-rule` versus `jacobian-chain-rule`; `multivariable-extrema` versus `second-order-optimality`.
- **Distinct, no edge that would force this course through an optimization proof:** `conservative-vector-fields` versus `fundamental-theorem-along-segment`. Both rest on `fundamental-theorem-of-calculus`. Neither is a prerequisite of the other.
- **Change of variables** uses the Jacobian determinant as a scale factor. `jacobian-chain-rule` multiplies Jacobian matrices to differentiate a composition. `change-of-variables` lists that skill so the matrix is already defined. `substitution-rule` is the one-variable case and is also a prerequisite.
- The dedupe gate's only hit in these three courses is `fundamental-theorem-of-calculus` versus `fundamental-theorem-along-segment`, recorded in `docs/dedupe-decisions.json`. The pairs above were checked and did not meet the overlap threshold.

## Reverse wiring

| existing skill | added prerequisite | why |
|---|---|---|
| `gradient-partial-derivatives` | `multivariable-limits-continuity` | Partials are limits of a function of several variables. |
| `lagrange-multiplier-equality` | `lagrange-multipliers` | The multiplier equation comes before the constraint-qualification failure. |
| `inner-products` | `dot-product` | An inner product generalizes the dot product. |
| `rn-important-subsets` | `dot-product` | A hyperplane is a level set of a dot product. |
| `level-sets-contours` | `graphs-and-level-curves` | Sublevel sets sit on top of level curves. |
| `second-order-optimality` | `multivariable-extrema` | The second-derivative test is the two-variable case of the Hessian test. |

Edges added from Calculus I skills are listed in `docs/math51-content-batches.md`. `directional-derivative` also gains `derivative-definition` there.

## Skills

### B1: Vectors, curves, and graphs (8 skills)

| id | title | scope | prereqs |
|---|---|---|---|
| `vectors-in-space` | Vectors in space | Addition, scaling, magnitude, unit vectors | `function-families` |
| `dot-product` | The dot product | Angle and projection | `vectors-in-space` |
| `cross-product` | The cross product | Normal, area, and the scalar triple product | `dot-product` |
| `lines-and-planes` | Lines and planes | Parametric lines, point-normal planes, distances | `dot-product`, `cross-product` |
| `vector-valued-functions` | Vector-valued functions | Derivative, integral, and tangent line of a space curve | `parametric-curves`, `vectors-in-space`, `derivative-definition`, `definite-integral` |
| `curvature-and-motion` | Curvature and motion in space | Curvature, unit tangent, tangential and normal acceleration | `vector-valued-functions`, `arc-length-graphs` |
| `graphs-and-level-curves` | Graphs and level curves | Graphs, traces, level curves, and level surfaces | `function-families`, `vectors-in-space` |
| `multivariable-limits-continuity` | Limits and continuity in several variables | Path limits and continuity | `graphs-and-level-curves`, `function-continuity`, `limits-and-limit-laws` |

The six reused derivative skills sit in this chapter of the box. Their new prerequisites are the reverse-wiring rows above and the Calculus I rows. They are already playable, so they are not repeated in a content batch.

### B2: Extrema and multiple integrals (7 skills)

| id | title | scope | prereqs |
|---|---|---|---|
| `multivariable-extrema` | Extrema in several variables | Critical points and the second-derivative test in two variables | `hessian-matrix`, `extrema-derivative-tests` |
| `lagrange-multipliers` | Lagrange multipliers | Parallel gradients on one equality constraint | `multivariable-extrema`, `gradient-partial-derivatives` |
| `double-integrals` | Double integrals | Iterated integrals and a change of order | `definite-integral`, `multivariable-limits-continuity` |
| `double-integrals-polar` | Double integrals in polar coordinates | The polar area element | `double-integrals`, `polar-coordinates` |
| `triple-integrals` | Triple integrals | Iteration over a box or a simple solid | `double-integrals` |
| `cylindrical-spherical` | Cylindrical and spherical coordinates | Volume scaling in each coordinate system | `triple-integrals`, `polar-coordinates`, `vectors-in-space` |
| `change-of-variables` | Change of variables in multiple integrals | The absolute value of the Jacobian determinant | `double-integrals`, `substitution-rule`, `jacobian-chain-rule` |

### B3: Vector calculus (8 skills)

| id | title | scope | prereqs |
|---|---|---|---|
| `vector-fields` | Vector fields | Drawing a field and evaluating it | `vector-valued-functions`, `gradient-partial-derivatives` |
| `line-integrals` | Line integrals | Scalar and vector integrals along a curve | `vector-fields`, `definite-integral` |
| `conservative-vector-fields` | Conservative fields and path independence | Gradient fields and evaluation from the endpoints | `line-integrals`, `fundamental-theorem-of-calculus`, `gradient-partial-derivatives` |
| `curl-and-divergence` | Curl and divergence | Local rotation and local expansion | `vector-fields`, `gradient-partial-derivatives` |
| `greens-theorem` | Green's theorem | Circulation or flux of a closed plane curve as a double integral | `line-integrals`, `double-integrals` |
| `surface-integrals` | Surface integrals | Scalar and flux integrals on a parametrized surface | `curl-and-divergence`, `double-integrals`, `cross-product` |
| `stokes-theorem` | Stokes' theorem | Boundary circulation as a surface integral of the curl | `surface-integrals`, `line-integrals` |
| `divergence-theorem` | The divergence theorem | Closed-surface flux as a triple integral of the divergence | `surface-integrals`, `triple-integrals` |

Each later content batch needs at least 25% deep questions. For the usual 12-question bank that is 3. Recommended videos are added in those batches. This change leaves the field off.
