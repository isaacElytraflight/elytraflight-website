# Linear algebra and differential equations content batches

Skill graph for the course box `math54`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Linear algebra and differential equations. The selector label is `Linear Algebra and Differential Equations (Berkeley Math 54)`. The box title is the topic only. Scope is the department outline: linear equations, matrix algebra and determinants, vector spaces, eigenvalues, orthogonality and least squares, symmetric matrices and the singular value decomposition, then linear second-order equations, first-order linear systems, and Fourier series. A Fall 2024 lecture list fixes the order inside that outline.
- **After:** 58 skills in the box. 47 are new. 11 are skills already in the tree, placed here because this course teaches them.
- **Schedule check:** the outline is 38 hours, 28 of them on linear algebra and 10 on differential equations and Fourier series. The five-hour systems block is two boxes and twelve skills, one test per lecture step (echelon form, the solution set, independence, one-to-one, onto). The four-hour matrix block is eight skills. Vector spaces and coordinates are eleven skills across six hours. Eigenvalues are five skills across four hours because diagonalization is already one skill. Orthogonality and least squares are nine skills across six hours. Symmetric matrices are four skills across three hours. The second-order block reuses two skills rather than copying them. The system block is four new skills across four hours, and Fourier series is three skills across three hours. That is 58 skills, about one and a half per assigned hour.

## Topic boxes

| box | title | skills |
|---|---|---|
| `math54/linear-systems` | Linear systems | `linear-systems`, `row-echelon-form`, `reduced-row-echelon-form`, `vectors-and-linear-combinations`, `span-of-vectors`, `matrix-vector-product`, `parametric-solution-sets` |
| `math54/linear-maps` | Linear maps | `linear-independence`, `linear-transformations`, `standard-matrix`, `one-to-one-linear-maps`, `onto-linear-maps` |
| `math54/matrices` | Matrix algebra and determinants | `matrix-algebra`, `matrix-inverse`, `invertible-matrix-theorem`, `determinant-cofactors`, `determinant-row-reduction`, `determinant-product-rule`, `determinant-volume`, `cramers-rule` |
| `math54/vector-spaces` | Vector spaces | `vector-space-axioms`, `subspaces`, `null-space`, `column-space`, `basis-of-a-subspace`, `dimension` |
| `math54/coordinates` | Bases, rank, and coordinates | `rank-and-nullity`, `rank-nullity-theorem`, `coordinate-vectors`, `change-of-basis`, `matrix-relative-to-bases` |
| `math54/eigenvalues` | Eigenvalues | `eigenvalues-diagonalization`, `diagonalization-criterion`, `complex-eigenvalues`, `similar-matrices`, `similar-matrix-spectrum` |
| `math54/orthogonality` | Orthogonality | `dot-product`, `inner-products`, `orthogonal-sets`, `orthogonal-expansion`, `orthogonal-projection` |
| `math54/least-squares` | Least squares | `gram-schmidt-process`, `qr-factorization`, `linear-least-squares`, `least-squares-data-fitting` |
| `math54/symmetric` | Symmetric matrices | `spectral-decomposition`, `quadratic-forms`, `positive-definite-matrices`, `singular-value-decomposition` |
| `math54/odes` | Linear differential equations | `second-order-homogeneous`, `undetermined-coefficients`, `higher-order-to-system`, `linear-system-real-modes`, `linear-system-complex-modes`, `linear-phase-portrait` |
| `math54/fourier` | Fourier series | `fourier-coefficients`, `fourier-extensions`, `fourier-series-operations` |

## Reused skills

`eigenvalues-diagonalization` is the characteristic polynomial and diagonalization. `spectral-decomposition`, `positive-definite-matrices`, and `singular-value-decomposition` are the symmetric-matrix block. `inner-products` and `dot-product` are the Euclidean inner product. `gram-schmidt-process` is the new Euclidean process; `qr-factorization` stays the factorization and now also depends on that process. `linear-least-squares` and `least-squares-data-fitting` are the least-squares block. `second-order-homogeneous` and `undetermined-coefficients` are the second-order block.

