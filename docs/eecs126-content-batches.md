# Probability and random processes content batches

Skill graph for the course box `eecs126`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Probability and random processes. The selector label is unchanged: `Probability and Random Processes (Berkeley EECS 126)`.
- **Scope:** EECS 126 Fall 2026 course page (Anantharam), provided by Isaac, 2026-12-01. Topic scope only. The public outline and the Spring 2018 week table are not the scope.
- **After:** 65 skills in the box. 12 are new. Nineteen skills added for the earlier scope stay, and the rest were already elsewhere in the tree.
- **Schedule check:** Seventeen meetings, about 3.8 skills placed per meeting. That is above a 2-to-3 target because the early meetings place the existing probability core rather than new claims. The 12 new skills sit on the meetings that name a result this tree did not have. Every box has 5 to 8 skills.

## Topic boxes

Boxes follow the meeting order. A meeting that is one or two skills shares a box with the neighboring meeting so no box has fewer than 5 skills.

| box | title | skills |
|---|---|---|
| `eecs126/events` | Events and discrete random variables | `probability-spaces` (reused), `conditional-probability` (reused), `law-of-total-probability` (reused), `bayes-rule` (reused), `independent-events` (reused), `random-variables` (reused), `distribution-of-a-random-variable` (reused), `poisson-distribution` (reused) |
| `eecs126/expectation` | Expectation and continuous distributions | `random-variable-expectation` (reused), `linearity-of-expectation` (reused), `variance-of-a-random-variable` (reused), `variance-of-a-sum` (reused), `conditional-expectation`, `joint-probability-mass`, `probability-density` (reused) |
| `eecs126/densities` | Named densities and derived distributions | `cumulative-distribution` (reused), `exponential-distribution` (reused), `normal-distribution` (reused), `joint-density` (reused), `derived-distribution` |
| `eecs126/transforms` | Covariance, sums, and generating functions | `covariance` (reused), `correlation-coefficient` (reused), `covariance-matrix`, `sum-of-independent-variables`, `moment-generating-function`, `random-sum` |
| `eecs126/limits` | Tail bounds and limit theorems | `markov-inequality` (reused), `chebyshev-inequality` (reused), `chernoff-bound`, `modes-of-convergence`, `law-of-large-numbers` (reused), `strong-law-of-large-numbers`, `central-limit-theorem` (reused), `bernoulli-process` |
| `eecs126/markov` | Discrete-time Markov chains | `markov-chains` (reused), `transition-matrix` (reused), `stationary-distribution` (reused), `detailed-balance`, `markov-convergence` (reused), `markov-chain-classification`, `absorption-probabilities` (reused) |
| `eecs126/processes` | Continuous-time chains and random graphs | `poisson-process`, `poisson-thinning`, `continuous-time-markov-chain`, `uniformization`, `erdos-renyi-random-graph` |
| `eecs126/estimation` | Hypothesis tests and mean-square estimation | `bayes-hypothesis-test`, `neyman-pearson-test`, `hilbert-space-random-variables`, `linear-least-squares-estimator`, `mmse-estimator` |
| `eecs126/kalman` | Gaussian estimation and hidden Markov models | `gaussian-random-vectors` (reused), `gaussian-conditioning`, `yule-walker-equations`, `kalman` (reused), `hidden-markov-model`, `viterbi-algorithm` |
| `eecs126/inference` | Learning, regression, and significance | `pac-learning`, `general-maximum-likelihood`, `general-map`, `linear-least-squares` (reused), `least-squares-data-fitting` (reused), `maximum-likelihood-estimation` (reused), `logistic-regression` (reused), `significance-test` |

The random-graph meeting is one skill, so it shares the continuous-time box. Hypothesis testing is two skills, so it shares the mean-square box. PAC learning and significance testing are one skill each, so they share the inference box with the regression meeting. The Bernoulli process closes the limit-theorem box because that meeting ends with it and the discrete-time chain box is already full.

