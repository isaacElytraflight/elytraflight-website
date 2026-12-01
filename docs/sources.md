# Source registry

Licenses were checked on 2026-11-06. A source that is not openly licensed is treated as fully copyrighted: it is read for scope and facts, and none of its wording, problems, parameter sets, or figures is stored in this repo.

Learner-facing text does not name a reader, a textbook, a course, or a university. `sources` on a skill record is authoring metadata only. The public build omits it, and the skill panel does not render a further-reading list. Citations stay in this file.

## Sources

| id | work | license | use |
|---|---|---|---|
| `fbs-v315` | Karl Johan Åström and Richard M. Murray, *Feedback Systems*, electronic edition v3.1.5 (2020-07-24), http://fbsbook.org. Princeton University Press hardback is a separate edition. | Personal-use manuscript. The front matter says it may not be reproduced without the publisher's consent. Not an open license. | Reference only. Chapter files were fetched locally for the shingle gate and were not committed. |
| `lst-2020` | Richard M. Murray, *Notes on Linear Systems Theory*, draft of 30 October 2020, supplement to the same course. | Creative Commons Attribution-ShareAlike 4.0. The notes' title page states the license. | Second canonical source for `laplace` and `lin-algebra-review`. |
| `hefferon-linalg` | Jim Hefferon, *Linear Algebra*, 4th edition. License page: https://hefferon.net/source.html | GNU Free Documentation License, or Creative Commons Attribution-ShareAlike 3.0 United States, at the reader's choice. | Second canonical source for `lin-algebra-review`. The historical `book.pdf` URL returned 404 on the day of this check, so that file is not in the shingle set. |
| `wb-control` | Wikibooks, *Control Systems* (Feedback Loops, System Modeling, Poles and Zeros, Transfer Functions). | Creative Commons Attribution-ShareAlike. | Second canonical source for `fb-concepts`, `ode-model`, and `min-phase`. |
| `me132-f26` | ME 132 Fall 2026 syllabus and notes. | Not on file. | Scope only. Not a wording source. |

## Section map for B1

The skill graph used to cite 2008 section numbers. The gate used the 2020 chapter files, which renumber some of those topics.

| skill | 2008 pointer that was on the skill | text actually compared |
|---|---|---|
| `fb-concepts` | §§1.1–1.4 | `fbs-intro` §§1.1–1.4, plus the Wikibooks feedback-loop page |
| `ode-model` | §2.1 | `fbs-modeling` chapter 3 (modeling with differential equations), plus the Wikibooks system-modeling page |
| `laplace` | §8.5 | `fbs-xfer` §9.3 (Laplace transforms), plus `lst-sig` |
| `lin-algebra-review` | appendix | `lst-lin` (the 2020 back matter is an index, not a linear-algebra appendix), with Hefferon recorded as the open textbook |
| `min-phase` | §9.4 | `fbs-loop` chapter 10 (minimum phase, all-pass, delay, inverse response). In the 2020 edition, §9.4 is block-diagram algebra, a later batch. |

## optimization

Added for the nonlinear optimization skills. Course notes fix the scope. Wording, problems, parameter sets, and figures in the banks are original.

| id | work | license | use |
|---|---|---|---|
| `boyd-cvx` | Stephen Boyd and Lieven Vandenberghe, *Convex Optimization*, Cambridge University Press, 2004. The authors' PDF is posted for personal download. | Not an open license. | Reference for sets, norms, convexity, and optimality. Not a wording source. |
| `nw-numopt` | Jorge Nocedal and Stephen J. Wright, *Numerical Optimization*, second edition, Springer, 2006. | Not an open license. | Reference for optimality, least squares, and the algorithms in later batches. Not a wording source. |
| `hefferon-linalg` | Already registered above. | GFDL or CC BY-SA 3.0 US. | Open linear-algebra source for eigenvalues, rank, and inner products. |
| `wikibooks-linalg` | Wikibooks, *Linear Algebra* (vector spaces, inner products, eigenvalues). | Creative Commons Attribution-ShareAlike. | Open second source for the NB1 linear-algebra skills. |
| `nlo-notes` | Nonlinear optimization course notes and syllabus. | Not on file as an open license. | Scope only. Not a wording source. |
| `eecs127-scope` | Public topic list for an optimization-models course, used to decide which skills exist. | Not an open license. | Scope only. Not a wording source. The topic names in the batch plan are not quotations. |

NB1 uses `hefferon-linalg` and `wikibooks-linalg` for the linear-algebra facts, and `boyd-cvx` (appendix on matrices, norms, and singular values; chapter on convex sets) for the set and norm language. No section of those sources is quoted in the banks or explainers.