The current Calculus II box already holds the second-order skills, including variation of parameters, damping, resonance, and series solutions. This outline assigns the homogeneous equation and undetermined coefficients, so those two skills are the ones added to this box. Variation of parameters, damping, resonance, and series solutions stay only in Calculus II. A Fall 2024 lecture list also spends a day on variation of parameters; that skill already exists, and it is not copied.

`lin-algebra-review` stays out of this box. It is a short reminder of the product, the null space, the determinant, and the rank. Those four ideas are separate skills here, and the reminder now depends on them.

## Outside prerequisites

Calculus I and Calculus II skills stay outside this box, including the integral and the trigonometric integrals that Fourier coefficients use, and the complex exponential that a complex eigenvalue uses. Optimization skills that already own a factorization or a decomposition stay outside except for the ones this outline assigns, which are listed above.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `lin-algebra-review` | `matrix-vector-product` | The review names the product, the null space, the determinant, and the rank. Those are now four separate skills. |
| `lin-algebra-review` | `null-space` | The review names the product, the null space, the determinant, and the rank. Those are now four separate skills. |
| `lin-algebra-review` | `determinant-row-reduction` | The review names the product, the null space, the determinant, and the rank. Those are now four separate skills. |
| `lin-algebra-review` | `rank-and-nullity` | The review names the product, the null space, the determinant, and the rank. Those are now four separate skills. |
| `eigenvalues-diagonalization` | `determinant-cofactors` | The characteristic polynomial is a determinant. |
| `gram-schmidt-orthogonalization` | `gram-schmidt-process` | The Euclidean process is the special case. The later skill adds a general inner product. |
| `qr-factorization` | `gram-schmidt-process` | The factorization orthogonalizes columns with the Euclidean process. |
| `linear-least-squares` | `orthogonal-projection` | The residual of a least-squares solution is the orthogonal projection error. |
| `fundamental-subspaces` | `null-space` | The four-subspace split starts from the null space and the column space. |
| `fundamental-subspaces` | `column-space` | The four-subspace split starts from the null space and the column space. |
| `positive-definite-matrices` | `quadratic-forms` | The eigenvalue test classifies a quadratic form, so the form comes first. |
| `state-space-model` | `higher-order-to-system` | Putting an equation into state form starts from the companion system. |
| `ss-solution` | `linear-system-real-modes` | The matrix exponential packages the eigenmode expansion. |
| `eig-modes` | `linear-system-real-modes` | A mode is the eigenmode solution, before the Jordan factor. |
| `ode-model` | `newton-second-law` | A mechanical element law is Newton's second law. |
| `lti-mech` | `simple-harmonic-motion` | The mass-spring model is simple harmonic motion. |
| `equilibria` | `linear-phase-portrait` | A nonlinear portrait is read against the linear classification of the origin. |
| `electrostatics` | `electric-field` | The one-dimensional device field and potential use the general field and potential. |
| `electrostatics` | `electric-potential` | The one-dimensional device field and potential use the general field and potential. |
| `drude` | `ohms-law` | The microscopic current law extends Ohm's law. |
| `rc-lpf` | `rc-transient` | The cutoff of a series resistor and capacitor uses the charging time scale. |
| `rlc` | `lc-oscillations` | Series resonance adds resistance to the inductor-capacitor oscillation. |