## Kept, reused, and dropped

`chernoff-bound` stays. The tail-inequality meeting is the exponential-moment bound, and this skill already depends only on the moment generating function. Markov's inequality and Chebyshev's inequality are the other two tail bounds, reused from the discrete-math core.

`detailed-balance` stays. Steady state of a discrete-time chain is the stationary distribution, and detailed balance is the standard sufficient condition for it. The skill already says the condition implies stationarity and that the converse is false. The same column convention is unchanged: entry i, j is the probability of moving from j to i.

`characteristic-function` is retired. The page names moment generating functions and does not name characteristic functions. A central-limit proof can use either transform. The existing central-limit skill is the density limit and does not gain this prerequisite. The moment generating function is the transform the page names, so the characteristic function maps to that skill.

`discrete-entropy`, `mutual-information`, and `noisy-channel-coding` are retired. They sat only in this course, and nothing else depended on them except the chain among themselves. Each maps to `random-variable-expectation`. `mm1-queue` is retired and maps to `continuous-time-markov-chain`.

`kalman-optimal-observer` leaves this course's box and stays in the dynamics course. The page names the filter, which is `kalman`, not the observer reading. `maximum-a-posteriori-estimation` leaves this box and stays in the optimization course. `general-map` is the posterior estimate. The Gaussian-prior ridge specialization is the optimization skill. `hitting-times` leaves this box and stays in the discrete-math course. Absorption stays here, and the expected hitting time remains its outside prerequisite.

The uniform density is not a new skill. `probability-density` already says a constant density on an interval is the uniform case. Continuous Bayes is not a new skill. `bayes-rule` is that identity. The exponential density is `exponential-distribution`, now in the density box. Jointly Gaussian variables stay `gaussian-random-vectors` and `gaussian-conditioning`. Mean-square estimation stays `mmse-estimator` and `linear-least-squares-estimator`. The Kalman filter stays `kalman`. Linear regression reuses `linear-least-squares` and `least-squares-data-fitting`. The Gaussian residual whose maximizer is least squares stays `maximum-likelihood-estimation`. Classification from labeled data reuses `logistic-regression`.

`law-of-large-numbers` stays the weak law, convergence in probability with a finite variance. `strong-law-of-large-numbers` is almost-sure convergence under a finite mean. `modes-of-convergence` is the definition, not a second law. `poisson-thinning` stays with the Poisson process. The page's process meetings are the definition plus the independence theorems for thinning and merging, which that skill already states.

## Outside prerequisites

The discrete-math probability skills, the normal and exponential densities, the cumulative distribution, matrix multiplication, and the exponential function are the prerequisites of the new claims. `pac-learning` uses the existing supervised-prediction skill for the definition of risk. `erdos-renyi-random-graph` uses the existing undirected-graph skill. Convolution of densities uses the existing convolution skill.

## Reverse wiring

| existing skill | prerequisite added | why |
|---|---|---|
| `poisson-process` | `exponential-distribution` | The interarrival times are exponential of the process rate. |
| `linear-least-squares-estimator` | `hilbert-space-random-variables` | The affine estimator is the projection onto the span of the constant and the observations. |
| `mmse-estimator` | `hilbert-space-random-variables` | The conditional expectation is the projection onto the functions of the observation. The orthogonality sentence in the mean-square skill is that projection. |

No new skill was added as a prerequisite of a skill in the learning course or the optimization course. `bias-variance-tradeoff` is a squared-error split, not a VC bound, and no learning-course skill states a uniform deviation over a hypothesis class. `pac-learning` therefore does not become a prerequisite there. Regression and classification are the existing skills, placed in this course's box rather than copied.

