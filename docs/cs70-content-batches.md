# Discrete mathematics and probability theory content batches

Skill graph for the course box `cs70`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Discrete mathematics and probability theory. The selector label is `Discrete Mathematics and Probability Theory (Berkeley CS 70)`. The catalog description is logic, infinity, and induction; modular arithmetic and greatest common divisors; polynomials; and probability through the law of large numbers, with applications that include undecidability, stable matchings, cryptography, error-correcting codes, and Bayesian inference. Topic order follows the Fall 2026 calendar: direct proof, propositional logic, more proof techniques, induction, congruences, the Euclidean algorithm with the remainder theorem and exponents modulo a prime, public-key exponents, polynomials, secret sharing and error-correcting codes, two graph meetings, stable matchings, countability, computability, counting, discrete probability, conditional probability, combinations of events, random variables and expectation, linearity, variance, covariance, concentration, continuous probability, the normal law and the central limit theorem, and two Markov-chain meetings. Fall 2025 and Spring 2025 use the same families. Quizzes, the midterm, and the review week are not skills.
- **After:** 78 skills, all new. No existing skill is placed in this box.
- **Schedule check:** about 27 content meetings, each 80 minutes. That is about 2.9 skills per meeting, above 50 because the probability half is a run of separate theorems and the first half separates proof techniques, congruences, polynomials, graphs, and matchings. The symbol-generation meeting is the same chain applied to symbols, so it is not another skill. A uniform density is the constant example inside the density skill. A single yes-or-no trial is the one-step binomial. The expectation of a function of a variable is the same sum that defines expectation. A two-way count sits inside combinations. Unique factorization is the setting of the public-key modulus, not its own skill. Stable matchings are four skills because that block is one meeting: the definition, the procedure (including that it stops), stability, and optimality. A fifth skill would only restate the stopping rule.

## Topic boxes

| box | title | skills |
|---|---|---|
| `cs70/logic` | Propositions and direct proof | `set-membership`, `set-operations`, `propositional-connectives`, `logical-implication`, `quantifier-negation`, `direct-proof` |
| `cs70/techniques` | Proof techniques and induction | `proof-by-contraposition`, `proof-by-contradiction`, `proof-by-cases`, `pigeonhole-principle`, `mathematical-induction`, `strong-induction` |
| `cs70/modular` | Congruences and public-key encryption | `modular-congruence`, `modular-arithmetic`, `euclidean-algorithm`, `modular-inverse`, `chinese-remainder-theorem`, `fermats-little-theorem`, `rsa-cryptosystem` |
| `cs70/polynomials` | Polynomials and codes | `polynomial-roots`, `polynomial-interpolation`, `secret-sharing`, `erasure-codes`, `error-locating-codes` |
| `cs70/graphs` | Graphs | `undirected-graphs`, `handshaking-lemma`, `walks-paths-cycles`, `eulerian-tours`, `graph-trees`, `graph-connectivity`, `planar-graphs` |
| `cs70/matching` | Stable matchings | `stable-matching`, `propose-and-reject`, `matching-stability`, `proposer-optimality` |
| `cs70/infinity` | Countability and computability | `bijections`, `countable-sets`, `diagonal-argument`, `power-set-cardinality`, `halting-problem`, `incompleteness-theorem` |
| `cs70/counting` | Counting and probability spaces | `counting-sequences`, `counting-combinations`, `counting-with-replacement`, `probability-spaces`, `uniform-probability` |
| `cs70/conditional` | Conditional probability | `conditional-probability`, `law-of-total-probability`, `bayes-rule`, `independent-events`, `inclusion-exclusion`, `union-bound` |
| `cs70/random-variables` | Random variables and expectation | `random-variables`, `distribution-of-a-random-variable`, `random-variable-expectation`, `binomial-distribution`, `geometric-distribution`, `poisson-distribution`, `linearity-of-expectation` |
| `cs70/spread` | Variance and concentration | `variance-of-a-random-variable`, `variance-of-a-sum`, `covariance`, `correlation-coefficient`, `markov-inequality`, `chebyshev-inequality`, `law-of-large-numbers` |
| `cs70/continuous` | Continuous distributions | `probability-density`, `cumulative-distribution`, `exponential-distribution`, `normal-distribution`, `central-limit-theorem`, `joint-density` |
| `cs70/markov` | Markov chains | `markov-chains`, `transition-matrix`, `stationary-distribution`, `hitting-times`, `absorption-probabilities`, `markov-convergence` |

## Reused skills

