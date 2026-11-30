# Multivariable calculus content batches

Skill graph for the course box `math53`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Multivariable calculus. The selector label is `Multivariable Calculus (Berkeley Math 53)`. The box title is the topic only. Scope is the department outline: parametric and polar curves with conics skipped, vectors, vector functions, partial derivatives, multiple integrals, the theorems of Green, Gauss, and Stokes, and one hour of prototype partial differential equations.
- **Before this split:** 29 skills in the box (23 coming soon, plus six derivative skills this course already teaches).
- **After:** 59 skills. Original ids whose topics the outline still assigns stay, each narrowed to one testable idea. The six derivative skills are not split, because they already have banks.
- **Schedule check:** the outline is 38 hours. Parametric and polar curves are four hours and seven skills. The vector-function chapter is one hour, so that box is three skills rather than five. Partial derivatives are the seven coming-soon skills plus the six existing derivative skills. Multiple integrals, line integrals, and the two big theorems stay one skill per result, including curl separate from divergence. Conics are skipped, matching the outline. The last skill is the one-hour set of prototype equations. That is 59.

## Topic boxes

| box | title | skills |
|---|---|---|
| `math53/parametric` | Parametric and polar curves | `parametric-curves`, `parametric-derivatives`, `parametric-arc-length`, `polar-coordinates`, `polar-slope`, `polar-area`, `polar-arc-length` |
| `math53/vectors` | Vectors and geometry | `vectors-in-space`, `unit-vectors`, `dot-product`, `cross-product`, `scalar-triple-product`, `lines-and-planes`, `planes-in-space`, `distance-to-planes` |
| `math53/curves` | Curves in space | `vector-valued-functions`, `space-curve-length`, `curvature-and-motion` |
| `math53/functions` | Functions of several variables | `graphs-and-level-curves`, `level-curves-and-surfaces`, `multivariable-limits-continuity`, `continuity-several-variables`, `multivariable-extrema`, `second-derivative-test-two-variables`, `lagrange-multipliers` |
| `math53/derivatives` | Multivariable derivatives | `directional-derivative`, `gradient-partial-derivatives`, `differentiability-multivariable`, `hessian-matrix`, `jacobian-chain-rule`, `taylor-approximation-multivariable` |
| `math53/multiple-integrals` | Multiple integrals | `double-integrals`, `double-integrals-general`, `double-integrals-polar`, `graph-surface-area`, `triple-integrals`, `change-of-variables` |
| `math53/coordinates` | Coordinates and mass | `space-coordinate-systems`, `quadric-surfaces`, `cylindrical-spherical`, `spherical-coordinates`, `solid-centroids`, `moments-of-inertia` |
| `math53/line-integrals` | Line integrals | `vector-fields`, `flow-lines`, `line-integrals`, `vector-line-integrals`, `conservative-vector-fields`, `potential-functions`, `greens-theorem`, `greens-flux` |
| `math53/surfaces` | Surface integrals and equations | `curl-and-divergence`, `divergence-of-vector-field`, `parametric-surfaces`, `surface-integrals`, `flux-integrals`, `stokes-theorem`, `divergence-theorem`, `prototype-partial-equations` |

## Reused skills

`directional-derivative`, `gradient-partial-derivatives`, `differentiability-multivariable`, `hessian-matrix`, `jacobian-chain-rule`, and `taylor-approximation-multivariable` sit in Multivariable derivatives. Their banks are unchanged. The directional derivative still comes before the gradient. `cx-exp` is not in this box.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `gradient-partial-derivatives` | `multivariable-limits-continuity` | Partials are limits. The id now means limits in several variables. Continuity is a separate skill and is not required to write a partial. |
| `lagrange-multiplier-equality` | `lagrange-multipliers` | The multiplier equation comes before the constraint-qualification failure. |
| `inner-products` | `dot-product` | An inner product generalizes the dot product. |
| `rn-important-subsets` | `dot-product` | A hyperplane is a level set of a dot product. |
| `level-sets-contours` | `level-curves-and-surfaces` | Sublevel sets sit on level curves. The graph skill no longer owns level sets, so the edge moved. |
| `second-order-optimality` | `second-derivative-test-two-variables` | The Hessian test is the two-variable case. Critical points alone are not the second-order fact. |