NB2 uses the same three references for the next preliminaries layer. `boyd-cvx` supplies the scope for induced norms, the Frobenius and Schatten norms, open and closed sets, compactness in \(\mathbb{R}^n\), sublevel and contour sets, and convex sets. `hefferon-linalg` and `wikibooks-linalg` supply the open linear-algebra reading for singular values and entrywise lengths. No section is quoted, and no exercise or parameter set is reused.

NB3 uses the same references for derivatives. `boyd-cvx` supplies the scope for the gradient, the Hessian, the chain rule, and the Taylor model. `nw-numopt` supplies the scope for the mean-value form and the remainder bound. No section is quoted, and no exercise or parameter set is reused.

NB4 uses the same references for convex functions and for computing derivatives. `boyd-cvx` supplies the scope for the chord definition and the first- and second-order characterizations. `nw-numopt` supplies the scope for finite-difference truncation and round-off, and for automatic differentiation: computational graphs, forward mode, reverse mode, and Hessian-vector products. The small-network skill is reverse mode applied to a two-layer loss. No section is quoted, and no exercise, weight set, or parameter set is reused.

NB5 uses the same references for problem formulation and unconstrained optimality. `boyd-cvx` supplies the scope for the decision variable, the objective, the feasible set, the optimal value, local and global minimizers, and the classes LP, QP, and convex programs. `nw-numopt` supplies the scope for existence on compact or coercive problems, the first- and second-order necessary and sufficient conditions, classification of stationary points, the convex case in which stationarity is global, and minimization of a quadratic. No section is quoted, and no exercise or parameter set is reused.

NB6 uses the same references for linear programming. `boyd-cvx` supplies the scope for polyhedra, extreme points, and the geometry of a linear objective on a convex set. `nw-numopt` supplies the scope for standard form, basic feasible solutions, reduced costs, the ratio test, one simplex iteration, and the auxiliary problem that finds a first basis. No section is quoted, and no exercise or parameter set is reused.

NB7 uses the same references for multipliers, duality, and least squares. `boyd-cvx` supplies the scope for the Lagrangian, the dual function as a lower bound, weak duality, the KKT system, the dual of a standard-form linear program, projection onto an affine set and a half-space, and a maximum-margin linear separator written as a convex quadratic program. `nw-numopt` supplies the scope for equality-constrained stationarity and the failure of the multiplier rule without regularity, the normal equations, linear and nonlinear least squares, and an algebraic circle fit. No section is quoted, and no exercise or parameter set is reused.

NB8 uses the same references for gradient methods. `boyd-cvx` supplies the scope for a Lipschitz gradient, the quadratic upper bound, sufficient decrease of a gradient step, and the sublinear guarantee obtained by summing those decreases. `nw-numopt` supplies the scope for descent directions, the general descent iteration, rates of convergence, exact line search on a quadratic, backtracking, the zig-zag of steepest descent, and the condition-number factor on a quadratic. No section is quoted, and no exercise or parameter set is reused.

NB9 uses the same references for Gauss-Newton, damping, block updates, and Newton on a nonlinear equation. `nw-numopt` supplies the scope for a Gauss-Newton step, a damped step, and a Newton iteration for a root. `nlo-notes` supplies the scope for cycling through data blocks and for reading one linear least-squares update as the measurement step of a Kalman filter. `boyd-cvx` supplies the scope for the least-squares objective those steps minimize. No section is quoted, and no exercise or parameter set is reused. The linear filter recursion stays in the Kalman core and is not rewritten here.

NB10 uses the same references for Newton on an objective and for quasi-Newton updates. `nw-numopt` supplies the scope for the Newton step from a quadratic model, local quadratic convergence under a Lipschitz Hessian, diagonal shifts and line searches that restore descent, the Wolfe conditions and the curvature consequence \(y^T s > 0\), the secant equation, and the BFGS inverse update. `boyd-cvx` supplies the scope for the gradient and Hessian of a smooth objective and for positive definite quadratic models. `nlo-notes` supplies the scope for affine invariance and for the attraction of an unmodified Newton step to a maximum or a saddle. No section is quoted, and no exercise or parameter set is reused.

NB11 uses the same references for conjugate directions and acceleration. `nw-numopt` supplies the scope for orthogonalizing a list in a \(Q\)-inner product, \(Q\)-conjugacy and finite termination, the conjugate-gradient direction update, its rate in the condition number, heavy-ball momentum, and an extrapolate-then-step acceleration. `boyd-cvx` supplies the scope for a smooth convex function gap and for the quadratic upper bound an accelerated step relies on. `nlo-notes` supplies the scope for reading the momentum update as a finite-difference discretization of a damped second-order equation. No section is quoted, and no exercise or parameter set is reused. The \(O(1/k^2)\) claim is a bound on \(f(x_k) - f^\star\), not on the distance to a minimizer.