No existing skill is placed in this box. `geometric-series`, `definite-integral`, `improper-integrals`, `exponential-logarithm-functions`, and `matrix-vector-product` stay outside and are prerequisites. `gaussian-random-vectors` stays the mean and covariance of a vector and of a linear image. This course's normal skill is the scalar density. The vector skill is a core used by feedback and by optimization, so its prerequisites stay the linear-algebra review. `adjacency-matrix` stays the matrix whose powers count walks. This course teaches walks and does not teach that matrix. The matrix skill is a core for the ranking eigenvector, so the walk skill is not added under it. `expectation-value` stays the integral against a wavefunction. `entropy` stays heat over temperature. `one-to-one-linear-maps` and `onto-linear-maps` stay the pivot tests for a linear map. `computational-graphs` and `graphs-and-level-curves` are not this graph theory. There is no existing course for the upper-division probability sequence, so its vector Gaussian, maximum likelihood, and maximum a posteriori skills are the overlap: this course adds the scalar pieces and does not copy the vector skill.

## Outside prerequisites

Calculus supplies the geometric series, the definite integral, the improper integral, and the exponential. Linear algebra supplies the matrix-vector product for one step of a chain. Defining a function, from the programming course, is a prerequisite of the halting problem, because that problem is about programs.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `pagerank-iteration` | `markov-convergence` | Repeated multiplication by the link matrix approaches the ranking, which is convergence of that chain. |
| `maximum-a-posteriori-estimation` | `bayes-rule` | The posterior weight is the prior times the likelihood, divided by the marginal. |
| `stochastic-gradient-descent` | `random-variable-expectation` | Unbiased means the draw's expectation equals the full gradient. |
| `stochastic-gradient-descent` | `law-of-large-numbers` | The step shrinks so the noise in the draw averages out. |

`link-eigenvector` and `adjacency-matrix` are cores. Their prerequisites stay the matrix and the eigenvalue, which are shared linear algebra. `gaussian-random-vectors` is a core in feedback and optimization. A scalar normal from this course is not added under it.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `set-membership` | Membership and subsets | (none) |
| `set-operations` | Unions, intersections, and complements | `set-membership` |
| `propositional-connectives` | And, or, and not | `set-membership` |
| `logical-implication` | Implication and the contrapositive | `propositional-connectives` |
| `quantifier-negation` | Negating every and some | `logical-implication` |
| `direct-proof` | A direct proof | `logical-implication`, `quantifier-negation` |
| `proof-by-contraposition` | Proof by contraposition | `logical-implication`, `direct-proof` |
| `proof-by-contradiction` | Proof by contradiction | `proof-by-contraposition` |
| `proof-by-cases` | Proof by cases | `direct-proof` |
| `pigeonhole-principle` | The pigeonhole principle | `proof-by-contraposition`, `set-operations` |
| `mathematical-induction` | Ordinary induction | `direct-proof`, `quantifier-negation` |
| `strong-induction` | Strong induction | `mathematical-induction` |
| `modular-congruence` | Congruence and remainders | `set-membership` |
| `modular-arithmetic` | Arithmetic of congruences | `modular-congruence` |
| `euclidean-algorithm` | The Euclidean algorithm | `modular-arithmetic` |
| `modular-inverse` | Inverses in modular arithmetic | `euclidean-algorithm` |
| `chinese-remainder-theorem` | The Chinese remainder theorem | `modular-inverse` |
| `fermats-little-theorem` | Exponents modulo a prime | `modular-inverse` |
| `rsa-cryptosystem` | A public-key encryption from exponents | `fermats-little-theorem`, `chinese-remainder-theorem` |

### B2

| id | title | prereqs |
|---|---|---|
| `polynomial-roots` | Roots of a polynomial | `modular-arithmetic` |
| `polynomial-interpolation` | Interpolation by a polynomial | `polynomial-roots` |
| `secret-sharing` | Sharing a secret with a polynomial | `polynomial-interpolation` |
| `erasure-codes` | Recovering lost packets | `polynomial-interpolation` |
| `error-locating-codes` | Correcting unknown changes | `erasure-codes` |
| `undirected-graphs` | Undirected graphs | `set-membership` |
| `handshaking-lemma` | The handshaking lemma | `undirected-graphs` |
| `walks-paths-cycles` | Walks, paths, and cycles | `undirected-graphs` |
| `eulerian-tours` | Tours that use every edge once | `walks-paths-cycles`, `handshaking-lemma` |
| `graph-trees` | Trees | `walks-paths-cycles` |
| `graph-connectivity` | Connected components | `walks-paths-cycles` |
| `planar-graphs` | Planar graphs and Euler's formula | `graph-connectivity`, `graph-trees` |
| `stable-matching` | Stable matchings | `set-membership` |
| `propose-and-reject` | Propose-and-reject | `stable-matching` |
| `matching-stability` | The matching has no blocking pair | `propose-and-reject` |
| `proposer-optimality` | The proposers' best stable partner | `matching-stability` |