`variation-of-parameters`, `damped-oscillations`, `forced-resonance`, and `series-solutions-odes` do not move into this box.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `linear-systems` | Systems of linear equations | none |
| `row-echelon-form` | Row echelon form | `linear-systems` |
| `reduced-row-echelon-form` | Reduced row echelon form | `row-echelon-form` |
| `vectors-and-linear-combinations` | Vectors and linear combinations | `linear-systems` |
| `span-of-vectors` | Span | `vectors-and-linear-combinations` |
| `matrix-vector-product` | The matrix-vector product | `span-of-vectors`, `row-echelon-form` |
| `parametric-solution-sets` | Parametric solution sets | `reduced-row-echelon-form`, `matrix-vector-product` |
| `linear-independence` | Linear independence | `span-of-vectors`, `reduced-row-echelon-form` |
| `linear-transformations` | Linear maps | `matrix-vector-product` |
| `standard-matrix` | The standard matrix of a map | `linear-transformations` |
| `one-to-one-linear-maps` | One-to-one linear maps | `standard-matrix`, `linear-independence` |
| `onto-linear-maps` | Onto linear maps | `one-to-one-linear-maps` |
| `matrix-algebra` | Matrix addition and multiplication | `matrix-vector-product` |
| `matrix-inverse` | The inverse of a square matrix | `matrix-algebra`, `reduced-row-echelon-form` |
| `invertible-matrix-theorem` | Equivalent conditions for invertibility | `matrix-inverse`, `onto-linear-maps` |
| `determinant-cofactors` | Determinants by cofactors | `matrix-algebra` |
| `determinant-row-reduction` | Determinants by row operations | `determinant-cofactors`, `row-echelon-form` |
| `determinant-product-rule` | The determinant of a product | `determinant-row-reduction`, `matrix-inverse` |
| `determinant-volume` | Determinants and volume | `determinant-cofactors`, `vectors-and-linear-combinations` |
| `cramers-rule` | Cramer's rule | `determinant-product-rule`, `matrix-inverse` |

### B2

| id | title | prereqs |
|---|---|---|
| `vector-space-axioms` | Vector spaces | `vectors-and-linear-combinations` |
| `subspaces` | Subspaces | `vector-space-axioms` |
| `null-space` | The null space | `subspaces`, `parametric-solution-sets` |
| `column-space` | The column space | `subspaces`, `matrix-vector-product`, `onto-linear-maps` |
| `basis-of-a-subspace` | Bases | `linear-independence`, `subspaces`, `column-space` |
| `dimension` | Dimension | `basis-of-a-subspace` |
| `rank-and-nullity` | Rank and nullity | `dimension`, `null-space`, `column-space` |
| `rank-nullity-theorem` | The rank-nullity theorem | `rank-and-nullity` |
| `coordinate-vectors` | Coordinates relative to a basis | `basis-of-a-subspace` |
| `change-of-basis` | Change of basis | `coordinate-vectors`, `matrix-inverse` |
| `matrix-relative-to-bases` | The matrix of a map in chosen bases | `change-of-basis`, `standard-matrix` |
| `diagonalization-criterion` | When a matrix is not diagonalizable | `dimension`, `eigenvalues-diagonalization` |
| `complex-eigenvalues` | Complex eigenvalues | `cx-exp`, `eigenvalues-diagonalization` |
| `similar-matrices` | Similar matrices | `matrix-relative-to-bases` |
| `similar-matrix-spectrum` | Eigenvalues of similar matrices | `similar-matrices`, `determinant-product-rule`, `eigenvalues-diagonalization` |

### B3

| id | title | prereqs |
|---|---|---|
| `orthogonal-sets` | Orthogonal and orthonormal sets | `dot-product`, `inner-products` |
| `orthogonal-expansion` | Expansion in an orthogonal basis | `orthogonal-sets`, `coordinate-vectors` |
| `orthogonal-projection` | Orthogonal projection onto a subspace | `orthogonal-expansion`, `column-space` |
| `gram-schmidt-process` | Building an orthogonal basis | `orthogonal-projection` |
| `quadratic-forms` | Quadratic forms | `spectral-decomposition` |
| `higher-order-to-system` | From a higher-order equation to a first-order system | `second-order-homogeneous`, `vectors-and-linear-combinations` |
| `linear-system-real-modes` | Homogeneous systems with real eigenvalues | `higher-order-to-system`, `eigenvalues-diagonalization` |
| `linear-system-complex-modes` | Homogeneous systems with complex eigenvalues | `linear-system-real-modes`, `complex-eigenvalues` |
| `linear-phase-portrait` | Classifying the origin of a linear system | `linear-system-complex-modes` |
| `fourier-coefficients` | Fourier coefficients | `definite-integral`, `trigonometric-integrals` |
| `fourier-extensions` | Even and odd extensions | `fourier-coefficients` |
| `fourier-series-operations` | Term-by-term operations on a Fourier series | `fourier-extensions`, `power-series-operations` |

Recommended videos are added in later content batches. This change leaves the field off.