NB12 uses the same references for optimization over a convex set. `boyd-cvx` supplies the scope for the variational inequality on a convex set, the projection theorem and the obtuse-angle characterization, projections onto boxes and balls, and a conditional-gradient step with a function-gap bound of order \(1/k\). `nw-numopt` supplies the scope for projected gradient, a scaled metric and projected Newton, primal and dual affine scaling, and a primal-dual Newton step on a perturbed complementarity system. `nlo-notes` supplies the scope for reading power iteration as conditional gradient on the Rayleigh quotient, and for keeping each rate attached to the quantity it bounds: a function gap, an iterate distance, or an eigenvector angle versus a Rayleigh error. No section is quoted, and no exercise or parameter set is reused.

The optional introduction skills use the same references for three motivating examples. They are not prerequisites of later skills. `boyd-cvx` supplies the scope for the largest ellipsoid inscribed in a polytope: the linear image of the unit ball, the support-function containment inequality, and log det as a volume objective. `nw-numopt` supplies the scope for stationarity of a smooth objective, which the Euler-Lagrange equation extends from a vector to a curve. `nlo-notes` supplies the scope for the brachistochrone, the cycloid, and for reading one discretized trajectory (time, energy, or smoothness, with dynamics and obstacles) as a single optimization problem. No section is quoted, and no exercise or parameter set is reused. The cycloid parametrization and the containment inequality are standard facts, written here with fresh numbers.

The optimization-models course reuses the sources above and adds `eecs127-scope` for which topics exist. `hefferon-linalg` and `wikibooks-linalg` cover the QR factorization, the four subspaces, and block inverses. `boyd-cvx` covers singular-vector truncation, ridge and absolute penalties, likelihood and a Gaussian prior, strong convexity, conjugates, strong duality, cone programs, the Newton step on equalities, and a log-barrier interior method. `nw-numopt` covers the least-squares condition number, the gradient iteration, a random gradient estimate, and coordinate updates. No section is quoted, and no exercise or parameter set is reused. Skills that already had banks are not rewritten here.

SG-057 group 4 uses sources already in this registry. `local-linear-approximation` takes the tangent replacement from `fbs-v315` (the local model of a smooth rate) and from `boyd-cvx` and `nw-numopt` (the first-order model of a smooth function). `finite-horizon-sequence` takes the decision, the sum, and the constraints from `boyd-cvx`, the one-grid transcription from `nlo-notes`, and the finite look-ahead from `fbs-v315` and `me132-f26`. No section is quoted, and no exercise or parameter set is reused. The device slopes, the Jacobians \(A\) and \(B\), the Hessian term, the obstacle, and the receding-horizon habit stay on the skills that already own them.

## Section map for B7

Scope only. The skill records already point at the sections. No wording, problems, parameter sets, or figures were taken from them. Learner-facing text does not name the works below.

| skill | scope used |
|---|---|
| `state-feedback` | state feedback \(u = -Kx\), the closed-loop matrix \(A-BK\), and the single-input gain solve |
| `observer` | the correction \(L(y-C\hat{x})\) and the error matrix \(A-LC\) |
| `fund-limits` | the sensitivity integral, right-half-plane poles and zeros, and the bandwidth conflict |
| `robust-perf` | nominal performance, robust stability, and the combined weighted-\(S\) and weighted-\(T\) bound |
| `adaptive` | an online parameter update inserted into the controller. The skill record's pointer is outside the main text and was used only to bound the topic. |

## Section map for B8

Scope only. No wording, problems, parameter sets, or figures were taken from the works below. Learner-facing text does not name them.

| skill | scope used |
|---|---|
| `gaussian-random-vectors` | mean, covariance, and the covariance of an affine image of a Gaussian vector |
| `kalman` | the predict and update recursion, the gain, and the covariance update for a linear model with process and measurement noise. No optimality proof |
| `kalman-optimal-observer` | the same gain as the linear correction of minimum error variance, including the scalar derivative and the steady filter |
| `separation` | the joint eigenvalues of state feedback and an observer, and what a reference does and does not excite |
| `gen-controller` | a command with a reference feedforward term and feedback from an estimate |
| `integral-action` | an extra state that integrates the tracking error inside state feedback |
| `lqr` | a quadratic cost, the algebraic Riccati equation, and the constant gain it produces |
| `mpc` | a finite horizon, constraints, and applying only the first computed input |
| `fb-linearization` | an input map that cancels a known nonlinearity where the input coefficient is nonzero |
| `gain-scheduling` | linear designs at several operating points, interpolated from a measured schedule |