### B3

| id | title | prereqs |
|---|---|---|
| `bijections` | Injections and bijections | `set-operations` |
| `countable-sets` | Countable sets | `bijections` |
| `diagonal-argument` | The diagonal argument | `countable-sets` |
| `power-set-cardinality` | A set and its power set | `bijections`, `diagonal-argument` |
| `halting-problem` | The halting problem | `diagonal-argument`, `defining-functions` |
| `incompleteness-theorem` | Limits of formal proof | `halting-problem` |
| `counting-sequences` | Counting ordered choices | `set-operations` |
| `counting-combinations` | Counting unordered subsets | `counting-sequences` |
| `counting-with-replacement` | Counting with replacement | `counting-sequences` |
| `probability-spaces` | Probability spaces | `counting-sequences`, `set-operations` |
| `uniform-probability` | Equally likely outcomes | `probability-spaces`, `counting-combinations` |
| `conditional-probability` | Conditional probability | `probability-spaces` |
| `law-of-total-probability` | The law of total probability | `conditional-probability` |
| `bayes-rule` | Bayes' rule | `law-of-total-probability` |
| `independent-events` | Independent events | `conditional-probability` |
| `inclusion-exclusion` | Inclusion-exclusion | `counting-combinations`, `set-operations` |
| `union-bound` | The union bound | `inclusion-exclusion`, `probability-spaces` |

### B4

| id | title | prereqs |
|---|---|---|
| `random-variables` | Random variables | `probability-spaces` |
| `distribution-of-a-random-variable` | The distribution of a random variable | `random-variables` |
| `random-variable-expectation` | Expectation of a random variable | `distribution-of-a-random-variable` |
| `binomial-distribution` | The binomial distribution | `distribution-of-a-random-variable`, `counting-combinations`, `independent-events` |
| `geometric-distribution` | The geometric distribution | `distribution-of-a-random-variable`, `geometric-series`, `independent-events` |
| `poisson-distribution` | The Poisson distribution | `binomial-distribution`, `exponential-logarithm-functions` |
| `linearity-of-expectation` | Linearity of expectation | `random-variable-expectation` |
| `variance-of-a-random-variable` | Variance of a random variable | `random-variable-expectation` |
| `variance-of-a-sum` | Variance of a sum | `variance-of-a-random-variable`, `independent-events` |
| `covariance` | Covariance | `variance-of-a-sum` |
| `correlation-coefficient` | Correlation | `covariance` |
| `markov-inequality` | Markov's inequality | `random-variable-expectation` |
| `chebyshev-inequality` | Chebyshev's inequality | `markov-inequality`, `variance-of-a-random-variable` |
| `law-of-large-numbers` | The law of large numbers | `chebyshev-inequality`, `linearity-of-expectation`, `independent-events` |

### B5

| id | title | prereqs |
|---|---|---|
| `probability-density` | Probability densities | `random-variable-expectation`, `definite-integral` |
| `cumulative-distribution` | The cumulative distribution | `probability-density` |
| `exponential-distribution` | The exponential distribution | `probability-density`, `geometric-distribution`, `improper-integrals` |
| `normal-distribution` | The normal distribution | `probability-density`, `exponential-logarithm-functions`, `improper-integrals` |
| `central-limit-theorem` | The central limit theorem | `normal-distribution`, `law-of-large-numbers`, `variance-of-a-sum` |
| `joint-density` | Joint densities | `probability-density`, `independent-events` |
| `markov-chains` | Markov chains | `conditional-probability`, `distribution-of-a-random-variable` |
| `transition-matrix` | The transition matrix | `markov-chains`, `matrix-vector-product` |
| `stationary-distribution` | A stationary distribution | `transition-matrix` |
| `hitting-times` | Hitting times | `markov-chains`, `linearity-of-expectation` |
| `absorption-probabilities` | Probability of one state before another | `hitting-times`, `law-of-total-probability` |
| `markov-convergence` | Convergence to the stationary distribution | `stationary-distribution`, `graph-connectivity` |

Recommended videos are added in later content batches. This change leaves the field off.
