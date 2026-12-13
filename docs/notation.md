# Notation registry

Areas are tags, not owners. A symbol can mean different things in different areas. The sentence has to say which area it is in. B1 adds the rows marked "added in B1".

## signals

| symbol | meaning | aliases |
|---|---|---|
| \(t\) | time, seconds | |
| \(s\) | Laplace variable | |
| \(\omega\) | radian frequency | not hertz, unless the sentence says Hz |
| \(f(t), F(s)\) | a signal and its transform | capital for the transform |

## feedback-loop

Added in B1. SG-057 group 3 splits the symbols. `loop-gain` uses one symbol \(L\) for the product around the loop, and the closed-loop map is the forward gain over \(1+L\). The fractional miss \(S = 1/(1+L)\) is `fb-errors`. Disturbance, noise, and tracking through \(S\) and \(T\) stay on `sensitivity`. The amplifier symbols \(G\), \(f\), and the ideal gain \(1/f\) stay on `fb-amp`. `fb-intro` names the forward block, the feedback block, the summing junction, the error, and the sign.

| symbol | meaning | aliases |
|---|---|---|
| \(r\) | reference | `fb-intro` calls the input \(x\) |
| \(y\) | output | |
| \(u\) | command into the plant | |
| \(e = r - y\) | error, negative feedback | |
| \(d\) | disturbance, at the actuator or the output | |
| \(n\) | sensor noise | added in B1 |
| \(K_c\) | proportional gain | added in B1 |
| \(L\) | loop gain, the product around the loop | the amplifier application writes the same product \(T = G f\) |
| \(P\) | plant gain | `loop-tf` writes \(L = PC\) |
| \(S\) | fractional miss \(1/(1+L)\) from the ideal feedback ratio | same function as sensitivity in `loop-transfer-function` |
| \(A\) | not used for loop gain | `fb-amp` uses \(A = G/(1+Gf)\) for the amplifier closed-loop gain. Do not reuse that \(A\) in a control skill. |

## laplace

Added in B1.

| symbol | meaning | aliases |
|---|---|---|
| \(\mathcal{L}\) | Laplace transform | |
| \(F(s)\) | transform of \(f\) | |
| final value | \(\lim_{t\to\infty} f(t) = \lim_{s\to 0} sF(s)\), only when every pole of \(sF(s)\) is in the open left half-plane | |
| initial value | \(\lim_{t\to 0^+} f(t) = \lim_{s\to\infty} sF(s)\) when that limit exists | |


The transform already in this area is one-sided: the integral of \(f(t)e^{-st}\) from 0 to \(\infty\). Derivative rules may include initial values. The final-value statement above stays that one-sided statement.

| symbol | meaning | aliases |
|---|---|---|
| one-sided | \(\int_0^{\infty} f(t)e^{-st}\,dt\) | on a causal signal, agrees with the bilateral transform inside the right half-plane of convergence |
| bilateral strip | \(\int_{-\infty}^{\infty} x(t)e^{-st}\,dt\), a vertical strip containing no pole | a right-sided signal has a right half-plane to the right of the rightmost pole |
| right-sided impulse response | the imaginary axis is in the strip exactly when every pole has a negative real part | a left-sided impulse response instead needs every pole to have a positive real part |

## linear-algebra

Added in B1. Domain-neutral: no plant in the practice rounds.

| symbol | meaning | aliases |
|---|---|---|
| \(A, B, C\) | matrices | this \(A\) is not tank area and not the closed-loop gain |
| \(\lambda\) | eigenvalue | |
| \(\det\), trace | determinant and trace | characteristic polynomial \(\lambda^2 - (\mathrm{tr})\lambda + \det\) |
| rank, nullity | independent columns, and dimension of the null space | rank + nullity = number of columns |

## frequency-response

| symbol | meaning | aliases |
|---|---|---|
| phase | degrees, unless the sentence says radians | |
| slope | dB per decade | \(-20n\) dB/decade sits near \(-90n\) degrees on a minimum-phase sketch |
| minimum phase | every zero in the open left half-plane, and no time delay | added in B1 |

## physical-models

Added in B1 for `ode-model`.

| symbol | meaning | aliases |
|---|---|---|
| \(m, b, k, F\) | mass, viscous coefficient, spring, force | |
| \(J, \tau\) | inertia and torque | \(\tau\) is also a time constant when the sentence is about a first-order lag. Do not use both meanings in one sentence. |
| \(R, L, C, v, i\) | resistance, inductance, capacitance, voltage, current | |
| \(A, h, q, R\) | tank surface area, height, volume flow, hydraulic resistance | this \(A\) is not a matrix; this \(R\) is not ohms. The sentence names the tank. |
| time constant | \(m/b\), \(J/b\), \(L/R\), \(RC\), \(AR\) | not \(R/L\) or \(R/C\) |

## state-space

Added in B2 for `state-space-model`, extended in B3 for `ss-solution` and `equilibria`.

| symbol | meaning | aliases |
|---|---|---|
| \(x\) | state vector | |
| \(A, B, C, D\) | state-space matrices | this \(A\) is not tank area; context tells which |
| \(\dot{x} = Ax + Bu\) | state equation | |
| \(y = Cx + Du\) | output equation | |
| \(\lambda\) | eigenvalue of \(A\) | mode \(e^{\lambda t} v\). A Jordan block for a repeated eigenvalue adds a factor of \(t\). |
| \(e^{At}\) | matrix exponential, the free-response operator | added in B3 |
| \(x_e\) | equilibrium point, where \(\dot{x} = 0\) | added in B3 |

## second-order-systems

Added in B3 for `second-order-sys`.

| symbol | meaning | aliases |
|---|---|---|
| \(\omega_n\) | natural frequency, rad/s | undamped natural frequency |
| \(\zeta\) | damping ratio | |
| poles | \(-\zeta\omega_n \pm \omega_n\sqrt{\zeta^2 - 1}\) | when \(\zeta < 1\), a conjugate pair |
| \(M_p\) | percent overshoot | peak overshoot. Read in `step-specs`, not in the damping-case core |
| \(t_p\) | time to peak | a step-response specification |
| \(t_s\) | settling time, usually 2% or 5% of steady value | a step-response specification |
| \(\zeta = 1/(2Q)\) | damping ratio of a series RLC | \(Q\) is the series quality factor. Added for the series-resonance application |

## loop-transfer-function

Added in B3 for `loop-tf`.

| symbol | meaning | aliases |
|---|---|---|
| \(L(s)\) | loop transfer function, product around the loop | loop gain when evaluated |
| \(T(s)\) | complementary sensitivity \(L/(1+L)\) | equals closed-loop \(G/(1+GH)\) only for unity feedback |
| \(S(s)\) | sensitivity \(1/(1+L)\) | |
| \(1 + L(s)\) | return difference | |

Note: The identity \(T + S = 1\) holds for \(T = L/(1+L)\) and \(S = 1/(1+L)\). For non-unity feedback (\(H \ne 1\)), the closed-loop gain \(G/(1+GH)\) differs from \(L/(1+L)\). The same \(S\) is the fractional miss taught on `fb-errors`. Readings of disturbance, sensor noise, and tracking stay on `sensitivity`.

## pid-control

Added in B4 for `pid`.

| symbol | meaning | aliases |
|---|---|---|
| \(K_p\) | proportional gain | |
| \(K_i\) | integral gain | |
| \(K_d\) | derivative gain | |
| \(\tau_i = K_p/K_i\) | integral time constant | |
| \(\tau_d = K_d/K_p\) | derivative time constant | |

## nyquist-stability

Added in B4 for `nyquist`.

| symbol | meaning | aliases |
|---|---|---|
| GM | gain margin, factor by which loop gain can increase | in dB: \(20\log_{10}(\text{GM})\) |
| PM | phase margin, degrees from \(-180°\) at \(|L|=1\) | |
| \(M_s\) | peak sensitivity \(\max|S(j\omega)|\) | reciprocal of closest approach to \(-1\) |
| \(-1\) | critical point on the Nyquist plot | encirclement count determines stability |

## feedforward

Added in B5 for `feedforward`.

| symbol | meaning | aliases |
|---|---|---|
| \(F\) | feedforward gain | reference prefilter, or the gain that cancels a measured disturbance |
| \(P\) | plant | same \(P\) as in the feedback-loop area |
| \(P_0\) | nominal plant model used to build \(F\) | not the true plant when the two are compared |

## describing-function

Added in B5 for `gen-gain-phase`.

| symbol | meaning | aliases |
|---|---|---|
| \(N(a)\) | describing function at amplitude \(a\) | fundamental gain of a nonlinearity |
| \(a\) | amplitude of the sinusoid at the nonlinearity | |
| \(M\) | relay level or saturation limit | |
| \(-1/N(a)\) | describing-function critical point | intersection with \(G(j\omega)\) predicts a limit cycle |

## linearization

Added in B5 for `linearization`.

| symbol | meaning | aliases |
|---|---|---|
| \(x_e, u_e\) | equilibrium state and input, where \(f(x_e, u_e) = 0\) | |
| \(A = \partial f/\partial x\) | Jacobian in the state, evaluated at equilibrium | local \(A\), not a global system matrix |
| \(B = \partial f/\partial u\) | Jacobian in the input | |

## local-linear

Added for `local-linear-approximation`. The Jacobians \(A\) and \(B\) stay in the linearization area. They are this approximation applied to a rate at an equilibrium, not a second formula.