The open readings for the covariance facts are Hefferon and the Wikibooks linear-algebra notes already registered above, used only for the matrix identities. The filter and regulator facts use the same control references already registered for B7, as scope only.

## calculus

Math 51, Math 52, and Math 53 are scoped from the Berkeley department outlines and a lecture schedule for each course. The pages decide which topics exist and in which order. Wording, problems, parameter sets, and figures are not taken from them. Learner-facing text does not name the pages or the instructors.

| id | work | license | use |
|---|---|---|---|
| `berkeley-math-51-outline` | UC Berkeley Department of Mathematics, lower-division course outline, Math 51 (formerly 1A), Calculus I. https://math.berkeley.edu/courses/overview/lowerdivcourses/math1A | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Which chapters the course assigns. No section is quoted. |
| `berkeley-math-51-schedule` | Alexander Paulin, Calculus 1A, Fall 2024 weekly topics. https://math.berkeley.edu/~apaulin/1A%20(Fall%202024).html | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Topic order inside the Math 51 outline. The 1A number is the same course before the rename. No section is quoted. |
| `berkeley-math-52-outline` | UC Berkeley Department of Mathematics, lower-division course outline, Math 52 (formerly 1B), Calculus II. https://math.berkeley.edu/courses/overview/lowerdivcourses/math1B | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Which chapters the course assigns, including the marked skips and the second-order chapter. No section is quoted. |
| `berkeley-math-52-schedule` | Michael Hutchings, Math 1B lecture list. https://math.berkeley.edu/~hutching/teach/1b/syllabus.html . Chapter order checked against Alexander Paulin, Math 52, Spring 2026. https://math.berkeley.edu/~apaulin/52%20(Spring%202026).html | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Which techniques are separate lectures, inside the current outline. The 1B number is the same course before the rename. No section is quoted. |
| `berkeley-math-53-outline` | UC Berkeley Department of Mathematics, lower-division course outline, Math 53, Multivariable Calculus. https://math.berkeley.edu/courses/overview/lowerdivcourses/math53 | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Which chapters the course assigns, including the marked skips and the hour on partial differential equations. No section is quoted. |
| `berkeley-math-53-schedule` | James Sethian, Math 53, Spring 2026 course outline. https://math.berkeley.edu/~sethian/math53_2026/course_outline.html . Lecture order checked against Maciej Zworski, Math 53 syllabus. https://math.berkeley.edu/~zworski/syllabus53.htm | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Topic order inside the Math 53 outline. No section is quoted. |
| `openstax-calculus` | OpenStax, *Calculus*, Volumes 1–3. Senior contributing authors Edwin Herman and Gilbert Strang. Rice University, OpenStax. https://openstax.org/details/books/calculus-volume-1 | Creative Commons Attribution-NonCommercial-ShareAlike 4.0, as stated on the Volume 1 title page. Checked 2026-11-30. | Kept from an earlier pass. Not the scope of these three courses. |
| `active-calculus` | Matthew Boelkins, David Austin, and Steven Schlicker, *Active Calculus* and *Active Calculus Multivariable*. https://activecalculus.org/ | Creative Commons Attribution-ShareAlike, as stated on activecalculus.org. Checked 2026-11-30. | Kept from an earlier pass. Not the scope of these three courses. |
| `calculus-scope` | The coverage lists of the two open texts above. | See the two rows above. | Kept from an earlier pass. Not the scope of these three courses. |

Math 51 is chapters 1 through 6 of the outline, through volumes of revolution. Math 52 is the techniques chapter with the tables section skipped, arc length only, sequences and series, first-order equations, and second-order linear equations. Math 53 is parametric and polar curves with conics skipped, vectors, vector functions, partial derivatives, multiple integrals, the theorems of Green, Gauss, and Stokes, and the hour of prototype partial differential equations. No exercise or parameter set is reused. Skills that already had banks are not rewritten here.

## Errata

No separate errata list was in the v3.1.5 front matter or the back-matter index. Nothing in those files changes the B1 facts (element laws, transform rules, rank and eigenvalues, or the minimum-phase conditions). No erratum was applied.

## Linear algebra, mechanics, and electromagnetism

Math 54, Physics 7A, and Physics 7B are scoped from Berkeley department and catalog pages and from instructor schedules. The pages decide which topics exist and in which order. Wording, problems, parameter sets, and figures are not taken from them. Learner-facing text does not name the pages, the instructors, or the textbooks.

