# Probability and random processes content batches

Skill graph for the course box `eecs126`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Probability and random processes. The selector label is `Probability and Random Processes (Berkeley EECS 126)`. The Fall 2026 catalog instructor is Venkatachalam Anantharam, and the Spring 2026 catalog instructor is Kannan Ramchandran. The Fall 2026, Spring 2026, Fall 2025, Spring 2025, and Fall 2024 course sites require a campus login, so they are not the scope. The public outline is the three-block course-information page archived as syllabus 1805, whose site footer is dated 2025 and which does not print an instructor. The blocks are a fundamentals review, random processes and estimation, and the estimation applications. The Spring 2018 week table, taught by Kannan Ramchandran, is used only to order topics that outline still names.
- **After:** 55 skills in the box. 24 are new. 31 are skills already in the tree. The five-week review is that existing probability core.
- **Schedule check:** The public outline is 15 week-meetings (5, then 7, then 3), not a numbered lecture list, about 3.7 skills placed per week. That is above a 2-to-3 target because the review weeks place existing skills rather than new claims. The 24 new skills sit on the weeks after that review. Every box has 5 to 8 skills. No syllabus found: none. Login-walled URLs that were not used as scope: `https://inst.eecs.berkeley.edu/~ee126/fa26/`, `https://inst.eecs.berkeley.edu/~ee126/sp26/`, `https://inst.eecs.berkeley.edu/~ee126/fa25/`, `https://inst.eecs.berkeley.edu/~ee126/sp25/`, and `https://inst.eecs.berkeley.edu/~ee126/fa24/`. `https://eecs126.org` and `https://www.eecs126.org` do not serve a course page.

Topics on the 2018 table that the outline does not list are not skills. That excludes hidden Markov models, expectation maximization, random graphs, and Markov decision problems. Expectation maximization is a skill of the learning course, where the mixture meeting is. Tracking is the existing Kalman skill, not a new skill.

## Topic boxes

| box | title | skills |
|---|---|---|
| `eecs126/events` | Events and random variables | `probability-spaces` (reused), `conditional-probability` (reused), `independent-events` (reused), `bayes-rule` (reused), `law-of-total-probability` (reused), `random-variables` (reused), `distribution-of-a-random-variable` (reused) |
| `eecs126/expectation` | Expectation and moment generating functions | `random-variable-expectation` (reused), `linearity-of-expectation` (reused), `variance-of-a-random-variable` (reused), `variance-of-a-sum` (reused), `covariance` (reused), `markov-inequality` (reused), `chebyshev-inequality` (reused), `moment-generating-function` |
| `eecs126/continuous` | Densities and random vectors | `probability-density` (reused), `normal-distribution` (reused), `joint-density` (reused), `sum-of-independent-variables`, `covariance-matrix` |
| `eecs126/limits` | Bounds and limit theorems | `characteristic-function`, `chernoff-bound`, `modes-of-convergence`, `law-of-large-numbers` (reused), `central-limit-theorem` (reused) |
| `eecs126/markov` | Discrete-time Markov chains | `markov-chains` (reused), `transition-matrix` (reused), `hitting-times` (reused), `absorption-probabilities` (reused), `stationary-distribution` (reused), `markov-convergence` (reused), `markov-chain-classification`, `detailed-balance` |
| `eecs126/processes` | Point processes and continuous-time chains | `poisson-distribution` (reused), `bernoulli-process`, `poisson-process`, `poisson-thinning`, `continuous-time-markov-chain`, `mm1-queue` |
| `eecs126/information` | Information and detection | `discrete-entropy`, `mutual-information`, `noisy-channel-coding`, `bayes-hypothesis-test`, `neyman-pearson-test` |
| `eecs126/estimation` | Likelihood and posterior estimates | `conditional-expectation`, `general-maximum-likelihood`, `general-map`, `maximum-likelihood-estimation` (reused), `maximum-a-posteriori-estimation` (reused) |
| `eecs126/kalman` | Mean-square estimation and the Kalman filter | `linear-least-squares-estimator`, `mmse-estimator`, `gaussian-random-vectors` (reused), `gaussian-conditioning`, `kalman` (reused), `kalman-optimal-observer` (reused) |

## Reused skills

Events, random variables, expectation, variance, covariance, the Markov and Chebyshev inequalities, densities, the normal law, joint densities, the weak law, the central limit theorem, discrete Markov chains through absorption and convergence, the Poisson count, the Gaussian vector, the Gaussian-residual maximum likelihood estimate, the Gaussian-prior posterior mode, and both Kalman skills are already in the tree. This course adds the moment generating function, the characteristic function, the Chernoff bound, the two modes of convergence, the density of a sum, the covariance matrix, recurrence, detailed balance, the Bernoulli and Poisson processes, thinning, continuous-time chains, the single-server queue, discrete entropy and mutual information, the coding-rate claim, both hypothesis tests, conditional expectation, the general likelihood and posterior definitions, the affine and unrestricted mean-square estimators, and Gaussian conditioning.