| symbol | meaning | aliases |
|---|---|---|
| \(f(a) + f'(a)(x - a)\) | value plus derivative at a chosen point \(a\) | tangent approximation, linear model |
| \(o(\|x - a\|)\) | the error shrinks faster than the step | higher-order remainder. The model is local |

## lti-stability

Added in B5 for `lti-stability`. The amplifier skill `stability` keeps its own margin language. This area is the eigenvalue test.

| symbol | meaning | aliases |
|---|---|---|
| asymptotic stability | every eigenvalue of \(A\) has a negative real part | internal stability for a minimal realization |
| BIBO stability | a bounded input produces a bounded output | transfer-function poles in the open left half-plane |
| Routh array | sign test on the coefficients of the characteristic polynomial | for \(s^3 + a s^2 + b s + c\), need \(a, b, c > 0\) and \(ab > c\) |

## performance-frequency

Added in B5 for `perf-specs-freq`. \(M_s\) is also listed under nyquist-stability.

| symbol | meaning | aliases |
|---|---|---|
| \(\omega_b\) | closed-loop bandwidth, where \(|T|\) is 3 dB below its low-frequency value | rad/s |
| \(\omega_c\) | gain crossover, where \(|L(j\omega_c)| = 1\) | |
| crossover sensitivity | \(\|S\| = 1/(2\sin(\mathrm{PM}/2))\) at the frequency where \(|L| = 1\) | not automatically the peak \(M_s\) |

## pid-implementation

Added in B5 for `pid-impl`. \(K_p, K_i, K_d, \tau_i, \tau_d\) stay in pid-control. \(T\) and \(z\) stay in discrete-time-systems.

| symbol | meaning | aliases |
|---|---|---|
| \(N\) | derivative filter ratio | \(\tau_f = \tau_d / N\), pole at \(-N/\tau_d\) |
| \(\tau_f\) | derivative filter time constant | |
| \(b, c\) | setpoint weights on the proportional and derivative terms | \(c = 0\) keeps derivative off the reference |
| \(2/T\) | Tustin frequency scale | \(s = (2/T)(z-1)/(z+1)\) |

## pid-tuning

Added in B5 for `pid-tuning`.

| symbol | meaning | aliases |
|---|---|---|
| \(K_u\) | ultimate gain, the proportional gain at the stability boundary | critical gain |
| \(T_u\) | ultimate period of that oscillation | |
| ultimate-gain PID | \(K_p = 0.6 K_u\), \(\tau_i = T_u/2\), \(\tau_d = T_u/8\) | |
| reaction curve | first-order-plus-delay fit, \(a = KL/\tau\) | PID uses \(K_p = 1.2/a\) |
| \(\lambda\) | desired closed-loop time constant in lambda tuning | \(K_p = \tau/(K(\lambda+L))\), \(\tau_i = \tau\) |

## realization-forms

Added in B5 for `realization`.

| symbol | meaning | aliases |
|---|---|---|
| controllable canonical form | for denominator \(s^2 + a_1 s + a_0\), the last row of \(A\) is \(-a_0, -a_1\) and \(B\) is a column whose only 1 is at the bottom | controller form, companion matrix |
| minimal realization | no cancelled hidden mode | state dimension equals the degree of \(G\) after cancellation |

## uncertainty

Added in B5 for `uncertainty`. \(P_0\) here is the nominal plant. In feedforward the same symbol is the model used to build \(F\).

| symbol | meaning | aliases |
|---|---|---|
| \(W_a\) | additive weight, \(\|P - P_0\| \le \|W_a\|\) | |
| \(W_m\) | multiplicative weight, \(\|P - P_0\|/\|P_0\| \le \|W_m\|\) | relative uncertainty |
| \(\Delta\) | normalized unknown with \(\|\Delta\| \le 1\) | |

## windup

Added in B5 for `windup`.

| symbol | meaning | aliases |
|---|---|---|
| \(u_{\mathrm{sat}}\) | command after the actuator limit | saturated input |
| \(T_t\) | back-calculation tracking time | unwind rate \((u_{\mathrm{sat}} - u)/T_t\) added to the integrator |

## discrete-time-systems

Added in B4 for `discrete-time`.

| symbol | meaning | aliases |
|---|---|---|
| \(z\) | z-transform variable | \(z = e^{sT}\) |
| \(T\) | sample period, seconds | sample time |
| \(f_N = 1/(2T)\) | Nyquist frequency, Hz | folding frequency |
| \(z^{-1}\) | one-sample delay | unit delay |
| unit circle | stability boundary in the z-plane | \(|z| = 1\) |

## optimization

Added for the nonlinear optimization skills. In this area \(x\) is a decision vector, not a state, and \(A\) is a data matrix, not a state matrix. A sentence that uses both areas names which one it means.

| symbol | meaning | aliases |
|---|---|---|
| \(x \in \mathbb{R}^n\) | decision vector | |
| \(f(x)\) | objective | |
| \(A\) | real matrix, taken symmetric when it is diagonalized by an orthogonal matrix | not a state matrix |
| \(\lambda\) | eigenvalue of a symmetric matrix | |
| \(\sigma\) | singular value | \(\sigma_i = \sqrt{\lambda_i(A^T A)}\) |
| \(\lVert x \rVert_p\) | vector \(\ell_p\) norm | \(p = 1, 2, \infty\) |
| \(\langle x, y \rangle\) | inner product | \(x^T y\) for the standard dot product |
| \(R(x)\) | Rayleigh quotient \(x^T A x / x^T x\) | |
| \(U, \Sigma, V\) | singular-value factors | \(A = U \Sigma V^T\) |
| PSD, PD | positive semidefinite, positive definite | \(x^T A x \ge 0\), or \(> 0\) for every \(x \ne 0\) |
| \(\lVert A \rVert\) | matrix norm induced by a vector norm | \(\max_{\lVert x \rVert = 1} \lVert Ax \rVert\) |
| \(\lVert A \rVert_1\) | induced 1-norm | maximum absolute column sum |
| \(\lVert A \rVert_\infty\) | induced infinity-norm | maximum absolute row sum |
| \(\lVert A \rVert_2\) | induced 2-norm | largest singular value, \(\sigma_{\max}(A)\) |
| \(\lVert A \rVert_F\) | Frobenius norm | \(\sqrt{\sum_{ij} a_{ij}^2} = \sqrt{\sum_i \sigma_i^2}\) |
| \(\lVert A \rVert_{S_p}\) | Schatten \(p\)-norm | \((\sum_i \sigma_i^p)^{1/p}\); \(p=1\) nuclear, \(p=\infty\) spectral |
| \(B(x, r)\) | open ball | \(\{y : \lVert y - x \rVert < r\}\) |
| \(\overline{B}(x, r)\) | closed ball | the same inequality with \(\le\) |
| \(\mathrm{lev}(f, a)\) | sublevel set | \(\{x : f(x) \le a\}\) |
| \(\mathrm{con}(f, a)\) | contour set | \(\{x : f(x) = a\}\) |
| \(f'(x; d)\) | directional derivative | one-sided limit of \([f(x+td)-f(x)]/t\) as \(t \downarrow 0\). Added in NB3 |
| \(\nabla f(x)\) | gradient, a column of partial derivatives | \(\partial f/\partial x\). The Jacobian of a scalar \(f\) is the row \(\nabla f(x)^T\). Added in NB3 |
| \(H_f(x)\), \(\nabla^2 f(x)\) | Hessian of second partials | symmetric when the second partials are continuous. Added in NB3 |
| \(J_F(x)\) | Jacobian of a map \(F\) | rows are gradients of the components; shape is outputs by inputs. Added in NB3 |
| \(o(\lVert h \rVert)\) | little-o remainder | the remainder divided by \(\lVert h \rVert\) tends to 0. Added in NB3 |
| \(T_1\), \(T_2\) | first- and second-order Taylor models | \(T_1\) uses \(\nabla f\); \(T_2\) adds \(\tfrac12 h^T H_f h\). Added in NB3 |
| convex \(f\) | chord inequality | \(f((1-t)x+ty)\le (1-t)f(x)+tf(y)\) for \(t\in[0,1]\). Strict when the inequality is strict for \(t\in(0,1)\) and \(x\ne y\). Added in NB4 |
| first-order convexity | tangent underestimator | \(f(y)\ge f(x)+\nabla f(x)^T(y-x)\). Added in NB4 |
| second-order convexity | Hessian test on an open convex set | \(H_f(x)\) positive semidefinite at every point. Added in NB4 |
| \(\delta_+ f\) | forward difference | \([f(x+h)-f(x)]/h\), truncation \(O(h)\). Added in NB4 |
| \(\delta_c f\) | central difference | \([f(x+h)-f(x-h)]/(2h)\), truncation \(O(h^2)\). Added in NB4 |
| \(\varepsilon_{\mathrm{mach}}\) | unit roundoff | round-off of a difference quotient grows like \(\varepsilon_{\mathrm{mach}}/h\). Added in NB4 |
| computational graph | elementary operations as nodes | values computed in topological order. Added in NB4 |
| \(\dot v\) | forward-mode tangent of a node | directional derivative of that node. Added in NB4 |
| \(\bar v\) | reverse-mode adjoint of a node | partial derivative of the scalar output with respect to that node. Added in NB4 |
| \(H_f(x)\, d\) | Hessian-vector product | forward-over-reverse, or reverse-over-forward with \(d\) held fixed. Added in NB4 |
| \(\mathcal{X}\) | feasible set | a subset of \(\mathbb{R}^n\). Added in NB5 |
| \(p^\star\) | optimal value | \(\inf_{x\in\mathcal{X}} f(x)\). Finite values need not be attained. Added in NB5 |
| \(x^\star\), \(\operatorname{argmin}\) | a minimizer, and the set of them | \(f(x^\star)=p^\star\) with \(x^\star\in\mathcal{X}\). Added in NB5 |
| local minimizer | \(f(x^\star)\le f(x)\) for feasible \(x\) in some ball about \(x^\star\) | strict when the inequality is strict for every other such point. Added in NB5 |
| global minimizer | the same inequality for every feasible \(x\) | strict when no other feasible point ties the value. Added in NB5 |
| stationary point | \(\nabla f(x)=0\) | Fermat: an interior local minimizer of a differentiable \(f\) is stationary. Added in NB5 |
| second-order necessary | \(H_f(x^\star)\) positive semidefinite at an interior local minimizer | not sufficient. Added in NB5 |
| second-order sufficient | \(\nabla f(x^\star)=0\) and \(H_f(x^\star)\) positive definite | strict local minimizer. A zero eigenvalue is inconclusive. Added in NB5 |
| coercive | \(f(x)\to +\infty\) as \(\lVert x\rVert\to\infty\) | a continuous coercive function on a nonempty closed set attains a minimum. Added in NB5 |
| LP | linear program | affine objective and affine constraints. Added in NB5 |
| QP | quadratic program | quadratic objective and affine constraints. Convex when the Hessian is positive semidefinite. Added in NB5 |
| quadratic objective | \(\tfrac12 x^T A x + b^T x + c\) with \(A\) symmetric | gradient \(Ax+b\). Unique minimizer \(x=-A^{-1}b\) when \(A\) is positive definite. This \(A\) is not the LQR state matrix, and \(b\) is not a control vector. Added in NB5 |
| standard form | minimize \(c^T x\) subject to \(Ax=b\), \(x\ge 0\) | a maximization is rewritten by minimizing \(-c^T x\). Added in NB6 |
| slack | nonnegative \(s\) with \(a^T x + s = \beta\) | replaces \(a^T x \le \beta\). Added in NB6 |
| surplus | nonnegative \(s\) with \(a^T x - s = \beta\) | replaces \(a^T x \ge \beta\). Added in NB6 |
| free split | \(x = x^+ - x^-\) with both parts nonnegative | replaces a variable that may be negative. An absolute value \(\lvert x\rvert\) becomes \(x^+ + x^-\) together with that split. Added in NB6 |
| basis \(B\) | an invertible set of \(m\) columns of \(A\) | the other columns are nonbasic. Added in NB6 |
| basic solution | \(x_B = B^{-1}b\), \(x_N = 0\) | a basic feasible solution when \(x_B \ge 0\). Added in NB6 |
| reduced cost \(\bar{c}_j\) | \(c_j - c_B^T B^{-1} A_j\) | for minimization, a negative value means the objective falls as that nonbasic variable increases. Added in NB6 |
| ratio \(\theta\) | \(\min_i\{\bar{b}_i/\bar{a}_{ij}:\bar{a}_{ij}>0\}\) | longest step that keeps the basic variables nonnegative. No positive entry means an unbounded ray. Added in NB6 |
| phase I | minimize the sum of artificial variables on \(Ax+a=b\), \(x\ge 0\), \(a\ge 0\), after making \(b\ge 0\) | optimal value 0 if and only if the original standard-form system is feasible. Added in NB6 |
| \(L(x,\lambda,\nu)\) | Lagrangian | \(f(x)+\lambda^T h(x)+\nu^T g(x)\) for equalities \(h(x)=0\) and inequalities \(g(x)\le 0\). Added in NB7 |
| dual function \(\theta(\lambda,\nu)\) | infimum of the Lagrangian over \(x\), multipliers held fixed | a dual-feasible value is a lower bound on the primal optimal value. Added in NB7 |
| weak duality | \(\theta(\lambda,\nu)\le p^\star\) when \(\nu\ge 0\) and the infimum is finite | the dual maximizes \(\theta\). Added in NB7 |
| regularity | constraint gradients at the point are linearly independent | also called a constraint qualification for the multiplier rule. Added in NB7 |
| KKT | stationarity, primal feasibility, nonnegative inequality multipliers, and complementary slackness | equality multipliers stay free. Added in NB7 |
| complementary slackness | \(\nu_i g_i(x)=0\) | a positive multiplier forces the inequality to be active. Added in NB7 |
| LP dual | maximize \(b^T y\) subject to \(A^T y \le c\) | dual of minimize \(c^T x\) subject to \(Ax=b\), \(x\ge 0\). Added in NB7 |
| half-space projection | \(z-a(a^T z-\beta)/(a^T a)\) when \(a^T z>\beta\), and \(z\) itself when \(a^T z\le \beta\) | from the KKT system of \(\tfrac12\lVert x-z\rVert^2\). Added in NB7 |
| normal equations | \(A^T A x = A^T b\) | unique when \(A\) has full column rank. The solution is \((A^T A)^{-1} A^T b\). Added in NB7 |
| \(A^+\) | pseudoinverse of a full-column-rank matrix | \((A^T A)^{-1} A^T\). The least-squares minimizer is \(A^+ b\). Added for `least-squares-quadratic` |
| \(P, D\) | eigenvector matrix and the diagonal matrix of eigenvalues | \(A = P D P^{-1}\) when a full set of eigenvectors exists. Added for `eigenvalues-diagonalization` |
| residual Jacobian \(J_r(x)\) | derivatives of the residual vector | one row per residual, one column per parameter. Added in NB7 |
| algebraic circle | \(x^2+y^2+cx+dy+e=0\) | linear in \((c,d,e)\). Center \((-c/2,-d/2)\), and \(r^2=c^2/4+d^2/4-e\). Added in NB7 |
| geometric margin | \(y_i(w^T x_i+b)/\lVert w\rVert\) for a correctly signed point | normalizing the smallest functional margin to 1 yields minimize \(\tfrac12\lVert w\rVert^2\) subject to \(y_i(w^T x_i+b)\ge 1\). Added in NB7 |
| descent direction | \(\nabla f(x)^T d < 0\) | a short enough step along \(d\) decreases \(f\). Added in NB8 |
| scaled descent direction | \(d = -D\nabla f(x)\) with \(D\) symmetric positive definite | steepest descent is \(D = I\). Added in NB8 |
| descent step | \(x^+ = x + t d\) with \(t > 0\) | direction, step length, and a stopping test are chosen separately. Added in NB8 |
| Q-linear rate | successive error ratios tend to \(\mu \in (0, 1)\) | superlinear when the ratio tends to 0; quadratic when the ratio against the squared error stays bounded; sublinear when the errors go to 0 but the ratio tends to 1. Added in NB8 |
| exact line-search step | \(t = -\nabla f(x)^T d / (d^T A d)\) | for \(f(x) = \tfrac12 x^T A x + b^T x\) with \(A\) symmetric positive definite and \(d \ne 0\). Added in NB8 |
| Armijo | \(f(x + t d) \le f(x) + c\, t\, \nabla f(x)^T d\) | \(c \in (0, 1)\). Backtracking replaces a rejected \(t\) by \(\beta t\), \(\beta \in (0, 1)\). Added in NB8 |
| gradient condition factor | \((( \kappa - 1)/(\kappa + 1))^2\) | \(\kappa = \lambda_{\max}(A)/\lambda_{\min}(A)\). This factor bounds the excess of steepest descent with exact line search. Added in NB8 |
| \(L\)-smooth | \(\lVert\nabla f(y) - \nabla f(x)\rVert \le L \lVert y - x\rVert\) | a bound on the induced 2-norm of the Hessian is such an \(L\). Added in NB8 |
| descent lemma | \(f(y) \le f(x) + \nabla f(x)^T(y - x) + \tfrac{L}{2}\lVert y - x\rVert^2\) | an upper bound from a Lipschitz gradient. Added in NB8 |
| sufficient decrease | \(f(x) - f(x - t\nabla f(x)) \ge t(1 - Lt/2)\lVert\nabla f(x)\rVert^2\) | for \(0 < t < 2/L\). The step \(t = 1/L\) gives the coefficient \(1/(2L)\). Added in NB8 |
| gradient-method rate | \(\min_{i < k}\lVert\nabla f(x_i)\rVert^2 \le 2L(f(x_0) - f^\star)/k\) | for the constant step \(t = 1/L\), when \(f\) is bounded below by \(f^\star\). Added in NB8 |
| Gauss-Newton step | \((J_r^T J_r)\, d = -J_r^T r\) | minimizer of the linearized residual \(r + J_r d\). The true Hessian of \(\tfrac12\lVert r\rVert^2\) also has \(\sum_i r_i \nabla^2 r_i\). Added in NB9 |
| \(\mu\) | Levenberg-Marquardt damping | \((J_r^T J_r + \mu I)\, d = -J_r^T r\) with \(\mu > 0\). Not an eigenvalue and not a Lagrange multiplier. Some texts write this shift as \(\lambda\). Added in NB9 |
| incremental pass | \(x := x - t \nabla f_i(x)\) on one block at a time, using the updated point | a batch step sums every block gradient at the same point. Added in NB9 |
| \(J_h(\hat x)\) | Jacobian of a nonlinear measurement \(h\), evaluated at the current estimate | plays the role of \(C\) in one linear update. Not the Hessian \(H_f\). Added in NB9 |
| Newton root step | \(J_F(x)\, d = -F(x)\) | one tangent solve for a root of a map \(F\). A singular Jacobian leaves the step undefined. Added in NB9 |
| Newton minimization step | \(\nabla^2 f(x)\, d = -\nabla f(x)\) | the same tangent step applied to \(\nabla f(x) = 0\). The Jacobian of the gradient is the Hessian. Added in NB10 |
| quadratic Newton error | \(\lVert e_+\rVert \le \tfrac{L}{2}\lVert\nabla^2 f(x)^{-1}\rVert\, \lVert e\rVert^2\) | when the Hessian is Lipschitz with constant \(L\) and invertible at the current point. The basin is a neighborhood where this contraction stays inside itself. Added in NB10 |
| Newton shift \(\mu\) | \((\nabla^2 f(x) + \mu I)\, d = -\nabla f(x)\) with \(\mu > 0\) large enough that the shifted Hessian is positive definite | the same symbol as the Levenberg-Marquardt shift. Here it is added to the objective Hessian, not to a Gram matrix. Added in NB10 |
| Wolfe pair \(c_1, c_2\) | \(f(x+td) \le f(x) + c_1 t \nabla f(x)^T d\) and \(\nabla f(x+td)^T d \ge c_2 \nabla f(x)^T d\) | \(0 < c_1 < c_2 < 1\). The Armijo parameter \(c\) is this \(c_1\). Added in NB10 |
| \(s, y\) | quasi-Newton step and gradient change | \(s = x_+ - x\), \(y = \nabla f(x_+) - \nabla f(x)\). This \(s\) is not a slack variable. Added in NB10 |
| secant equation | \(B s = y\) | \(B\) approximates the Hessian. This \(B\) is not an LP basis. Added in NB10 |
| \(W\) | inverse Hessian approximation | BFGS inverse update \(W_+ = (I - \rho s y^T) W (I - \rho y s^T) + \rho s s^T\), with \(\rho = 1/(y^T s)\). Not the Hessian \(H_f\). Added in NB10 |
| superlinear | successive error ratios tend to \(0\) | the local BFGS claim. Quadratic convergence is the stronger squared-error bound above. Added in NB10 |
| Gram-Schmidt coefficient | \(\langle v, u \rangle / \langle u, u \rangle\) | the factor of an accepted vector subtracted from the next input. The same formula uses \(x^T Q y\) when that is the inner product. Added in NB11 |
| \(Q\)-conjugacy | \(d_i^T Q d_j = 0\) for \(i \ne j\), with \(Q\) symmetric positive definite | \(Q\) is the Hessian of the quadratic, the same role as \(A\) in the quadratic-objective row. Not an LQR weight. Added in NB11 |
| conjugate-direction step | \(t = -\nabla f(x)^T d / (d^T Q d)\) | exact line search. A full set of \(Q\)-conjugate directions finishes a positive definite quadratic in at most \(n\) steps. Added in NB11 |
| CG direction | \(d_+ = -\nabla f(x_+) + \beta d\) | \(\beta = \lVert\nabla f(x_+)\rVert^2 / \lVert\nabla f(x)\rVert^2\). The first direction is \(d = -\nabla f(x)\). Added in NB11 |
| CG rate factor | \(2 \big((\sqrt{\kappa}-1)/(\sqrt{\kappa}+1)\big)^k\) on the \(Q\)-norm of the error | \(\kappa = \lambda_{\max}(Q)/\lambda_{\min}(Q)\). The factor \(((\kappa-1)/(\kappa+1))^2\) is a different bound, on the function gap of steepest descent. Added in NB11 |
| heavy-ball update | \(x_+ = x - \alpha \nabla f(x) + \beta (x - x_{\mathrm{prev}})\) | a discretization of \(\ddot x + \gamma \dot x + \nabla f(x) = 0\). Not the damping ratio \(\zeta\) of a linear plant. Added in NB11 |
| heavy-ball parameters | \(\alpha = 4/(\sqrt{L}+\sqrt{\mu})^2\), \(\beta = \big((\sqrt{L}-\sqrt{\mu})/(\sqrt{L}+\sqrt{\mu})\big)^2\) | for Hessian eigenvalues in \([\mu, L]\). The distance factor is \((\sqrt{\kappa}-1)/(\sqrt{\kappa}+1)\) with \(\kappa = L/\mu\). Added in NB11 |
| Nesterov extrapolation | \(y = x + \beta (x - x_{\mathrm{prev}})\), then \(x_+ = y - \alpha \nabla f(y)\) | the gradient is read at \(y\). Heavy ball reads it at \(x\). Added in NB11 |
| Nesterov gap | \(f(x_k) - f^\star = O(1/k^2)\) | a bound on the function gap for smooth convex \(f\), not a bound on \(\lVert x_k - x^\star\rVert\). Added in NB11 |
| variational inequality | \(\nabla f(x^\star)^T (x - x^\star) \ge 0\) for every feasible \(x\) | necessary for a local minimizer on a convex set. Sufficient for a global minimizer when \(f\) is also convex. An interior point forces \(\nabla f(x^\star) = 0\). Added in NB12 |
| \(P_{\mathcal{C}}(z)\) | Euclidean projection of \(z\) onto a nonempty closed convex set \(\mathcal{C}\) | the unique nearest point. Characterized by \((z - p)^T (x - p) \le 0\) for every \(x \in \mathcal{C}\). Added in NB12 |
| box projection | clip each coordinate of \(z\) to its interval | the Euclidean projection onto an axis-aligned box. Added in NB12 |
| ball projection | \(c + r (z - c)/\lVert z - c\rVert\) when \(z\) is outside the closed ball of radius \(r\) about \(c\), and \(z\) itself when \(z\) is inside | Added in NB12 |
| scaled projection | nearest point in the norm \(\lVert v\rVert_H = \sqrt{v^T H v}\), \(H\) symmetric positive definite | \((z - p)^T H (x - p) \le 0\). Added in NB12 |
| projected gradient step | \(x_+ = P_{\mathcal{X}}(x - t \nabla f(x))\) | fixed-point form of stationarity: \(x = P_{\mathcal{X}}(x - t \nabla f(x))\). Added in NB12 |
| projected-gradient gap | \(f(x_k) - f^\star \le \lVert x_0 - x^\star\rVert^2 / (2 t k)\) | for convex \(f\) with \(L\)-Lipschitz gradient and constant step \(0 < t \le 1/L\). A bound on the function gap, not on \(\lVert x_k - x^\star\rVert\). Added in NB12 |
| scaled trial point | \(x - t H^{-1} \nabla f(x)\), then project in the \(H\)-norm | projected Newton uses the Hessian for \(H\) and \(t = 1\). On a box with diagonal \(H\), clip \(x_i - t g_i/H_{ii}\). Added in NB12 |
| affine-scaling direction | \(d = -X^2 (c - A^T y)\) with \(X = \mathrm{diag}(x)\) and \(A X^2 A^T y = A X^2 c\) | primal step for \(\min c^T x\) subject to \(Ax = b\), \(x > 0\). The step length is a fraction of the way to the boundary. Added in NB12 |
| perturbed complementarity | \(x_i s_i = \mu\) with \(\mu > 0\), \(x > 0\), \(s > 0\) | replaces \(x_i s_i = 0\) in the KKT system of a standard-form linear program. Added in NB12 |
| central path | solutions of the perturbed KKT system as \(\mu\) varies | on the path the duality gap equals \(x^T s = n\mu\). Added in NB12 |
| Frank-Wolfe step | \(x_+ = (1 - \gamma) x + \gamma s\), where \(s\) minimizes \(\nabla f(x)^T s\) over the set | schedule \(\gamma_k = 2/(k+2)\) for \(k\) counting from 0. Added in NB12 |
| Frank-Wolfe gap | \(f(x_k) - f^\star = O(1/k)\) | a bound on the function gap for smooth convex \(f\) on a compact convex set, not a bound on \(\lVert x_k - x^\star\rVert\). With curvature constant \(C_f\) and \(\gamma_k = 2/(k+2)\), the gap is at most \(2 C_f/(k+2)\). Added in NB12 |
| power iteration | \(x_+ = A x / \lVert A x\rVert\) | the linear maximizer of \(x^T A x\) on the unit sphere, \(A\) symmetric. The sphere is not convex, so the step replaces the vector. Conditional gradient minimizes the linear model and returns the normalization of \(-A x\). Added in NB12 |
| power-method factor | \(\lvert\lambda_2/\lambda_1\rvert\) multiplies the second-mode coefficient, and thus governs the angle with the top eigenvector | the Rayleigh-quotient error scales with the square of that factor. Requires \(\lvert\lambda_1\rvert > \lvert\lambda_2\rvert\). Added in NB12 |
| functional \(J[y]\) | a number assigned to a curve \(y\) | \(J[y]=\int_a^b L(x,y,y')\,dx\). The decision is the curve, not a vector in \(\mathbb{R}^n\). Added for `calculus-of-variations` |
| Euler-Lagrange | \(\frac{d}{dx}(\partial L/\partial y')=\partial L/\partial y\) | stationarity condition for \(J\) along an interior curve with fixed endpoints. If \(L\) does not depend on \(y\), then \(\partial L/\partial y'\) is constant. Added for `calculus-of-variations` |
| cycloid | \(x=r(\theta-\sin\theta),\quad y=r(1-\cos\theta)\) | the brachistochrone, generated by a circle of radius \(r\). Here \(y\) increases downward from the start. Added for `calculus-of-variations` |
| inscribed ellipsoid | \(\{Bu+d:\lVert u\rVert\le 1\}\) with \(B\) symmetric positive definite | center \(d\). The volume is proportional to \(\det B\). Added for `largest-inscribed-ellipsoid` |
| ellipsoid containment | \(\lVert B a_i\rVert + a_i^T d \le b_i\) | the ellipsoid lies in the half-space \(a_i^T x\le b_i\). Equivalent to \(\lVert B^T a_i\rVert\) when \(B\) is not symmetric; this batch keeps \(B\) symmetric. Added for `largest-inscribed-ellipsoid` |
| \(\log\det B\) | logarithm of the volume factor | concave on symmetric positive definite \(B\). Maximizing it over the containment inequalities is a convex problem. Added for `largest-inscribed-ellipsoid` |
| stage cost | time, energy \(\sum_k\lVert u_k\rVert^2\), or smoothness \(\sum_k\lVert x_{k+1}-x_k\rVert^2\) | a cost on a discrete trajectory. This \(x_k\) is a sample of a planned path, not the state of a plant model unless a sentence says so. Added for `trajectory-optimization` |
| obstacle constraint | \(\lVert x_k-c\rVert\ge r\) | the outside of a disk. The segment between two feasible samples can enter the disk, so the feasible set is not convex. Added for `trajectory-optimization` |
| \(A = QR\) | thin QR factorization | \(Q\) has orthonormal columns and \(R\) is square and upper triangular, for a full-column-rank \(A\). Added for `qr-factorization` |
| four subspaces | column space, row space, nullspace, and left nullspace | the row space is orthogonal to the nullspace, and the column space is orthogonal to the left nullspace. Added for `fundamental-subspaces` |
| Schur complement | \(D - C A^{-1} B\) inside \(\begin{bmatrix} A & B \\ C & D \end{bmatrix}\) when \(A\) is invertible | the block matrix is invertible when \(A\) and this complement are. Added for `block-matrix-identities` |
| principal components | leading eigenvectors of a covariance, or leading right singular vectors of centered data | directions of greatest spread. Added for `principal-component-analysis` |
| rank-\(r\) truncation | keep the \(r\) largest singular values and set the others to zero | nearest matrix of rank at most \(r\) in the Frobenius norm and in the spectral norm. Added for `low-rank-approximation` |
| least-squares condition | \(\sigma_{\max}(A)/\sigma_{\min}(A)\) | how a relative change in \(A\) or \(b\) can scale into the least-squares solution. Not the gradient condition factor \((( \kappa - 1)/(\kappa + 1))^2\). Added for `least-squares-perturbation` |
| penalty weight \(\lambda\) | coefficient of a squared or absolute penalty | not an eigenvalue. Ridge minimizes \(\lVert Ax-b\rVert^2 + \lambda \lVert x\rVert^2\). Added for `ridge-regression` |
| general squared penalty | \(\lVert \Gamma x\rVert^2\) | ridge is the case \(\Gamma = \sqrt{\lambda}\, I\). This \(\Gamma\) is not a covariance. Added for `ridge-regression` |
| epigraph form | minimize \(t\) subject to \(f(x)\le t\) | same optimal value as minimizing \(f\). Added for `convex-reparameterization` |
| indicator \(I_{\mathcal{C}}\) | \(0\) on \(\mathcal{C}\) and \(+\infty\) outside | moves the constraint \(x\in\mathcal{C}\) into the objective. Added for `convex-reparameterization` |
| \(m\)-strong convexity | \(f(y) \ge f(x) + \nabla f(x)^T(y-x) + \tfrac{m}{2}\lVert y-x\rVert^2\) | equivalent, for a twice differentiable \(f\), to \(H_f(x) \succeq m I\). Added for `strong-convexity` |
| gradient step | \(x_+ = x - t \nabla f(x)\) with fixed \(t > 0\) | the plain gradient iteration. The decrease bound for \(t < 2/L\) stays on `sufficient-decrease-lemma`. Added for `gradient-descent` |
| stochastic step | \(x_+ = x - t g\) with \(\mathbb{E}[g \mid x] = \nabla f(x)\) | \(t\) shrinks. This \(g\) is one random draw, not the full gradient. Added for `stochastic-gradient-descent` |
| strong duality | the dual maximum equals \(p^\star\) | a relative-interior constraint qualification is one condition that forces the gap to zero. Added for `strong-duality` |
| conjugate \(f^\star\) | \(f^\star(y) = \sup_x\, y^T x - f(x)\) | a dual function is often a conjugate. Added for `convex-conjugate` |
| posterior mode | maximizer of likelihood times prior | a Gaussian prior on the coefficients produces the ridge penalty. Added for `maximum-a-posteriori-estimation` |
| MAP weight \(\sigma^2/\tau^2\) | ridge weight when the noise variance is \(\sigma^2\) and the prior variance is \(\tau^2\) | a prior mean \(\mu\) changes the penalty to \(\lambda\lVert x-\mu\rVert^2\). Added for `maximum-a-posteriori-estimation` |
| lasso | \(\lVert Ax-b\rVert^2 + \lambda \lVert x\rVert_1\) | the unit ball of the absolute penalty is a diamond whose corners are sparse. Added for `lasso-regression` |
| soft threshold | \(\operatorname{sign}(z)\max(\lvert z\rvert - \lambda/2, 0)\) | stationarity map of \(\lVert Ax-b\rVert^2 + \lambda \lVert x\rVert_1\) when the columns of \(A\) are orthonormal and \(z = A^T b\). The squared residual contributes a factor of 2, so the threshold is \(\lambda/2\). Added for `lasso-stationarity` |
| QCQP | quadratic objective and quadratic inequality constraints | convex when every Hessian in the objective and the inequalities is positive semidefinite. Added for `quadratically-constrained-quadratic-program` |
| second-order cone | \(\lVert Ax+b\rVert \le c^T x + d\) | a convex quadratic constraint is one case. Added for `second-order-cone-program` |
| spectrahedron | \(\{x : F_0 + \sum_i x_i F_i \succeq 0\}\) with each \(F_i\) symmetric | the feasible set of a semidefinite program. Added for `semidefinite-program` |
| dual cone | \(\{y : y^T z \ge 0 \text{ for every } z \text{ in the cone}\}\) | the nonnegative orthant and the positive-semidefinite cone are self-dual. Added for `conic-duality` |
| coordinate step | minimize \(f\) in one coordinate and hold the others fixed | one pass updates every coordinate once. Added for `coordinate-descent` |
| equality Newton system | \(\begin{bmatrix} H_f(x) & A^T \\ A & 0 \end{bmatrix} \begin{bmatrix} d \\ \nu \end{bmatrix} = \begin{bmatrix} -\nabla f(x) \\ 0 \end{bmatrix}\) | one step for \(\min f(x)\) subject to \(Ax = b\), at a feasible \(x\). Added for `equality-constrained-newton` |
| log barrier | \(f(x) - w \sum_i \log(-g_i(x))\) on \(g_i(x) < 0\) | \(w > 0\) decreases toward 0. Newton steps on the equality-constrained barrier problem trace an interior path. This \(w\) is not a weight matrix. Added for `barrier-interior-point` |

## loop-shaping

Added in B6 for `loop-shaping`. \(L\) is the loop transfer from the loop-transfer-function area. \(\alpha\) here is not a plant pole.

| symbol | meaning | aliases |
|---|---|---|
| lead | zero closer to the origin than the pole, both in the open left half-plane | phase is positive between the corners |
| lag | pole closer to the origin than the zero | high-frequency gain drops |
| \(\alpha\) | lead ratio, pole magnitude over zero magnitude, \(\alpha > 1\) | |
| \(\phi_m\) | peak lead, \(\arcsin((\alpha-1)/(\alpha+1))\) | at \(\omega_m = \sqrt{\|z\|\,\|p\|}\) |

## lyapunov

Added in B6 for `lyapunov`. \(P\) here is the certificate matrix, not the plant. \(Q\) is a chosen positive definite matrix, not a weight in a later regulator.

| symbol | meaning | aliases |
|---|---|---|
| \(V(x)\) | Lyapunov function, positive definite, with \(V(0) = 0\) | |
| \(\dot{V}\) | derivative of \(V\) along the differential equation | negative definite for asymptotic stability |
| \(A^T P + PA = -Q\) | Lyapunov equation for \(\dot{x} = Ax\) | \(P \succ 0\) and \(Q \succ 0\) certify asymptotic stability |

## reachability

Added in B6 for `reachability`. The same \([B\ AB\ \cdots]\) test is the controllability test for these continuous-time models.

| symbol | meaning | aliases |
|---|---|---|
| \(\mathcal{C}\) | controllability matrix \([B\ AB\ \cdots\ A^{n-1}B]\) | reachability matrix |
| reachable | \(\mathrm{rank}\,\mathcal{C} = n\) | controllable |

## observability

Added in B6 for `observability`. Dual of reachability: \((A, C)\) is observable exactly when \((A^T, C^T)\) is reachable.

| symbol | meaning | aliases |
|---|---|---|
| \(\mathcal{O}\) | observability matrix with rows \(C, CA, \ldots, CA^{n-1}\) | |
| observable | \(\mathrm{rank}\,\mathcal{O} = n\) | |

## robust-stability

Added in B6 for `robust-stability`. \(W_m\), \(P_0\), and \(\Delta\) stay as in the uncertainty area. \(T = L/(1+L)\).

| symbol | meaning | aliases |
|---|---|---|
| \(\|T W_m\|_\infty < 1\) | sufficient robust stability for \(P = P_0(1 + W_m \Delta)\) with \(\|\Delta\|_\infty \le 1\), nominal loop stable | small-gain test on the complementary sensitivity |

## root-locus

Added in B6 for `root-locus`. Positive gain means \(1 + K G(s) = 0\) with \(K \ge 0\).

| symbol | meaning | aliases |
|---|---|---|
| \(n - m\) | excess of poles over zeros | number of asymptotes |
| centroid | \((\sum p - \sum z)/(n-m)\) | |
| asymptote angles | \((2q+1)180^\circ/(n-m)\) for \(K > 0\) | even multiples of \(180^\circ/(n-m)\) are the negative-gain locus |
| real-axis rule | a real test point is on the positive-gain locus when an odd number of real poles and zeros lie to its right | |

## sys-id

Added in B6 for `sys-id`. The data matrix is \(\Phi\), not the state matrix \(A\). The optimization area's least-squares \(A\) is a different object.

| symbol | meaning | aliases |
|---|---|---|
| \(K, \tau\) | DC gain and time constant of a first-order fit | read from a held step only after the record settles |
| \(\theta\) | parameter vector in a model that is linear in \(\theta\) | |
| \(\Phi\) | regressor matrix, one row per record | normal equations \(\Phi^T \Phi \theta = \Phi^T y\) |

## time-delay

Added in B6 for `time-delay`. \(T_d\) is a pure delay. The discrete-time area uses \(T\) for the sample period, and the feedback-loop area uses \(d\) for a disturbance. Do not reuse those letters for the delay.

| symbol | meaning | aliases |
|---|---|---|
| \(e^{-s T_d}\) | transfer function of a delay of \(T_d\) seconds | magnitude 1, phase \(-\omega T_d\) radians |
| Padé, first order | \((1 - s T_d/2)/(1 + s T_d/2)\) | right-half-plane zero at \(2/T_d\), pole at \(-2/T_d\) |
| delay margin | \(\mathrm{PM}/\omega_c\) with the margin in radians | seconds of delay until the phase margin is spent |

## state-feedback

Added in B7 for `state-feedback`. \(K\) is the state-feedback row. It is not the proportional gain \(K_p\), and it is not the DC gain \(K\) of a first-order fit in the sys-id area. The sentence says state feedback.

| symbol | meaning | aliases |
|---|---|---|
| \(u = -Kx\) | state feedback | |
| \(A - BK\) | closed-loop state matrix | |
| Ackermann | the single-input formula for \(K\) from the desired characteristic polynomial, when the pair is reachable | |

## observer

Added in B7 for `observer`. \(L\) here is the observer gain, not the loop transfer. The estimation error is \(\tilde{x} = x - \hat{x}\), not the tracking error \(e = r - y\).

| symbol | meaning | aliases |
|---|---|---|
| \(\hat{x}\) | state estimate | |
| \(L\) | observer gain | |
| \(\tilde{x}\) | estimation error \(x - \hat{x}\) | |
| \(A - LC\) | estimation-error matrix | \(\dot{\tilde{x}} = (A - LC)\tilde{x}\) when the model matches |

## fundamental-limitations

Added in B7 for `fund-limits`. \(S\) and \(T\) stay as in the loop-transfer-function area. \(z\) here is a right-half-plane zero, not the discrete-time variable.

| symbol | meaning | aliases |
|---|---|---|
| Bode integral | \(\int_0^{\infty} \ln|S(j\omega)|\,d\omega = \pi \sum \mathrm{Re}(p_k)\) over the right-half-plane poles of a loop that rolls off at least as \(1/\omega^2\). The sum is empty, and the integral is 0, when the open loop is stable. | waterbed |
| interpolation | an uncancelled right-half-plane zero \(z\) of the loop satisfies \(S(z) = 1\) | |

## robust-performance

Added in B7 for `robust-perf`. \(W_m\) stays as in the uncertainty area. \(S\) and \(T\) stay as in the loop-transfer-function area.

| symbol | meaning | aliases |
|---|---|---|
| \(W_s\) | weight on sensitivity in a performance spec | |
| robust performance | \(\||W_s S| + |W_m T|\|_\infty < 1\) for multiplicative uncertainty | stricter than nominal performance and stricter than robust stability |

## adaptive-control

Added in B7 for `adaptive`. \(\gamma\) is the adaptation gain, not a lead ratio. \(\varepsilon\) is the prediction error, not the tracking error \(e = r - y\). \(\hat{\theta}\) is a parameter estimate, not the state estimate \(\hat{x}\).

| symbol | meaning | aliases |
|---|---|---|
| \(\hat{\theta}\) | parameter estimate used inside the controller | |
| \(\gamma\) | adaptation gain | |
| \(\varepsilon\) | prediction error \(y - \hat{y}\) | |
| certainty equivalence | build the control law from \(\hat{\theta}\) as if the estimate were the true parameter | |

## gaussian-vectors

Added in B8 for `gaussian-random-vectors`. \(x\) here is a random vector. In state-space, \(x\) is the state. A sentence that uses both says which.

| symbol | meaning | aliases |
|---|---|---|
| \(\mu\) | mean \(\mathbb{E}[x]\) | |
| \(P\) | covariance \(\mathbb{E}[(x-\mu)(x-\mu)^T]\) | this \(P\) is not the plant and not the Lyapunov certificate |
| \(A P A^T\) | covariance of \(A x\) when \(A\) is deterministic | a constant shift of \(x\) does not change \(P\) |

## kalman-filter

Added in B8 for `kalman`. The model is discrete. \(L_k\) is the filter gain. It is not the observer polynomial gain, and it is not the loop transfer. \(Q\) and \(R\) are noise covariances, not the regulator weights in the LQR area. \(P_{k|k-1}\) is the predicted error covariance.

| symbol | meaning | aliases |
|---|---|---|
| \(x_{k+1} = A x_k + w_k\) | state model | \(w_k\) is process noise |
| \(y_k = C x_k + v_k\) | measurement model | \(v_k\) is measurement noise |
| \(Q, R\) | covariances of \(w_k\) and \(v_k\) | |
| predict | \(\hat{x}_{k|k-1} = A \hat{x}_{k-1|k-1}\), \(P_{k|k-1} = A P_{k-1|k-1} A^T + Q\) | a known input is added to the state predict and does not enter \(P\) |
| \(L_k\) | filter gain \(P_{k|k-1} C^T (C P_{k|k-1} C^T + R)^{-1}\) | alias \(K_k\). Not the state-feedback row |
| update | \(\hat{x}_{k|k} = \hat{x}_{k|k-1} + L_k (y_k - C \hat{x}_{k|k-1})\), \(P_{k|k} = (I - L_k C) P_{k|k-1}\) | the simplified covariance update uses this \(L_k\). The recursive least-squares reading uses this same update and does not introduce a second gain symbol. Added in NB9 |

## lqr

Added in B8 for `lqr`. \(Q\) and \(R\) are cost weights. They are not the noise covariances in the Kalman area. \(P\) is the solution of the algebraic Riccati equation, not the Lyapunov certificate, though the two equations share a shape. \(K\) is the state-feedback row from that \(P\).

| symbol | meaning | aliases |
|---|---|---|
| \(\int_0^{\infty} (x^T Q x + u^T R u)\, dt\) | infinite-horizon quadratic cost | |
| \(A^T P + P A - P B R^{-1} B^T P + Q = 0\) | algebraic Riccati equation | |
| \(K = R^{-1} B^T P\) | optimal gain | |

## mpc

Added in B8 for `mpc`. \(N\) is the horizon in samples. \(T\) in this area is the sample period only when a sentence is computing a look-ahead time; the discrete-time area also uses \(T\).

| symbol | meaning | aliases |
|---|---|---|
| \(N\) | number of steps in the horizon | |
| receding horizon | apply the first computed input, then build the problem again at the next sample | |
| \(u_{\min}, u_{\max}\) | bounds on the command inside that finite problem | |

## finite-horizon

Added for `finite-horizon-sequence`. \(N\) is the same horizon length as in the mpc area. This area does not apply only the first input. That habit stays with `mpc`. Stage costs of a transcribed grid stay with `trajectory-optimization`.

| symbol | meaning | aliases |
|---|---|---|
| \(u_0,\ldots,u_{N-1}\) | the decision, a finite list of inputs | a state list \(x_0,\ldots,x_N\) is the same kind of decision |
| \(\sum_k \ell_k\) | the cost, a sum of one term per step | not a product of the stage terms |
| \(x_{k+1} = f(x_k, u_k)\) | dynamics written as constraints | a sequence that breaks the update is infeasible |

## separation

Added in B8 for `separation`. \(K\) and \(L\) keep the meanings from state-feedback and observer.

| symbol | meaning | aliases |
|---|---|---|
| \(u = -K \hat{x}\) | output feedback through an estimate | |
| eigenvalue split | the joint eigenvalues are those of \(A-BK\) and those of \(A-LC\), when the observer model matches the plant | separation |

## integral-action

Added in B8 for `integral-action`. \(\xi\) is the integrator state. It is not a schedule variable and not a damping ratio.

| symbol | meaning | aliases |
|---|---|---|
| \(\dot{\xi} = r - y\) | integrator on the tracking error | |
| \(u = -K x + k_i \xi\) | state feedback plus the integrator gain | \(k_i > 0\) raises the command when \(\xi\) has accumulated a positive error on a positive-gain plant |

## feedback-linearization

Added in B8 for `fb-linearization`. This is not the Jacobian in the linearization area.

| symbol | meaning | aliases |
|---|---|---|
| \(\dot{x} = f(x) + g(x) u\) | control-affine model | |
| \(u = (v - f(x))/g(x)\) | input that leaves \(\dot{x} = v\), where \(g(x) \neq 0\) | |
| \(v\) | new input, designed as a linear state feedback | |

## gain-scheduling

Added in B8 for `gain-scheduling`. \(\rho\) is the measured schedule. It is not the adaptation gain \(\gamma\).

| symbol | meaning | aliases |
|---|---|---|
| \(\rho\) | measured schedule variable | |
| \(K(\rho)\) | controller gain interpolated from designs at fixed values of \(\rho\) | frozen at one \(\rho\), this is one linear controller |

## two-degree-of-freedom

Added in B8 for `gen-controller`. \(F\) is the feedforward gain from the reference. The feedforward area uses the same letter for a prefilter.

| symbol | meaning | aliases |
|---|---|---|
| \(u = F r - K \hat{x}\) | command with a reference term and an estimate term | two degrees of freedom |
| \(F\) | gain chosen so a constant reference is matched in steady state | does not move the eigenvalues of \(A-BK\) |

## calculus

Added for the single-variable and multivariable calculus skills. A vector written \(\mathbf{v}\) is the geometric vector, and the control input stays \(u\). The gradient \(\nabla f\) is the same symbol the optimization skills use. The Jacobian matrix of a derivative is the one in `jacobian-chain-rule`; the absolute value of its determinant is the scale factor in a change of variables.

| symbol | meaning | aliases |
|---|---|---|
| \(f\), \(x\), \(a\) | a single-variable function, the input, and a chosen point | |
| \(\lim_{x\to a} f(x)\) | the limit of \(f\) at \(a\), when that number exists | one-sided limits write \(x\to a^+\) or \(x\to a^-\) |
| \(f'(a)\), \(\dfrac{dy}{dx}\) | the derivative at \(a\) | difference quotient before the limit |
| \(\int_a^b f(x)\,dx\) | the definite integral | an antiderivative is \(F\), with \(F'=f\) |
| \(a_n\), \(\sum a_n\) | a sequence and a series | partial sums decide convergence |
| \(R\) | radius of convergence of a power series | not a reference and not a resistor |
| \(r\), \(\theta\) | polar radius and angle | |
| \(\mathbf{v}\), \(\lVert\mathbf{v}\rVert\) | a vector and its magnitude | unit vector \(\mathbf{v}/\lVert\mathbf{v}\rVert\) |
| \(\mathbf{u}\cdot\mathbf{v}\), \(\mathbf{u}\times\mathbf{v}\) | dot product and cross product | |
| \(\mathbf{r}(t)\) | a space curve | velocity \(\mathbf{r}'(t)\) |
| \(\partial f/\partial x\), \(\nabla f\) | a partial derivative and the gradient | |
| \(\mathbf{F}\) | a vector field | not the feedforward gain in `two-degree-of-freedom` |
| \(\nabla\times\mathbf{F}\), \(\nabla\cdot\mathbf{F}\) | curl and divergence | |

## linear-algebra-course

Added for the linear-algebra skills. The letters \(A\) and \(\lambda\) stay as in the linear-algebra area. This block adds the words those skills use for reduction, subspaces, and coordinates.

| symbol | meaning | aliases |
|---|---|---|
| pivot | a leading nonzero entry after row reduction | a missing pivot is a free variable |
| \(N(A)\) | null space, the solutions of \(Ax=0\) | kernel |
| \(\mathrm{Col}(A)\) | column space | the range of the map \(x\mapsto Ax\) |
| rank, nullity | number of pivots, and number of free variables | rank plus nullity is the number of columns |
| \([x]_{\mathcal{B}}\) | coordinate list of \(x\) in a basis \(\mathcal{B}\) | |
| change of basis | the matrix that converts one coordinate list into another | |
| \(\mathrm{proj}_{W} v\) | orthogonal projection of \(v\) onto a subspace \(W\) | not the nearest point of a general convex set |
| quadratic form | \(x^{T}Ax\) with \(A\) symmetric | cross terms disappear in an orthonormal eigenbasis |

## fourier-series

Added for the Fourier-series skills. \(n\) here is the mode number, not a sample count.

| symbol | meaning | aliases |
|---|---|---|
| \(a_0, a_n, b_n\) | constant, cosine, and sine coefficients of a periodic function | integrals of the function against those modes |
| even extension | the periodic extension that keeps only cosines | an odd extension keeps only sines |


The constant term \(a_0\) is the average over a period, and the synthesis uses that constant term, not twice the average. The complex coefficients use the same average as \(c_0\).

| symbol | meaning | aliases |
|---|---|---|
| \(c_k\) | \(\frac1T\int_T x(t)e^{-jk\omega_0 t}\,dt\), with \(\omega_0=2\pi/T\) | synthesis is \(\sum_k c_k e^{jk\omega_0 t}\) |
| \(c_0\) | the average of \(x\) over a period | the constant term \(a_0\) |
| \(k\ge 1\) | the cosine coefficient is \(c_k+c_{-k}\) and the sine coefficient is \(j(c_k-c_{-k})\) | |

## linear-odes

Added for first-order linear systems. The scalar second-order symbols stay with the calculus skills and with second-order systems.

| symbol | meaning | aliases |
|---|---|---|
| \(x'=Ax\) | a homogeneous constant-coefficient system | a higher-order equation becomes one of these by taking the unknown and its derivatives as coordinates |
| node, saddle, spiral, center | the origin of a planar linear system, read from the eigenvalues | a nonlinear portrait is a different skill |

## classical-mechanics

Added for the mechanics skills. \(m\), \(F\), and \(t\) stay as in physical models when the sentence is about a mass. Here \(a\) is acceleration, not a matrix. Physics 7A batch 2 adds the gravitation, impulse, center-of-mass, and rigid-rotation rows. Physics 7A batch 3 adds angular momentum, statics, fluids, oscillators, and waves.

| symbol | meaning | aliases |
|---|---|---|
| \(x, v, a\) | position, velocity, and acceleration on a line | \(a\) is not a matrix in this area |
| \(F=ma\) | net force equals mass times acceleration | |
| \(W\) | work of a force | not the weight matrix of a penalty |
| \(K, U\) | kinetic energy and potential energy | |
| \(p\) | linear momentum | not a pole |
| \(\tau, I, \omega, L\) | torque, moment of inertia, angular velocity, angular momentum | \(L\) is not a loop transfer in this area. \(\omega\) is angular speed, not a driving frequency, unless the sentence is about an oscillator |
| \(P, \rho, v\) | fluid pressure, density, and flow speed | \(P\) is not a covariance |
| \(g\) | gravitational acceleration near the ground, \(9.80\,\mathrm{m/s^2}\) downward when a problem states that value | added for physics7a-b1. Upward positive means \(a_y=-g\) |
| \(\mu_s,\mu_k\) | static and kinetic friction coefficients | static friction adjusts up to \(\mu_s N\); kinetic friction has magnitude \(\mu_k N\) |
| \(N\) | normal force, perpendicular to the surface and away from it | |
| \(a_c=v^2/r\) | centripetal acceleration, toward the center | also \(\omega^2 r\) with \(\omega=v/r\) |
| \(K=\frac12 mv^2\) | kinetic energy | |
| \(U=mgy\) | gravitational potential, zero at the stated height, \(y\) upward | |
| \(U=\frac12 kx^2\) | spring potential, zero at the unstretched position | |
| \(W=\int F_x\,dx\) | work of a force along a line | constant force: \(W=\vec F\cdot\Delta\vec r\) |
| \(E=K+U\) | mechanical energy | conserved when every force that does work is conservative, or does no work |
| \(F = GMm/r^2\) | gravitational force magnitude between two point masses | attractive, along the line of centers. Added for physics7a-b2 |
| \(G\) | gravitational constant | a problem that needs a value states \(6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\) |
| \(U=-GMm/r\) | interaction energy of two point masses, zero at infinite separation | added for physics7a-b2. With outward positive, \(F_r=-dU/dr\) |
| \(g=GM/R^2\) | gravitational acceleration at distance \(R\) from the center | near the surface, for \(h\ll R\), the energy change is \(mgh\) with this \(g\) |
| \(v=\sqrt{GM/r}\) | speed of a circular orbit | period \(T=2\pi\sqrt{r^3/GM}\) |
| \(J=\Delta p\) | impulse equals the change in linear momentum | \(J=\int F\,dt\) |
| \(x_{\mathrm{cm}}\) | center-of-mass coordinate | \(v_{\mathrm{cm}}=P/M\) and \(a_{\mathrm{cm}}=F_{\mathrm{ext}}/M\) |
| \(\theta,\alpha\) | angle and angular acceleration | \(\omega=d\theta/dt\) and \(\alpha=d\omega/dt\). Arc length \(s=r\theta\) needs \(\theta\) in radians |
| \(v=\omega r\) | tangential speed | \(\omega\) in rad/s. Tangential acceleration \(a_t=\alpha r\) |
| \(\tau=rF\sin\phi\) | torque magnitude about an axis | \(\phi\) is the angle between the position from the axis and the force. Counterclockwise is positive when the problem says so |
| \(I=\sum mr^2\) | moment of inertia about an axis | solid disk or cylinder about its axis \(\frac12 MR^2\); thin rod about its center \(\frac1{12}ML^2\); thin hoop about its axis \(MR^2\); solid sphere about a diameter \(\frac25 MR^2\) |
| \(\tau_{\mathrm{net}}=I\alpha\) | rotational second law | \(\tau\) and \(I\) about the same fixed axis |
| \(I=I_{\mathrm{cm}}+Md^2\) | parallel-axis shift | \(d\) is the distance between the parallel axes. Added for physics7a-b2 |
| \(L=I\omega\) | angular momentum of a rigid body about a fixed axis | particle magnitude \(rmv\sin\phi\), the same cross product as torque. Counterclockwise is positive when the problem says so. \(\tau_{\mathrm{net}}=dL/dt\). Added for physics7a-b3 |
| \(I_1\omega_1=I_2\omega_2\) | angular momentum conserved when the net external torque about that axis is zero | kinetic energy is not required to stay constant |
| \(\sum F=0\), \(\sum\tau=0\) | static equilibrium of a rigid body | both are required. A uniform beam's weight acts at its center |
| \(P=P_0+\rho g h\) | absolute pressure in a liquid at rest | gauge pressure is \(\rho g h\). \(h\) is the depth below the free surface |
| \(F_B=\rho_{\mathrm{fluid}}Vg\) | buoyant force, upward | \(V\) is the displaced volume. A floating body displaces its own weight of fluid |
| \(A_1 v_1=A_2 v_2\) | steady volume flow of an incompressible fluid | volume flow rate \(Q=Av\) |
| \(P+\frac12\rho v^2+\rho g y\) | Bernoulli sum, constant along a steady streamline | \(y\) upward. Same-height, higher speed means lower pressure. An open surface has gauge pressure zero |
| \(\omega=\sqrt{k/m}\) | angular frequency of a mass on a spring | period \(T=2\pi/\omega\). Released from rest at \(x=A\) gives \(x=A\cos(\omega t)\). \(v_{\max}=\omega A\) |
| \(E=\frac12 k A^2\) | total energy of a harmonic oscillator | spring energy \(\frac12 kx^2\). Kinetic energy is the remainder |
| \(T=2\pi\sqrt{L/g}\) | small-angle period of a simple pendulum | \(\sin\theta\approx\theta\) with \(\theta\) in radians. Independent of the mass |
| \(v=f\lambda\) | traveling-wave speed | also \(\omega/k\), with \(k=2\pi/\lambda\) and \(\omega=2\pi f\). \(f(x-vt)\) travels toward \(+x\) |
| \(v=\sqrt{T/\mu}\) | wave speed on a string | \(\mu\) is mass per length. \(T\) here is tension, not a period, when the sentence is about the string |
| \(y=y_1+y_2\) | superposition | in phase, amplitudes add. Opposite phase, they subtract. Same-frequency result \(\sqrt{A_1^2+A_2^2+2A_1A_2\cos\phi}\) |
| node spacing \(\lambda/2\) | standing wave from equal opposite traveling waves | an antinode amplitude is twice one traveling amplitude. Node to nearest antinode is \(\lambda/4\) |
| \(f_n=nv/(2L)\) | frequencies of a string fixed at both ends | \(n=1,2,3,\ldots\). The fundamental wavelength is \(2L\) |
| sound | a longitudinal pressure wave | speed is set by the medium. In a fluid, \(v=\sqrt{B/\rho}\). Wavelength is still \(v/f\) |
| \(I=P/(4\pi r^2)\) | intensity from a small source that radiates equally in every direction | level \(\beta=10\log_{10}(I/I_0)\) with \(I_0=1.00\times 10^{-12}\,\mathrm{W/m^2}\) |
| \(f(v\pm v_o)/(v\pm v_s)\) | Doppler shift for sound | \(v_o\) positive when the observer moves toward the source (numerator). \(v_s\) positive when the source moves toward the observer (subtract in the denominator) |

## thermodynamics

Added for the heat skills. \(W\) is work done by the system. \(Q\) is heat added to the system. Neither is a noise covariance.

| symbol | meaning | aliases |
|---|---|---|
| \(T\) | absolute temperature | not a sample period in this area |
| \(pV=nRT\) | ideal gas | \(R\) is the gas constant, not a resistor, when the sentence is about a gas |
| \(\Delta U=Q-W\) | the first law, with \(W\) the work done by the system | |
| \(S\) | entropy | not a sensitivity function in this area |
| \(1-T_c/T_h\) | Carnot efficiency | both temperatures absolute |

## electromagnetism

Added for the electricity and magnetism skills. \(R\), \(L\), and \(C\) stay the resistance, inductance, and capacitance of the physical-models area when the sentence is about a circuit. \(V\) here is electric potential, not a Lyapunov function.

| symbol | meaning | aliases |
|---|---|---|
| \(q, I\) | charge and current | \(I\) is not a moment of inertia in this area |
| \(E, \Phi_E\) | electric field and electric flux | |
| \(V\) | electric potential | the field points downhill |
| \(C, R\) | capacitance and resistance | |
| \(B, \Phi_B\) | magnetic field and magnetic flux | |
| \(\mathcal{E}\) | induced emf | |
| \(L\) | inductance | not a loop transfer in this area |
| \(\tau=RC\), \(\tau=L/R\) | charging time and current-rise time | not a torque in this area |

## electromagnetic-waves

Added for the traveling electromagnetic wave. \(E\) and \(B\) here are the wave fields. They are not the electric field of a static charge and not the magnetic field of a steady wire, except as the fields that obey the same Maxwell equations. \(c\) is the vacuum speed.

| symbol | meaning | aliases |
|---|---|---|
| \(c\) | vacuum wave speed \(1/\sqrt{\mu_0\varepsilon_0}\) | |
| \(E_0, B_0\) | electric and magnetic amplitudes | \(B_0 = E_0/c\) |
| intensity | average power per area | proportional to \(E_0 B_0\) |
| radiation pressure | intensity over \(c\) when the wave is absorbed | twice that when the wave reflects straight back |

## geometric-optics

Added for rays, refraction, and thin lenses. Angles are measured from the normal. A real image has a positive image distance.

| symbol | meaning | aliases |
|---|---|---|
| \(n\) | index of refraction | wave speed \(c/n\) |
| \(n_1\sin\theta_1 = n_2\sin\theta_2\) | Snell's law | |
| \(\theta_c\) | critical angle, \(\sin\theta_c = n_2/n_1\) with \(n_1 > n_2\) | |
| \(1/s + 1/s' = 1/f\) | thin-lens equation | \(s\) object distance, \(s'\) image distance, \(f\) focal length |
| \(m = -s'/s\) | lateral magnification | negative when the image is inverted |

## wave-optics

Added for interference, diffraction, and polarization. \(\lambda\) is the wavelength. It is not an eigenvalue in this area.

| symbol | meaning | aliases |
|---|---|---|
| \(d\sin\theta = m\lambda\) | bright double-slit condition | \(m\) a whole number |
| \(\Delta y = \lambda L/d\) | fringe spacing on a distant screen | |
| \(a\sin\theta = m\lambda\) | dark single-slit condition | \(m\) a nonzero whole number, \(a\) the slit width |
| Rayleigh | just resolved when one peak sits on the other's first minimum | |
| Malus | transmitted intensity \(I\cos^2\phi\) | \(\phi\) is the angle between the field and the polarizer axis |

## special-relativity

Added for the inertial-frame facts and for the closing equivalence lecture. \(c\) stays the vacuum speed from the electromagnetic-wave area. \(\gamma\) is the Lorentz factor. It is not an adaptation gain.

| symbol | meaning | aliases |
|---|---|---|
| \(\gamma\) | \(1/\sqrt{1-v^2/c^2}\) | |
| time dilation | moving clocks tick slowly by \(\gamma\) | a pair of synchronized clocks |
| length contraction | a moving rod is shorter by \(\gamma\) along the motion | ends marked at one time |
| velocity addition | \((u+v)/(1+uv/c^2)\) | |
| \(E = \gamma m c^2\) | total energy | kinetic energy is \(E - mc^2\) |
| \(E^2 = (pc)^2 + (mc^2)^2\) | energy, momentum, and rest mass | |
| interval | \((c\Delta t)^2 - (\Delta x)^2\) | the same in every inertial frame |
| equivalence | a uniform gravitational field is locally a constant acceleration of the frame | |

## quantum

Added for photons, the nuclear atom, matter waves, and the one-dimensional wavefunction. \(h\) is the quantum of action. \(\hbar = h/(2\pi)\). \(E\) here is an energy, not an electric field.

| symbol | meaning | aliases |
|---|---|---|
| \(E = hf\) | energy of one photon | |
| stopping potential | the voltage that just stops the fastest photoelectrons | rises linearly with frequency above a threshold |
| Compton shift | the wavelength grows with the scattering angle | set by the electron mass |
| \(E_n \propto -1/n^2\) | hydrogen energies | \(n\) a positive integer |
| \(\lambda = h/p\) | de Broglie wavelength | |
| \(\Delta x\,\Delta p \ge \hbar/2\) | uncertainty principle | |
| \(\lvert\psi\rvert^2\) | probability density | the total probability is one |
| infinite well | energies proportional to \(n^2\), sine wavefunctions that vanish at the walls | |
| tunneling | transmission through a barrier taller than the energy | falls as the barrier gets taller or thicker |

## discrete-signals

Added for a signal read as a list, a discrete harmonic expansion, a ranking vector, and a discrete state update. \(N\) is the period in samples. It is not the horizon length from model predictive control unless a sentence says so. \(A\) in the state update is the state matrix, the same role as in the state-space area.

| symbol | meaning | aliases |
|---|---|---|
| period \(N\) | the smallest positive shift that restores a discrete signal | |
| harmonic coefficient | inner product of one period with a complex exponential, divided by \(N\) | |
| Parseval | the sum of squared samples equals \(N\) times the sum of squared coefficient magnitudes | |
| link matrix | a column-stochastic matrix of transitions | the ranking is its positive eigenvector |
| \(x_+ = Ax + Bu\) | discrete state update | the free response is \(A^n x_0\) |

## ideal-opamp

Added for the ideal constraints and the resistor circuits that use them. The transistor small-signal model stays on the op-amp model skill.

| symbol | meaning | aliases |
|---|---|---|
| ideal constraints | both input currents are zero, and the two input voltages are equal, when the output is finite | |
| noninverting gain | \(1 + R_2/R_1\) | |
| integrator | output proportional to the running integral of the input | scale \(1/(RC)\) |

## transistor-switch

Added for the on/off model used before the full device equations. Threshold voltage, the square law, and the triode equation stay on the device skills.

| symbol | meaning | aliases |
|---|---|---|
| on state | a small resistance between the other two terminals | |
| off state | no current | |
| complementary inverter | one device pulls the output up and the other is off | the output is the opposite of the input |

## sets-and-proofs

Added for membership, connectives, and proofs. \(P\) and \(Q\) are propositions. This \(n\) is a whole number, not a refractive index.

| symbol | meaning | aliases |
|---|---|---|
| \(x \in A\) | \(x\) is an element of \(A\) | |
| \(A \subseteq B\) | every element of \(A\) is in \(B\) | |
| \(A \cup B\), \(A \cap B\) | union and intersection | |
| \(\neg P\), \(P \wedge Q\), \(P \vee Q\) | not, and, or | |
| \(P \Rightarrow Q\) | implication | equivalent to \(\neg Q \Rightarrow \neg P\) |
| \(\forall\), \(\exists\) | every, some | negating swaps them and negates the inner claim |

## congruences

Added for remainders, inverses, and polynomials used as codes. \(m\) is the modulus. It is not a mass.

| symbol | meaning | aliases |
|---|---|---|
| \(a \equiv b \pmod{m}\) | \(m\) divides \(a-b\) | remainder in \(\{0,\ldots,m-1\}\) |
| \(\gcd(a,b)\) | greatest common divisor | |
| inverse | \(a b \equiv 1 \pmod{m}\) | exists when \(\gcd(a,m)=1\) |
| degree \(d\) | at most \(d\) roots | \(d+1\) points with distinct inputs fix one polynomial of degree at most \(d\) |

## graphs

Added for undirected graphs and stable matchings. This graph is vertices and edges, not a plot and not a computational graph.

| symbol | meaning | aliases |
|---|---|---|
| degree | number of edges that touch a vertex | the degrees add to twice the number of edges |
| path | a walk that does not repeat a vertex | |
| tree | connected and has no cycle | one fewer edge than vertices |
| \(v-e+f=2\) | a connected plane drawing | \(v\) vertices, \(e\) edges, \(f\) faces |
| blocking pair | two people who both prefer each other to their assigned partners | |
| \(G(n,p)\) | \(n\) vertices, each undirected edge included independently with probability \(p\) | Added for `erdos-renyi-random-graph` |
| giant component | for \(p=c/n\) and \(c>1\), one component holds a fraction tending to the unique root \(\rho\in(0,1]\) of \(\rho=1-e^{-c\rho}\) | for \(c<1\) the largest component is proportional to \(\log n\), with probability tending to 1 |
| connectivity threshold | for \(p=(\log n+c)/n\), the probability of being connected tends to \(e^{-e^{-c}}\) | |

## infinity

Added for comparing infinite sets and for the limits of programs and proofs.

| symbol | meaning | aliases |
|---|---|---|
| bijection | pairs every element of each set with one element of the other | |
| countable | the elements can be listed in one sequence | |
| power set | the set of all subsets | strictly larger than the set itself |

## probability

Added for finite and continuous probability. \(E\) here is expectation, not energy and not an electric field. \(\lambda\) is a rate or a Poisson mean, not an eigenvalue, unless the sentence says eigenvalue.

| symbol | meaning | aliases |
|---|---|---|
| \(P(A)\) | probability of event \(A\) | nonnegative and the whole space sums to 1 |
| \(P(A\mid B)\) | probability of \(A\) given \(B\) | \(P(A\cap B)/P(B)\) |
| \(E[X]\) | expectation of a random variable | sum of value times probability |
| \(\mathrm{Var}(X)\) | expected square gap from the mean | \(E[X^2]-(E[X])^2\) |
| \(\mathrm{Cov}(X,Y)\) | \(E[XY]-E[X]E[Y]\) | |
| correlation | covariance divided by the two standard deviations | between \(-1\) and \(1\) |
| density \(f\) | probability of an interval is the integral of \(f\) | \(f\ge 0\) and the total integral is 1 |


The moment generating function and the characteristic function are added here. Expectation, variance, and density stay as above. Logarithms in the entropy skills are base 2 when the unit is a bit. Any base greater than 1 leaves the inequalities unchanged if every term uses that same base.

| symbol | meaning | aliases |
|---|---|---|
| \(M(t)=E[e^{tX}]\) | moment generating function, where the expectation is finite | an open interval around 0 gives every moment, and \(M^{(k)}(0)=E[X^k]\) |
| \(\varphi(t)=E[e^{itX}]\) | characteristic function | finite for every real \(t\) |
| independent sum | moment generating functions multiply, and characteristic functions multiply | on the intersection of the domains |
| convergence in probability | for every \(\varepsilon>0\), the probability of a deviation past \(\varepsilon\) goes to 0 | almost-sure convergence implies this, and the converse is false |
| Chernoff | \(P(X\ge a)\le e^{-ta}M(t)\) for \(t>0\), then the infimum over such \(t\) | not the union bound |
| joint mass | probability of each pair of discrete values | marginals by summing one coordinate. Independence is the product of the marginals. Added for `joint-probability-mass` |
| derived density | \(f_X(x)/\lvert g'(x)\rvert\) at each smooth preimage of \(y=g(x)\) | a discrete variable instead adds the masses of the preimages. Added for `derived-distribution` |
| random sum | \(S=X_1+\cdots+X_N\), with \(S=0\) when \(N=0\) | \(E[S]=E[N]E[X]\) when \(N\) is independent of the copies and both means are finite. \(E[e^{tS}]=E[M(t)^N]\) when \(M(t)=E[e^{tX}]\) is finite. Added for `random-sum` |
| strong law | the sample average of independent copies with a finite mean converges almost surely | the weak law in this tree is convergence in probability under a finite variance. Almost-sure convergence implies convergence in probability. Added for `strong-law-of-large-numbers` |
| p-value | the null probability of a statistic at least as extreme as the one observed | rejecting at level \(\alpha\) has false-alarm probability at most \(\alpha\). Not the probability that the null is true. Added for `significance-test` |

## markov-chains

Added for a finite-state chain. The transition matrix is column-stochastic here: a column is the next-state distribution from one state. It is not the link matrix of a ranking unless a sentence says so.

| symbol | meaning | aliases |
|---|---|---|
| \(P_{ij}\) | probability of moving from \(j\) to \(i\) | |
| stationary \(\pi\) | \(\pi = P\pi\) | a distribution the step leaves fixed |
| hitting time | expected steps to reach a state | |


The column convention is unchanged: \(P_{ij}\) is the probability of moving from \(j\) to \(i\), and one step replaces a distribution \(p\) by \(Pp\). Continuous time uses the same direction.

| symbol | meaning | aliases |
|---|---|---|
| detailed balance | \(\pi_j P_{ij}=\pi_i P_{ji}\) | implies \(\pi=P\pi\), and the converse is false |
| recurrent | the probability of returning is 1 | a finite irreducible chain has every state recurrent |
| \(Q\) | rate matrix, nonnegative off the diagonal, columns sum to 0 | \(Q_{ij}\) for \(i\neq j\) is the rate from \(j\) to \(i\), and \(p'=Qp\) |
| Poisson process of rate \(\lambda\) | independent counts, and a Poisson count of mean \(\lambda t\) on an interval of length \(t\) | interarrival times are exponential of rate \(\lambda\) |
| single server | stationary only for arrival rate strictly below service rate | \(\rho=\lambda/\mu\), and \(P(N=k)=(1-\rho)\rho^k\) |
| uniformization | \(P=I+Q/\lambda\) when every exit rate is at most a finite \(\lambda\) | column-stochastic. The continuous-time chain is this discrete chain read on a rate-\(\lambda\) Poisson process. A state is recurrent for the continuous-time chain exactly when it is recurrent for \(P\). Added for `uniformization` |
| hidden Markov model | the state is a Markov chain, and the observation at a time depends only on the state at that time | observations need not be independent of each other. Added for `hidden-markov-model` |
| Viterbi score | \(e_j(y_t)\max_i \delta_{t-1}(i)\, P_{ji}\) | \(P_{ji}\) is the probability of moving from \(i\) to \(j\), the column convention. The stored predecessors recover a most likely path, not the sequence of marginal modes. Added for `viterbi-algorithm` |

## program-evaluation

Added for calls, scope, and recursion. A frame is a map from names to values. It is not a coordinate frame.

| symbol | meaning | aliases |
|---|---|---|
| call | evaluate the operator and the operands, then apply | |
| frame | bindings created by one call | lookup starts here |
| lexical parent | the frame where the function was defined | |
| recursive process | deferred work grows with the input | an iterative process keeps a fixed set of names |

## program-data

Added for lists, trees, mutation, growth, and search. A tree here is a label plus child trees, not an undirected graph with no cycle.

| symbol | meaning | aliases |
|---|---|---|
| index | position in an indexable list | a linked list reaches a position by following pairs |
| alias | two names for one object | |
| order of growth | how the step count grows with the input, ignoring constant factors | |
| successor | a state reached in one action | |

## relational-queries

Added for tables. A key identifies a row. It is not a cryptographic key unless a sentence says so.

| symbol | meaning | aliases |
|---|---|---|
| filter | keep rows that satisfy a predicate | |
| join | pair rows whose key columns match | |
| group | compute an aggregate inside each key | |

## data-structures

Added for lists, trees, graphs, and sorts beyond the pair representation. A binary search tree is an ordered tree of keys. It is not an undirected graph with no cycle. \(\Theta\) ignores constant factors from both sides. Big-O is only the upper side.

| symbol | meaning | aliases |
|---|---|---|
| sentinel | a node that holds no list element | the empty list still has it |
| amortized cost | total cost of a sequence divided by the number of operations | one operation may cost more |
| \(\alpha(n)\) | inverse Ackermann factor in the disjoint-set bound | at most 4 up to \(2^{65536}\) elements |
| heap index | children of index \(i\) are \(2i+1\) and \(2i+2\), root at 0 | |
| load factor | number of keys divided by number of buckets | |

## machine-numbers

Added for fixed-width integers and binary floating point. The high bit of a two's-complement word is negative. A normal floating-point number hides a leading 1.

| symbol | meaning | aliases |
|---|---|---|
| unsigned | bits \(0\) through \(n-1\) have places \(2^0\) through \(2^{n-1}\) | range \(0\) to \(2^n-1\) |
| two's complement | high bit has place \(-2^{n-1}\) | range \(-2^{n-1}\) to \(2^{n-1}-1\) |
| wrap | \(n\)-bit arithmetic modulo \(2^n\) | one past the maximum is the minimum |
| bias | amount subtracted from the stored exponent | 127 in binary32, 1023 in binary64 |
| subnormal | exponent field all zeros, no hidden 1 | power \(2^{1-\mathrm{bias}}\) |

## program-memory

Added for addresses and lifetimes. A pointer stores an address. It is not a name bound to an object.

| symbol | meaning | aliases |
|---|---|---|
| pointer | an address of a location | null denotes no location |
| element step | adding \(k\) moves \(k\) elements, not \(k\) bytes | |
| stack lifetime | a local ends when its call returns | |
| heap block | storage that lasts until it is freed | free the pointer once |

## instruction-set

Added for a RISC-V integer core. \(x0\) is zero. The PC is the address of the instruction being fetched. An immediate is sign-extended unless a sentence says it is an upper immediate.

| symbol | meaning | aliases |
|---|---|---|
| \(x0\) | the register that reads as zero | writes are ignored |
| PC | address of the current instruction | the next sequential address is PC + 4 |
| jal | writes PC + 4 and sets the PC to the target | the return uses the saved address |
| LUI | writes a 20-bit immediate into bits 12–31 | AUIPC adds that shift to the PC |

## digital-systems

Added for gates, registers, and the pipeline. A register here copies on the rising clock. It is not the register file unless a sentence says so. A finite-state machine is not the linear update \(x_+ = Ax + Bu\).

| symbol | meaning | aliases |
|---|---|---|
| combinational | outputs depend only on the present inputs | no stored bit |
| setup time | the input must be stable before the capturing edge | hold time is after the edge |
| critical path | clock-to-Q, plus the longest combinational delay, plus setup | that sum is the minimum clock period |
| five stages | fetch, decode, execute, memory, writeback | one instruction finishes per cycle when nothing stalls |

## memory-hierarchy

Added for caches and address translation. The miss penalty in the access-time formula is the extra delay beyond a hit. A page offset is not translated.

| symbol | meaning | aliases |
|---|---|---|
| hit time + miss rate × miss penalty | average memory access time | the penalty is the extra delay |
| index, tag, offset | slot or set, identity check, byte inside the block | |
| compulsory, capacity, conflict | first touch, working set, set collision | a fully associative cache has no conflict misses |
| virtual page | page number translated, offset kept | |

## parallel-programs

Added for speedup and shared memory. Amdahl's fraction \(s\) is the serial part of the work. A data race is not a data hazard in a pipeline.

| symbol | meaning | aliases |
|---|---|---|
| \(1/(s+(1-s)/p)\) | speedup when fraction \(s\) stays serial and the rest scales by \(p\) | approaches \(1/s\) |
| SIMD | one instruction, several data lanes, one program counter | |
| data race | two unsynchronized accesses, at least one a write | |
| lock | owned by at most one thread | |

## continuous-time-fourier

Added for the continuous-time Fourier transform. The one-sided Laplace transform stays in the laplace area. This transform is that bilateral integral on the imaginary axis, when the axis is inside the region of convergence. Angular frequency is \(\omega\), in radians per second, not hertz.

| symbol | meaning | aliases |
|---|---|---|
| \(X(j\omega)=\int_{-\infty}^{\infty} x(t)e^{-j\omega t}\,dt\) | analysis | no factor of \(1/(2\pi)\) on this integral |
| \(x(t)=\frac{1}{2\pi}\int_{-\infty}^{\infty} X(j\omega)e^{j\omega t}\,d\omega\) | synthesis | the factor sits on the inverse |
| convolution theorem | the transform of a convolution of two absolutely integrable signals is the product of the transforms | the factor \(1/(2\pi)\) is not in this direction |
| shift | a shift by \(t_0\) multiplies the transform by \(e^{-j\omega t_0}\) | the magnitude is unchanged |
| real signal | \(X(-j\omega)\) is the conjugate of \(X(j\omega)\) | magnitude even, phase odd |
| modulation | multiplication by \(\cos(\omega_c t)\) makes \(\tfrac12 X(j(\omega-\omega_c))+\tfrac12 X(j(\omega+\omega_c))\) | |
| uncertainty | \(\sigma_t\sigma_\omega\ge 1/2\), the spreads of the normalized energies \(\lvert x(t)\rvert^2\) and \(\lvert X(j\omega)\rvert^2\) | equality for a Gaussian pulse |

The symbol \(X(-j\omega)\) above means the transform evaluated at angular frequency \(-\omega\).


## discrete-time-fourier

Added for sequences. \(\omega\) is in radians per sample. The transform is always \(2\pi\)-periodic. The harmonic coefficients of one period stay in the discrete-signals area, and those coefficients divide by the period.

| symbol | meaning | aliases |
|---|---|---|
| \(X(e^{j\omega})=\sum_n x[n]e^{-j\omega n}\) | analysis, for an absolutely summable sequence | |
| inverse | \(\frac{1}{2\pi}\) times the integral of \(X(e^{j\omega})e^{j\omega n}\) over any interval of length \(2\pi\) | |
| convolution theorem | the transform of a convolution sum is the product, when both sequences are absolutely summable | no factor of \(2\pi\) in this direction |
| length-\(N\) discrete Fourier transform | \(\sum_{n=0}^{N-1} x[n]e^{-j 2\pi kn/N}\) | \(N\) times the harmonic coefficient of period \(N\) |


## z-transform

Added for the bilateral z-transform. The unit circle is the discrete-time Fourier transform when it lies in the region of convergence. The transition matrix \(P\) is not this \(z\).

| symbol | meaning | aliases |
|---|---|---|
| \(X(z)=\sum_n x[n]z^{-n}\) | bilateral transform, where the sum converges absolutely | the region contains no pole |
| right-sided | the region is the exterior of a circle | unit circle included exactly when every pole has magnitude \(<1\), for a right-sided impulse response |
| left-sided | the region is the interior of a circle | unit circle included exactly when every pole has magnitude \(>1\), for a left-sided impulse response |
| convolution | the transform of a convolution is the product, on the intersection of the regions, when the intersection is nonempty | |


## sampling

Added for impulse-train sampling. \(T\) is the sample period, the same symbol as in discrete-time systems. The Nyquist frequency \(f_N=1/(2T)\) in hertz stays in that area. Here the cutoff is written in radians per second as \(\pi/T\).

| symbol | meaning | aliases |
|---|---|---|
| impulse train of period \(T\) | the transform of the product is \(\frac1T\sum_k X\!\left(j(\omega-k 2\pi/T)\right)\) | |
| recoverable | the copies do not overlap when \(X(j\omega)=0\) for every \(\lvert\omega\rvert\ge\pi/T\) | a transform that is nonzero at the cutoff is not this case |
| \(\operatorname{sinc}(u)=\sin(\pi u)/(\pi u)\) | reconstruction kernel, with value 1 at 0 | the ideal low-pass of gain \(T\) and cutoff \(\pi/T\) |
| decimation | \(y[n]=x[Mn]\) has transform \(\frac1M\sum_{k=0}^{M-1} X\!\left(e^{j(\omega-2\pi k)/M}\right)\) | the terms are disjoint only when \(X\) vanishes for \(\pi/M\le\lvert\omega\rvert\le\pi\) |


## estimation

Added for likelihood, posterior mode, and mean-square estimation. The Gaussian-residual maximizer and the Gaussian-prior ridge fit stay the skills that already have those names. This block is the general definition.

| symbol | meaning | aliases |
|---|---|---|
| likelihood | mass or density of the sample, read as a function of the parameter | a maximizer need not be unbiased |
| posterior mode | maximizes likelihood times a prior | agrees with maximum likelihood when the prior is constant on the range |
| \(E[X\mid Y]\) | the function of \(Y\) that matches \(X\) on events defined by \(Y\) | tower property \(E[E[X\mid Y]]=E[X]\) |
| minimum mean square | the minimizer over functions of \(Y\) is \(E[X\mid Y]\) | |
| best affine | \(a+BY\) whose error has mean zero and is uncorrelated with \(Y\) | equals the conditional expectation for a joint Gaussian, and not in general |
| conditional Gaussian | the conditional law is Gaussian, the mean is the best affine estimator, and the covariance does not depend on the observation | |
| orthogonality | \(E[(X-\hat X)Z]=0\) for every \(Z\) in a closed subspace | characterizes the mean-square nearest point \(\hat X\) in that subspace. Added for `hilbert-space-random-variables` |
| Yule-Walker | \(\sum_{j=1}^{k}\gamma(i-j)a_j=\gamma(i)\) for \(i=1,\ldots,k\) | \(\gamma(h)=\mathrm{Cov}(X_t,X_{t+h})\) for a centered wide-sense stationary sequence. The predictor is \(\sum_j a_j X_{n-j}\). Added for `yule-walker-equations` |


## information

Added for discrete variables. This entropy is not the thermodynamic entropy. The base of the log is 2 when the unit is a bit.

| symbol | meaning | aliases |
|---|---|---|
| \(H(X)\) | expected negative log probability of the value | nonnegative, and zero exactly for a constant |
| \(H(X\mid Y)\le H(X)\) | conditioning cannot raise entropy | |
| \(I(X;Y)=H(X)-H(X\mid Y)\) | mutual information | symmetric, nonnegative, and zero exactly at independence for a finite support |
| capacity | the maximum of \(I(X;Y)\) over the input distribution of one use of a memoryless channel | rates below it can be sent with block error going to 0, and rates above it cannot |


## continuous-probability

Added for `probability-density`, `normal-distribution`, and `general-maximum-likelihood`. \(x\) here is a continuous quantity, not a state and not a feature, unless the sentence says which.

| symbol | meaning | aliases |
|---|---|---|
| \(f\) | a density: nonnegative, and its integral over the whole line is 1 | a single point has probability 0 |
| \(\int_a^b f\) | probability of the interval from \(a\) to \(b\) | the endpoints do not change the value |
| uniform on \([a,b]\) | constant density \(1/(b-a)\) on that interval and 0 outside | the mean is the midpoint \((a+b)/2\) |
| \(\mu,\sigma^2\) | mean and variance of a normal bell | standard deviation \(\sigma>0\) is the positive square root of the variance |
| \(\frac{1}{\sigma\sqrt{2\pi}}\exp\left(-\frac{(x-\mu)^2}{2\sigma^2}\right)\) | normal density | the standard normal has \(\mu=0\) and \(\sigma=1\) |
| \((x-\mu)/\sigma\) | standard coordinate | an affine image \(a x+b\) is normal with mean \(a\mu+b\) and variance \(a^2\sigma^2\) |

## machine-learning

Added for prediction, networks, and generation. \(x\) here is a feature vector, not a state, unless the sentence is about a decision process. The empirical risk is an average on the training sample, not the expected loss on a fresh draw.

| symbol | meaning | aliases |
|---|---|---|
| \(\ell(y,\hat{y})\) | loss of one prediction against one label | nonnegative. Zero when the prediction matches in the sense the task chose |
| training sample | pairs used to fit the predictor | not an untouched estimate of expected loss |
| test sample | pairs used to estimate the expected loss of a frozen predictor | not used to choose the predictor or a setting |
| validation slice | pairs held out of training to choose a discrete setting | using the test sample for that choice spends the test sample |
| empirical risk | the average training loss | its gradient is the average of the per-example gradients |
| squared-error decomposition | noise variance, plus squared bias, plus predictor variance | this split is for squared error |
| logistic model | probability is the sigmoid of a linear score | the loss is the negative log likelihood, convex in the weights |
| logistic boundary | the predicted label flips where the linear score is zero | Euclidean distance is the absolute score divided by the Euclidean norm of the weights, when that norm is positive |
| logistic gradient | average of (predicted probability minus the label) times the feature vector | no closed-form zero in general |
| rectified linear unit | zero on negatives and the identity on positives | derivative 0 or 1 off the kink |
| fan-in | for independent mean-zero weights and input variance \(1\), weight variance \(1\) over the fan-in keeps a linear pre-activation variance at \(1\). A tanh unit near zero uses the same rule. A rectified linear unit of a symmetric pre-activation has second moment half the pre-activation second moment, so weight variance \(2\) over the fan-in keeps that output second moment at \(1\) | the factor \(2\) does not keep the pre-activation variance at \(1\). Updated for the feedforward batch |
| feedforward layer | \(h=\varphi(Wx+b)\), with \(\varphi\) applied to one coordinate at a time | a stack of these maps. One affine map is the depth-one case. Added for the feedforward batch |
| softmax loss | \(p_k=\exp(s_k)/\sum_j\exp(s_j)\), and the loss on class \(c\) is \(-\log p_c\) | an unrestricted real target uses squared error \((\hat y-y)^2\). Added for the feedforward batch |
| layer weight gradient | outer product of the pre-activation gradient \(\delta\) with the layer input, entry \(\delta_i x_j\) | \(\delta\) is the upstream gradient times the local derivative of \(\varphi\). Reverse mode on that one layer. Added for the feedforward batch |
| batch normalization | subtract the minibatch mean and divide by the square root of the average squared deviation, then apply a learned scale and shift | prediction uses running training estimates, not the statistics of one new example. Added for the feedforward batch |
| inverted dropout | keep a unit with probability \(p\) and scale it by \(1/p\) during training. The mask has expectation \(p\), so the expected scaled output equals the unmasked value | at prediction time every unit is kept, with no extra scale |
| weight decay | penalty \((\lambda/2)\) times the sum of squares of the weights, so the penalty gradient is \(\lambda\) times the weight vector. One step multiplies the weight by \((1-\eta\lambda)\) and subtracts \(\eta\) times the data gradient | the same quadratic penalty as ridge regression, on a loss that need not be linear least squares. Added for the regularization and attention batch |
| convolutional layer | dot the stored filter with every window that lies fully on the input. The filter is not flipped. With stride \(s\) and no padding, a length-\(n\) input and a width-\(k\) filter produce \(\lfloor (n-k)/s \rfloor+1\) outputs | the weight count is filter entries times input channels times output channels, and it does not grow with the number of positions. Added for the regularization and attention batch |
| pooling | replace each full window by its maximum or by its average. There are no weights | the spatial axis shortens. This is not a convolution. Added for the regularization and attention batch |
| attention | scaled score \(q\cdot k/\sqrt{d}\), softmax weight \(\exp(s_i)/\sum_j\exp(s_j)\), then the weighted sum of values | \(d\) is the key dimension. \(\exp(\ln u)=u\) for \(u>0\). Added detail for the regularization and attention batch |
| multi-head attention | each head has its own linear maps, attention runs inside the head, the head outputs are concatenated, and one output matrix mixes that concatenation | the heads are not forced to share a projection. Added for the regularization and attention batch |
| position in attention | add a vector that depends on the index, or add a score bias that depends on the offset between indices | without that, a permutation of the tokens permutes the outputs the same way. Added for the regularization and attention batch |
| discount \(\gamma\in[0,1)\) | return \(\sum_t \gamma^t r_t\) | the value is the expected return |
| REINFORCE | the expected gradient is the expected product of the return and the gradient of the log probability of the action taken | an action-independent baseline does not change that expectation |
| group mean baseline | the mean reward inside a sampled group | this baseline depends on the sampled actions, so it is not claimed to leave the gradient unbiased |
| next-token loss | the average of \(-\ln p\) over positions, where \(p\) is the conditional probability of the observed next token | same minimizer as the likelihood, the product of those conditional probabilities. Added for the tokens and decisions batch |
| post-training | a second objective, such as a preference or a reward, minimized starting from the pretrained weights on a different sample | not the same loss and not the same sample as the corpus stage |
| preference loss | \(-\ln\sigma(d)\), where \(d\) is the preferred score minus the rejected score and \(\sigma(d)=1/(1+\exp(-d))\) | equals \(\ln(1+\exp(-d))\) |
| Markov decision process | a reward of the current state and action, and a next-state distribution that depends on the past only through that pair | one action is a Markov chain. The next-state probabilities from one pair sum to 1 |
| policy value | the expected discounted return from a state under a policy | a discount strictly below 1 keeps an infinite sum finite when rewards are bounded |
| delegated objective | the discounted return of one person's scores of the joint actions | a sum of separate agent rewards that ignore the person is a different objective |
| temperature \(\tau>0\) | divide next-token logits by \(\tau\) before the softmax | \(\tau=1\) leaves the distribution unchanged. Dividing normalized log probabilities by \(\tau\) and normalizing again is the same map, because they differ from the logits by one shared shift |
| forward diffusion | multiply by a scale in \((0,1)\) and add independent Gaussian noise | after enough steps the law is close to a standard normal when the clean signal is scaled to zero. The variance-preserving choice uses noise coefficient \(\sqrt{1-s^{2}}\). From a constant, product of scales \(P\) gives mean \(P\) times the clean value and variance \(1-P^{2}\) |
| test-time samples | extra draws or a search at prediction time, with the weights held fixed | three independent draws that are each correct with probability \(p\) have majority probability \(3p^{2}(1-p)+p^{3}\). At least one correct has probability \(1-(1-p)^{n}\) |
| tool-loop budget | a positive integer step limit on model calls | a tool result is appended as the next observation and is not a weight update. The loop stops on a final answer or when the limit is hit |
| reverse-step mean | \(\bigl(\sqrt{\alpha}(1-b)\,x + \sqrt{b}(1-\alpha)\,x_{0}\bigr)/(1-\alpha b)\) | \(\alpha\) is the one-step retention and \(b\) is the previous cumulative retention. The mean equals the clean estimate when \(b=1\), including the last step of a longer schedule. On an earlier step both coefficients are positive. Training uses squared error on the noise or on the clean sample |
| pretext pairs | \(m\) unlabeled inputs, each producing \(k\) targets by a fixed function of that input | \(mk\) pairs, and none of those targets is an external annotation |
| contrastive loss | \(-\ln\bigl(\exp(p)/(\exp(p)+\sum_{i}\exp(n_{i}))\bigr)\) | \(p\) is the similarity of two views of one input. Each \(n_{i}\) is a similarity to a different input. Equals \(\ln\bigl(1+\sum_{i}\exp(n_{i}-p)\bigr)\) |
| VC-dimension | size of the largest shattered set of inputs | a set is shattered when every binary labeling is realized by some hypothesis. Infinite when no finite maximum exists. Added for `pac-learning` |
| agnostic PAC sample size | proportional to \((d+\log(1/\delta))/\varepsilon^2\) | for binary classification with no hypothesis assumed correct, finite VC-dimension \(d\) is equivalent to the existence of such a distribution-free sample size. A constant multiple is also necessary. Added for `pac-learning` |