| id | work | license | use |
|---|---|---|---|
| `berkeley-math-54-outline` | UC Berkeley Department of Mathematics, lower-division course outline, Math 54, Linear Algebra and Differential Equations. https://math.berkeley.edu/courses/overview/lowerdivcourses/math54 | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Which topics the course assigns, and the hours on each block. No section is quoted. |
| `berkeley-math-54-schedule` | Zvezdelina Stankova, Math 54, Fall 2024 tentative topic list. https://math.berkeley.edu/~stankova/54F24%20Syllabus.pdf | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Topic order inside the Math 54 outline. The day on variation of parameters is noted in the batch plan and is not a new skill. No section is quoted. |
| `berkeley-physics-7a-catalog` | UC Berkeley catalog, Physics 7A, Physics for Scientists and Engineers. https://undergraduate.catalog.berkeley.edu/courses/1184911 | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | The course title and the description mechanics and wave motion. |
| `berkeley-physics-7a-yildiz` | Ahmet Yildiz, Physics 7A, Fall 2021 weekly topic list. https://tbp.studentorg.berkeley.edu/syllabi/1550/download/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Topic order for Physics 7A. No section is quoted. |
| `berkeley-physics-7a-stahler` | Steven Stahler, Physics 7A, Fall 2019 weekly topic list. https://tbp.studentorg.berkeley.edu/syllabi/1114/download/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | The same topic set, used to check the 2021 order. No section is quoted. |
| `berkeley-physics-7b-catalog` | UC Berkeley catalog, Physics 7B, Physics for Scientists and Engineers. https://undergraduate.catalog.berkeley.edu/courses/1184921 | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | The course title and the description heat, electricity, and magnetism. |
| `berkeley-physics-7b-bordel` | Catherine Bordel, Physics 7B, Spring 2020 weekly topic list. https://tbp.studentorg.berkeley.edu/syllabi/1239/download/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Topic order for Physics 7B. No section is quoted. |
| `berkeley-physics-7b-lowhorn` | N. Lowhorn, Physics 7B, Spring 2019 weekly topic list. https://tbp.studentorg.berkeley.edu/syllabi/1206/download/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | The same topic set, including the field equations in the closing week. No section is quoted. |
| `berkeley-physics-7b-bale` | Stuart D. Bale, Physics 7B, Spring 2025 course information sheet. https://tbp.studentorg.berkeley.edu/syllabi/1792/download/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Confirms the later offering still assigns the same volume and the discussion workbook. Not the topic order. No section is quoted. |

Math 54 follows the outline's blocks and skips the optional Jordan-form day. The second-order block reuses the homogeneous equation and undetermined coefficients. Physics 7A follows the 2021 week order. Physics 7B follows the 2020 week order. No exercise or parameter set is reused.

## Waves, optics, relativity, and quantum physics

Physics 7C is scoped from the catalog description and from instructor week lists. The pages decide which topics exist and in which order. Wording, problems, parameter sets, and figures are not taken from them. Learner-facing text does not name the pages, the instructors, or the textbooks.

| id | work | license | use |
|---|---|---|---|
| `berkeley-physics-7c-catalog` | UC Berkeley catalog, Physics 7C, Physics for Scientists and Engineers. https://undergraduate.catalog.berkeley.edu/courses/1184931 | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | The course title and the description: electromagnetic waves, optics, relativity, and quantum physics. |
| `berkeley-physics-7c-stahler` | Steven Stahler, Physics 7C, Spring 2019 week list. https://tbp.studentorg.berkeley.edu/syllabi/1220/download/ . The Spring 2020 file at https://tbp.studentorg.berkeley.edu/syllabi/1346/download/ is the same week list. | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Topic order for Physics 7C. No section is quoted. |
| `berkeley-physics-7c-stahler-2018` | Steven Stahler, Physics 7C, Spring 2018 week list. https://tbp.studentorg.berkeley.edu/syllabi/730/download/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | The same three-part order, used to check the 2019 list. The uncertainty principle is named here and kept. No section is quoted. |
| `berkeley-physics-7c-lee` | Adrian Lee, Physics 7C, Spring 2015 week list. https://tbp.studentorg.berkeley.edu/syllabi/216/download/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Confirms waves and optics, then relativity, then quanta. Optional later chapters marked not required are not skills. No section is quoted. |

Physics 7C follows the 2019 week order. General relativity is the closing lecture and sits in the last box rather than in a box of its own. No exercise or parameter set is reused.

## Signals, dynamics, and information

EE 66 is the course formerly numbered EECS 16A. Scope is the current catalog description and the Spring 2026 lecture list for that course, taught by the same instructor who is scheduled for EE 66. Wording, problems, parameter sets, and figures are not taken from them.

