# Introduction to machine learning content batches

Skill graph for the course box `cs189`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Introduction to machine learning. The selector label is `Introduction to Machine Learning (Berkeley CS 189)`. Topic order follows the Fall 2026 lecture calendar, taught by Narges Norouzi and Joseph Gonzalez. The closing meeting is not a skill. This calendar has no support-vector meeting and no kernel-machine meeting, so those skills are not added. Kernel density estimation is the density meeting. It is not a kernel machine.
- **After:** 54 skills in the box. 42 are new. 12 are skills already in the tree. `general-maximum-likelihood` is new in the probability course and is placed here as well.
- **Schedule check:** 26 content meetings, about 2.1 skills each. Every box has 5 to 8 skills. No syllabus found: none.

## Topic boxes

| box | title | skills |
|---|---|---|
| `cs189/framing` | Prediction, neighbors, and components | `supervised-learning-problem`, `prediction-loss`, `train-and-test-split`, `validation-split`, `k-nearest-neighbors`, `k-means-clustering`, `principal-component-analysis` (reused), `pca-reconstruction` |
| `cs189/density` | Densities and mixtures | `probability-density` (reused), `kernel-density-estimate`, `normal-distribution` (reused), `gaussian-random-vectors` (reused), `general-maximum-likelihood`, `gaussian-mixture-model`, `expectation-maximization` |
| `cs189/prediction` | Regression, penalties, and logistic models | `linear-least-squares` (reused), `least-squares-data-fitting` (reused), `bias-variance-tradeoff`, `ridge-regression` (reused), `logistic-regression`, `logistic-decision-boundary`, `logistic-regression-gradient` |
| `cs189/gradients` | Gradients of the empirical risk | `empirical-risk`, `gradient-descent` (reused), `stochastic-gradient-descent` (reused), `incremental-gradient-methods` (reused), `backprop-neural-network` (reused) |
| `cs189/networks` | Feedforward networks | `activation-functions`, `feedforward-network`, `output-layer-and-loss`, `layer-gradient`, `weight-initialization`, `batch-normalization`, `dropout`, `weight-decay` |
| `cs189/sequences` | Convolutions, attention, and tokens | `convolutional-layer`, `pooling-layer`, `scaled-dot-product-attention`, `multi-head-attention`, `positional-encoding`, `next-token-prediction` |
| `cs189/decisions` | Post-training and decisions | `pretraining-and-post-training`, `markov-decision-process`, `policy-return`, `delegated-multi-agent`, `reinforce-policy-gradient`, `group-relative-policy` |
| `cs189/generation` | Sampling, diffusion, and self-supervision | `temperature-sampling`, `test-time-compute`, `tool-using-agent`, `diffusion-forward-process`, `diffusion-reverse-step`, `self-supervised-pretext`, `contrastive-loss` |

## Reused skills

Principal components, the normal density, the Gaussian vector, linear least squares, least-squares fitting, ridge regression, gradient descent, stochastic gradient descent, incremental gradients, and backpropagation are already skills. This course adds the prediction problem, the train, validation, and test split, neighbors and k-means, the reconstruction error, kernel density estimation, mixtures and expectation maximization, the squared-error bias-variance split, logistic regression, empirical risk, the feedforward map and its training details, convolution and pooling, attention, next-token prediction, post-training, decisions, temperature and test-time compute, a tool loop, diffusion, and self-supervision.

`svm-quadratic-program` is not placed. The calendar does not teach it. `lasso-regression` is not placed. The regularization meeting on this calendar is the quadratic penalty, which is `ridge-regression` and `weight-decay`. `low-rank-approximation` stays the matrix truncation. Data reconstruction is `pca-reconstruction`. `incremental-gradient-methods` stays the pass over blocks of data. `backprop-neural-network` stays reverse mode. The per-layer outer product is the new skill, and reverse mode now depends on the feedforward map.

## Outside prerequisites

Probability, norms, projections, the Jacobian chain rule, matrix multiplication, and the optimization skills above are the prerequisites. A Markov decision process uses the existing chain. The policy gradient uses stochastic gradient descent.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `stochastic-gradient-descent` | `empirical-risk` | A stochastic step estimates the gradient of the average training loss. |
| `backprop-neural-network` | `feedforward-network` | Reverse mode differentiates the feedforward composition. |

`principal-component-analysis` does not gain the reconstruction skill. The direction is the core, and the error is the application. `ridge-regression` does not gain weight decay. Weight decay is the same penalty on a loss that is not linear least squares, so it depends on ridge, not the other way around.

## Overlap with probability and optimization

The Gaussian-residual maximizer and the Gaussian-prior ridge fit stay the optimization skills. Logistic regression, the mixture, and next-token prediction depend on the general likelihood from the probability course. Conditional expectation, the affine estimator, and Gaussian conditioning stay in the probability course. This course does not add a second copy of them. The bias-variance skill is squared error only.

## Skills

### B1

