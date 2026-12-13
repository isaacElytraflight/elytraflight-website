#!/usr/bin/env python3
"""Generate CS 189 foundations banks and explainers.

Skills: probability-density, normal-distribution, general-maximum-likelihood,
supervised-learning-problem, prediction-loss, train-and-test-split,
validation-split.

Closed-form answers live here. skilltree/verify_cs189_b1.py recomputes the
numeric ones and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
number or an expression the previous step just produced, so swapping two
adjacent steps leaves the procedure undefined.

Diagrams are attached only where the item is about a shape or a three-way
split. The figure does not print the keyed number. Formula-only prompts have
no figure.

Worked examples use different inputs from the quiz items of that skill.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from banklib import DEEP_TYPES, Bank, deep_quota, save_explainer, words
from templates import _guard, plot

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
IDS = [
    "probability-density",
    "normal-distribution",
    "general-maximum-likelihood",
    "supervised-learning-problem",
    "prediction-loss",
    "train-and-test-split",
    "validation-split",
]
PREV = {
    "probability-density": [
        "normal-distribution",
        "kernel-density-estimate",
        "general-maximum-likelihood",
    ],
    "normal-distribution": [
        "central-limit-theorem",
        "diffusion-forward-process",
    ],
    "general-maximum-likelihood": [
        "logistic-regression",
        "gaussian-mixture-model",
        "next-token-prediction",
    ],
    "supervised-learning-problem": ["prediction-loss"],
    "prediction-loss": ["train-and-test-split", "empirical-risk"],
    "train-and-test-split": ["validation-split", "k-nearest-neighbors"],
    "validation-split": [
        "k-nearest-neighbors",
        "bias-variance-tradeoff",
        "ridge-regression",
    ],
}


def _curve(fn, xa, xb, xlabel, ylabel, title):
    return plot(fn, xa, xb, xlabel, ylabel, title)


def flat_density(title):
    def fn(x):
        return 0.25 if 1 <= x <= 5 else 0.0
    return _curve(fn, 0, 6, "x", "f", title)


def falling_density(title):
    def fn(x):
        return 1 - x / 2 if 0 <= x <= 2 else 0.0
    return _curve(fn, 0, 2.4, "x", "f", title)


def bell(title):
    # plot() measures x from the left edge, so the bell is shifted onto [0, 6].
    def fn(x):
        z = x - 3
        return math.exp(-0.5 * z * z)
    return _curve(fn, 0, 6, "x", "shape", title)


def lanes(labels, title):
    from figlib import b2b_rect, b2b_svg, b2b_text
    body = ""
    x = 16
    for lab in labels:
        body += b2b_rect(x, 36, 100, 48, fill=True, r=4)
        body += b2b_text(x + 50, 64, lab)
        x += 116
    return _guard(b2b_svg(360, 120, body, title))


FLAT = flat_density("flat density on a bounded interval")
FLAT_ALT = "A curve that is flat on a bounded interval and sits on zero outside that interval."
FALL = falling_density("density that falls in a straight line")
FALL_ALT = "A curve that falls in a straight line across its support and is zero outside it."


def _rising(title):
    def fn(x):
        return 3 * x * x if 0 <= x <= 1 else 0.0
    return _curve(fn, 0, 1.4, "x", "f", title)


RISE = _rising("density that rises toward the right endpoint")
RISE_ALT = "A curve that starts at zero and rises toward the right end of its support. No tick values are marked."
BELL = bell("bell shaped density")
BELL_ALT = "A bell shaped curve, highest at the center and falling on both sides. No tick values are marked."
SPLIT2 = lanes(["train", "test"], "training block and test block")
SPLIT2_ALT = "Two blocks side by side, labeled train and test."
SPLIT3 = lanes(["train", "valid", "test"], "training, validation, and test blocks")
SPLIT3_ALT = "Three blocks side by side, labeled train, valid, and test."


def _parabola(title):
    def fn(x):
        return (x - 2) ** 2
    return _curve(fn, 0, 4, "prediction", "loss", title)


def _vee(title):
    def fn(x):
        return abs(x - 2)
    return _curve(fn, 0, 4, "prediction", "loss", title)


def _bump(title):
    def fn(x):
        z = (x / 6) - 0.55
        return math.exp(-(z * z) / 0.02)
    return _curve(fn, 0, 6, "parameter", "likelihood", title)


PARA = _parabola("squared loss touches zero once")
PARA_ALT = "A curve that touches zero at one prediction and rises on both sides. No tick values are marked."
VEE = _vee("absolute loss touches zero once")
VEE_ALT = "A V shaped curve that touches zero at one prediction and rises on both sides. No tick values are marked."
BUMP = _bump("a likelihood with a single peak")
BUMP_ALT = "A curve with one peak over a parameter axis. The peak is not labeled with a value."
FLOW = lanes(["sample", "likelihood", "max"], "sample, then likelihood, then a maximizer")
FLOW_ALT = "Three blocks in a row, labeled sample, likelihood, and max."
PREDICT = lanes(["input", "predictor", "label"], "an input mapped toward a label")
PREDICT_ALT = "Three blocks in a row, labeled input, predictor, and label."


def sample_dots(values, title):
    """Unnumbered dots on a line. The values set the spacing and are not printed."""
    from figlib import b2b_dot, b2b_line, b2b_svg
    lo = min(values) - 0.5
    hi = max(values) + 0.5
    body = b2b_line(36, 58, 324, 58)
    for value in values:
        x = 36 + (value - lo) / (hi - lo) * 288
        body += b2b_dot(x, 58)
    return _guard(b2b_svg(360, 100, body, title))


DOTS_U = sample_dots((2, 5, 3, 6), "four observations on a line")
DOTS_U2 = sample_dots((1.5, 2, 4), "three observations on a line")
DOTS_R = sample_dots((1, 3, 4, 2), "four positive observations")
DOTS_R2 = sample_dots((2, 2, 6), "three positive observations")
DOTS_ALT = "Unnumbered dots on a horizontal line."


def publish_graph():
    path = os.path.join(ROOT, "skilltree", "skills.json")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    for sid in IDS:
        marker = f'"id": "{sid}"'
        start = text.find(marker)
        if start < 0:
            raise SystemExit("missing skill " + sid)
        nxt = text.find('"id":', start + len(marker))
        block = text[start:nxt]
        status = '\n      "status": "coming-soon",'
        if status not in block:
            continue
        text = text[:start] + block.replace(status, "", 1) + text[nxt:]
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def bank_density():
    b = Bank("probability-density")
    p = PREV["probability-density"]
    b.mc(
        1,
        r"Which of these is a density on the whole line?",
        [
            r"\(f(x) = -1\) on \([0,1]\) and \(0\) elsewhere",
            r"\(f(x) = 2\) on \([0,1]\) and \(0\) elsewhere",
            r"\(f(x) = 1\) on \([0,1]\) and \(0\) elsewhere",
            r"\(f(x) = 1\) for every \(x\)",
        ],
        2,
        r"A density is nonnegative and its integral over the whole line is 1. The constant 1 on \([0,1]\) has area \(1\cdot 1 = 1\), and it is never negative. The choice \(-1\) is negative. The constant 2 on an interval of length 1 has area 2, not 1. The constant 1 on the whole line has infinite area.",
        FLAT, FLAT_ALT,
    )
    b.num(
        1,
        r"A quantity is uniform on \([1,5]\): the density is constant on that interval and 0 outside it. What is the height of the density?",
        1 / 4,
        "(unitless)",
        r"The interval from 1 to 5 has length \(5-1 = 4\). A constant height \(c\) has area \(4c\). The area must be 1, so \(c = 1/4\). The length 4 itself is not a density height, and \(1/5\) would be the height on an interval of length 5.",
        FLAT, FLAT_ALT,
    )
    b.mc(
        1,
        r"A quantity has a density. What is the probability that it equals 3 exactly?",
        [
            r"0",
            r"the value of the density at 3",
            r"1",
            r"the length of the interval where the density is positive",
        ],
        0,
        r"Under a density, the probability of an interval is the area under the curve. A single point is an interval of length 0, so its area is 0. The density at 3 can be positive, and that height is not a probability. The probability of the whole support is 1, not the probability of one point.",
        FLAT, FLAT_ALT,
    )
    b.order(
        2,
        r"Put these steps in order to get the probability of \([1,3]\) for the uniform density on \([0,4]\).",
        [
            "Subtract the left endpoint 0 from the right endpoint 4. The difference is the length of the support.",
            "Divide 1 by that length. The quotient is the constant height of the density.",
            "Multiply that height by 2, the length of [1, 3]. The product is the probability of [1, 3].",
        ],
        r"The height is 1 divided by the support length, so the length has to be computed first. The probability is that height times the length of [1, 3], so the height has to exist before the multiplication. Swapping either adjacent pair uses a number the previous step has not produced.",
    )
    b.num(
        2,
        r"A candidate density equals a constant \(c\) on \([0,2]\) and equals 0 outside that interval. Which value of \(c\) makes the area equal to 1?",
        1 / 2,
        "(unitless)",
        r"The area of a rectangle with height \(c\) and width 2 is \(2c\). Set \(2c = 1\), so \(c = 1/2\). The value 2 is the width, not the height. The value 1 would give area 2.",
        FLAT, FLAT_ALT,
    )
    b.num(
        2,
        r"The density equals \(1/2\) on \([0,2]\) and equals 0 elsewhere. What is the probability of the interval \([0,0.4]\)?",
        0.2,
        "(unitless)",
        r"On an interval where the density is the constant \(1/2\), the probability is the height times the length. The length of \([0,0.4]\) is 0.4, so the probability is \((1/2)\cdot 0.4 = 0.2\). The height \(1/2\) is not itself the probability of this shorter interval, and the single endpoint 0.4 has probability 0.",
        FLAT, FLAT_ALT,
    )
    b.multi(
        3,
        r"Which statements are true of every density?",
        [
            r"The function is nonnegative",
            r"The probability of one point equals the value of the density there",
            r"The integral of the function over the whole line is 1",
            r"A long enough interval has probability greater than 1",
        ],
        [0, 2],
        r"Nonnegativity and total area 1 are the definition. A point has probability 0 even where the density is positive, so the density value is not a point probability. No interval has probability above 1, because the whole line already has probability 1 and the density is nonnegative.",
    )
    b.find_error(
        3,
        r"This argument is about the uniform density of height \(1/4\) on \([0,4]\). Exactly one step is wrong.",
        [
            r"The support is \([0,4]\), so the constant height is \(1/4\).",
            r"The probability of the single point 2 equals the height, so it is \(1/4\).",
            r"The probability of an interval is the height times the length of that interval, when the interval sits inside the support.",
            r"The probability of \([1,3]\) is \((1/4)\cdot 2 = 1/2\).",
        ],
        1,
        r"The height \(1/4\) is right, and the area rule for an interval is right, so \([1,3]\) has probability \(1/2\). The second step treats a point as if it had probability equal to the height. A point has length 0, so its probability is 0.",
        reasons=[
            r"A point has probability 0 under a density, so it cannot equal the height",
            r"The height should have been the length of the support",
            r"Including the endpoints of a closed interval changes the probability",
            r"The integral of a constant is the constant plus the length",
        ],
        correct_reason=0,
    )
    b.num(
        3,
        r"The density equals \(1 - x/2\) on \([0,2]\) and equals 0 elsewhere. What is the probability of \([0,1]\)?",
        0.75,
        "(unitless)",
        r"Integrate the line from 0 to 1: \(\int_0^1 (1 - x/2)\, dx = \left[x - x^2/4\right]_0^1 = 1 - 1/4 = 3/4\). The same antiderivative from 0 to 2 equals 1, so the function is a density. The height at 0 is 1, and that height is not the probability of \([0,1]\).",
        FALL, FALL_ALT,
    )
    b.sym(
        4,
        r"A quantity is uniform on \([L,R]\) with \(R > L\). Enter the height of the density as an expression in \(L\) and \(R\).",
        "1/(R-L)",
        {"L": (0.2, 1.5), "R": (2.5, 5.0)},
        r"The support has length \(R-L\). A constant height times that length equals 1, so the height is \(1/(R-L)\). The length \(R-L\) itself is not the height, and the midpoint is the mean, not the height.",
        alternates=["(R-L)**(-1)"],
        preview=p,
    )
    b.num(
        4,
        r"A quantity is uniform on \([2,8]\). The mean is the integral of \(x\) times the density. What is the mean?",
        5,
        "(unitless)",
        r"The density height is \(1/6\). The mean is \(\int_2^8 x/6\, dx = (1/12)(8^2 - 2^2) = 60/12 = 5\). The same value is the midpoint \((2+8)/2\). The length 6 is not the mean, and the left endpoint 2 is not the mean.",
        FLAT, FLAT_ALT,
        preview=p,
    )
    b.mc(
        4,
        r"Define \(f(x) = 3x^2\) on \([0,1]\) and \(f(x) = 0\) elsewhere. Is \(f\) a density?",
        [
            r"Yes. It is nonnegative, and its integral equals 1",
            r"No. A density has to be constant",
            r"No. \(f(0) = 0\), so the area cannot be 1",
            r"No. A density is not allowed to depend on \(x\)",
        ],
        0,
        r"On \([0,1]\) the function \(3x^2\) is nonnegative. Its integral is \(\left[x^3\right]_0^1 = 1\). A density may vary with \(x\), and it may touch zero at an endpoint. A constant is only the uniform case.",
        RISE, RISE_ALT,
        preview=p,
    )
    b.save()
    return b


def bank_normal():
    b = Bank("normal-distribution")
    p = PREV["normal-distribution"]
    sig = 2.0
    at_mean = 1 / (sig * math.sqrt(2 * math.pi))
    at_zero = 1 / math.sqrt(2 * math.pi)
    b.mc(
        1,
        r"A normal quantity is determined by which pair?",
        [
            r"its mean and its variance",
            r"its mean alone",
            r"the probability of one point, which fixes the whole bell",
            r"a finite interval outside which the density is exactly 0",
        ],
        0,
        r"The bell is fixed once the mean \(\mu\) and the variance \(\sigma^2\) are fixed. The standard deviation is the positive square root of the variance, so it is not a third free number. A single point has probability 0 for every normal, so that probability does not identify the bell. The density is positive on the whole line.",
        BELL, BELL_ALT,
    )
    b.num(
        1,
        r"A normal quantity has mean 3 and variance 4. What is the value of the density at the mean?",
        at_mean,
        "(unitless)",
        r"The variance 4 has positive square root 2, so the standard deviation is 2. The density at the mean is \(1/(\sigma\sqrt{2\pi}) = 1/(2\sqrt{2\pi})\). The standard deviation 2 is not the density, and \(1/2\) drops the factor \(\sqrt{2\pi}\).",
        BELL, BELL_ALT,
    )
    b.mc(
        1,
        r"How is a normal quantity turned into a standard normal quantity?",
        [
            r"Subtract the mean and divide by the variance",
            r"Subtract the mean and divide by the standard deviation",
            r"Divide by the mean and leave the variance as it is",
            r"Multiply by the variance",
        ],
        1,
        r"If \(X\) has mean \(\mu\) and standard deviation \(\sigma\), then \((X-\mu)/\sigma\) has mean 0 and variance 1. Dividing by the variance \(\sigma^2\) uses the wrong scale. Dividing by the mean does not center the bell at 0.",
        BELL, BELL_ALT,
    )
    b.order(
        2,
        r"\(X\) is normal with variance 4. \(Y\) is an independent normal with variance 5. Put these steps in order to get the standard coordinate of a point that sits 12 above the mean of \(3X+Y\).",
        [
            "Multiply the variance 4 by the square of 3. The product is the variance of 3X.",
            "Add the variance 5 of Y to that product. The sum is the variance of 3X+Y.",
            "Take the positive square root of that sum. The root is the standard deviation of 3X+Y.",
            "Divide 12 by that standard deviation. The quotient is the standard coordinate.",
        ],
        r"Scaling by 3 multiplies the variance by 9, and that product is what the next step adds to the variance of Y. The square root needs the sum, and the division needs the square root. Each step is undefined if the previous number has not been computed. Independence is what lets the variances add.",
    )
    b.num(
        2,
        r"A normal quantity has mean 5 and standard deviation 3. How many standard deviations above the mean is the point 11?",
        (11 - 5) / 3,
        "(unitless)",
        r"The point sits \(11-5 = 6\) above the mean. Divide by the standard deviation 3 to get 2. Dividing by the variance 9 instead would use the square of the standard deviation. The raw distance 6 is not yet in standard units.",
        BELL, BELL_ALT,
    )
    b.num(
        2,
        r"\(X\) is normal with mean 4 and variance 9. Let \(Y = 2X + 1\). What is the variance of \(Y\)?",
        4 * 9,
        "(unitless)",
        r"Multiplying by 2 multiplies the variance by \(2^2 = 4\). Adding 1 does not change the variance. So the variance of \(Y\) is \(4 \cdot 9 = 36\). The mean of \(Y\) is \(2\cdot 4 + 1 = 9\), and that is not the variance. The original variance 9 is the variance of \(X\), not of \(Y\).",
        BELL, BELL_ALT,
    )
    b.multi(
        3,
        r"Which statements are true of a normal quantity?",
        [
            r"Adding a constant adds that constant to the mean and leaves the variance unchanged",
            r"Multiplying by \(-2\) leaves the variance unchanged",
            r"A larger variance makes the density at the mean larger",
            r"The probability of the single point at the mean is 0",
        ],
        [0, 3],
        r"A shift changes only the mean. Multiplying by \(-2\) multiplies the variance by 4, so the variance does change. The density at the mean is \(1/(\sigma\sqrt{2\pi})\), which gets smaller as the variance grows. A single point still has probability 0.",
    )
    b.find_error(
        3,
        r"This argument is about a normal quantity with mean 5 and variance 4. Exactly one step is wrong.",
        [
            r"The variance is 4, so the standard deviation is 2.",
            r"The point 9 is \((9-5)/2 = 2\) standard deviations above the mean.",
            r"The density at the mean equals the standard deviation, so it equals 2.",
            r"Adding 1 to the quantity adds 1 to the mean and leaves the variance equal to 4.",
        ],
        2,
        r"The standard deviation is the positive square root of 4, and \((9-5)/2 = 2\) is the right standard coordinate. Adding 1 shifts the mean and does not touch the variance. The density at the mean is \(1/(2\sqrt{2\pi})\), not the standard deviation 2.",
        reasons=[
            r"The density at the mean is 1 over (the standard deviation times \(\sqrt{2\pi}\)), not the standard deviation",
            r"The standard deviation should have been left as the variance 4",
            r"A normal density is 0 at the mean",
            r"Adding 1 also adds 1 to the variance",
        ],
        correct_reason=0,
    )
    b.num(
        3,
        r"\(X\) is normal with mean 1 and variance 4. \(Y\) is normal with mean 2 and variance 5, and \(X\) and \(Y\) are independent. What is the mean of \(X - Y\)?",
        1 - 2,
        "(unitless)",
        r"The mean of a difference is the difference of the means, \(1 - 2 = -1\). Independence is not needed for that fact. Independence is what makes the variance of \(X-Y\) equal to \(4+5\). The variance sum 9 is not the mean.",
        BELL, BELL_ALT,
    )
    b.sym(
        4,
        r"\(X\) is normal with mean \(m\) and standard deviation \(s > 0\). Enter the standard coordinate of a point \(x\), as an expression in \(x\), \(m\), and \(s\).",
        "(x-m)/s",
        {"x": (-1.0, 6.0), "m": (0.3, 2.5), "s": (0.4, 3.0)},
        r"Subtract the mean, then divide by the standard deviation. Dividing by the variance \(s^2\) would be the wrong scale, and subtracting \(s\) from \(x\) does not center the bell.",
        alternates=["(x-m)*s**(-1)"],
        preview=p,
    )
    b.num(
        4,
        r"A standard normal quantity has mean 0 and variance 1. What is the value of its density at 0?",
        at_zero,
        "(unitless)",
        r"The standard deviation is 1. The density at the mean is \(1/(\sigma\sqrt{2\pi}) = 1/\sqrt{2\pi}\). The value 1 is the height of the unnormalized curve \(\exp(0)\), and it still needs to be divided by \(\sqrt{2\pi}\).",
        BELL, BELL_ALT,
        preview=p,
    )
    b.mc(
        4,
        r"\(X\) and \(Y\) are independent normals, with variances 3 and 5. What is the variance of \(X+Y\)?",
        [
            r"8",
            r"15",
            r"2",
            r"0, because independent quantities cancel",
        ],
        0,
        r"Independence lets the variances add: \(3+5 = 8\). The product 15 is not the variance of a sum. Independence does not make the sum constant, so the variance is not 0. The difference \(X-Y\) has the same variance 8, not variance 2.",
        BELL, BELL_ALT,
        preview=p,
    )
    b.save()
    return b


def bank_mle():
    b = Bank("general-maximum-likelihood")
    p = PREV["general-maximum-likelihood"]
    b.mc(
        1,
        r"The likelihood of a sample is which function?",
        [
            r"The parameter, read as a function of the sample",
            r"The probability mass or the density of the sample, read as a function of the parameter",
            r"The expected value of the parameter",
            r"A number that is always between 0 and 1, even when the model is a density",
        ],
        1,
        r"Plug the observations into the mass or the density and then vary the parameter. That function is the likelihood. A density can be larger than 1, so the likelihood need not lie in \([0,1]\). The expected value of the parameter is a property of an estimator, not the definition of the likelihood.",
        FLOW, FLOW_ALT,
    )
    b.num(
        1,
        r"A trial succeeds with unknown probability \(p\) and otherwise fails. In 20 independent trials there are 8 successes. What value of \(p\) maximizes the likelihood?",
        8 / 20,
        "(unitless)",
        r"The likelihood is \(p^8(1-p)^{12}\). Its natural log is \(8\ln p + 12\ln(1-p)\). The derivative \(8/p - 12/(1-p)\) is 0 at \(p = 8/20\). The failure fraction \(12/20\) maximizes a different count. The log does not move the maximizer, because it is an increasing function.",
    )
    b.mc(
        1,
        r"Replacing a positive likelihood by its natural log does what to the maximizer?",
        [
            r"It can move the maximizer, because the log bends the curve",
            r"It leaves the maximizer where it was, because the log is increasing",
            r"It forces the maximizer to be unbiased",
            r"It replaces the parameter by its reciprocal",
        ],
        1,
        r"If \(a > b > 0\), then \(\ln a > \ln b\). The largest value stays the largest value, so the parameter that attains it does not change. The log does not speak to bias. It also does not invert the parameter.",
        BUMP, BUMP_ALT,
    )
    b.order(
        2,
        r"Independent trials succeed with unknown probability \(p\). The sample has success count \(k\) and failure count \(n-k\), with \(0 < k < n\). Put these steps in the order that maximizes the likelihood.",
        [
            "Write the likelihood as p to the power k times (1-p) to the power n-k.",
            "Take the natural log of that likelihood. The log is increasing, so the maximizer stays the same.",
            "Differentiate that log with respect to p and set the derivative equal to 0.",
            "Solve the equation. The solution is k divided by n.",
        ],
        r"The log is the log of the product written in the first step, so the product comes first. The derivative is the derivative of that log, so the log comes before the derivative. The solution step uses the equation the derivative just produced. Swapping an adjacent pair uses an expression that has not been written yet.",
    )
    b.num(
        2,
        r"The observations 2, 5, 3, and 6 are independent draws from the uniform density on \([0,\theta]\), with \(\theta > 0\) unknown. Every observation lies in \([0,\theta]\). What value of \(\theta\) maximizes the likelihood?",
        6,
        "(unitless)",
        r"If \(\theta\) is below the largest observation, the density of the sample is 0. If \(\theta\) is at least 6, the likelihood is \(1/\theta^4\), which decreases as \(\theta\) grows. The maximum is at the boundary \(\theta = 6\). The sample average is not the maximizer for this uniform model.",
        DOTS_U, DOTS_ALT,
    )
    obs = (1, 3, 4, 2)
    b.num(
        2,
        r"Each independent observation has density \(\theta e^{-\theta x}\) for \(x > 0\), with \(\theta > 0\). The observations are 1, 3, 4, and 2. What value of \(\theta\) maximizes the likelihood?",
        len(obs) / sum(obs),
        "(unitless)",
        r"The log likelihood is \(4\ln\theta - \theta(1+3+4+2)\). Its derivative is \(4/\theta - 10\), which is 0 at \(\theta = 4/10\). The second derivative \(-4/\theta^2\) is negative, so this critical point is a maximum. The sum 10 itself is not the maximizer.",
        DOTS_R, DOTS_ALT,
    )
    b.multi(
        3,
        r"Which statements are true about maximizing a likelihood?",
        [
            r"For independent observations, the joint mass or density is the product of the individual ones",
            r"The maximizer is always equal to the true parameter",
            r"The maximizer can have an expected value different from the true parameter",
            r"Multiplying the likelihood by a positive constant that does not depend on the parameter moves the maximizer",
        ],
        [0, 2],
        r"Independence is the product rule for the joint mass or density. The uniform model on \([0,\theta]\) has maximizer equal to the largest observation, and the expected largest observation is below \(\theta\), so the maximizer need not be unbiased. A positive constant factor does not change which parameter wins.",
        BUMP, BUMP_ALT,
    )
    b.find_error(
        3,
        r"Five independent trials produced four successes. Exactly one step is wrong.",
        [
            r"Four of the five trials are successes, and the other is a failure.",
            r"The likelihood is \(p^{4}(1-p)^{1}\).",
            r"The maximizer is the failure count divided by the trial count, so it is \(1/5\).",
            r"Maximizing the likelihood does not, by itself, make the maximizer unbiased.",
        ],
        2,
        r"The likelihood \(p^4(1-p)\) is right, and maximizing it does not guarantee that the estimator is unbiased. The maximizer of this likelihood is the success fraction \(4/5\), not the failure fraction \(1/5\).",
        reasons=[
            r"The maximizer is the success count divided by the trial count, which is 4/5",
            r"The likelihood should have been the sum of the masses, not the product",
            r"The maximizer is the failure count times the trial count",
            r"A likelihood has no maximizer",
        ],
        correct_reason=0,
    )
    b.num(
        3,
        r"Independent trials succeed with unknown probability \(p\). In 15 trials there are 9 successes. What value of \(p\) maximizes the likelihood?",
        9 / 15,
        "(unitless)",
        r"The same derivative as in the two-count model is zero at the success fraction. Here that fraction is \(9/15 = 0.6\). The failure fraction \(6/15\) is the maximizer of the failure count, not of this likelihood.",
    )
    b.sym(
        4,
        r"Independent trials succeed with unknown probability \(p\). There are \(k\) successes in \(n\) trials, with \(n > k > 0\). Enter the maximizer of the likelihood as an expression in \(k\) and \(n\).",
        "k/n",
        {"n": (8, 40), "k": (1, 6)},
        r"The log likelihood is \(k\ln p + (n-k)\ln(1-p)\). Setting the derivative to 0 gives \(k/p = (n-k)/(1-p)\), so \(p = k/n\). The failure fraction \((n-k)/n\) is a different function of the sample.",
        alternates=["k*n**(-1)"],
        preview=p,
    )
    late = (2, 2, 6)
    b.num(
        4,
        r"Each independent observation has density \(\theta e^{-\theta x}\) for \(x > 0\), with \(\theta > 0\). The observations are 2, 2, and 6. What value of \(\theta\) maximizes the likelihood?",
        len(late) / sum(late),
        "(unitless)",
        r"The log likelihood is \(3\ln\theta - \theta(2+2+6)\). The critical point is \(\theta = 3/10\). The sample average \(10/3\) is the reciprocal of this maximizer, not the maximizer itself.",
        DOTS_R2, DOTS_ALT,
        preview=p,
    )
    b.mc(
        4,
        r"The observations 1.5, 2, and 4 are independent draws from the uniform density on \([0,\theta]\). Which value of \(\theta\) maximizes the likelihood?",
        [
            r"4",
            r"2.5, the average of the three observations",
            r"1.5, the smallest observation",
            r"0, because a uniform density does not depend on the observations once \(\theta\) is fixed",
        ],
        0,
        r"The likelihood is 0 when \(\theta < 4\), and it equals \(1/\theta^3\) when \(\theta \ge 4\). Among those values, \(1/\theta^3\) is largest at \(\theta = 4\). The average and the smallest observation leave the largest observation outside \([0,\theta]\), where the likelihood is 0.",
        DOTS_U2, DOTS_ALT,
        preview=p,
    )
    b.save()
    return b


def bank_supervised():
    b = Bank("supervised-learning-problem")
    p = PREV["supervised-learning-problem"]
    b.mc(
        1,
        r"A supervised prediction problem is which of these?",
        [
            r"One labeled pair that the predictor must memorize",
            r"A distribution over input-label pairs, and a goal of small expected loss on a fresh pair",
            r"A procedure that groups inputs that have no labels",
            r"A density on a single number, with no input and no label",
        ],
        1,
        r"The model is a distribution on pairs \((x,y)\). A predictor maps an input to a label, or to a distribution over labels. The goal is a small expected loss on a pair drawn from that distribution. One memorized pair is not the distribution. Clustering uses no labels.",
        PREDICT, PREDICT_ALT,
    )
    b.num(
        1,
        r"Five input-label pairs are equally likely. A predictor matches the label on four of them and misses one. Zero-one loss is 0 on a match and 1 on a miss. What is the expected zero-one loss on a fresh pair?",
        1 / 5,
        "(unitless)",
        r"Each pair has probability \(1/5\). The loss is 1 on one pair and 0 on the other four, so the expected loss is \(1/5\). The match count 4 would be the expected loss of a score that rewards matches. The expected loss is not 1, because most of the probability sits on matches.",
        PREDICT, PREDICT_ALT,
    )
    b.mc(
        1,
        r"In this problem, a predictor is which object?",
        [
            r"A function that takes an input and returns a label, or a distribution over labels",
            r"The list of pairs itself",
            r"The expected loss, which is one number and does not take an input",
            r"A rule that reads the label and returns the label",
        ],
        0,
        r"The predictor is the function you apply to a fresh input, before the label is seen. The list of pairs is the model of the data, not the predictor. The expected loss scores a predictor. It is not the predictor. A rule that reads the label is not a function of the input alone.",
        PREDICT, PREDICT_ALT,
    )
    b.order(
        2,
        r"Four pairs have probabilities that already add to 1. Put these steps in order to compute the expected loss of a given predictor.",
        [
            "Apply the predictor to each input and score that prediction against the pair's label.",
            "Multiply each score by that pair's probability.",
            "Add those products. The sum is the expected loss on a fresh pair.",
        ],
        r"The product needs the score, so the predictor has to be applied first. The sum needs the products, so the multiplications come before the addition. Swapping either adjacent pair uses a number that has not been computed.",
    )
    b.num(
        2,
        r"The pairs \((1,2)\), \((2,4)\), and \((3,8)\) are equally likely. The predictor is \(h(x) = 2x\). Absolute loss is the nonnegative difference of the label and the prediction. What is the expected absolute loss?",
        2 / 3,
        "(unitless)",
        r"The predictions are 2, 4, and 6. The absolute losses are 0, 0, and \(|8-6| = 2\). Each pair has probability \(1/3\), so the expected loss is \(2/3\). The single loss 2 is not yet averaged, and a squared loss would square the 2 before averaging.",
        PREDICT, PREDICT_ALT,
    )
    b.num(
        2,
        r"The pairs \((1,2)\), \((2,4)\), and \((3,8)\) are equally likely. The predictor is \(h(x) = 2x\). Squared loss is the square of the difference between the label and the prediction. What is the expected squared loss?",
        4 / 3,
        "(unitless)",
        r"The errors are 0, 0, and \(8-6 = 2\). The squared losses are 0, 0, and 4. The expected value is \(4/3\). The absolute loss \(2/3\) forgets the square. The unsquared error 2 is not the expected squared loss.",
        PREDICT, PREDICT_ALT,
    )
    b.multi(
        3,
        r"Which statements are true of a supervised prediction problem?",
        [
            r"The expected loss averages the per-pair score using the pair's probability",
            r"A predictor may return a distribution over labels instead of one label",
            r"The goal is to make the loss on one memorized pair as large as possible",
            r"If every pair in the support has the same label, every predictor has the same expected zero-one loss",
        ],
        [0, 1],
        r"Expectation is the probability-weighted average of the score. A predictor is allowed to return a distribution over labels. The goal is a small expected loss, not a large one. A predictor that always returns a different label has expected zero-one loss 1, so predictors do not all tie.",
    )
    b.find_error(
        3,
        r"Four pairs are equally likely. A predictor matches three labels and misses one. Zero-one loss is 0 on a match and 1 on a miss. Exactly one step is wrong.",
        [
            r"Each pair has probability \(1/4\).",
            r"The predictor matches three pairs and misses one.",
            r"The expected zero-one loss is \(3/4\).",
            r"An expected score is the score of one fresh draw from these four pairs.",
        ],
        2,
        r"The probabilities and the match count are right, and an expected score is the score of a fresh draw. Zero-one loss charges 1 for the miss and 0 for each match, so the expected loss is \(1/4\), not the match fraction \(3/4\).",
        reasons=[
            r"Zero-one loss charges the miss, so the expected loss is 1/4",
            r"Equal probability means each pair has probability 1",
            r"The expected loss equals the number of pairs",
            r"A fresh draw ignores the listed probabilities",
        ],
        correct_reason=0,
    )
    b.num(
        3,
        r"Five pairs are equally likely. A predictor misses the label on two of them. Zero-one loss is 1 on a miss and 0 on a match. What is the expected zero-one loss?",
        2 / 5,
        "(unitless)",
        r"Two pairs contribute loss 1 and three contribute loss 0. Each pair has probability \(1/5\), so the expected loss is \(2/5\). The match fraction \(3/5\) counts the pairs the loss ignores.",
        PREDICT, PREDICT_ALT,
    )
    b.sym(
        4,
        r"On a fresh pair, a predictor misses with probability \(p\) and matches otherwise. A miss costs \(a > 0\) and a match costs 0. Enter the expected loss as an expression in \(a\) and \(p\).",
        "a*p",
        {"a": (0.4, 3.0), "p": (0.05, 0.8)},
        r"The expected loss is \(a\cdot p + 0\cdot(1-p) = ap\). The cost \(a\) alone forgets how often the miss happens. The probability \(p\) alone forgets the size of the cost.",
        alternates=["p*a"],
        preview=p,
    )
    b.num(
        4,
        r"The pairs \((0,1)\), \((1,1)\), \((2,0)\), and \((3,1)\) are equally likely. The predictor returns 1 for every input. Zero-one loss is 1 on a miss and 0 on a match. What is the expected zero-one loss?",
        0.25,
        "(unitless)",
        r"The predictor misses only the pair \((2,0)\). That pair has probability \(1/4\), and the other three have loss 0, so the expected loss is \(1/4\). The three matches do not add to the zero-one expectation.",
        PREDICT, PREDICT_ALT,
        preview=p,
    )
    b.mc(
        4,
        r"A predictor matches the label on every pair that has positive probability. What is its expected zero-one loss?",
        [
            r"0",
            r"1",
            r"the number of pairs",
            r"undefined, because a perfect match has no probability",
        ],
        0,
        r"Every pair in the support has loss 0, so the probability-weighted average is 0. The loss is defined on those pairs. It is not 1, and it is not the count of pairs.",
        preview=p,
    )
    b.save()
    return b


def bank_loss():
    b = Bank("prediction-loss")
    p = PREV["prediction-loss"]
    b.mc(
        1,
        r"A prediction loss is which kind of score?",
        [
            r"It can be negative when the prediction is close to the label",
            r"It is nonnegative, and it is 0 when the prediction matches in the sense the task chose",
            r"It is always the squared difference, including when the labels are names",
            r"It is the probability of the input",
        ],
        1,
        r"The score of one prediction against one label is nonnegative. Squared error, absolute error, and zero-one loss are 0 when the prediction equals the label. A negative log of a probability on the observed label is 0 when that probability is 1. Squared error is one task, not the only task. The input's probability is not the score of a prediction.",
        PARA, PARA_ALT,
    )
    b.num(
        1,
        r"The label is 3 and the prediction is 5. What is the squared error?",
        (5 - 3) ** 2,
        "(unitless)",
        r"Squared error is \((3-5)^2 = 4\). The raw difference 2 is the absolute error of these two numbers, not the squared error. The label 3 is not the loss.",
        PARA, PARA_ALT,
    )
    b.mc(
        1,
        r"Zero-one loss of a predicted label against the observed label is",
        [
            r"the absolute difference of two numbers",
            r"0 when the labels agree and 1 when they differ",
            r"the square of the difference",
            r"undefined when the labels agree",
        ],
        1,
        r"Zero-one loss only asks whether the labels are equal. It is 0 on a match and 1 on a miss, including when the labels are names rather than numbers. Absolute error and squared error need numeric labels. A match is defined, and its loss is 0.",
    )
    b.order(
        2,
        r"A predictor puts a probability on the observed label of each pair. Put these steps in order to get the average negative-log loss.",
        [
            "Read the probability the predictor assigned to the observed label of a pair.",
            "Take the natural log of that probability.",
            "Negate that log. The result is the negative-log loss of the pair.",
            "Repeat the negation on every pair, add the resulting losses, and divide by the number of pairs.",
        ],
        r"The log needs the probability. The negation needs the log. The average adds the losses, so the losses have to exist first. Averaging the probabilities before the log is a different, wrong, procedure. Swapping an adjacent pair uses a value the previous step has not produced.",
    )
    b.num(
        2,
        r"The label is \(-1\) and the prediction is 3. What is the absolute error?",
        abs(3 - (-1)),
        "(unitless)",
        r"Absolute error is the nonnegative size of the difference, \(|3-(-1)| = 4\). The signed difference \(-4\) is not a loss. The square of the difference is 16, which is a different loss.",
        VEE, VEE_ALT,
    )
    b.num(
        2,
        r"Four pairs have labels 0, 1, 1, 0 and predictions 0, 1, 0, 0. Zero-one loss is 1 on a miss and 0 on a match. What is the average zero-one loss?",
        1 / 4,
        "(unitless)",
        r"The third pair is the only miss: label 1, prediction 0. One miss in four pairs gives average \(1/4\). The three matches do not add 1 each. The average is not the miss count 1, because the average divides by 4.",
    )
    b.multi(
        3,
        r"Which statements are true?",
        [
            r"Squared error is 0 when the prediction equals the label",
            r"Absolute error can be negative",
            r"The negative log of a probability \(p\) on the observed label is 0 when \(p = 1\)",
            r"Squared error and absolute error always return the same number",
        ],
        [0, 2],
        r"Both squared error and absolute error vanish on a perfect numeric match, and absolute error is nonnegative by definition. \(\ln 1 = 0\), so \(-\ln 1 = 0\). The two numeric losses agree on an error of size 0 or 1, and they disagree on an error of size 2, where the square is 4 and the absolute error is 2.",
        VEE, VEE_ALT,
    )
    b.find_error(
        3,
        r"The label is 4 and the prediction is 1. Exactly one step is wrong.",
        [
            r"The difference of the label and the prediction is \(4-1 = 3\).",
            r"The squared error is \(3^2 = 9\).",
            r"The absolute error is the negative of that difference, so it is \(-3\).",
            r"The zero-one loss is 1, because the prediction and the label differ.",
        ],
        2,
        r"The difference 3 and its square 9 are right, and unequal labels have zero-one loss 1. Absolute error is the nonnegative size of the difference, so it is 3, not \(-3\). A loss in this skill is not negative.",
        fig=VEE, alt=VEE_ALT,
        reasons=[
            r"Absolute error is the nonnegative size of the difference, so it is 3",
            r"Squared error should have been the unsquared difference",
            r"Zero-one loss is 0 when the labels differ",
            r"A loss is allowed to be negative when the prediction is too small",
        ],
        correct_reason=0,
    )
    b.num(
        3,
        r"A predictor puts probability \(1/2\) on the observed label. The loss is the negative of the natural log of that probability. What is the loss?",
        -math.log(0.5),
        "(unitless)",
        r"The natural log of \(1/2\) is \(-\ln 2\), and negating it gives \(\ln 2\). The probability \(1/2\) is not the loss. The log without the minus sign is negative, and a loss here is nonnegative.",
    )
    b.sym(
        4,
        r"A predictor puts probability \(p\) on the observed label, with \(0 < p \le 1\). Enter the negative-log loss as an expression in \(p\). Use \(\ln\) for the natural log.",
        "-ln(p)",
        {"p": (0.15, 0.9)},
        r"The loss is \(-\ln p\). The probability \(p\) itself is not the loss, and \(\ln p\) is negative when \(p < 1\), so it is not this loss.",
        alternates=["-1*ln(p)"],
        preview=p,
    )
    b.num(
        4,
        r"Three labels are 1, 2, and 4. The predictions are 2, 2, and 1. What is the average squared error?",
        ((1 - 2) ** 2 + (2 - 2) ** 2 + (4 - 1) ** 2) / 3,
        "(unitless)",
        r"The squared errors are \(1^2 = 1\), \(0^2 = 0\), and \(3^2 = 9\). Their average is \(10/3\). The average of the absolute errors is \((1+0+3)/3 = 4/3\), which drops the square on the last error.",
        PARA, PARA_ALT,
        preview=p,
    )
    b.mc(
        4,
        r"The label is 0. One prediction is 2 and another prediction is \(-1\). Which prediction has the smaller absolute error?",
        [
            r"The prediction 2, whose absolute error is 2",
            r"The prediction \(-1\), whose absolute error is 1",
            r"They tie, because both predictions differ from 0",
            r"Absolute error is undefined for a negative prediction",
        ],
        1,
        r"Absolute error depends on the size of the difference, not on the sign of the prediction. \(|-1-0| = 1\) and \(|2-0| = 2\), so the prediction \(-1\) is closer. A negative prediction is allowed, and the two errors are not equal.",
        VEE, VEE_ALT,
        preview=p,
    )
    b.save()
    return b


def bank_split():
    b = Bank("train-and-test-split")
    p = PREV["train-and-test-split"]
    b.mc(
        1,
        r"How are a training sample and a test sample used?",
        [
            r"Fit the predictor on the training sample, and estimate the expected loss of that frozen predictor on a separate test sample",
            r"Fit the predictor on the test sample, so the estimate uses the same pairs as the fit",
            r"Use one sample both to fit and to estimate, and call the result untouched",
            r"Use the test sample to choose the predictor's parameters, and use the training sample only as a report",
        ],
        0,
        r"The fit sees only the training pairs. After the predictor is frozen, the average loss on fresh test pairs estimates its expected loss. Fitting on the test pairs makes that average optimistic. The test sample is not the sample that chooses the parameters.",
        SPLIT2, SPLIT2_ALT,
    )
    b.num(
        1,
        r"A predictor is already frozen. Its losses on three test pairs are 3, 5, and 4. What is the test estimate of expected loss?",
        (3 + 5 + 4) / 3,
        "(unitless)",
        r"The estimate is the average of the test losses, \((3+5+4)/3 = 4\). The largest loss 5 is one pair, not the estimate. The sum 12 has not been divided by the number of test pairs.",
        SPLIT2, SPLIT2_ALT,
    )
    b.mc(
        1,
        r"What goes wrong if the test pairs are used to fit the predictor?",
        [
            r"The test average becomes an optimistic estimate of the expected loss of a predictor that was chosen without those pairs",
            r"Nothing. The test average does not change when the fit sees the test pairs",
            r"The test average is optimistic only when it is larger than the training average",
            r"An estimate is optimistic when it is computed before any fit",
        ],
        0,
        r"Once the fit has seen the test pairs, the test average describes a predictor that was allowed to use them. That average tends to look better than the expected loss of a predictor frozen before those pairs were seen. Optimism is about a loss that is too small, not about a test average that exceeds the training average.",
        SPLIT2, SPLIT2_ALT,
    )
    b.order(
        2,
        r"Put these steps in the order that estimates the expected loss of one predictor.",
        [
            "Fit the predictor using only the training pairs.",
            "Freeze that predictor, so no test pair can change it.",
            "Score the frozen predictor on each test pair.",
            "Average those test scores. The average estimates the expected loss of the frozen predictor.",
        ],
        r"The freeze step refers to the predictor the fit just produced. The scores are scores of that frozen predictor, so the freeze comes first. The average adds those scores, so the scores come first. Swapping an adjacent pair uses a predictor or a list of scores that the previous step has not produced.",
    )
    b.num(
        2,
        r"A frozen predictor has test losses 1, 2, 3, and 6. What is the test estimate of its expected loss?",
        (1 + 2 + 3 + 6) / 4,
        "(unitless)",
        r"The estimate is the average \((1+2+3+6)/4 = 3\). The sum 12 is the total, not the per-pair estimate. The largest loss 6 is one pair.",
        SPLIT2, SPLIT2_ALT,
    )
    b.num(
        2,
        r"A frozen predictor has training average loss 1 and test average loss 4. By how much does the test estimate exceed the training average?",
        4 - 1,
        "(unitless)",
        r"The difference is \(4-1 = 3\). The test estimate to report is still 4. The training average 1 is not an untouched estimate of expected loss, because the predictor was fit on those pairs.",
    )
    b.multi(
        3,
        r"Which statements are true of a train and test split?",
        [
            r"The test average estimates the expected loss of a predictor that is already frozen",
            r"A small training average, by itself, is an untouched estimate of expected loss",
            r"The test sample is not a source of pairs for the fit",
            r"Swapping the two names after fitting on both samples restores an untouched estimate",
        ],
        [0, 2],
        r"The test average is an estimate only for the frozen predictor. The training average scores pairs the fit already used, so it is not untouched. The test pairs stay out of the fit. Renaming two samples that were both used in the fit does not create a held-out sample.",
    )
    b.find_error(
        3,
        r"Someone reports a test average. Exactly one step is wrong.",
        [
            r"The predictor is fit on the training pairs.",
            r"The average loss on a separate test sample estimates the expected loss of that frozen predictor.",
            r"Refitting the predictor on the test pairs leaves the test average an unbiased estimate of the original frozen predictor.",
            r"The test pairs are held out of the fit.",
        ],
        2,
        r"Fitting on the training pairs and holding the test pairs out is the split. The test average then estimates the frozen predictor. Refitting on the test pairs produces a different predictor, and the test average of that new predictor is no longer an estimate for the original one.",
        reasons=[
            r"Refitting on the test pairs makes the average describe a predictor that has seen those pairs",
            r"The fit should have used the test pairs from the start",
            r"A test estimate is the sum of the losses, not their average",
            r"Holding the test pairs out is what makes the estimate optimistic",
        ],
        correct_reason=0,
    )
    b.num(
        3,
        r"A split has 80 training pairs and 20 test pairs. What fraction of the pairs are test pairs?",
        20 / 100,
        "(unitless)",
        r"The test fraction is \(20/(80+20) = 1/5\). The training fraction \(80/100\) is the other block. The count 20 is not a fraction of the whole split.",
        SPLIT2, SPLIT2_ALT,
    )
    b.sym(
        4,
        r"A frozen predictor has three test losses \(t1\), \(t2\), and \(t3\). Enter the test estimate of expected loss as an expression in \(t1\), \(t2\), and \(t3\).",
        "(t1+t2+t3)/3",
        {"t1": (0.2, 5.0), "t2": (0.2, 5.0), "t3": (0.2, 5.0)},
        r"The estimate is the average of the test losses. The sum without the division by 3 is the total, not the per-pair estimate. A training loss does not appear in this expression.",
        alternates=["(t1+t2+t3)*3**(-1)"],
        preview=p,
    )
    b.num(
        4,
        r"A frozen predictor has test squared losses 1, 1, 1, and 5. What is the test estimate of expected squared loss?",
        (1 + 1 + 1 + 5) / 4,
        "(unitless)",
        r"The average is \((1+1+1+5)/4 = 2\). The unusual loss 5 pulls the average up, but it does not replace the average. The sum 8 is the total.",
        preview=p,
    )
    b.mc(
        4,
        r"A frozen predictor has training average loss 0.1 and test average loss 0.8. Which number is the estimate of expected loss?",
        [
            r"0.8, the test average",
            r"0.1, the training average",
            r"0.45, the midpoint of the two averages",
            r"0.7, the gap between the two averages",
        ],
        0,
        r"The training average scores pairs the fit already used. The test average is the estimate for the frozen predictor. The midpoint and the gap mix the two averages into a number that is neither the training score nor the test estimate.",
        SPLIT2, SPLIT2_ALT,
        preview=p,
    )
    b.save()
    return b


def bank_valid():
    b = Bank("validation-split")
    p = PREV["validation-split"]
    b.mc(
        1,
        r"What is a validation slice for?",
        [
            r"It is held out of the training pairs and used to choose a discrete setting. The test sample is not used for that choice",
            r"It is a second copy of the test sample, and the test sample chooses the setting",
            r"Its pairs are added to the fit of every setting, and the setting is then chosen by training loss",
            r"It replaces the loss with a count of pairs",
        ],
        0,
        r"The validation slice chooses a setting such as a neighbor count or a penalty weight. Those pairs are not part of the fit, and the test pairs are not part of the choice. Using the test sample to choose spends it. Training loss is the score on pairs the fit already saw.",
        SPLIT3, SPLIT3_ALT,
    )
    b.num(
        1,
        r"Three neighbor counts are compared on a validation slice. For counts 1, 3, and 5 the validation losses are 4, 2, and 3. Which count is chosen?",
        3,
        "(unitless)",
        r"The choice is the count with the smallest validation loss. That loss is 2, at count 3. Count 1 has the largest validation loss. Count 5 is better than 1 and worse than 3.",
        SPLIT3, SPLIT3_ALT,
    )
    b.mc(
        1,
        r"Choosing the setting by the test loss does what to the test sample?",
        [
            r"It leaves the test average as an untouched estimate of the chosen setting",
            r"It spends the test sample, so the reported test number is no longer an untouched estimate",
            r"It is harmless, because the validation slice is the sample that must stay untouched",
            r"It is impossible, because a discrete setting cannot be chosen from data",
        ],
        1,
        r"The test sample estimates one setting that was already chosen. If the test losses are what choose the setting, the test sample is doing the job of a validation slice. The number you then report has been used in the choice. The validation slice is the one that is allowed to be used for the choice.",
        SPLIT3, SPLIT3_ALT,
    )
    b.order(
        2,
        r"Several discrete settings are available. Put these steps in the order that chooses one and then estimates its expected loss.",
        [
            "Fit each setting on the training pairs only.",
            "Score each fitted setting on the validation slice.",
            "Keep the setting whose validation score is smallest.",
            "Score that one frozen setting on the test sample, and report that test score.",
        ],
        r"The validation scores need the fitted settings, so the fits come first. The kept setting is the one with the best of those scores, so the scores come first. The test score is the score of the kept setting, so the choice comes first. Using the test scores to keep a setting skips the validation comparison.",
    )
    b.num(
        2,
        r"Three penalty weights, 0.1, 1, and 10, have validation losses 5, 2, and 4. Which weight is chosen?",
        1,
        "(unitless)",
        r"The smallest validation loss is 2, and it belongs to the weight 1. The smallest weight 0.1 has the largest validation loss. The weight 10 is not the minimizer of the validation loss.",
        SPLIT3, SPLIT3_ALT,
    )
    b.num(
        2,
        r"A split has 100 training pairs, 20 validation pairs, and 30 test pairs. What fraction of all the pairs are test pairs?",
        30 / 150,
        "(unitless)",
        r"The total is \(100+20+30 = 150\). The test fraction is \(30/150 = 1/5\). The validation fraction \(20/150\) is a different slice. The count 30 is not a fraction of the split.",
        SPLIT3, SPLIT3_ALT,
    )
    b.multi(
        3,
        r"Which statements describe a correct validation split?",
        [
            r"The setting is chosen by the validation score",
            r"After the choice, the reported estimate is the test score of the chosen setting",
            r"The reported estimate is the best test score among the settings, even if that setting lost on validation",
            r"The validation pairs are used to fit the candidate settings",
        ],
        [0, 1],
        r"Validation chooses, and the test score of that one choice is the report. Picking the best test score spends the test sample. The validation pairs are held out of the fit, so they are not training pairs.",
    )
    b.find_error(
        3,
        r"Three settings have validation losses 0.6, 0.25, and 0.4. Exactly one step is wrong.",
        [
            r"Each setting is fit on the training pairs only.",
            r"The validation losses of the three settings are 0.6, 0.25, and 0.4.",
            r"The setting with validation loss 0.6 is kept, because its training loss was the smallest.",
            r"The test loss of the kept setting is the number that gets reported.",
        ],
        2,
        r"The fits stay on the training pairs, and the report is the test loss of the kept setting. The kept setting is the one with validation loss 0.25, the smallest validation loss. A smaller training loss is not the selection rule.",
        reasons=[
            r"Keep the setting with the smallest validation loss, which is 0.25",
            r"The smallest validation loss is 0.6",
            r"The test losses are what choose the setting",
            r"All three test losses must be averaged into the report",
        ],
        correct_reason=0,
    )
    b.num(
        3,
        r"Setting A has training loss 0.1 and validation loss 0.8. Setting B has training loss 0.4 and validation loss 0.3. What is the validation loss of the setting that should be kept?",
        0.3,
        "(unitless)",
        r"The kept setting is the one with the smaller validation loss, which is 0.3. The training loss 0.1 looks better and is the wrong criterion, because those pairs were used to fit the setting.",
        SPLIT3, SPLIT3_ALT,
    )
    b.sym(
        4,
        r"A split has \(nt\) training pairs, \(nv\) validation pairs, and \(ns\) test pairs, all positive. Enter the fraction of pairs that are test pairs, as an expression in \(nt\), \(nv\), and \(ns\).",
        "ns/(nt+nv+ns)",
        {"nt": (20, 80), "nv": (5, 30), "ns": (5, 40)},
        r"The test fraction is the test count divided by the total count. Dropping the validation count from the denominator treats the validation pairs as if they were not in the split. The training fraction uses \(nt\) in the numerator.",
        alternates=["ns*(nt+nv+ns)**(-1)"],
        preview=p,
    )
    b.num(
        4,
        r"Three settings have validation losses 0.5, 0.2, and 0.4, in that order. Their test losses are 0.1, 0.35, and 0.3, in the same order. The setting is chosen by validation, and only then is the test loss read. What number is reported?",
        0.35,
        "(unitless)",
        r"The smallest validation loss is 0.2, the second setting. Its test loss is 0.35, and that is the report. The smallest test loss is 0.1, on the setting that lost the validation comparison. Reporting 0.1 would mean the test sample made the choice.",
        preview=p,
    )
    b.mc(
        4,
        r"A setting has already been chosen by the validation slice. You then look at the other settings' test losses and switch to one with a smaller test loss. What is true of the new test number?",
        [
            r"It is a better untouched estimate, because the test loss got smaller",
            r"The test sample has now chosen the setting, so the new number is not an untouched estimate",
            r"The switch is required, because the smallest test loss is the definition of the estimate",
            r"The switch does nothing, because every setting has the same test loss",
        ],
        1,
        r"The test sample was supposed to score one frozen choice. Switching after seeing the other test losses uses the test sample as a second validation slice. A smaller number is not, by that fact, an untouched estimate. The settings' test losses were not assumed equal.",
        SPLIT3, SPLIT3_ALT,
        preview=p,
    )
    b.save()
    return b


def expl_density():
    fig = flat_density("uniform density on an interval")
    sections = [
        {
            "heading": "The idea",
            "figure": fig,
            "figure_alt": FLAT_ALT,
            "body_md": (
                "A continuous quantity is described by a density, a function \(f\) that is never negative. "
                "The probability of an interval is the area under \(f\) on that interval. "
                "The figure shows the simplest case: a flat graph on a bounded interval and zero outside it. "
                "The area of the whole graph is 1. A single point has width 0, so its probability is 0 even where \(f\) is positive. "
                "The value \(f(x)\) is a height, not a probability, and a height is allowed to be larger than 1."
            ),
        },
        {
            "heading": "Key equations",
            "body_md": (
                "The area of a constant height \(c\) from \(a\) to \(b\) is \(c(b-a)\). "
                "That is the integral of a constant. "
                "For the uniform density on \([a,b]\), the area is 1, so the height is \(1/(b-a)\). "
                "The integral of \(x\) from \(a\) to \(b\) is \((b^2-a^2)/2\). "
                "The mean of a continuous quantity is the integral of \(x\, f(x)\). "
                "On a uniform interval the mean is the midpoint, because \(\int_a^b x/(b-a)\, dx = (a+b)/2\)."
            ),
        },
        {
            "heading": "Worked example",
            "body_md": (
                "Take the uniform density on the interval from 4 to 10. "
                "The length is 6, so the height is \(1/6\). "
                "The probability of the interval from 4 to 5 is the height times 1, which is \(1/6\). "
                "The probability of the single point 7 is 0. "
                "The mean is the midpoint \((4+10)/2 = 7\)."
            ),
        },
        {
            "heading": "Pitfalls",
            "body_md": (
                "Do not read the height as the probability of a point. "
                "Do not forget to check the total area: a nonnegative function whose area is 2 is not a density until it is rescaled. "
                "Closing or opening an endpoint does not change the probability, because the endpoints are single points. "
                "A density may be zero on part of the line. Outside the uniform interval the height is 0, and that region adds nothing to the area."
            ),
        },
        {
            "heading": "Where this leads",
            "body_md": (
                "The normal bell is a density on the whole line, with a mean and a variance instead of a flat interval. "
                "A likelihood reads a density as a function of an unknown parameter. "
                "A kernel estimate builds a density by averaging bumps placed on observations. "
                "Each of those uses the area rule from this skill."
            ),
        },
    ]
    save_explainer("probability-density", "Probability densities", sections)
    return sections


def expl_normal():
    fig = bell("normal bell centered at its mean")
    sections = [
        {
            "heading": "The idea",
            "figure": fig,
            "figure_alt": BELL_ALT,
            "body_md": (
                "A density is a nonnegative function whose area is 1. "
                "A normal density is the bell in the figure: highest at its mean, and positive on the whole line. "
                "The variance sets the width. A larger variance spreads the same area 1 over a wider set, so the bell is shorter. "
                "The standard deviation \(\sigma\) is the positive square root of the variance. "
                "The function \(\exp\) turns a sum into a product, and \(\exp(0) = 1\). "
                "The area of the bell over the whole line is an improper integral, from \(-\infty\) to \(\infty\), and that area is 1."
            ),
        },
        {
            "heading": "Key equations",
            "body_md": (
                "The density is \(\\frac{1}{\\sigma\\sqrt{2\\pi}}\\exp\\left(-\\frac{(x-\\mu)^2}{2\\sigma^2}\\right)\). "
                "At \(x = \\mu\) the exponential is 1, so the height is \(1/(\\sigma\\sqrt{2\\pi})\). "
                "The standard coordinate is \((x-\\mu)/\\sigma\). "
                "If \(X\) is normal and \(a \\neq 0\), then \(aX+b\) is normal with mean \(a\\mu+b\) and variance \(a^2\\sigma^2\). "
                "Adding a constant changes the mean and leaves the variance fixed. "
                "When two normals are independent, the joint density is the product of the two densities, and the variance of their sum or of their difference is the sum of the variances. "
                "The mean of a sum is the sum of the means even without independence."
            ),
        },
        {
            "heading": "Worked example",
            "body_md": (
                "Take a normal with mean 8 and variance 16. "
                "The standard deviation is 4. "
                "The point 12 has standard coordinate \((12-8)/4 = 1\). "
                "The density at the mean is \(1/(4\\sqrt{2\\pi})\). "
                "The shifted and scaled quantity \(-2X+3\) has mean \(-16+3 = -13\) and variance \(4\\cdot 16 = 64\)."
            ),
        },
        {
            "heading": "Pitfalls",
            "body_md": (
                "Do not divide by the variance when you standardize. The scale is \(\\sigma\), not \(\\sigma^2\). "
                "Do not treat the height at the mean as a probability. That height is often less than 1, and the point still has probability 0. "
                "Multiplying by \(-2\) multiplies the variance by 4. The sign does not cancel the square. "
                "Independence is required to add the variances. It is not required to add the means."
            ),
        },
        {
            "heading": "Where this leads",
            "body_md": (
                "A sum of many independent quantities, after centering and scaling, is often close to this bell. "
                "A noising process that adds normal noise uses the same family. "
                "The density formula is also the starting point when a likelihood is built from normal observations."
            ),
        },
    ]
    save_explainer("normal-distribution", "The normal distribution", sections)
    return sections


def expl_mle():
    sections = [
        {
            "heading": "The idea",
            "figure": lanes(["sample", "likelihood", "max"], "from a sample to a maximizer"),
            "figure_alt": "Three blocks in a row, labeled sample, likelihood, and max.",
            "body_md": (
                "A density or a probability mass describes the observations once the parameter is known. "
                "The likelihood reverses the reading: the observations stay fixed, and the parameter varies. "
                "For independent draws, the joint mass or density is the product of the individual ones. "
                "The figure is that order: start from the sample, form the likelihood, then maximize it. "
                "A maximum-likelihood estimate is a parameter value that makes the observed sample as likely as the model allows. "
                "It need not be unbiased. Unbiased means the expected estimate equals the true parameter."
            ),
        },
        {
            "heading": "Key equations",
            "body_md": (
                "The natural log is increasing on positive numbers, and the log of a product is the sum of the logs. "
                "Maximizing \(\\ln L\) gives the same parameter as maximizing a positive likelihood \(L\). "
                "For \(k\) successes in \(n\) independent trials, \(L(p) = p^k(1-p)^{n-k}\), and the maximizer is \(k/n\). "
                "For the density \(\\theta e^{-\\theta x}\) on \(x > 0\), the log likelihood of \(n\) independent observations is \(n\\ln\\theta - \\theta\\sum x_i\), and the maximizer is \(n/\\sum x_i\). "
                "For the uniform density on \([0,\\theta]\), the likelihood is 0 if any observation exceeds \(\\theta\), and it is \(1/\\theta^n\) otherwise. "
                "The maximum is at \(\\theta\) equal to the largest observation. "
                "For \(n\) independent uniform draws on \([0,\\theta]\), the expected largest observation is \(n\\theta/(n+1)\), which is less than \(\\theta\). That is a concrete bias."
            ),
        },
        {
            "heading": "Worked example",
            "body_md": (
                "Three independent observations are 1, 2, and 4, from the uniform density on \([0,\\theta]\). "
                "Any \(\\theta\) below 4 gives likelihood 0, because 4 would be impossible. "
                "For \(\\theta \\ge 4\) the likelihood is \(1/\\theta^3\), largest at \(\\theta = 4\). "
                "The expected value of this maximizer, when the true endpoint is \(\\theta\), is \(3\\theta/4\), not \(\\theta\)."
            ),
        },
        {
            "heading": "Pitfalls",
            "body_md": (
                "Do not maximize the failure count when the likelihood was written for the success count. "
                "Do not average the observations in the uniform endpoint model. The average can sit strictly below the largest observation, where the likelihood is 0. "
                "A positive constant that does not depend on the parameter does not move the maximizer. "
                "The log is a convenience, not a new criterion, but it is only interchangeable with the likelihood where the likelihood is positive."
            ),
        },
        {
            "heading": "Where this leads",
            "body_md": (
                "Logistic regression maximizes a likelihood whose parameter is a weight vector. "
                "A mixture model uses the same idea when the label of the component is hidden, and the maximizer is then found by alternating steps. "
                "Next-token prediction maximizes the probability of the observed token. "
                "A squared residual fit is the special case of a normal likelihood, and that special case is a later skill."
            ),
        },
    ]
    save_explainer("general-maximum-likelihood", "Maximum likelihood", sections)
    return sections


def expl_supervised():
    sections = [
        {
            "heading": "The idea",
            "figure": lanes(["input", "predictor", "label"], "an input mapped toward a label"),
            "figure_alt": "Three blocks in a row, labeled input, predictor, and label.",
            "body_md": (
                "A probability model on a finite set of outcomes assigns each outcome a number in \([0,1]\), and those numbers add to 1. "
                "A supervised problem uses outcomes that are pairs: an input \(x\) and a label \(y\). "
                "The figure is the map a predictor computes, from an input toward a label, without being shown the label first. "
                "The predictor is a function of the input. It may return one label, or a distribution over labels. "
                "The goal is not a small score on one memorized pair. It is a small expected loss on a fresh pair drawn from the same distribution."
            ),
        },
        {
            "heading": "Key equations",
            "body_md": (
                "If the pairs are \(z_1,\\ldots,z_m\) with probabilities \(p_i\) that add to 1, the expected loss of a predictor \(h\) is \(\\sum_i p_i\\, \\ell(z_i, h)\). "
                "Equal probability means each \(p_i = 1/m\), so the expected loss is the plain average of the per-pair scores. "
                "Zero-one loss is 1 when the predicted label differs from \(y\) and 0 when they agree. "
                "A miss that happens with probability \(p\) and costs \(a\), with cost 0 on a match, has expected loss \(ap\)."
            ),
        },
        {
            "heading": "Worked example",
            "body_md": (
                "Four pairs are equally likely: \((1,5)\), \((2,5)\), \((3,9)\), and \((4,5)\). "
                "The predictor returns 5 for every input. "
                "Zero-one loss is 0, 0, 1, 0. The expected loss is \(1/4\). "
                "Absolute loss is 0, 0, 4, 0. The expected absolute loss is \(4/4 = 1\)."
            ),
        },
        {
            "heading": "Pitfalls",
            "body_md": (
                "Do not score the matches when the loss charges the misses. "
                "Do not treat the list of pairs as the predictor. The list is the distribution, in the finite case. "
                "A predictor that reads the label is not a predictor of a fresh pair, because a fresh pair's label is what you are trying to guess. "
                "Two predictors can differ on a pair of probability 0 and still have the same expected loss."
            ),
        },
        {
            "heading": "Where this leads",
            "body_md": (
                "The next skill fixes the score \(\\ell\): squared error, absolute error, zero-one loss, and the negative log of a probability. "
                "Training and testing then estimate the expected loss of a predictor that was built from data. "
                "The expectation written here is the quantity those later estimates are aiming at."
            ),
        },
    ]
    save_explainer("supervised-learning-problem", "A supervised prediction problem", sections)
    return sections


def expl_loss():
    def fn(x):
        return (x - 2) ** 2
    fig = _curve(fn, 0, 4, "prediction", "squared loss", "squared loss against one label")
    sections = [
        {
            "heading": "The idea",
            "figure": fig,
            "figure_alt": "A curve of squared loss against the prediction, touching zero at one prediction and rising on both sides.",
            "body_md": (
                "The supervised problem asks for a small expected loss. This skill is the score inside that expectation. "
                "A loss \(\\ell(y,\\hat{y})\) compares one label \(y\) with one prediction \(\\hat{y}\). "
                "It is nonnegative. The figure is squared error against a numeric label: the curve touches 0 at the matching prediction and rises on both sides. "
                "The task chooses what a match means. Equal labels are a match for squared error, absolute error, and zero-one loss. "
                "A probability prediction matches when it puts mass 1 on the observed label."
            ),
        },
        {
            "heading": "Key equations",
            "body_md": (
                "Squared error is \((y-\\hat{y})^2\). Absolute error is \(|y-\\hat{y}|\), the nonnegative size of the difference. "
                "Zero-one loss is 0 when the labels agree and 1 when they differ. "
                "If the predictor puts probability \(p\) on the observed label, the negative-log loss is \(-\\ln p\). "
                "The natural log satisfies \(\\ln 1 = 0\) and is negative for \(p\) in \((0,1)\), so \(-\ln p\) is positive there and 0 at \(p = 1\). "
                "The expected loss is the probability-weighted average of these scores, the same average as in the supervised problem."
            ),
        },
        {
            "heading": "Worked example",
            "body_md": (
                "The label is 6 and the prediction is 1. "
                "Squared error is \(5^2 = 25\). Absolute error is 5. Zero-one loss is 1, because the values differ. "
                "Separately, a probability prediction that puts mass \(4/5\) on the observed label has negative-log loss \(-\\ln(4/5)\)."
            ),
        },
        {
            "heading": "Pitfalls",
            "body_md": (
                "Absolute error is not the signed difference. A loss here does not go negative. "
                "Squared error and absolute error agree at error sizes 0 and 1, and they disagree elsewhere. "
                "Zero-one loss does not care how far two numeric labels are. Labels 0 and 100 are one miss, the same as labels 0 and 1. "
                "Do not average the probabilities and then take the log. The log is inside each pair's score, and the average comes after."
            ),
        },
        {
            "heading": "Where this leads",
            "body_md": (
                "A training sample is used to build a predictor, and a test sample estimates the expected value of the loss you chose. "
                "Empirical risk is the average of this loss on the training pairs. "
                "Logistic regression and next-token prediction use the negative-log case, where the prediction is a probability."
            ),
        },
    ]
    save_explainer("prediction-loss", "A prediction loss", sections)
    return sections


def expl_split():
    sections = [
        {
            "heading": "The idea",
            "figure": SPLIT2,
            "figure_alt": SPLIT2_ALT,
            "body_md": (
                "The expected loss is an average of the score under the distribution of a fresh pair. "
                "Data give two jobs that must not share the same pairs. "
                "The training block in the figure is the sample used to build the predictor. "
                "The test block is a separate sample used only after the predictor is frozen. "
                "The average loss on the test pairs is an estimate of the expected loss of that frozen predictor. "
                "An average of independent copies is an estimate of an expectation. It is not a promise that the average equals the expectation on a short list."
            ),
        },
        {
            "heading": "Key equations",
            "body_md": (
                "If the frozen predictor has test losses \(\\ell_1,\\ldots,\\ell_n\), the test estimate is \((\ell_1+\\cdots+\\ell_n)/n\). "
                "The training average has the same shape and a different meaning: those pairs were already used to choose the predictor, so the training average is not an untouched estimate. "
                "A test fraction is the test count divided by the count of the whole split."
            ),
        },
        {
            "heading": "Worked example",
            "body_md": (
                "Training losses of a fitted predictor are 7, 1, and 1, so the training average is 3. "
                "The test losses of that same frozen predictor are 8, 5, and 8, so the test estimate is 7. "
                "The number to report as the estimate of expected loss is 7, not 3, and not the gap 4."
            ),
        },
        {
            "heading": "Pitfalls",
            "body_md": (
                "Refitting on the test pairs produces a new predictor. The test average of that new predictor does not estimate the one you froze before looking. "
                "A test average can be smaller or larger than the training average. Larger is not what the word optimistic means. Optimistic means the reported loss is too small because the fit saw the pairs being scored. "
                "Renaming two exhausted samples does not create a held-out sample."
            ),
        },
        {
            "heading": "Where this leads",
            "body_md": (
                "A validation slice is a third block, used to choose a discrete setting before the test sample is opened. "
                "Nearest neighbors stores the training sample and is then judged on held-out pairs. "
                "The test estimate is the number later compared with a training score when you talk about overfitting."
            ),
        },
    ]
    save_explainer("train-and-test-split", "Training and test data", sections)
    return sections


def expl_valid():
    sections = [
        {
            "heading": "The idea",
            "figure": SPLIT3,
            "figure_alt": SPLIT3_ALT,
            "body_md": (
                "The test average estimates one predictor that is already frozen. "
                "Choosing among several settings is a different job, and it needs its own held-out pairs. "
                "The figure adds a middle block, the validation slice, between the training block and the test block. "
                "Each candidate setting is fit on the training pairs only. "
                "The validation slice picks the setting, for example a neighbor count or a penalty weight. "
                "The test sample then scores that one choice. It is not used to pick the winner."
            ),
        },
        {
            "heading": "Key equations",
            "body_md": (
                "If setting \(j\) has validation loss \(v_j\), keep the setting whose validation loss is smallest. "
                "The reported estimate is the test loss of that one setting, not the smallest test loss. "
                "With \(n_t\) training pairs, \(n_v\) validation pairs, and \(n_s\) test pairs, the test fraction of the split is \(n_s/(n_t+n_v+n_s)\)."
            ),
        },
        {
            "heading": "Worked example",
            "body_md": (
                "Three penalty weights have validation losses 0.9, 0.4, and 0.7. "
                "The smallest is 0.4, so that weight is kept. "
                "The test losses of the three weights, in the same order, are 0.22, 0.61, and 0.48. "
                "The report is 0.61. The smaller test loss 0.22 belongs to a weight the validation slice rejected."
            ),
        },
        {
            "heading": "Pitfalls",
            "body_md": (
                "A small training loss is not a reason to keep a setting. Those pairs were used to fit it. "
                "Looking at every test loss and then switching to the smallest one turns the test sample into another validation slice. "
                "The validation pairs are not added back into the fit of the candidates. If you refit the chosen setting on training plus validation, the test sample is still the only untouched estimate, and the validation losses are no longer comparable to that refit."
            ),
        },
        {
            "heading": "Where this leads",
            "body_md": (
                "Nearest neighbors uses a validation slice when the neighbor count is chosen rather than given. "
                "A penalty weight in a squared-error fit is the same kind of discrete or one-dimensional choice. "
                "After the choice, a bias and variance discussion is about the frozen predictor, and the test estimate is the number that discussion should quote."
            ),
        },
    ]
    save_explainer("validation-split", "A validation split", sections)
    return sections


def main():
    publish_graph()
    banks = [
        bank_density(),
        bank_normal(),
        bank_mle(),
        bank_supervised(),
        bank_loss(),
        bank_split(),
        bank_valid(),
    ]
    explainers = [
        expl_density(),
        expl_normal(),
        expl_mle(),
        expl_supervised(),
        expl_loss(),
        expl_split(),
        expl_valid(),
    ]
    need = deep_quota(12)
    for bank, sections in zip(banks, explainers):
        n_deep = sum(1 for q in bank.qs if q["type"] in DEEP_TYPES)
        if n_deep < need:
            raise SystemExit(f"{bank.sid} has {n_deep} deep questions, need {need}")
        n_words = words(sections)
        print(f"{bank.sid}: deep {n_deep}, words {n_words}")


if __name__ == "__main__":
    main()