| id | work | license | use |
|---|---|---|---|
| `berkeley-ee66-catalog` | UC Berkeley EECS course page, EE 66, Introduction to Signals, Dynamics, and Information. https://www2.eecs.berkeley.edu/Courses/EE66/ . Catalog entry: https://undergraduate.catalog.berkeley.edu/courses/1063272 . Class search notes the former number: https://classes.berkeley.edu/content/2026-fall-eleng-66-001-lec-001 | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | The course title and the named topic families: a linear-algebra review, signal processing, linear systems, feedback control, optimization, and foundational machine learning. |
| `berkeley-eecs16a-sp26` | Babak Ayazifar, EECS 16A, Spring 2026 lecture list. https://eecs16a.org/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Topic order. This is the lecture list of the course being renumbered EE 66, same instructor. A lecture marked only as to be determined is not a skill. No section is quoted. |

EE 66 follows that lecture order. Skills that already exist for vectors, inner products, complex exponentials, least squares, eigenvalues, change of basis, the singular value decomposition, and linear time-invariant models are reused. The discrete harmonic expansion, the ranking vector, and the discrete state update are the gaps. No exercise or parameter set is reused.

## Circuits and devices

EE 64 is the course formerly numbered EECS 16B. Scope is the current catalog description and the Spring 2024 lecture list of that former number. The linear-algebra block of that 2024 list (orthogonalization, the spectral theorem, the singular value decomposition, and principal components) is the Spring 2026 EE 66 list instead, so those skills are not placed here a second time. Wording, problems, parameter sets, and figures are not taken from them.

| id | work | license | use |
|---|---|---|---|
| `berkeley-ee64-catalog` | UC Berkeley EECS course page, EE 64, Introduction to Circuits and Devices. https://www2.eecs.berkeley.edu/Courses/EE64/ . Catalog entry: https://undergraduate.catalog.berkeley.edu/courses/1063282 . Class search notes the former number: https://classes.berkeley.edu/content/2026-Fall-ELENG-64-001-LEC-001 | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | The course title and the named topics: time and frequency, complex arithmetic, phasors, Kirchhoff's laws, elements and devices, RLC circuits, op-amp signal processors, feedback, and circuit models beyond the electronic case. |
| `berkeley-eecs16b-sp24` | EECS 16B, Spring 2024 lecture list. https://eecs16b.org/ | Not an open license. Scope only. Not a wording source. Checked 2026-11-30. | Topic order for the circuit, device, state-space, and feedback lectures. No section is quoted. |

EE 64 follows that circuit order and adds the op-amp processors named in the catalog, which the 2024 lecture list does not itemize. Kirchhoff's laws, the first-order transients, phasors, Bode plots, the state model, and feedback are skills already in the tree. The switch model and the ideal op-amp constraints are the gaps. No exercise or parameter set is reused.

## Discrete mathematics and probability theory

Scope is the catalog description and the Fall 2026 lecture calendar. The Fall 2025 and Spring 2025 calendars were checked only to confirm the same topic families. The notes linked from the Fall 2026 calendar decide which ideas each meeting contains. Wording, problems, parameter sets, and figures are not taken from any of these pages. Learner-facing text does not name the pages, the instructors, or the notes.

| id | work | license | use |
|---|---|---|---|
| `berkeley-cs70-catalog` | UC Berkeley EECS course page, CS 70, Discrete Mathematics and Probability Theory. https://www2.eecs.berkeley.edu/Courses/CS70/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | The course title and the description: logic, infinity, and induction; modular arithmetic and greatest common divisors; polynomials; probability through the law of large numbers; and the named applications. |
| `berkeley-cs70-fa26` | CS 70, Fall 2026 lecture calendar. https://eecs70.org/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Topic order. Quizzes, the midterm, and the review week are not skills. No section is quoted. |
| `berkeley-cs70-notes` | Notes linked from that Fall 2026 calendar, from the sets review through the Markov-chain meetings. https://eecs70.org/assets/pdf/notes/n0.pdf and the later files linked beside each meeting. | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Which ideas each meeting contains. No sentence is copied. |
| `berkeley-cs70-fa25` | CS 70, Fall 2025 lecture calendar. https://fa25.eecs70.org/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Confirms the same families: proofs, induction, graphs, public-key exponents, polynomials, counting, countability, computability, conditioning, continuous probability, and Markov chains. Not the skill order. |
| `berkeley-cs70-sp25` | CS 70, Spring 2025 lecture calendar. https://sp25.eecs70.org/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | The same check against one earlier term, including the normal law and the central limit theorem beside continuous probability. Not the skill order. |