The first shipped slice is seven foundations: `probability-density`, `normal-distribution`, `general-maximum-likelihood`, `supervised-learning-problem`, `prediction-loss`, `train-and-test-split`, and `validation-split`. `k-nearest-neighbors`, `k-means-clustering`, and `pca-reconstruction` stay coming soon for a follow-up.

| id | title | prereqs |
|---|---|---|
| `supervised-learning-problem` | A supervised prediction problem | `probability-spaces` |
| `prediction-loss` | A prediction loss | `supervised-learning-problem` |
| `train-and-test-split` | Training and test data | `prediction-loss`, `random-variable-expectation` |
| `validation-split` | A validation split | `train-and-test-split` |
| `k-nearest-neighbors` | k nearest neighbors | `train-and-test-split`, `vector-norms-lp` |
| `k-means-clustering` | k-means clustering | `vector-norms-lp`, `random-variable-expectation` |
| `pca-reconstruction` | Reconstructing from principal components | `principal-component-analysis`, `orthogonal-projection` |

### B2

| id | title | prereqs |
|---|---|---|
| `kernel-density-estimate` | Kernel density estimation | `probability-density` |
| `gaussian-mixture-model` | A Gaussian mixture | `gaussian-random-vectors`, `general-maximum-likelihood`, `k-means-clustering` |
| `expectation-maximization` | Expectation maximization for a mixture | `gaussian-mixture-model`, `general-maximum-likelihood` |
| `bias-variance-tradeoff` | Bias and variance of a predictor | `least-squares-data-fitting`, `train-and-test-split`, `variance-of-a-random-variable` |
| `logistic-regression` | Logistic regression | `general-maximum-likelihood`, `prediction-loss`, `matrix-vector-product` |
| `logistic-decision-boundary` | The logistic decision boundary | `logistic-regression`, `vector-norms-lp` |
| `logistic-regression-gradient` | Gradient of the logistic loss | `logistic-regression`, `gradient-descent` |

### B3

| id | title | prereqs |
|---|---|---|
| `empirical-risk` | Empirical risk | `prediction-loss`, `random-variable-expectation` |
| `activation-functions` | Coordinatewise nonlinearities | `jacobian-chain-rule` |
| `feedforward-network` | A feedforward network | `matrix-vector-product`, `activation-functions` |
| `output-layer-and-loss` | Matching the output to the loss | `feedforward-network`, `prediction-loss`, `general-maximum-likelihood` |
| `layer-gradient` | The gradient of one layer | `backprop-neural-network`, `feedforward-network` |
| `weight-initialization` | Scaling the initial weights | `feedforward-network`, `variance-of-a-random-variable` |
| `batch-normalization` | Normalizing a minibatch | `feedforward-network`, `variance-of-a-random-variable` |

### B4

| id | title | prereqs |
|---|---|---|
| `dropout` | Dropout | `feedforward-network`, `random-variable-expectation` |
| `weight-decay` | Weight decay | `feedforward-network`, `ridge-regression` |
| `convolutional-layer` | A convolutional layer | `feedforward-network`, `finite-convolution` |
| `pooling-layer` | Pooling | `convolutional-layer` |
| `scaled-dot-product-attention` | Scaled dot-product attention | `matrix-vector-product`, `exponential-logarithm-functions` |
| `multi-head-attention` | Multi-head attention | `scaled-dot-product-attention` |
| `positional-encoding` | Position in an attention model | `scaled-dot-product-attention` |

### B5

| id | title | prereqs |
|---|---|---|
| `next-token-prediction` | Next-token prediction | `general-maximum-likelihood`, `prediction-loss` |
| `pretraining-and-post-training` | Pre-training and post-training | `next-token-prediction` |
| `markov-decision-process` | A Markov decision process | `markov-chains`, `conditional-probability` |
| `policy-return` | Policies and discounted return | `markov-decision-process`, `random-variable-expectation` |
| `delegated-multi-agent` | Several agents acting for one person | `policy-return` |
| `reinforce-policy-gradient` | The REINFORCE gradient | `policy-return`, `stochastic-gradient-descent` |
| `group-relative-policy` | A group-relative baseline | `reinforce-policy-gradient` |

### B6

| id | title | prereqs |
|---|---|---|
| `temperature-sampling` | Temperature in next-token sampling | `next-token-prediction` |
| `test-time-compute` | Compute spent at prediction time | `next-token-prediction` |
| `tool-using-agent` | A tool-using agent loop | `next-token-prediction`, `markov-decision-process` |
| `diffusion-forward-process` | The forward noising process | `normal-distribution`, `gaussian-random-vectors` |
| `diffusion-reverse-step` | A learned denoising step | `diffusion-forward-process`, `least-squares-data-fitting` |
| `self-supervised-pretext` | A self-supervised pretext | `prediction-loss`, `train-and-test-split` |
| `contrastive-loss` | A contrastive loss | `self-supervised-pretext` |

Recommended videos are added in later content batches. This change leaves the field off.