`law-of-large-numbers` stays the weak law, convergence in probability with a finite variance. `modes-of-convergence` is the definition, not a second law. `markov-convergence` already requires an irreducible chain that is not periodic. `maximum-likelihood-estimation` stays the Gaussian residual whose maximizer is least squares. `maximum-a-posteriori-estimation` stays the Gaussian prior whose maximizer is ridge. The general definitions are the new skills, and those two applications now depend on them. The column convention is unchanged: entry i, j is the probability of moving from j to i.

## Outside prerequisites

The discrete-math probability skills, the normal density, matrix multiplication, and the exponential are the prerequisites of the new claims. Convolution of densities uses the existing convolution skill.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `law-of-large-numbers` | `modes-of-convergence` | The weak law is convergence in probability, which this skill defines. |
| `maximum-likelihood-estimation` | `general-maximum-likelihood` | Least squares is the maximizer in the Gaussian equal-variance case of the general definition. |
| `maximum-a-posteriori-estimation` | `general-map` | Ridge is the maximizer for a Gaussian likelihood and a Gaussian prior. |

The central limit theorem does not gain the characteristic function. The existing statement is the density limit, not a transform proof.

`gaussian-random-vectors`, `kalman`, and `kalman-optimal-observer` do not gain the covariance matrix, the conditional Gaussian, or the mean-square estimators. Those edges are the right dependencies, and the content test locks the three prerequisite lists exactly, so the lists stay as they shipped. `gaussian-conditioning` still depends on the Gaussian vector and on the affine estimator. The new skills sit beside the filter in the same box.

## Overlap with machine learning

`general-maximum-likelihood` is the neutral definition and also sits in the learning course's density box, because that course's logistic model and mixture are maximum likelihood. The learning course does not get a second bias-variance skill, a second conditional-Gaussian skill, or a copy of the affine estimator. Expectation maximization and the mixture live only in the learning course. The Kalman skills stay here.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `moment-generating-function` | The moment generating function | `random-variable-expectation`, `independent-events`, `exponential-logarithm-functions` |
| `characteristic-function` | The characteristic function | `moment-generating-function`, `normal-distribution` |
| `chernoff-bound` | The Chernoff bound | `moment-generating-function` |
| `modes-of-convergence` | Convergence in probability and almost surely | `probability-spaces`, `random-variable-expectation` |
| `sum-of-independent-variables` | The density of a sum | `joint-density`, `independent-events`, `impulse-conv` |
| `covariance-matrix` | The covariance matrix | `covariance`, `matrix-vector-product` |

### B2

| id | title | prereqs |
|---|---|---|
| `markov-chain-classification` | Recurrent and transient states | `markov-chains`, `transition-matrix`, `markov-convergence` |
| `detailed-balance` | Detailed balance | `stationary-distribution`, `transition-matrix` |
| `bernoulli-process` | The Bernoulli process | `binomial-distribution`, `independent-events` |
| `poisson-process` | The Poisson process | `poisson-distribution`, `bernoulli-process`, `exponential-logarithm-functions` |
| `poisson-thinning` | Thinning and merging point processes | `poisson-process`, `independent-events` |
| `continuous-time-markov-chain` | Continuous-time Markov chains | `poisson-process`, `transition-matrix`, `markov-chains` |
| `mm1-queue` | The single-server queue | `continuous-time-markov-chain`, `stationary-distribution` |

### B3

| id | title | prereqs |
|---|---|---|
| `discrete-entropy` | Entropy of a discrete variable | `random-variable-expectation`, `distribution-of-a-random-variable` |
| `mutual-information` | Mutual information | `discrete-entropy`, `independent-events` |
| `noisy-channel-coding` | Reliable rates of a noisy channel | `mutual-information` |
| `bayes-hypothesis-test` | Minimum-error hypothesis test | `bayes-rule`, `conditional-probability` |
| `neyman-pearson-test` | Most powerful test of a given size | `bayes-hypothesis-test`, `probability-density` |
| `conditional-expectation` | Conditional expectation | `random-variable-expectation`, `law-of-total-probability` |

### B4

| id | title | prereqs |
|---|---|---|
| `general-maximum-likelihood` | Maximum likelihood | `probability-density`, `distribution-of-a-random-variable` |
| `general-map` | A maximum a posteriori estimate | `general-maximum-likelihood`, `bayes-rule` |
| `linear-least-squares-estimator` | Best affine estimator | `covariance-matrix`, `random-variable-expectation` |
| `mmse-estimator` | Minimum mean-square estimation | `conditional-expectation` |
| `gaussian-conditioning` | Conditioning a Gaussian vector | `gaussian-random-vectors`, `linear-least-squares-estimator` |

Recommended videos are added in later content batches. This change leaves the field off.