The skill order follows the Fall 2026 calendar. A uniform density is the constant-density example, not a separate skill. A single yes-or-no trial is the one-step case of a binomial count. The symbol-generation meeting is the same chain, not a separate skill. No exercise or parameter set is reused.

## Structure and interpretation of computer programs

Scope is the catalog description, the Fall 2026 lecture calendar, and the readings that calendar assigns. The open text is used only to see which ideas those readings contain. Wording, problems, parameter sets, and figures are not taken from them.

| id | work | license | use |
|---|---|---|---|
| `berkeley-cs61a-catalog` | UC Berkeley EECS course page, CS 61A, The Structure and Interpretation of Computer Programs. https://www2.eecs.berkeley.edu/Courses/CS61A/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | The course title and the description: procedural abstraction, recursion, higher-order functions, generators and streams, data abstraction, objects and classes, interpreters, functional and declarative styles, and asymptotic analysis. |
| `berkeley-cs61a-fa26` | CS 61A, Fall 2026 lecture calendar. https://cs61a.org/fa26/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Topic order. Review meetings, example meetings, the empty meeting, the ethics discussion, and the concluding meeting are not skills. No section is quoted. |
| `composing-programs-3ed` | Composing Programs, third edition. https://composingprograms.com/3ed/ | Creative Commons Attribution-NonCommercial-ShareAlike 4.0. The edition page states the license. | Scope only for the readings named on the Fall 2026 calendar. Not a wording source. Checked 2026-12-01. No sentence is copied. |

The skill order follows the Fall 2026 calendar. The catalog names macros, and this calendar has no macros meeting, so there is no macros skill. Streams are the lazy-sequence skill under the generators meeting. No exercise or parameter set is reused.

## Data structures

Scope is the catalog description and the Fall 2026 lecture calendar. Josh Hug and Manuel Sabin teach that term. The meeting titles decide which ideas exist. Wording, problems, parameter sets, and figures are not taken from the calendar or the catalog. Learner-facing text does not name the pages or the instructors.

| id | work | license | use |
|---|---|---|---|
| `berkeley-cs61b-catalog` | UC Berkeley EECS course page, CS 61B, Data Structures. https://www2.eecs.berkeley.edu/Courses/CS61B/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | The course title and the description: dynamic data structures, lists, queues, trees, hash tables, storage management, software engineering, abstract data types, and sorting and searching. The Fall 2026 instructors are Joshua Hug and Manuel Sabin. |
| `berkeley-cs61b-fa26` | CS 61B, Fall 2026 lecture calendar. https://fa26.datastructur.es/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Topic order. Review meetings, the midterm meeting, project workshops, the social-implications meeting, and the closing meeting are not skills. No section is quoted. |

The skill order follows the Fall 2026 calendar. A file-organization convention on the recursion meeting is not a skill. The basic-sorts meeting is where the worst-case linearithmic comparison sort sits. The bounds meeting is the comparison lower bound, not a second copy of the heap. No exercise or parameter set is reused.

## Great ideas in computer architecture

Scope is the catalog description and the Fall 2026 lecture calendar. Dan Garcia teaches that term. The meeting titles, and the reading titles named beside them, decide which ideas exist. Those readings were not opened as wording sources. Wording, problems, parameter sets, and figures are not taken from the calendar or the catalog. Learner-facing text does not name the pages or the instructors.

| id | work | license | use |
|---|---|---|---|
| `berkeley-cs61c-catalog` | UC Berkeley EECS course page, CS 61C, Great Ideas of Computer Architecture (Machine Structures). https://www2.eecs.berkeley.edu/Courses/CS61C/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | The course title and the description: machine organization, support for high-level languages and operating systems, logic design, and architectural tradeoffs. The Fall 2026 instructor is Dan Garcia. |
| `berkeley-cs61c-fa26` | CS 61C, Fall 2026 lecture calendar. https://cs61c.org/fa26/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Topic order. The opening meeting, the three guest meetings, and the closing meeting are not skills. No section is quoted. |

The skill order follows the Fall 2026 calendar. Integer encodings and floating-point encodings are one topic box because each block is too small to stand alone. And, or, and not are the existing propositional skill, placed here because the circuit meetings use them. No exercise or parameter set is reused.

## Signals and systems

EE 120 is scoped from the Fall 2026 course site and from the catalog. Babak Ayazifar teaches that term. The dated calendar titles the meetings through the continuous-time Fourier transform and modulation. Later meetings are still untitled on that calendar. The policies page of the same site lists the remaining topics in order: sampling, the z-transform, and the Laplace transform. Holidays, review meetings, and exams are not skills. Wording, problems, parameter sets, and figures are not taken from these pages. Learner-facing text does not name the pages, the instructor, or the optional texts named on the policies page.