`gaussian-random-vectors`, `kalman`, and `kalman-optimal-observer` do not gain prerequisites. Those three lists are locked. The Yule-Walker equations are the stationary normal equations for a linear predictor, and they would be a natural prerequisite of the filter. That edge is not added. The two skills sit in the same box. The central limit theorem does not gain a transform prerequisite. Its statement stays the density limit.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `joint-probability-mass` | Joint probability mass functions | `distribution-of-a-random-variable`, `independent-events` |
| `derived-distribution` | Derived distributions | `cumulative-distribution`, `probability-density`, `distribution-of-a-random-variable` |
| `moment-generating-function` | The moment generating function | `random-variable-expectation`, `independent-events`, `exponential-logarithm-functions` |
| `random-sum` | A sum of a random number of variables | `moment-generating-function`, `conditional-expectation`, `independent-events` |
| `chernoff-bound` | The Chernoff bound | `moment-generating-function` |
| `modes-of-convergence` | Convergence in probability and almost surely | `probability-spaces`, `random-variable-expectation` |
| `strong-law-of-large-numbers` | The strong law of large numbers | `modes-of-convergence`, `law-of-large-numbers`, `random-variable-expectation` |
| `sum-of-independent-variables` | The density of a sum | `joint-density`, `independent-events`, `impulse-conv` |
| `covariance-matrix` | The covariance matrix | `covariance`, `matrix-vector-product` |

### B2

| id | title | prereqs |
|---|---|---|
| `markov-chain-classification` | Recurrent and transient states | `markov-chains`, `transition-matrix`, `markov-convergence` |
| `detailed-balance` | Detailed balance | `stationary-distribution`, `transition-matrix` |
| `bernoulli-process` | The Bernoulli process | `binomial-distribution`, `independent-events` |
| `poisson-process` | The Poisson process | `poisson-distribution`, `bernoulli-process`, `exponential-logarithm-functions`, `exponential-distribution` |
| `poisson-thinning` | Thinning and merging point processes | `poisson-process`, `independent-events` |
| `continuous-time-markov-chain` | Continuous-time Markov chains | `poisson-process`, `transition-matrix`, `markov-chains` |
| `uniformization` | Uniformization | `continuous-time-markov-chain`, `poisson-process` |
| `erdos-renyi-random-graph` | Erdos-Renyi random graphs | `undirected-graphs`, `independent-events` |

### B3

| id | title | prereqs |
|---|---|---|
| `hilbert-space-random-variables` | The Hilbert space of random variables | `random-variable-expectation`, `covariance` |
| `yule-walker-equations` | The Yule-Walker equations | `linear-least-squares-estimator`, `covariance-matrix` |
| `hidden-markov-model` | Hidden Markov models | `markov-chains`, `conditional-probability`, `distribution-of-a-random-variable` |
| `viterbi-algorithm` | The Viterbi recursion | `hidden-markov-model`, `transition-matrix` |
| `pac-learning` | PAC learning and the VC dimension | `supervised-learning-problem`, `independent-events` |
| `significance-test` | Significance tests and p-values | `neyman-pearson-test` |
| `bayes-hypothesis-test` | Minimum-error hypothesis test | `bayes-rule`, `conditional-probability` |
| `neyman-pearson-test` | Most powerful test of a given size | `bayes-hypothesis-test`, `probability-density` |
| `conditional-expectation` | Conditional expectation | `random-variable-expectation`, `law-of-total-probability` |

### B4

| id | title | prereqs |
|---|---|---|
| `general-maximum-likelihood` | Maximum likelihood | `probability-density`, `distribution-of-a-random-variable` |
| `general-map` | A maximum a posteriori estimate | `general-maximum-likelihood`, `bayes-rule` |
| `linear-least-squares-estimator` | Best affine estimator | `covariance-matrix`, `random-variable-expectation`, `hilbert-space-random-variables` |
| `mmse-estimator` | Minimum mean-square estimation | `conditional-expectation`, `hilbert-space-random-variables` |
| `gaussian-conditioning` | Conditioning a Gaussian vector | `gaussian-random-vectors`, `linear-least-squares-estimator` |

Recommended videos are added in later content batches. This change leaves the field off.