`conservative-vector-fields` does not require `fundamental-theorem-along-segment`. `vector-norms-lp` has no direct edge from `vectors-in-space`. `taylor-series` does not require `taylor-approximation-multivariable`.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `parametric-curves` | Parametric curves | `derivative-definition`, `function-families` |
| `parametric-derivatives` | Slope and speed of a parametric curve | `parametric-curves`, `chain-rule`, `transcendental-derivatives` |
| `parametric-arc-length` | Length of a parametric curve | `parametric-derivatives`, `definite-integral` |
| `polar-coordinates` | Polar coordinates | `parametric-curves`, `trigonometric-functions` |
| `polar-slope` | Slope of a polar curve | `polar-coordinates`, `parametric-derivatives` |
| `polar-area` | Area inside a polar curve | `polar-coordinates`, `definite-integral` |
| `polar-arc-length` | Length of a polar curve | `polar-area`, `parametric-arc-length` |
| `vectors-in-space` | Vectors in space | `function-families` |
| `unit-vectors` | Unit vectors | `vectors-in-space` |
| `dot-product` | The dot product | `vectors-in-space` |
| `cross-product` | The cross product | `dot-product` |
| `scalar-triple-product` | The scalar triple product | `cross-product` |
| `lines-and-planes` | Lines in space | `dot-product`, `cross-product` |
| `planes-in-space` | Planes in space | `lines-and-planes`, `cross-product` |
| `distance-to-planes` | Distance from a point to a plane | `planes-in-space` |
| `quadric-surfaces` | Quadric surfaces | `planes-in-space` |
| `vector-valued-functions` | Vector-valued functions | `parametric-derivatives`, `vectors-in-space`, `derivative-definition` |
| `space-curve-length` | Length of a space curve | `vector-valued-functions`, `arc-length-graphs`, `parametric-arc-length` |
| `curvature-and-motion` | Curvature | `space-curve-length` |
| `graphs-and-level-curves` | Graphs and traces | `function-families`, `vectors-in-space` |
| `level-curves-and-surfaces` | Level curves and level surfaces | `graphs-and-level-curves` |
| `multivariable-limits-continuity` | Limits in several variables | `level-curves-and-surfaces`, `function-continuity`, `limits-and-limit-laws` |
| `continuity-several-variables` | Continuity in several variables | `multivariable-limits-continuity`, `function-continuity` |
| `multivariable-extrema` | Critical points in several variables | `hessian-matrix`, `extrema-derivative-tests` |
| `second-derivative-test-two-variables` | Classifying a critical point with the Hessian | `multivariable-extrema`, `curve-shape` |
| `lagrange-multipliers` | Lagrange multipliers | `multivariable-extrema`, `gradient-partial-derivatives` |

### B2

| id | title | prereqs |
|---|---|---|
| `space-coordinate-systems` | Cylindrical and spherical points | `vectors-in-space`, `polar-coordinates` |
| `double-integrals` | Double integrals on rectangles | `definite-integral`, `multivariable-limits-continuity` |
| `double-integrals-general` | Double integrals on general regions | `double-integrals` |
| `double-integrals-polar` | Double integrals in polar coordinates | `double-integrals-general`, `polar-area` |
| `triple-integrals` | Triple integrals | `double-integrals` |
| `cylindrical-spherical` | Cylindrical volume elements | `triple-integrals`, `space-coordinate-systems` |
| `spherical-coordinates` | Spherical volume elements | `cylindrical-spherical` |
| `change-of-variables` | Change of variables in a multiple integral | `double-integrals`, `substitution-rule`, `jacobian-chain-rule` |
| `graph-surface-area` | Area of a graph surface | `double-integrals-general` |
| `solid-centroids` | Mass center of a volume | `triple-integrals` |
| `moments-of-inertia` | Moments of inertia | `solid-centroids` |

### B3

| id | title | prereqs |
|---|---|---|
| `vector-fields` | Vector fields | `vector-valued-functions`, `gradient-partial-derivatives` |
| `flow-lines` | Flow lines | `vector-fields`, `separable-differential-equations` |
| `line-integrals` | Scalar line integrals | `vector-fields`, `definite-integral` |
| `vector-line-integrals` | Work along a path | `line-integrals` |
| `conservative-vector-fields` | Path independence | `vector-line-integrals`, `fundamental-theorem-of-calculus`, `gradient-partial-derivatives` |
| `potential-functions` | Finding a potential | `conservative-vector-fields` |
| `greens-theorem` | Green's theorem | `vector-line-integrals`, `double-integrals` |
| `greens-flux` | Outward flux across a closed loop | `greens-theorem` |
| `curl-and-divergence` | Curl | `vector-fields`, `gradient-partial-derivatives` |
| `divergence-of-vector-field` | Divergence | `vector-fields`, `gradient-partial-derivatives` |
| `parametric-surfaces` | Parametric surfaces | `vector-valued-functions`, `cross-product` |
| `surface-integrals` | Scalar surface integrals | `parametric-surfaces`, `double-integrals` |
| `flux-integrals` | Flux through a surface | `surface-integrals`, `vector-fields` |
| `stokes-theorem` | Stokes' theorem | `flux-integrals`, `vector-line-integrals`, `curl-and-divergence` |
| `divergence-theorem` | The divergence theorem | `flux-integrals`, `triple-integrals`, `divergence-of-vector-field` |
| `prototype-partial-equations` | Prototype partial differential equations | `divergence-theorem` |

Recommended videos are added in later content batches. This change leaves the field off.