| id | work | license | use |
|---|---|---|---|
| `berkeley-ee120-catalog` | UC Berkeley EECS course page, EE 120, Signals and Systems. https://www2.eecs.berkeley.edu/Courses/EE120/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | The course title and the catalog description. The Fall 2026 instructor is Babak Ayazifar. |
| `berkeley-ee120-fa26` | EE 120, Fall 2026 calendar and policies. https://ee120-course-staff.github.io/ and https://ee120-course-staff.github.io/policies/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Which topics exist and their order. Untitled later meetings are not given invented titles. No sentence is copied. |

The skill order follows that calendar, then the three remaining topics on the policies page. Skills already in the tree for linear time-invariant systems, convolution, causality, frequency response, state models, feedback, Fourier series, the one-sided Laplace transform, transfer functions, and Bode plots are reused.

## Probability and random processes

EECS 126 Fall 2026 course page (Anantharam), provided by Isaac, 2026-12-01. That page is the scope. It is a Tuesday-Thursday term and an October 2 draft. The catalog page supplies the course title. The selector label is `Probability and Random Processes (Berkeley EECS 126)`. The public outline and the Spring 2018 week table are not the scope. Wording, problems, parameter sets, and figures are not taken from the page. Learner-facing text does not name the page or the instructor.

| id | work | license | use |
|---|---|---|---|
| `berkeley-eecs126-catalog` | UC Berkeley EECS course page, EECS 126, Probability and Random Processes. https://www2.eecs.berkeley.edu/Courses/EECS126/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | The course title and the catalog description. Fall 2026 instructor: Venkatachalam Anantharam. Spring 2026 instructor: Kannan Ramchandran. |
| `berkeley-eecs126-fa26` | EECS 126 Fall 2026 course page (Anantharam), provided by Isaac, 2026-12-01 | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Which topics exist and their order. No sentence is copied. |
| `berkeley-eecs126-outline` | Public course-information outline, TBP syllabus 1805. https://tbp.studentorg.berkeley.edu/syllabi/1805/download/ | Not an open license. Not the current scope. Not a wording source. Checked 2026-12-01. | Kept so older revisions still name the id. Not used to decide which topics exist. |
| `berkeley-eecs126-sp18` | Kannan Ramchandran, EECS 126, Spring 2018 syllabus and week table. https://tbp.studentorg.berkeley.edu/syllabi/699/download/ | Not an open license. Not the current scope. Not a wording source. Checked 2026-12-01. | Kept so older revisions still name the id. Not used to order or add topics. |

The early meetings reuse the discrete-mathematics probability skills, the exponential and normal densities, and the cumulative distribution. A constant density on an interval stays the uniform case of the existing density skill. Continuous Bayes stays the existing Bayes rule. Linear regression reuses the least-squares skills. Classification from labeled data reuses logistic regression. The Kalman filter, the Gaussian vector, and the mean-square estimators stay the existing skills. The page adds derived distributions, a sum of a random number of variables, the strong law, uniformization, Erdos-Renyi graphs, the Hilbert space of random variables, the Yule-Walker equations, hidden Markov models, the Viterbi recursion, PAC learning, and significance tests. Discrete entropy, mutual information, channel coding, and the single-server queue are not on this page.

## Introduction to machine learning

CS 189 is scoped from the Fall 2026 lecture calendar. Narges Norouzi and Joseph Gonzalez teach that term. The calendar titles are the scope. The closing meeting is not a skill. This calendar has no support-vector meeting and no kernel-machine meeting. Wording, problems, parameter sets, and figures are not taken from the calendar or the catalog. Learner-facing text does not name the pages or the instructors.

| id | work | license | use |
|---|---|---|---|
| `berkeley-cs189-catalog` | UC Berkeley EECS course page, CS 189, Introduction to Machine Learning. https://www2.eecs.berkeley.edu/Courses/CS189/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | The course title. Fall 2026 instructors: Joseph E. Gonzalez and Narges Norouzi. |
| `berkeley-cs189-fa26` | CS 189/289A, Fall 2026 lecture calendar. https://eecs189.org/fa26/ | Not an open license. Scope only. Not a wording source. Checked 2026-12-01. | Topic order. The closing meeting, the midterm, and reviews are not skills. No sentence is copied. |

The skill order follows that calendar. Least squares, ridge regression, principal components, gradient methods, and backpropagation are skills already in the tree. Kernel density estimation is the density meeting. It is not a kernel machine.
