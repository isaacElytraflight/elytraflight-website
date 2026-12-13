#!/usr/bin/env python3
"""Generate CS 189 batch cs189-b6 banks and explainers.

Skills: temperature-sampling, test-time-compute, tool-using-agent,
diffusion-forward-process, diffusion-reverse-step, self-supervised-pretext,
contrastive-loss.

Closed-form answers live here. skilltree/verify_cs189_b6.py recomputes the
numeric ones and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value the previous step just produced, so swapping an adjacent pair leaves the
procedure incorrect.

Diagrams are attached only where the stem names the drawn marks, boxes, or
arrows. Formula-only stems have no figure. Alt text does not state the graded
number. Worked-example numbers are disjoint from that skill's stems.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "skilltree"))

import xml.etree.ElementTree as ET

from banklib import DEEP_TYPES, Bank, deep_quota, g, save_explainer, words
from figlib import (
    b2b_arrow, b2b_box, b2b_dot, b2b_line, b2b_rect, b2b_svg, b2b_text,
)
from figure_bounds import geometry_message

IDS = [
    "temperature-sampling",
    "test-time-compute",
    "tool-using-agent",
    "diffusion-forward-process",
    "diffusion-reverse-step",
    "self-supervised-pretext",
    "contrastive-loss",
]

VIDEOS = {
    "temperature-sampling": {
        "url": "https://www.youtube.com/watch?v=LESFVoTzRrI",
        "title": "Dividing next-token scores by a temperature before the normalizing step",
    },
    "test-time-compute": {
        "url": "https://www.youtube.com/watch?v=DAlC8mL5ZlI",
        "title": "Spending extra computation at prediction time on a fixed model",
    },
    "tool-using-agent": {
        "url": "https://www.youtube.com/watch?v=h8gMhXYAv1k",
        "title": "The model calls a tool and reads the result back as an observation",
    },
    "diffusion-forward-process": {
        "url": "https://www.youtube.com/watch?v=r2dmwF3Ea0w",
        "title": "Multiplying a sample by a scale and adding Gaussian noise",
    },
    "diffusion-reverse-step": {
        "url": "https://www.youtube.com/watch?v=Cnj7rIACqqg",
        "title": "Predicting the added noise and drawing a less noisy sample",
    },
    "self-supervised-pretext": {
        "url": "https://www.youtube.com/watch?v=KUgaA0MUryY",
        "title": "Building a training target from the input itself",
    },
    "contrastive-loss": {
        "url": "https://www.youtube.com/watch?v=dC3_IKaBXTk",
        "title": "A loss that pulls two views of one example together",
    },
}

PREV = {
    "temperature-sampling": ["test-time-compute"],
    "test-time-compute": ["tool-using-agent"],
    "tool-using-agent": ["diffusion-forward-process"],
    "diffusion-forward-process": ["diffusion-reverse-step"],
    "diffusion-reverse-step": ["self-supervised-pretext"],
    "self-supervised-pretext": ["contrastive-loss"],
    "contrastive-loss": ["pretraining-and-post-training"],
}


def guard(svg):
    msg = geometry_message(ET.fromstring(svg))
    if msg:
        raise ValueError(msg)
    return svg


def show(x):
    return format(g(x), ".6g")


def score_line(marks, title, xlabel="score", w=340, h=120):
    xs = [m[0] for m in marks]
    lo, hi = min(xs) - 0.9, max(xs) + 0.9
    left, right, y = 40, w - 36, 58

    def X(x):
        return left + (x - lo) / (hi - lo) * (right - left)

    body = b2b_arrow(left, y, right, y)
    body += b2b_text(right, y + 22, xlabel, anchor="end", size=11)
    for x, lab in marks:
        body += b2b_line(X(x), y - 8, X(x), y + 8)
        body += b2b_text(X(x), y - 18, lab, size=12)
    return guard(b2b_svg(w, h, body, title))


def stage_row(names, title, w=440, h=108):
    n = len(names)
    gap = (w - 16) / n
    bw, bh, y = min(96, gap * 0.72), 40, 32
    body = ""
    centers = []
    for i, name in enumerate(names):
        x = 8 + gap * i + (gap - bw) / 2
        body += b2b_box(x, y, bw, bh, name)
        centers.append((x, x + bw))
    for i in range(n - 1):
        body += b2b_arrow(centers[i][1] + 2, y + bh / 2, centers[i + 1][0] - 2, y + bh / 2)
    return guard(b2b_svg(w, h, body, title))


def plane_dot(px, py, lab, title, w=280, h=220):
    left, right, top, bot = 48, w - 28, 36, h - 40
    xmin, xmax = min(0.0, px) - 2.0, max(0.0, px) + 2.4
    ymin, ymax = min(0.0, py) - 2.0, max(0.0, py) + 2.4

    def X(x):
        return left + (x - xmin) / (xmax - xmin) * (right - left)

    def Y(y):
        return bot - (y - ymin) / (ymax - ymin) * (bot - top)

    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, "x1", anchor="end", size=11)
    body += b2b_text(left + 10, 18, "x2", anchor="start", size=11)
    body += b2b_dot(X(px), Y(py))
    body += b2b_text(min(X(px), right - 36), max(Y(py) - 14, 28), lab, size=12)
    return guard(b2b_svg(w, h, body, title))


def two_arrows(title):
    """Anchor and one negative, both unit-length directions. No dot product is written."""
    w, h = 280, 220
    left, right, top, bot = 46, w - 24, 32, h - 36
    xmin, xmax, ymin, ymax = -1.2, 1.25, -0.45, 1.25

    def X(x):
        return left + (x - xmin) / (xmax - xmin) * (right - left)

    def Y(y):
        return bot - (y - ymin) / (ymax - ymin) * (bot - top)

    body = b2b_arrow(X(-1.05), Y(0), X(1.1), Y(0))
    body += b2b_arrow(X(0), Y(-0.3), X(0), Y(1.12))
    body += b2b_text(X(1.1), Y(0) + 16, "u1", anchor="end", size=11)
    body += b2b_text(X(0) + 12, Y(1.12) + 2, "u2", anchor="start", size=11)
    body += b2b_arrow(X(0), Y(0), X(0.6), Y(0.8))
    body += b2b_arrow(X(0), Y(0), X(-0.8), Y(0.6))
    body += b2b_text(X(0.72), Y(0.8) - 12, "pos", size=11)
    body += b2b_text(X(-0.8), Y(0.6) + 16, "neg", size=11)
    return guard(b2b_svg(w, h, body, title))


def mask_grid(title):
    w, h = 220, 170
    body = ""
    labels = (("a", "b"), ("c", "hidden"))
    for i in range(2):
        for j in range(2):
            x = 36 + j * 78
            y = 28 + i * 62
            body += b2b_rect(x, y, 64, 48, fill=True)
            body += b2b_text(x + 32, y + 30, labels[i][j], size=12)
    return guard(b2b_svg(w, h, body, title))


def sec(heading, body, fig=None, alt=None):
    item = {"heading": heading, "body_md": body}
    if fig is not None:
        item["figure"] = fig
        item["figure_alt"] = alt
    return item


def publish_graph():
    path = os.path.join(ROOT, "skilltree", "skills.json")
    with open(path, encoding="utf-8") as f:
        graph = json.load(f)
    by_id = {skill["id"]: skill for skill in graph["skills"]}
    for sid, video in VIDEOS.items():
        skill = by_id[sid]
        skill.pop("status", None)
        if "endorsed" in video:
            raise SystemExit("endorsed must stay unset")
        skill["video"] = {"url": video["url"], "title": video["title"]}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(graph, f, indent=2)
        f.write("\n")


def bank_temperature():
    b = Bank("temperature-sampling")
    prev = PREV["temperature-sampling"]
    p_one = 4 / 5
    p_sharp = 16 / 17
    p_flat = 2 / 3
    p_first = 1 / 7
    assert show(p_one) == "0.8"
    assert show(p_sharp) == "0.941176"
    assert show(p_flat) == "0.666667"
    assert show(p_first) == "0.142857"
    fig_one = score_line([(0, "0"), (math.log(4), "ln 4")], "scores before temperature 1")
    alt_one = "Two marks on a score line, labeled 0 and ln 4. The probability is not written."
    fig_sharp = score_line([(0, "0"), (math.log(16), "ln 16")], "scores after dividing by 1/2")
    alt_sharp = "Two marks on a score line, labeled 0 and ln 16. The probability is not written."
    fig_flat = score_line([(0, "0"), (math.log(2), "ln 2")], "scores after dividing by 2")
    alt_flat = "Two marks on a score line, labeled 0 and ln 2. The probability is not written."

    b.mc(
        1,
        r"A next-token model already turns scores into conditional probabilities by a softmax. Sampling then uses temperature 1. What does that temperature do?",
        [
            "It leaves the conditional distribution of the tokens unchanged.",
            "It makes every token equally likely.",
            "It replaces each score by its natural log before the exponentials.",
            "It divides the already-normalized probabilities by 1 and changes them.",
        ],
        0,
        r"Temperature 1 divides every score by 1, so the scaled scores are the original scores. The softmax of those scores is the model's conditional distribution. Equal probabilities, a logarithm of the scores, and a second normalization of probabilities that are already a distribution are different maps.",
    )
    b.num(
        1,
        r"Two token scores are \(0\) and \(\ln 4\). The temperature is 1. The figure marks those scores and does not mark a probability. Enter the probability of the second token.",
        p_one,
        "(unitless)",
        rf"Dividing by 1 leaves the scores \(0\) and \(\ln 4\). The exponentials are 1 and 4, and they sum to 5. The second probability is \(4/5\), which equals {show(p_one)}.",
        fig_one,
        alt_one,
    )
    b.mc(
        1,
        r"The highest score is unique. What does a temperature strictly below 1 do to the sampling distribution?",
        [
            "It moves probability toward that unique highest score.",
            "It flattens the distribution toward equal probabilities.",
            "It leaves every probability exactly where temperature 1 put it.",
            "It divides the already-normalized probabilities by the temperature.",
        ],
        0,
        r"Dividing the scores by a temperature below 1 stretches the gaps between them before the exponentials. The unique highest score pulls more of the probability. Flattening is what a temperature above 1 does. Dividing the probabilities themselves is a different map. Dividing the log probabilities is the same map, because they differ from the scores by one shared shift and that shift cancels.",
    )
    b.num(
        2,
        r"The raw scores are again \(0\) and \(\ln 4\), and the temperature is \(1/2\). The figure marks the scaled scores, \(0\) and \(\ln 16\), and does not mark a probability. Enter the probability of the second token.",
        p_sharp,
        "(unitless)",
        rf"Dividing \(\ln 4\) by \(1/2\) gives \(\ln 16\), because \(4^{2}=16\). The exponentials are 1 and 16, and they sum to 17. The second probability is \(16/17\), which equals {show(p_sharp)}. That is larger than the temperature-1 probability \(4/5\), so the distribution sharpened.",
        fig_sharp,
        alt_sharp,
    )
    b.sym(
        2,
        r"The two scores are \(a\) and \(0\), and the temperature is \(t>0\). Write the sampling probability of the first token as an expression in \(a\) and \(t\). Use \(\exp\) for the exponential.",
        "exp(a/t)/(exp(a/t)+1)",
        {"a": (-2.0, 2.0), "t": (0.4, 3.0)},
        r"The scaled scores are \(a/t\) and \(0\). The exponential of \(0\) is 1, so the first probability is \(\exp(a/t)\) divided by \(\exp(a/t)+1\). That is the same number as \(1/(1+\exp(-a/t))\). The second score contributes the \(+1\), and both \(a\) and \(t\) remain in the exponent.",
        ["1/(1+exp(-a/t))", "exp(a/t)/(1+exp(a/t))"],
    )
    b.mc(
        2,
        r"Someone divides the already-normalized log probabilities by the temperature, then normalizes those numbers again. What is that map?",
        [
            "The same map as dividing the raw scores by the temperature.",
            "A map that leaves every probability unchanged for every positive temperature.",
            "The operation inside the next-token training loss.",
            "The same map as dividing the probabilities, rather than the scores, by the temperature.",
        ],
        0,
        r"Each log probability equals its score minus one shift shared by every token, the log of the normalizing sum. Dividing by the temperature and normalizing again cancels that shift, so the result is the softmax of the scores divided by the temperature. Dividing the probabilities themselves is a different map. The training loss still uses the unscaled probabilities of the observed tokens.",
    )
    b.num(
        3,
        r"Three token scores are \(0\), \(\ln 3\), and \(\ln 3\). The temperature is 1. Enter the probability of the first token.",
        p_first,
        "(unitless)",
        rf"The exponentials are 1, 3, and 3, and they sum to 7. The first probability is \(1/7\), which equals {show(p_first)}. The two tied scores share the remaining probability equally. Temperature 1 does not break the tie.",
    )
    b.order(
        3,
        r"Put these steps in the order used to draw one token at a positive temperature. Each step needs the value produced by the step before it.",
        [
            "Read the raw score of each token.",
            "Divide every raw score by the positive temperature.",
            "Exponentiate each scaled score.",
            "Divide each exponential by the sum of the exponentials.",
        ],
        r"The raw scores are the input. Dividing them by the temperature produces the scaled scores. The exponentials are the exponentials of those scaled scores, not of the raw scores and not of the exponentials divided by the temperature. The probability is each exponential over their sum, so the sum has to exist first.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The scores are \(0\) and \(\ln 9\), and the temperature is 2.",
        [
            r"The scaled scores are \(0\) and \((\ln 9)/2\).",
            r"The exponential of \((\ln 9)/2\) is 9.",
            r"The second probability equals its exponential divided by the sum of the two exponentials.",
            r"Temperature 2 is above 1, so it flattens the distribution relative to temperature 1.",
        ],
        1,
        r"\((\ln 9)/2=\ln 3\), so the exponential is 3, not 9. The scaled scores, the normalizing ratio, and the fact that a temperature above 1 flattens are right. Using 9 would be the exponential of \(\ln 9\), which is the temperature-1 exponential.",
        [
            "The exponential of (ln 9)/2 is 3, not 9.",
            "The scaled scores should be 0 and 2 ln 9.",
            "A temperature above 1 sharpens the distribution toward the mode.",
        ],
        0,
    )
    b.num(
        4,
        r"The raw scores are \(0\) and \(\ln 4\), and the temperature is 2. The figure marks the scaled scores and does not mark a probability. Enter the probability of the second token.",
        p_flat,
        "(unitless)",
        rf"Dividing \(\ln 4\) by 2 gives \(\ln 2\). The exponentials are 1 and 2, and they sum to 3. The second probability is \(2/3\), which equals {show(p_flat)}. That is smaller than the temperature-1 probability \(4/5\), so the distribution flattened.",
        fig_flat,
        alt_flat,
        preview=prev,
    )
    b.multi(
        4,
        r"Which statements about temperature sampling are true? Select every true statement.",
        [
            "A temperature below 1 moves probability toward the unique highest score.",
            "A temperature above 1 flattens the distribution.",
            "Temperature 1 leaves the softmax of the raw scores unchanged.",
            "Dividing the already-normalized probabilities by the temperature is the same map as dividing the raw scores.",
        ],
        [0, 1, 2],
        r"The three temperature comparisons are the definition used at sampling time. Dividing log probabilities by the temperature is that same map, because those logs differ from the scores by one shared shift. Dividing the probabilities themselves is a different function. The weights and the training loss are not what the temperature edits.",
        preview=prev,
    )
    b.mc(
        4,
        r"A temperature strictly above 1 is used to draw the next token. Which description matches that draw?",
        [
            "It spreads probability toward the lower scores and does not change the weights.",
            "It always returns the unique highest-scoring token.",
            "It adds the temperature to every weight after the draw.",
            "It replaces the training loss, which is an average of negative log probabilities, by the temperature.",
        ],
        0,
        r"A temperature above 1 shrinks the gaps between scores before the exponentials, so lower scores gain probability. The draw still uses the fixed weights. It does not force the mode, and the training loss is computed from the unscaled scores on observed tokens.",
        preview=prev,
    )
    b.save()
    return b


def bank_test_time():
    b = Bank("test-time-compute")
    prev = PREV["test-time-compute"]
    at_least = 1 - (1 - 0.5) ** 2
    maj_lo = 3 * (0.6 ** 2) * 0.4 + 0.6 ** 3
    steps = 5 * 9
    maj_hi = 3 * (0.7 ** 2) * 0.3 + 0.7 ** 3
    assert show(at_least) == "0.75"
    assert show(maj_lo) == "0.648"
    assert show(steps) == "45"
    assert show(maj_hi) == "0.784"
    slots = stage_row(["sample", "sample", "sample"], "three sample slots", w=420)
    alt_slots = "Three boxes in a row, each labeled sample. No probability is written."

    b.mc(
        1,
        r"A model has already been trained. Extra computation is spent at prediction time by drawing several samples. What does that extra work do?",
        [
            "It can change which output is returned, and it leaves the weights fixed.",
            "It is a gradient step on the training loss.",
            "It replaces the weights by the average of the samples.",
            "It requires a new labeled training sample before any draw.",
        ],
        0,
        r"Prediction-time compute draws or searches with the weights held at the trained values. A gradient step, a rewrite of the weights, and a new labeled training sample are training, not this extra work.",
    )
    b.num(
        1,
        r"Two independent samples are drawn from a fixed model. Each is correct with probability 0.5, and a check can recognize a correct sample without changing the weights. Enter the probability that at least one sample is correct.",
        at_least,
        "(unitless)",
        rf"Independent samples multiply. The probability both are wrong is \(0.5\cdot 0.5=0.25\). The probability at least one is correct is \(1-0.25\), which equals {show(at_least)}. That is larger than the single-sample probability 0.5, and the weights are unchanged.",
    )
    b.mc(
        1,
        r"A search extends partial outputs and keeps the best ones, using a fixed model. Which description matches that search?",
        [
            "It spends prediction-time compute and leaves the weights fixed.",
            "It is the training loss on the observed next token.",
            "It updates the weights after each partial output.",
            "It is defined only when every score is zero.",
        ],
        0,
        r"Searching over partial outputs is the other way this skill spends compute at prediction time. The training loss, a weight update, and a requirement that scores vanish are different procedures. The model that scores the partial outputs is the already trained model.",
    )
    b.num(
        2,
        r"Three independent samples are each correct with probability 0.6. The figure shows the three sample slots and does not mark a probability. A majority vote is correct when at least two samples are correct. Enter that probability.",
        maj_lo,
        "(unitless)",
        rf"All three are correct with probability \(0.6^3=0.216\). Exactly two are correct in three patterns, and each pattern has probability \(0.6^2\cdot 0.4=0.144\), so those patterns contribute \(3\cdot 0.144=0.432\). The sum is {show(maj_lo)}. The samples are independent, so a pattern's probability is the product.",
        slots,
        alt_slots,
    )
    b.sym(
        2,
        r"Each of \(n\) independent samples is correct with probability \(p\), and \(0<p<1\). A check recognizes a correct sample and does not change the weights. Write the probability that at least one sample is correct, as an expression in \(p\) and \(n\).",
        "1-(1-p)**n",
        {"p": (0.05, 0.85), "n": (1.2, 5.5)},
        r"One sample is wrong with probability \(1-p\). Independence multiplies that probability across the \(n\) samples, so all of them are wrong with probability \((1-p)^n\). The complementary event, at least one correct, has probability \(1-(1-p)^n\). Both names appear, and the weights stay fixed.",
        ["1-(1-p)^n", "1-((1-p)**n)"],
    )
    b.mc(
        2,
        r"Each sample is correct independently with probability \(p\) strictly between 0 and 1. A check can recognize a correct sample. For \(n>1\) independent samples, the probability that at least one is correct is which of the following?",
        [
            r"Strictly larger than \(p\), with the weights left unchanged.",
            r"Never larger than \(p\).",
            "A signal that is added to the weights when a correct sample appears.",
            r"Equal to \(p\) for every \(n\), because extra draws do not matter.",
        ],
        0,
        r"The probability all \(n\) samples are wrong is \((1-p)^n\), which is smaller than \(1-p\) when \(n>1\) and \(0<p<1\). The complement \(1-(1-p)^n\) is therefore larger than \(p\). The check reads samples. It does not edit the weights.",
    )
    b.num(
        3,
        r"Five completed samples are drawn from the fixed model, and each sample is produced by 9 forward steps. Enter the number of forward steps used to produce the five samples.",
        steps,
        "(unitless)",
        rf"Each sample costs 9 forward steps, and there are 5 samples, so the step count is \(5\cdot 9={show(steps)}\). The product is prediction-time compute. It is not a change to the weights.",
    )
    b.order(
        3,
        r"Put these steps in the order used for best-of-\(N\) selection with a fixed model. Each step needs the result of the step before it.",
        [
            "Draw one completed sample from the fixed model.",
            "Score that completed sample.",
            "Repeat the draw and the score until N samples have scores.",
            "Return the sample whose score is highest.",
        ],
        r"A score needs a completed sample, so the draw comes first. The repeat applies that same draw-and-score pair until N scores exist. The highest score can be selected only after those scores exist. None of these steps writes a new weight.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The model is fixed, and three samples have been drawn.",
        [
            "Draw three samples from the fixed model.",
            "Score each completed sample with a check that does not change the weights.",
            "Add the highest score to every weight.",
            "Return the sample with the highest score.",
        ],
        2,
        r"Drawing, scoring, and returning the best sample are prediction-time steps on a fixed model. Adding the highest score to the weights is a training update, and this procedure does not do it. The check reads the samples. It does not edit parameters.",
        [
            "A score computed at prediction time is not added to the weights.",
            "Three samples cannot be drawn from a fixed model.",
            "The highest-scoring sample has to be discarded.",
        ],
        0,
    )
    b.num(
        4,
        r"Three independent samples are each correct with probability 0.7. The figure shows the three sample slots and does not mark a probability. A majority vote is correct when at least two samples are correct. Enter that probability.",
        maj_hi,
        "(unitless)",
        rf"All three are correct with probability \(0.7^3=0.343\). Exactly two are correct in three patterns, and each has probability \(0.7^2\cdot 0.3=0.147\), so those patterns contribute \(0.441\). The sum is {show(maj_hi)}.",
        slots,
        alt_slots,
        preview=prev,
    )
    b.multi(
        4,
        r"Which procedures spend compute at prediction time and leave the trained weights fixed? Select every one that does.",
        [
            "Drawing several samples and returning the one with the highest score.",
            "Searching over partial outputs with the same fixed model.",
            "Taking a gradient step on the training loss.",
            "Running a longer search over partial outputs before returning an answer.",
        ],
        [0, 1, 3],
        r"Several samples, a search over partial outputs, and a longer version of that search all read the fixed model. A gradient step on the training loss changes the weights, so it is not prediction-time compute in the sense of this skill.",
        preview=prev,
    )
    b.mc(
        4,
        r"Best-of-\(N\) draws \(N\) samples from a fixed model and returns the sample with the highest score. Which statement matches that procedure?",
        [
            "It returns one of the drawn samples and does not change the weights.",
            "It averages the samples into a new weight vector.",
            "It trains on the highest-scoring sample before returning it.",
            "It sets every weight equal to the highest score.",
        ],
        0,
        r"Best-of-\(N\) selects among samples the fixed model already produced. Averaging samples into weights, training on the winner, and copying the score into the weights are updates. They are not this selection.",
        preview=prev,
    )
    b.save()
    return b


def bank_tool():
    b = Bank("tool-using-agent")
    prev = PREV["tool-using-agent"]
    calls_short = 3 + 1
    observations = 6
    calls_long = 4 + 1
    assert show(calls_short) == "4"
    assert show(observations) == "6"
    assert show(calls_long) == "5"
    loop = stage_row(["state", "model", "tool", "state"], "one tool call then a new state")
    alt_loop = "Four boxes in a row: state, model, tool, and state. No count of calls is written."

    b.mc(
        1,
        r"In a tool-using loop, the model returns a tool call, the tool runs, and a result comes back. What is that result?",
        [
            "An observation appended to the state for the next call.",
            "A gradient subtracted from the weights.",
            "The training loss on the next-token probabilities.",
            "A reset of the step limit back to zero.",
        ],
        0,
        r"The tool result is written into the state. The next model call reads that updated state. It is not a gradient, not the next-token training loss, and not a reset of the step limit.",
    )
    b.num(
        1,
        r"The step limit is 9. The trace is three tool calls and then a final answer, and the limit is not hit. Each model call uses one step. Enter the number of model calls.",
        calls_short,
        "(unitless)",
        rf"Three tool calls are three model calls, and the final answer is one more model call. The total is \(3+1={show(calls_short)}\). The limit 9 is larger than 4, so the loop stops on the final answer rather than on the limit.",
    )
    b.mc(
        1,
        r"When does the tool-using loop stop?",
        [
            "When the model returns a final answer, or when the step limit is hit.",
            "Only when a tool result equals zero.",
            "When the weights have been updated by the observations.",
            "When a reward is added into the return of a policy.",
        ],
        0,
        r"The loop ends on a final answer or on the step limit. A tool result of zero is still an observation. The observations do not update the weights, and a policy return is a different calculation.",
    )
    b.num(
        2,
        r"The step limit is 6. Every model call returns a tool call, and the loop stops because the limit is hit. Enter the number of observations appended.",
        observations,
        "(unitless)",
        rf"Each of the 6 calls is a tool call, and each tool call appends one observation. The loop never reaches a final answer, so the number of observations equals the limit, {show(observations)}. No weight is changed.",
    )
    b.sym(
        2,
        r"The step limit is \(L\). The trace so far contains \(k\) tool calls, it has not returned a final answer, and the limit has not been hit. Write the number of model calls still available, as an expression in \(L\) and \(k\).",
        "L-k",
        {"L": (4.0, 12.0), "k": (0.5, 2.5)},
        r"Each tool call already made used one model call. The remaining budget is the limit minus that count, \(L-k\). The next call may be another tool call or the final answer, and either one spends one of those remaining calls. The expression uses both names.",
        ["-k+L", "L+(-k)"],
    )
    b.mc(
        2,
        r"A tool result has just been appended to the state. What does the next model call see?",
        [
            "The updated state, including that observation.",
            "The original state, because the observation is discarded.",
            "The weights after a gradient step that used the observation.",
            "An empty state, because the step limit resets.",
        ],
        0,
        r"Appending the observation is how the loop changes the state. The next call reads that state. The weights stay as they were, and the step limit is not reset by a tool result.",
        loop,
        alt_loop,
    )
    b.num(
        3,
        r"The step limit is 11. The trace is four tool calls and then a final answer, and the limit is not hit. Each model call uses one step. Enter the number of model calls.",
        calls_long,
        "(unitless)",
        rf"Four tool calls plus the final answer are \(4+1={show(calls_long)}\) model calls. The limit 11 is larger than 5, so the stopping reason is the final answer. Each tool call also appended one observation, which is 4 observations, not the model-call count.",
    )
    b.order(
        3,
        r"Put these steps in the order of one tool call that is followed by a final answer. Each step needs the result of the step before it.",
        [
            "Send the current state to the model.",
            "Read the tool-call action the model returns.",
            "Run the tool and append its result to the state.",
            "Send the updated state and read a final answer.",
        ],
        r"The model has to see the current state before it can return an action. The tool runs only after that action is a tool call. The result is appended before the next call, and that next call is the one that returns the final answer. The weights are not a step in this chain.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails.",
        [
            "The model returns a tool call as its action.",
            "The tool runs and returns a result.",
            "That result is subtracted from the weights as a gradient step.",
            "A later model call can return a final answer and stop the loop.",
        ],
        2,
        r"A tool call is an action, the tool returns a result, and a later final answer can stop the loop. The result is appended to the state as an observation. Subtracting it from the weights would be a gradient update, and the loop does not do that.",
        [
            "The tool result is an observation appended to the state, not a weight update.",
            "A tool call is not an action the model can return.",
            "The loop cannot stop on a final answer.",
        ],
        0,
    )
    b.num(
        4,
        r"The step limit is 8. The trace is five tool calls and then a final answer, and the limit is not hit. Each model call uses one step. Enter the number of model calls.",
        6,
        "(unitless)",
        r"Five tool calls are five model calls, and the final answer is one more, so the count is 6. The five tool calls append five observations. The final answer does not append another observation. The limit 8 is larger than 6, so the loop stops on the final answer rather than on the limit.",
        preview=prev,
    )
    b.multi(
        4,
        r"Which statements describe the tool-using loop? Select every true statement.",
        [
            "A tool result is appended to the state as an observation.",
            "The loop can stop when the model returns a final answer.",
            "The loop can stop when the step limit is hit.",
            "A tool result is a gradient step on the weights.",
        ],
        [0, 1, 2],
        r"The observation, the final answer, and the step limit are the loop. A gradient step would change the weights, and the tool result does not do that. The next call reads the observation in the state.",
        preview=prev,
    )
    b.mc(
        4,
        r"The step limit is a positive integer \(L\). Which statement about model calls is right?",
        [
            r"The model is called at most \(L\) times, and a final answer counts as a call.",
            "The model is called until the training loss is zero, with no limit.",
            "Each tool result is added to the weights before the next call.",
            "The final answer does not count as a model call, so the limit ignores it.",
        ],
        0,
        r"Every call, including the call that returns the final answer, spends one step of the limit. The loop never exceeds \(L\) calls. It does not run until a training loss vanishes, and a tool result is not added to the weights.",
        preview=prev,
    )
    b.save()
    return b
def view_dots(title):
    w, h = 280, 180
    body = b2b_dot(92, 78)
    body += b2b_text(92, 60, "view 1", size=12)
    body += b2b_dot(124, 98)
    body += b2b_text(124, 116, "view 2", size=12)
    body += b2b_dot(214, 52)
    body += b2b_text(214, 36, "other", size=12)
    return guard(b2b_svg(w, h, body, title))


def bank_forward():
    b = Bank("diffusion-forward-process")
    prev = PREV["diffusion-forward-process"]
    var_one = 1 - 0.5 ** 2
    var_two = 1 - (0.5 * 0.8) ** 2
    noise_coef = math.sqrt(1 - 0.6 ** 2)
    sq_len = (0.3 ** 2) * (6 ** 2 + 8 ** 2)
    assert show(var_one) == "0.75"
    assert show(var_two) == "0.84"
    assert show(noise_coef) == "0.8"
    assert show(sq_len) == "9"
    fig_clean = score_line([(6, "6")], "clean constant", xlabel="value")
    alt_clean = "One mark labeled 6 on a number line. The variance is not written."
    fig_scales = stage_row(["0.5", "0.8"], "two scales in order", w=320)
    alt_scales = "Two boxes in a row, labeled 0.5 and 0.8. The variance is not written."
    fig_vec = plane_dot(6, 8, "(6, 8)", "clean vector")
    alt_vec = "A point labeled (6, 8) on axes x1 and x2. The squared length of the mean is not written."

    b.mc(
        1,
        r"A variance-preserving forward step multiplies the current sample by a scale in \((0,1)\) and adds a multiple of a fresh draw. What is that fresh draw?",
        [
            "An independent standard normal, with mean 0 and variance 1.",
            "A copy of the clean sample.",
            "A draw whose variance equals the scale, without squaring.",
            "The clean sample minus the scale.",
        ],
        0,
        r"The noise added at the step is an independent standard normal. The clean sample is whatever the process started from. It is not required to be standard normal, and it is not the noise. The coefficient in front of the noise is a separate scale, the positive square root of one minus the square of the retention.",
    )
    b.num(
        1,
        r"The clean sample is the constant 6, marked in the figure. One variance-preserving step uses scale 0.5. Enter the variance of the noisy sample.",
        var_one,
        "(unitless)",
        rf"A constant has variance 0. The noise coefficient is \(\sqrt{{1-0.5^2}}=\sqrt{{0.75}}\), and a standard normal has variance 1, so the noisy variance is \(1-0.5^2=0.75\). The value is {show(var_one)}. The mean would be \(0.5\cdot 6=3\), which is not the variance.",
        fig_clean,
        alt_clean,
    )
    b.mc(
        1,
        r"Which statement about the clean sample is right?",
        [
            "It need not be a standard normal. The noise added at each step is.",
            "It must be a standard normal, or the step is undefined.",
            "It is replaced by the scale and then discarded.",
            "Its variance is multiplied by the scale once, with no square.",
        ],
        0,
        r"The summary of this process is that the clean sample is not a standard normal, and the noise added at each step is. A scale multiplies a variance by its square. The step is defined for a constant clean sample.",
    )
    b.num(
        2,
        r"A constant clean sample goes through two variance-preserving steps. The figure shows the scales 0.5 and 0.8 in that order and does not mark a variance. Enter the variance after both steps.",
        var_two,
        "(unitless)",
        rf"The product of the scales is \(0.5\cdot 0.8=0.4\). For a constant clean sample the variance after the chain is \(1-(0.4)^2=1-0.16\), which equals {show(var_two)}. The same number is \(0.8^2\cdot(1-0.5^2)+(1-0.8^2)\).",
        fig_scales,
        alt_scales,
    )
    b.sym(
        2,
        r"Two variance-preserving steps use scales \(s\) and \(r\), both in \((0,1)\), and the clean sample is a constant. Write the variance after both steps as an expression in \(s\) and \(r\).",
        "1-(s*r)**2",
        {"s": (0.2, 0.8), "r": (0.2, 0.8)},
        r"One step from a constant leaves variance \(1-s^2\). The next step multiplies that variance by \(r^2\) and adds \(1-r^2\), which simplifies to \(1-(sr)^2\). Both scales appear, as the product inside the square. The mean would still depend on the clean value. The variance from a constant does not.",
        ["1-s**2*r**2", "1-(r*s)**2"],
    )
    b.mc(
        2,
        r"The scales are in \((0,1)\), each step is variance-preserving, and the product of the scales tends to 0. What happens to the law of the noisy sample?",
        [
            "It approaches a standard normal, whatever the clean sample was.",
            "It stays equal to the distribution of the clean sample.",
            "Its variance grows without a bound.",
            "Its mean stays at the clean value.",
        ],
        0,
        r"The mean is the product of the scales times the clean value, so that product going to 0 sends the mean to 0. From a constant, the variance is 1 minus the square of that product, so it approaches 1. A standard normal is mean 0 and variance 1. The variance does not run off to infinity under this choice of noise coefficient.",
    )
    b.num(
        3,
        r"A variance-preserving step uses scale 0.6. Enter the positive coefficient that multiplies the independent standard normal.",
        noise_coef,
        "(unitless)",
        rf"The noise coefficient is the positive square root of \(1-0.6^2=0.64\). That square root is {show(noise_coef)}. The scale 0.6 multiplies the current sample. It is not the coefficient in front of the noise.",
    )
    b.order(
        3,
        r"Put these steps in the order of one variance-preserving forward step, then a repeat. Each step needs the value produced by the step before it.",
        [
            "Start from the current sample.",
            "Multiply that sample by a scale strictly between 0 and 1.",
            "Add an independent standard normal times the positive square root of one minus the square of that scale.",
            "Use the sum as the current sample for the next step.",
        ],
        r"The scale has to multiply the sample that is current. The noise is added after that multiplication. Adding the noise first and then scaling would also scale the noise, which is a different step. The next step reads the sum, so the sum has to be formed first.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The clean sample is the constant 4, and the scale is \(1/2\).",
        [
            r"The clean sample is the constant 4, which is not a standard normal.",
            r"The scale \(1/2\) lies strictly between 0 and 1, so this step allows it.",
            r"The clean sample must be a standard normal, or the step is undefined.",
            r"With this scale, the mean of the noisy sample is 2.",
        ],
        2,
        r"The constant 4 is not a standard normal, and the step is still defined. The scale \(1/2\) is allowed. The mean is \((1/2)\cdot 4=2\). The false claim is that the clean sample has to be standard normal. The noise added at the step is the standard normal.",
        [
            "The clean sample is not required to be standard normal. The noise added at the step is.",
            "A scale of 1/2 does not lie strictly between 0 and 1.",
            "The mean of the noisy sample should be 4, not 2.",
        ],
        0,
    )
    b.num(
        4,
        r"The clean vector is \((6, 8)\), marked in the figure. One variance-preserving step uses scale 0.3. The added noise has mean 0 in each coordinate. Enter the squared length of the mean of the noisy vector.",
        sq_len,
        "(unitless)",
        rf"The mean vector is \(0.3\cdot(6, 8)=(1.8, 2.4)\). Its squared length is \(1.8^2+2.4^2=3.24+5.76=9\). The same product is \(0.3^2\cdot(6^2+8^2)=0.09\cdot 100\), which equals {show(sq_len)}. The noise does not move the mean.",
        fig_vec,
        alt_vec,
        preview=prev,
    )
    b.multi(
        4,
        r"Which statements about the forward process are true? Select every true statement.",
        [
            "Each step multiplies by a scale strictly between 0 and 1.",
            "The noise added at a step is independent of the clean sample.",
            "When the scales drive the clean signal to 0, the law approaches a standard normal under the variance-preserving choice.",
            "The clean sample must itself be a standard normal.",
        ],
        [0, 1, 2],
        r"The scale, the independent noise, and the limit law are the process. The clean sample is not required to be standard normal. A constant clean sample is a valid start, and its variance is 0, not 1.",
        preview=prev,
    )
    b.mc(
        4,
        r"A proposed forward step uses scale 1, multiplying the sample by 1 and adding no noise. Why is that not a step of this process?",
        [
            "The scale must lie strictly between 0 and 1.",
            "Scale 1 is the only scale that keeps the variance at 1.",
            "The clean sample would have to be replaced by its negative.",
            "Scale 1 is required on every step after the first.",
        ],
        0,
        r"The retention is strictly inside \((0,1)\). Scale 1 leaves the sample unchanged and adds nothing, so the clean signal does not shrink. It is not a later requirement, and it is not the variance-preserving noise coefficient.",
        preview=prev,
    )
    b.save()
    return b


def bank_reverse():
    b = Bank("diffusion-reverse-step")
    prev = PREV["diffusion-reverse-step"]
    sq = (0.8 - 0.3) ** 2
    avg = ((1.5 - 0.5) ** 2 + (2.5 - 0.5) ** 2) / 2
    x0_hat = (1.7 - 0.6 * 0.5) / 0.8
    alpha, prev_b, noisy, clean = 0.5, 0.5, 1.0, 3.0
    den = 1 - alpha * prev_b
    mu = (math.sqrt(alpha) * (1 - prev_b) * noisy + math.sqrt(prev_b) * (1 - alpha) * clean) / den
    assert show(sq) == "0.25"
    assert show(avg) == "2.5"
    assert show(x0_hat) == "1.75"
    assert show(mu) == "1.88562"
    fig_noisy = score_line([(1.7, "1.7")], "noisy value", xlabel="value")
    alt_noisy = "One mark labeled 1.7 on a number line. The clean estimate is not written."
    fig_mu = score_line([(1, "1"), (3, "3")], "noisy value and clean estimate", xlabel="value")
    alt_mu = "Two marks labeled 1 and 3. The reverse mean is not written."

    b.mc(
        1,
        r"A reverse step trains a predictor and then draws a less noisy sample. What can the training target be?",
        [
            "The noise the forward step added, or the clean sample.",
            "Only the step index, with no sample attached.",
            "The gradient of the weights.",
            "A label drawn independently of the noisy sample.",
        ],
        0,
        r"The predictor is trained by a regression loss on the noise that was added, or on the clean sample. The step index is an input beside the noisy sample, not the target by itself. The loss is not a weight gradient, and the target is a function of the forward draw, not an independent label.",
    )
    b.num(
        1,
        r"On one draw the predicted noise is 0.8 and the true noise is 0.3. The training loss on this draw is the squared error. Enter that squared error.",
        sq,
        "(unitless)",
        rf"The residual is \(0.8-0.3=0.5\). The squared error is \(0.5^2\), which equals {show(sq)}. The training loss on several draws averages these squares. It does not average the noises first and then square.",
    )
    b.mc(
        1,
        r"One reverse step draws a slightly less noisy sample. When does the mean of that draw equal the clean estimate?",
        [
            "Exactly when the previous cumulative retention is 1, including the last step of a longer schedule.",
            "On every step, because the predictor already named the clean sample.",
            "Never, because the mean always stays at the noisy sample.",
            "Only when the squared error on the training set is zero and the schedule is ignored.",
        ],
        0,
        r"The coefficient of the noisy sample is proportional to \(1-b\). It is zero exactly when the previous cumulative retention \(b\) is 1, and then the mean equals the clean estimate. A one-step schedule has \(b=1\). So does the last step of a longer schedule. On an earlier step, \(b<1\) and both coefficients are positive.",
    )
    b.num(
        2,
        r"Two training draws have predictions 1.5 and 2.5 and targets 0.5 and 0.5. The training loss is the average of the two squared errors. Enter that average.",
        avg,
        "(unitless)",
        rf"The residuals are \(1.5-0.5=1\) and \(2.5-0.5=2\). The squares are 1 and 4. Their average is \((1+4)/2\), which equals {show(avg)}. Averaging the predictions first would be a different number.",
    )
    b.sym(
        2,
        r"The noisy value \(x\) was built as \(\sqrt{a}\) times the clean sample plus \(\sqrt{1-a}\) times the noise, with cumulative retention \(a\) in \((0,1)\). The noise prediction is eps. Solve for the clean sample and substitute that prediction. Write the clean estimate as an expression in \(x\), \(a\), and eps. Use sqrt for the square root.",
        "(x-sqrt(1-a)*eps)/sqrt(a)",
        {"x": (0.2, 3.0), "a": (0.25, 0.85), "eps": (-1.2, 1.2)},
        r"The forward marginal is \(\sqrt{a}\) times the clean sample plus \(\sqrt{1-a}\) times the noise. Solving for the clean sample and substituting the noise prediction gives \((x-\sqrt{1-a}\,\mathrm{eps})/\sqrt{a}\). The same quantity is \(x/\sqrt{a}-\mathrm{eps}\sqrt{(1-a)/a}\). All three names appear.",
        ["x/sqrt(a)-eps*sqrt(1-a)/sqrt(a)", "(x/sqrt(a))-(eps*sqrt(1-a)/sqrt(a))"],
    )
    b.mc(
        2,
        r"What does the predictor read when it forms a noise prediction or a clean estimate?",
        [
            "The noisy sample and the step index.",
            "Only the clean sample, which is already known at sampling time.",
            "The training loss of a different model.",
            "An annotator's label that was drawn independently of the sample.",
        ],
        0,
        r"At sampling time the clean sample is what the reverse process is trying to approach. The predictor sees the noisy sample and the step index. An independent label is not the target of this regression, and another model's training loss is not an input.",
    )
    b.num(
        3,
        r"The cumulative retention is 0.64. The noisy value is 1.7, marked in the figure. The noise prediction is 0.5. The positive square root of 0.64 is 0.8, and the positive square root of \(1-0.64\) is 0.6. Enter the clean estimate.",
        x0_hat,
        "(unitless)",
        rf"Subtract \(0.6\cdot 0.5=0.3\) from 1.7, which leaves 1.4. Divide by 0.8. The clean estimate is {show(x0_hat)}. The noisy value 1.7 is not itself the estimate.",
        fig_noisy,
        alt_noisy,
    )
    b.order(
        3,
        r"Put these steps in the order of a reverse step that predicts the noise. Each step needs the value produced by the step before it.",
        [
            "Read the noisy sample and the step index.",
            "Predict the noise that the forward process added.",
            "Convert that noise prediction into a clean estimate.",
            "Draw the previous sample from a normal whose mean is the formula in the noisy sample and the clean estimate.",
        ],
        r"The prediction needs the noisy sample and the step index. The clean estimate is the rearrangement of that noise prediction, so it has to be computed before the draw. The reverse mean is that formula. When the previous retention is below 1, both terms stay in the mean.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails.",
        [
            "The predictor can be trained by squared error on the noise, or on the clean sample.",
            "The predictor is a function of the noisy sample and the step index.",
            "Every reverse step replaces the noisy sample by the clean estimate.",
            "On a one-step schedule, the mean of the reverse draw equals the clean estimate.",
        ],
        2,
        r"Squared error, the inputs of the predictor, and the one-step case are right. The mean equals the clean estimate only when the previous cumulative retention is 1. That includes the last step of a longer schedule. Earlier steps keep both coefficients positive, so those steps do not jump to the clean estimate.",
        [
            "The mean equals the clean estimate only when the previous cumulative retention is 1. Earlier steps keep both coefficients positive.",
            "Squared error is not the training loss for this predictor.",
            "The step index is not an input to the predictor.",
        ],
        0,
    )
    b.num(
        4,
        r"The one-step retention \(\alpha\) is 0.5 and the previous cumulative retention \(b\) is 0.5. The noisy value is 1 and the clean estimate is 3. The figure marks 1 and 3 and does not mark the reverse mean. Enter that mean.",
        mu,
        "(unitless)",
        rf"The denominator is \(1-0.5\cdot 0.5=0.75\). Each square root is \(\sqrt{{0.5}}\). The numerator is \(\sqrt{{0.5}}\cdot 0.5\cdot 1+\sqrt{{0.5}}\cdot 0.5\cdot 3=\sqrt{{0.5}}\cdot 2\). Dividing by 0.75 gives {show(mu)}. This is not 3, because \(b\) is not 1.",
        fig_mu,
        alt_mu,
        preview=prev,
    )
    b.multi(
        4,
        r"Which statements about the learned reverse step are true? Select every true statement.",
        [
            "The predictor can be trained to match the noise that was added.",
            "The predictor can be trained to match the clean sample.",
            "The training loss on one draw is a squared error on that target.",
            "Every reverse step jumps all the way to the clean sample.",
        ],
        [0, 1, 2],
        r"Either target is a regression target, and the loss on a draw is the squared residual. The mean equals the clean estimate only when the previous cumulative retention is 1, including the last step of a longer schedule. Earlier steps mix the noisy sample into the reverse mean.",
        preview=prev,
    )
    b.mc(
        4,
        r"The training loss averages squared errors between predictions and the chosen targets. Which comparison is that loss?",
        [
            "Each prediction against the noise or the clean sample it was trained to match.",
            "Two noisy samples against each other, with no target.",
            "The step index against the temperature of a token distribution.",
            "A probability against an annotator's class label.",
        ],
        0,
        r"The residual is the prediction minus the regression target, and the target is the noise or the clean sample. A pair of noisy samples with no target, a temperature, and an external class label are different comparisons.",
        preview=prev,
    )
    b.save()
    return b


def bank_pretext():
    b = Bank("self-supervised-pretext")
    prev = PREV["self-supervised-pretext"]
    pairs_rot = 12 * 4
    pairs_mask = 30 * 2
    pairs_doc = 8 * 5
    assert show(pairs_rot) == "48"
    assert show(pairs_mask) == "60"
    assert show(pairs_doc) == "40"
    grid = mask_grid("one hidden cell")
    alt_grid = "A two by two grid. Three cells are labeled a, b, and c, and one cell is labeled hidden. No pair count is written."

    b.mc(
        1,
        r"A self-supervised pretext builds training pairs from unlabeled inputs. What is the target on those pairs?",
        [
            "A value computed by a fixed function of the same input.",
            "A label drawn independently of the input.",
            "The average loss on a frozen test sample.",
            "A gradient step on the weights.",
        ],
        0,
        r"The pretext target is a function of the input, so the pair needs no external annotator. An independent label, a test average, and a gradient are not that target. A later task may add external labels. The pretext stage does not.",
    )
    b.num(
        1,
        r"There are 12 unlabeled images. Each image is used once at each of 4 rotations, and the target is the rotation that was applied. Enter the number of pretext pairs.",
        pairs_rot,
        "(unitless)",
        rf"Each image produces 4 pairs, and there are 12 images, so the count is \(12\cdot 4={show(pairs_rot)}\). The rotation is a function of the image the procedure just built. No annotator writes it.",
    )
    b.mc(
        1,
        r"A training procedure rotates an image by an angle it chose, and asks the model to predict that angle. Why does this pair need no external annotator?",
        [
            "The angle was applied by the procedure, so the target is a function of that input.",
            "The angle is a class label written by someone who did not build the rotation.",
            "The rotation writes the angle into the weights directly.",
            "The target is a fresh standard normal, independent of the image.",
        ],
        0,
        r"The procedure chooses the angle and applies it. Predicting that angle uses a target the procedure already knows from the input it constructed. An annotator's class, a weight write, and an independent normal are different targets.",
    )
    b.num(
        2,
        r"There are 30 unlabeled images. From each image, 2 patches are hidden, and each hidden patch is a target predicted from the rest of that image. Enter the number of pretext pairs.",
        pairs_mask,
        "(unitless)",
        rf"Each image produces 2 pairs, and there are 30 images, so the count is \(30\cdot 2={show(pairs_mask)}\). Each hidden patch is a piece of the same image. It is not an external label.",
    )
    b.sym(
        2,
        r"There are \(m\) unlabeled inputs, and each input produces \(k\) pretext pairs by a fixed function of that input. Write the number of pretext pairs as an expression in \(m\) and \(k\).",
        "m*k",
        {"m": (1.0, 20.0), "k": (1.0, 8.0)},
        r"Each of the \(m\) inputs contributes \(k\) pairs, and the pairs do not share a second annotator, so the total is the product \(mk\). The same product is \(km\). None of these targets is an external label.",
        ["k*m", "m*k*1"],
    )
    b.mc(
        2,
        r"After the pretext stage, a later task has external labels and trains a small predictor on top of the learned map. What is that later task?",
        [
            "A downstream training sample that does have labels. It is not the pretext.",
            "The same pretext, because those labels were the pretext targets.",
            "The untouched test sample used to estimate loss of a frozen predictor.",
            "A forward noising step that replaces the labels with Gaussian noise.",
        ],
        0,
        r"The pretext targets were functions of the inputs. The later sample brings external labels and fits a small predictor using the map the pretext trained. That later sample is a new training problem. It is not the untouched test split, and it is not a noising step.",
    )
    b.num(
        3,
        r"There are 8 unlabeled documents. In each document, 5 positions are masked, and each masked token is a target predicted from the other tokens of that document. Enter the number of pretext pairs.",
        pairs_doc,
        "(unitless)",
        rf"Each document produces 5 pairs, and there are 8 documents, so the count is \(8\cdot 5={show(pairs_doc)}\). Each masked token is part of the same document. Building it does not ask an annotator for a class.",
    )
    b.order(
        3,
        r"Put these steps in the order of a pretext followed by a labeled downstream fit. Each step needs the result of the step before it.",
        [
            "Take an input that has no external label.",
            "Build a target by a fixed function of that same input.",
            "Train the model to predict that target from the input.",
            "Fit a small predictor on a later sample that does have external labels, using the map just trained.",
        ],
        r"The target is built from the unlabeled input, so the input comes first. Training needs those targets. The downstream fit uses the map that training produced, and it is the first stage that reads external labels. Swapping the target with an independent label would be a different task.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. A procedure rotates one image by an angle it chose.",
        [
            "The procedure rotates the image by an angle it chose.",
            "The target for that pair is the angle that was applied.",
            "That angle is a label drawn independently of the image.",
            "The pair can be built with no external annotator.",
        ],
        2,
        r"The procedure chose the angle and applied it to this image, so the angle is a function of the constructed input. It is not drawn independently. The pair therefore needs no annotator, and the target really is that angle.",
        [
            "The angle is a function of the transformation of this input, not an independent label.",
            "The target should be a class written by an annotator who never saw the rotation.",
            "A rotation cannot be used as a pretext target.",
        ],
        0,
    )
    b.num(
        4,
        r"A pretext stage uses 12 unlabeled images and builds 4 pairs from each, as in the rotation count. A later downstream sample has 15 external labels and is not used in the pretext. Enter the number of pretext pairs.",
        pairs_rot,
        "(unitless)",
        rf"The pretext count is still \(12\cdot 4={show(pairs_rot)}\). The 15 downstream labels are a later training sample. They are not added to the pretext pairs, and they are not required to build the rotations.",
        preview=prev,
    )
    b.multi(
        4,
        r"Which statements describe a self-supervised pretext? Select every true statement.",
        [
            "Predicting a rotation that the procedure applied to the input.",
            "Predicting a hidden piece of the same input.",
            "Predicting a class label written by an annotator who did not define it as a function of the input.",
            "Using the learned map later on a task that does have external labels.",
        ],
        [0, 1, 3],
        r"A rotation the procedure applied, and a hidden piece of the same input, are functions of the input. An annotator's class is an external label, so it is not a pretext target. The learned map can still be used later on a task that does have such labels.",
        preview=prev,
    )
    b.mc(
        4,
        r"The figure shows a grid with one cell marked hidden. The model predicts that hidden cell from the other cells of the same grid. What is the target?",
        [
            "The hidden cell, which is a function of this input.",
            "A class label drawn independently of the grid.",
            "The number of pretext pairs in a different dataset.",
            "A weight update applied before the cells are read.",
        ],
        0,
        r"The hidden cell is part of the same grid the other cells come from. The procedure hid it, so the target is known without an annotator. An independent class, a pair count, and a weight update are not that cell.",
        grid,
        alt_grid,
        preview=prev,
    )
    b.save()
    return b


def bank_contrastive():
    b = Bank("contrastive-loss")
    prev = PREV["contrastive-loss"]
    loss_tie = math.log(2)
    loss_one = math.log(4 / 3)
    loss_two = math.log(3 / 2)
    loss_dot = math.log(1 + math.e) - 1
    assert show(loss_tie) == "0.693147"
    assert show(loss_one) == "0.287682"
    assert show(loss_two) == "0.405465"
    assert show(loss_dot) == "0.313262"
    dots = view_dots("two views and one other")
    alt_dots = "Two nearby marks labeled view 1 and view 2, and a farther mark labeled other. No loss is written."
    arrows = two_arrows("positive and negative directions")
    alt_arrows = "Two arrows from the origin, one labeled pos and one labeled neg. The loss is not written."

    b.mc(
        1,
        r"A contrastive loss compares embeddings. What is a positive pair?",
        [
            "Two views produced by two functions of one input.",
            "Two inputs that share an annotator's class label and nothing else.",
            "Any two vectors whose dot product happens to be positive.",
            "The training loss and the test loss of one frozen predictor.",
        ],
        0,
        r"The positive pair is two functions of one input. Two independently labeled inputs are not that pair, even if an annotator gave them the same class. A positive dot product is not the definition, and the test loss is a different score.",
        dots,
        alt_dots,
    )
    b.num(
        1,
        r"There is one negative. The positive similarity equals that negative similarity. Similarities are used as scores with no extra divisor. Enter the loss, the negative natural log of the positive score's share.",
        loss_tie,
        "(unitless)",
        rf"Equal scores give equal exponentials. The positive share of the sum is \(1/2\). The loss is \(-\ln(1/2)=\ln 2\), which equals {show(loss_tie)}. A tie does not make the loss 0.",
    )
    b.mc(
        1,
        r"Inside one group, a view comes from a different input than the anchor. What is that view in the loss?",
        [
            "A negative. The loss pushes the anchor away from it.",
            "A second positive, because it is in the same group.",
            "An external class label for the anchor.",
            "The rotation angle of a pretext that this loss does not use.",
        ],
        0,
        r"Views of other inputs are the negatives. Being in the computation group does not make them positives. The positive pair is the two views of the anchor's own input. An external class and a rotation angle are different targets.",
    )
    b.num(
        2,
        r"The positive similarity is \(\ln 3\) and the one negative similarity is 0. Similarities are used as scores with no extra divisor. Enter the loss.",
        loss_one,
        "(unitless)",
        rf"The exponentials are 3 and 1, and they sum to 4. The positive share is \(3/4\). The loss is \(-\ln(3/4)=\ln(4/3)\), which equals {show(loss_one)}.",
    )
    b.sym(
        2,
        r"The positive similarity is \(p\), and there is one negative similarity \(n\). Similarities are used as scores with no extra divisor. Write the loss as an expression in \(p\) and \(n\). Use ln for the natural log and exp for the exponential.",
        "ln(1+exp(n-p))",
        {"p": (-1.2, 1.4), "n": (-1.4, 1.3)},
        r"The loss is \(-\ln\) of \(\exp(p)/(\exp(p)+\exp(n))\). Dividing the numerator and the denominator by \(\exp(p)\) leaves \(-\ln\) of \(1/(1+\exp(n-p))\), which is \(\ln(1+\exp(n-p))\). Both names appear. The positive pair is still two views of one input.",
        ["ln((exp(p)+exp(n))/exp(p))", "ln(exp(n-p)+1)"],
    )
    b.mc(
        2,
        r"The loss is the negative natural log of the positive similarity's share among the positive and the negatives. When is that loss small?",
        [
            "When the positive similarity is larger than the other similarities in the group.",
            "When the positive similarity equals every negative similarity.",
            "When the positive pair is two inputs with the same external class label.",
            "When the loss is replaced by the positive similarity itself.",
        ],
        0,
        r"A larger positive score raises its share of the normalizing sum, and the negative log of a larger share is smaller. A tie leaves a share of \(1/(1+K)\) for \(K\) negatives, which is not the minimum. An external class is not how the positive pair is defined, and the similarity itself is not the loss.",
    )
    b.num(
        3,
        r"The positive similarity is \(\ln 4\). There are two negative similarities, both 0. Similarities are used as scores with no extra divisor. Enter the loss.",
        loss_two,
        "(unitless)",
        rf"The exponentials are 4, 1, and 1, and they sum to 6. The positive share is \(4/6=2/3\). The loss is \(-\ln(2/3)=\ln(3/2)\), which equals {show(loss_two)}.",
    )
    b.order(
        3,
        r"Put these steps in the order used to evaluate the contrastive loss on one anchor. Each step needs the result of the step before it.",
        [
            "Build two views by applying two functions to one input.",
            "Embed each view as a vector.",
            "Compute the positive dot product and the dot products with the other embeddings in the group.",
            "Evaluate the negative natural log of the positive score's share of the exponentials.",
        ],
        r"The embeddings need the views, and the views are two functions of one input. The dot products need those embeddings. The loss is a function of the positive score and the other scores, so the scores come first. An external class label is not a step.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails.",
        [
            "Two crops of one photo are two functions of that photo.",
            "The embeddings of those two crops form the positive pair.",
            "A crop of a different photo in the group is a second positive.",
            "The loss gets smaller when the positive similarity rises above the others.",
        ],
        2,
        r"Two crops of one photo are a positive pair, and the loss falls when that pair's similarity beats the others. A crop of a different photo is a negative. Calling it a second positive would pull together views of different inputs.",
        [
            "A view of a different input is a negative, not a positive.",
            "Two crops of one photo are not a positive pair.",
            "The loss gets larger when the positive similarity wins.",
        ],
        0,
    )
    b.num(
        4,
        r"The anchor and the positive view are both the vector \((0.6, 0.8)\). The one negative view is \((-0.8, 0.6)\). The figure draws those two directions and does not mark a loss. Similarity is the dot product, the sum of products of matching coordinates. Enter the loss.",
        loss_dot,
        "(unitless)",
        rf"The positive dot product is \(0.6\cdot 0.6+0.8\cdot 0.8=1\). The negative dot product is \(0.6\cdot(-0.8)+0.8\cdot 0.6=0\). The exponentials are \(\exp(1)\) and 1. The loss is \(-\ln(\exp(1)/(\exp(1)+1))\), which equals \(\ln(1+e)-1\), and that equals {show(loss_dot)}.",
        arrows,
        alt_arrows,
        preview=prev,
    )
    b.multi(
        4,
        r"Which pairs are positive pairs for this loss? Select every pair that is.",
        [
            "Two crops of the same photo.",
            "A photo and a horizontal flip of that same photo.",
            "Two photos that only share an annotator's class label.",
            "A photo and a different photo drawn from the group.",
        ],
        [0, 1],
        r"Two crops, and a photo with a flip of itself, are two functions of one input. Two photos that only share a class label are independently labeled inputs. A different photo in the group is a negative, not a positive.",
        preview=prev,
    )
    b.mc(
        4,
        r"The positive similarity equals every negative similarity, and there are \(K\) negatives. Similarities are used as scores with no extra divisor. What is the loss?",
        [
            r"The natural log of \(1+K\).",
            "0, because the scores match.",
            "The positive similarity itself.",
            "An external class label, because the scores tied.",
        ],
        0,
        r"Equal scores give equal exponentials, so the positive share is \(1/(1+K)\). The loss is \(-\ln(1/(1+K))=\ln(1+K)\). A tie is not loss 0, the similarity is not the loss, and a tie does not create an external label.",
        preview=prev,
    )
    b.save()
    return b


def explainers():
    e1 = 11 ** 0.2
    e2 = 13 ** 0.2
    p_work = e1 / (e1 + e2)
    assert show(p_work) == "0.491648"
    mode_one = 13 / 24
    assert show(mode_one) == "0.541667"
    tt = 1 - (0.85 ** 6)
    assert show(tt) == "0.62285"
    x0w = (8 - math.sqrt(1 - 0.49) * 4) / math.sqrt(0.49)
    assert show(x0w) == "7.34776"
    sqw = (1.2 - 0.15) ** 2
    assert show(sqw) == "1.1025"
    closs = math.log(24 / 17)
    assert show(closs) == "0.34484"
    assert show(1 - 0.1 ** 2) == "0.99"

    temp_fig = score_line([(0.4, "s1"), (1.6, "s2")], "two raw scores")
    save_explainer(
        "temperature-sampling",
        "Temperature in next-token sampling",
        [
            sec(
                "The idea",
                r"A next-token model turns a score for each token into a conditional probability. The probability is that score's exponential divided by the sum of the exponentials. The training loss is the average, over positions, of the negative natural log of the probability on the token that was actually next. Sampling can change the distribution it draws from without changing that loss and without changing the weights. Divide every score by a positive temperature before the exponentials. Temperature 1 divides by 1, so the conditional distribution is unchanged. A temperature below 1 stretches the gaps between scores and moves probability toward the unique highest score. A temperature above 1 shrinks those gaps and flattens the distribution. The marks on the figure are raw scores, not probabilities.",
                temp_fig,
                "Two marks on a score line, labeled s1 and s2. No probability is written.",
            ),
            sec(
                "Key equations",
                r"Write \(s_k\) for the score of token \(k\) and \(\tau>0\) for the temperature. The sampling probability is"
                "\n\n"
                r"\[p_k=\frac{\exp(s_k/\tau)}{\sum_j\exp(s_j/\tau)}.\]"
                "\n\n"
                r"If \(\tau=1\), this is the model's conditional distribution. If one score is strictly largest and \(\tau\) decreases, that token's probability increases. If \(\tau\) increases, the probabilities move toward each other. A log probability differs from its score by one shared shift, \(\ln p_k=s_k-\ln\sum_j\exp(s_j)\). Dividing those logs by \(\tau\) and normalizing again is the same map, because the shared shift cancels. Dividing the probabilities themselves by \(\tau\) and normalizing again is a different map.",
            ),
            sec(
                "Worked example",
                rf"The scores are \(\ln 11\) and \(\ln 13\), and the temperature is 5. The scaled scores are \((\ln 11)/5\) and \((\ln 13)/5\). The exponentials are {show(e1)} and {show(e2)}, and they sum to {show(e1 + e2)}. The first token's probability is {show(p_work)}. The second score is larger, so the second token is the mode. At temperature 1 its probability would be \(13/24\), which equals {show(mode_one)}. Temperature 5 moves that mode probability toward \(1/2\), which is the flattening a temperature above 1 is supposed to do. The weights are the same in both calculations.",
            ),
            sec(
                "Pitfalls",
                r"Do not divide the probabilities after they have been normalized and call that temperature. Dividing the already-normalized log probabilities by the temperature and normalizing again is the same map, because they differ from the scores by one shared shift. Do not put the temperature inside the training loss. That loss still uses the unscaled scores on the observed tokens. A temperature below 1 does not flatten, and a temperature above 1 does not sharpen. Temperature 1 is not a uniform distribution. If two scores tie for the highest, lowering the temperature raises both of them together relative to the lower scores. It does not invent a unique winner.",
            ),
            sec(
                "Where this leads",
                r"One draw from this distribution is one sample from a fixed model. Drawing several samples, or searching over partial outputs, spends more computation at prediction time and still leaves the weights fixed. The temperature chooses the distribution of each draw. Those later procedures consume samples. They do not replace the division by \(\tau\).",
            ),
        ],
    )
    slots = stage_row(["sample", "sample", "sample"], "three draws from a fixed model", w=420)
    save_explainer(
        "test-time-compute",
        "Compute spent at prediction time",
        [
            sec(
                "The idea",
                r"A next-token model can draw a continuation from its conditional distribution. Doing that once uses the trained weights and then stops. This skill spends more computation before the answer is returned, and it does not change those weights. One way is to draw several completed samples and keep the best according to a check. Another way is to search over partial outputs, extending a few promising prefixes and discarding the rest. The check reads samples. It is not a gradient step on the training loss. Independent samples are a modeling assumption stated here: the probability of a specific pattern of correct and incorrect samples is the product of the per-sample probabilities.",
                slots,
                "Three boxes in a row, each labeled sample. No probability is written.",
            ),
            sec(
                "Key equations",
                r"If each sample is correct with probability \(p\) and the samples are independent, the probability that all \(n\) are wrong is \((1-p)^n\). The probability that at least one is correct is \(1-(1-p)^n\). For three samples, a majority is correct when at least two are correct. All three are correct with probability \(p^3\). Exactly two are correct in three patterns, one for each choice of the wrong sample, and each pattern has probability \(p^2(1-p)\). Adding the disjoint patterns gives"
                "\n\n"
                r"\[3p^{2}(1-p)+p^{3}.\]"
                "\n\n"
                r"Best-of-\(N\) returns the completed sample with the highest score among the \(N\) draws. The number of forward steps is a count of compute, not a new weight.",
            ),
            sec(
                "Worked example",
                rf"Six independent samples are each correct with probability 0.15. The probability that every sample is wrong is \(0.85^6\). The probability that at least one is correct is \(1-0.85^6\), which equals {show(tt)}. One sample alone would be correct with probability 0.15, and {show(tt)} is larger. The check that recognizes a correct sample does not edit the weights. The selection is what turns the extra draws into a higher chance that a correct sample is in hand.",
            ),
            sec(
                "Pitfalls",
                r"Do not add a prediction-time score to the weights. Do not average the samples into a new weight vector and call that best-of-\(N\). Do not claim that extra independent draws cannot raise the chance that a correct sample appears. For \(0<p<1\) and \(n>1\), \(1-(1-p)^n\) is strictly larger than \(p\). Do not treat a search over partial outputs as the training loss, which averages negative log probabilities of observed tokens. Majority voting needs the product rule stated above. Without independence the three-pattern count is not valid.",
            ),
            sec(
                "Where this leads",
                r"A tool-using loop is one way to spend a budget of model calls at prediction time. Each call can return a tool action instead of a finished answer, and the tool's result comes back as an observation. That loop, like the samples here, leaves the weights fixed. The temperature that shapes a single draw is a different choice. It picks the distribution. It does not decide how many draws to spend.",
            ),
        ],
    )
    loop = stage_row(["state", "model", "tool", "state"], "a tool result returns to the state")
    save_explainer(
        "tool-using-agent",
        "A tool-using agent loop",
        [
            sec(
                "The idea",
                r"A Markov decision process steps from a state and an action to a next state. In this loop the model reads the current state and returns an action. The action may be a tool call rather than a final answer. The tool runs, and its result is written into the next state as an observation. The following call reads that updated state. The loop stops when the model returns a final answer or when a step limit is hit. The observation is not a gradient step on the weights. The figure names the pieces of one call and marks no count.",
                loop,
                "Four boxes in a row, labeled state, model, tool, and state. No call count is written.",
            ),
            sec(
                "Key equations",
                r"Let the step limit be a positive integer \(L\). Each model call uses one step, and the final answer is a model call, so the loop makes at most \(L\) calls. If the trace contains \(k\) tool calls and then a final answer, and \(k+1\) does not exceed \(L\), the number of model calls is \(k+1\) and the number of observations is \(k\). The final answer does not append a tool observation. If every call is a tool call until the limit stops the loop, the number of observations equals \(L\). After \(k\) tool calls, with the limit not yet hit and no final answer yet, the number of calls still available is \(L-k\). None of these counts is a weight update.",
            ),
            sec(
                "Worked example",
                r"The step limit is 7. The model first returns a tool call. The tool returns 41, and that 41 is appended to the state. The next model call reads the updated state and returns the final answer 41. The loop used two model calls and appended one observation. The limit 7 was not hit, so the stopping reason is the final answer. The value 41 is the observation and also the final answer. It is not subtracted from the weights. A trace that kept returning tool calls would have continued until seven calls, and would have appended seven observations.",
            ),
            sec(
                "Pitfalls",
                r"Do not treat the tool result as a gradient. Do not drop the final answer when counting model calls. That call spends one step of the limit. Do not count the final answer as an extra observation. Only a tool call appends an observation. Do not reset the limit when an observation arrives. A tool result of zero is still an observation. The next call sees it because it was appended, not because the weights changed.",
            ),
            sec(
                "Where this leads",
                r"The loop spends a fixed budget of model calls and does not train the model. A different generative construction starts from a clean sample and adds noise on purpose, with the weights learned by a later regression on that noise. That forward process is not a tool call, and a tool observation is not a noising step. Temperature still decides how action tokens are drawn inside a call. It is not the step limit.",
            ),
        ],
    )
    shrink = score_line([(3.2, "clean"), (1.1, "later")], "signal shrinking toward zero", xlabel="value")
    save_explainer(
        "diffusion-forward-process",
        "The forward noising process",
        [
            sec(
                "The idea",
                r"A normal random variable with mean \(\mu\) and variance \(\sigma^2\), multiplied by \(c\) and shifted by \(d\), has mean \(c\mu+d\) and variance \(c^2\sigma^2\). A standard normal is the case \(\mu=0\) and \(\sigma^2=1\). Independent normals add their variances. This process uses those facts on a sample. Multiply the current sample by a scale strictly between 0 and 1, and add an independent standard normal times a positive coefficient. The variance-preserving choice sets that coefficient to the positive square root of one minus the square of the scale. The clean sample is not required to be standard normal. The noise is. The figure names a clean value and a later value.",
                shrink,
                "Two marks on a number line, labeled clean and later. No variance is written.",
            ),
            sec(
                "Key equations",
                r"Write \(s\) for the scale, with \(0<s<1\), and write \(\varepsilon\) for a fresh standard normal independent of the current sample. One step is"
                "\n\n"
                r"\[x_{\mathrm{new}}=s\, x+\sqrt{1-s^{2}}\,\varepsilon.\]"
                "\n\n"
                r"The mean is \(s\) times the current mean, because the noise has mean 0. If the current sample is a constant, its variance is 0 and the new variance is \(1-s^2\). After two such steps with scales \(s\) and \(r\), starting from a constant, the variance is \(1-(sr)^2\). The mean is \(sr\) times the clean value. If a product \(P\) of many scales tends to 0, the mean tends to 0 and the variance tends to 1, so the law approaches a standard normal. In several coordinates the mean of the noisy vector is \(s\) times the clean vector, so squared lengths scale by \(s^2\).",
            ),
            sec(
                "Worked example",
                r"The clean sample is the constant 10, and the scale is 0.1. The mean of the noisy sample is \(0.1\cdot 10=1\). The variance is \(1-0.1^2=0.99\). No second step is included, so the variance formula for a constant uses this one scale. The clean value 10 is not a standard normal. The noise added in the step is. Scale 1 is not allowed, and it would not have shrunk the clean value.",
            ),
            sec(
                "Pitfalls",
                r"Do not require the clean sample to be standard normal. Do not use a scale of 0 or 1. The scale is strictly between them. Do not multiply the variance by the scale only once. A scale \(c\) multiplies a variance by \(c^2\). Do not forget the noise coefficient \(\sqrt{1-s^2}\). Using \(s\) itself as that coefficient is a different step, and the variance from a constant would not be \(1-s^2\). Under this choice the variance moves toward 1 as the clean signal shrinks. It does not grow without bound.",
            ),
            sec(
                "Where this leads",
                r"The noisy sample and the step index are what a later predictor reads. That predictor is trained to recover the noise or the clean sample, by a squared error, and a reverse draw then moves back toward a less noisy sample. One forward step does not itself undo the noise. It builds the noisy sample the reverse step will see.",
            ),
        ],
    )
    rev_fig = stage_row(["noisy", "predict", "mean"], "predict, then form a reverse mean", w=420)
    save_explainer(
        "diffusion-reverse-step",
        "A learned denoising step",
        [
            sec(
                "The idea",
                r"The forward process built a noisy sample from a clean sample and a standard normal. A reverse step reads the noisy sample and the step index. It does not read the clean sample, which is unknown at sampling time. A predictor outputs either the noise that was added or the clean sample. On one draw the training loss is the square of the prediction error. On several draws it is the average of those squares, the same kind of squared residual a least-squares fit uses. After the prediction, the step draws a slightly less noisy sample from a normal whose mean is fixed by the formula below. The figure names those three stages.",
                rev_fig,
                "Three boxes in a row, labeled noisy, predict, and mean. No numeric value is written.",
            ),
            sec(
                "Key equations",
                r"If the cumulative retention is \(a\in(0,1)\) and the noise prediction is \(\varepsilon\), the clean estimate is \((x-\sqrt{1-a}\,\varepsilon)/\sqrt{a}\). Let \(\alpha\in(0,1)\) be the one-step retention and let \(b\in(0,1]\) be the previous cumulative retention, so the cumulative retention at the current step is \(\alpha b\). The mean of the reverse draw is"
                "\n\n"
                r"\[\mu=\frac{\sqrt{\alpha}(1-b)\, x+\sqrt{b}(1-\alpha)\, x_{0}}{1-\alpha b}.\]"
                "\n\n"
                r"Here \(x_{0}\) stands for the clean estimate. If \(b=1\), the coefficient of \(x\) is 0 and \(\mu=x_{0}\). A one-step schedule has \(b=1\), and so does the last step of a longer schedule. If \(b<1\), both coefficients are positive, so \(\mu\) is not the clean estimate. The training square on a noise prediction \(\hat\varepsilon\) against the true noise \(\varepsilon\) is \((\hat\varepsilon-\varepsilon)^2\).",
            ),
            sec(
                "Worked example",
                rf"The cumulative retention is 0.49, so its positive square root is 0.7, and the positive square root of \(1-0.49\) is the square root of 0.51. The noisy value is 8 and the noise prediction is 4. The clean estimate is \((8-4\sqrt{{0.51}})/0.7\), which equals {show(x0w)}. Separately, a training draw with prediction 1.2 and target 0.15 has squared error {show(sqw)}, which is the loss on that one draw. The reverse mean equals this estimate only when the previous cumulative retention is 1.",
            ),
            sec(
                "Pitfalls",
                r"Do not say every reverse step jumps to the clean estimate. The mean does that only when the previous cumulative retention is 1, including the last step of a longer schedule. On an earlier step the clean estimate is an input to the mean, not the mean. Do not train on an independent label. The target is the noise or the clean sample from the forward draw. Do not average the predictions and the targets separately and then square. Square each residual, then average. Do not drop the step index. The predictor is a function of the noisy sample and that index.",
            ),
            sec(
                "Where this leads",
                r"Samples drawn by the reverse loop are not labeled by an annotator. A pretext builds a target from an input by a fixed function, with no external label. That is a different training task from the squared error on the noise. The forward process supplied the noisy inputs this predictor reads. The pretext does not need that noise.",
            ),
        ],
    )
    grid = mask_grid("a hidden cell as a pretext target")
    save_explainer(
        "self-supervised-pretext",
        "A self-supervised pretext",
        [
            sec(
                "The idea",
                r"A prediction loss compares a prediction with a target. A training sample is the set of pairs used to fit the predictor. A pretext builds the target from the input itself, so the training pairs need no external annotator. Rotating an image by an angle the procedure chose, and asking for that angle, is one such target. Hiding a patch and asking for the hidden patch is another. The target is a function of the input. It is not a label drawn independently of the input. After that stage, a later sample can carry external labels and a small predictor can be fit on top of the learned map. Those later labels are not pretext targets. The figure shows one hidden cell.",
                grid,
                "A two by two grid with one cell marked hidden. No pair count is written.",
            ),
            sec(
                "Key equations",
                r"If there are \(m\) unlabeled inputs and each input produces \(k\) targets by a fixed function of that input, the number of pretext pairs is \(mk\). Four rotations of each of 12 images give \(12\cdot 4\) pairs. Two hidden patches on each of 30 images give \(30\cdot 2\) pairs. Five masked positions in each of 8 documents give \(8\cdot 5\) pairs. A downstream sample with its own external labels is not added into \(mk\). The loss on a pretext pair is whatever loss matches the target. For a discrete angle or a discrete token, that is the negative natural log of the probability on the constructed target. For a numeric hidden value, squared error is the matching loss. The construction of the target does not depend on which of those losses is used.",
            ),
            sec(
                "Worked example",
                r"There are 7 unlabeled inputs, and the procedure builds 6 views of each by functions it chose. The number of pretext pairs is \(7\cdot 6=42\). No annotator writes a class for those 42 pairs. A later downstream sample might contain external labels. Those labels are a new training problem on top of the learned map. They are not added to 42, and they are not required before the 6 views can be built. The test split of either stage stays untouched. It is not the place where the 6 views are defined.",
            ),
            sec(
                "Pitfalls",
                r"Do not call an annotator's class a pretext target when that class is not a function of the input the procedure defined. Do not add the downstream labels into the pretext pair count. Do not use the test sample as the source of pretext targets. The test sample estimates the loss of a frozen predictor. It does not create targets. The target is what the loss compares to the prediction. Constructing it does not itself write the weights.",
            ),
            sec(
                "Where this leads",
                r"A contrastive loss is a pretext of one particular form. The positive pair is two functions of one input, and other views in the group are pushed away. That loss is not a rotation angle and not a hidden patch, but it is still built without an external class label. The downstream labeled fit remains available after either pretext.",
            ),
        ],
    )
    dots = view_dots("a positive pair and one other view")
    save_explainer(
        "contrastive-loss",
        "A contrastive loss",
        [
            sec(
                "The idea",
                r"A pretext target is a function of the input. Here the two views of a positive pair are two functions of one input, such as two crops of one photo, or a photo and a flip of that same photo. Views of other inputs in the group are negatives. The loss pulls the positive views together and pushes the anchor away from the negatives. Two inputs that only share an annotator's class label are not a positive pair. They are independently labeled inputs. The similarity this skill uses is the dot product: if two vectors have coordinates \((u_1,u_2)\) and \((v_1,v_2)\), the similarity is \(u_1 v_1+u_2 v_2\). Those similarities are used as scores with no extra divisor. The loss is the negative natural log of the positive score's share of the exponentials, the same normalizing map a next-token model uses, applied to similarities rather than to token scores. The figure shows two nearby views and one other view.",
                dots,
                "Two nearby marks labeled view 1 and view 2, and a farther mark labeled other. No loss is written.",
            ),
            sec(
                "Key equations",
                r"Let \(p\) be the positive similarity and let \(n_i\) be the similarity to negative \(i\). The loss is"
                "\n\n"
                r"\[\ell=-\ln\frac{\exp(p)}{\exp(p)+\sum_i\exp(n_i)}=\ln\left(1+\sum_i\exp(n_i-p)\right).\]"
                "\n\n"
                r"With one negative \(n\), this is \(\ln(1+\exp(n-p))\). If the positive similarity equals every negative similarity and there are \(K\) negatives, every exponential matches, the positive share is \(1/(1+K)\), and the loss is \(\ln(1+K)\). For \(K=1\) that is \(\ln 2\). A larger \(p\) makes \(\ell\) smaller. The positive pair is still two functions of one input. The formula does not read an external class.",
            ),
            sec(
                "Worked example",
                rf"The positive similarity is \(\ln 17\) and the one negative similarity is \(\ln 7\). The exponentials are 17 and 7, and they sum to 24. The positive share is \(17/24\). The loss is \(-\ln(17/24)=\ln(24/17)\), which equals {show(closs)}. The two views behind the positive similarity are two functions of one input. The negative view is a different input. The number {show(closs)} is the loss, not the similarity \(\ln 17\).",
            ),
            sec(
                "Pitfalls",
                r"Do not treat two independently labeled inputs as a positive pair, even when an annotator gave them the same class. Do not treat another photo in the group as a second positive. It is a negative. Do not report the positive similarity when the question asks for the loss. Do not say a tie of the similarities makes the loss 0. With one negative the tie gives \(\ln 2\). This skill uses the similarities as scores directly, with no extra divisor. Every other view in the group contributes an exponential.",
            ),
            sec(
                "Where this leads",
                r"The map trained by this loss is a pretraining stage: a large unlabeled collection builds the views, and the weights start from that stage. A later objective on labeled pairs, starting from those weights, is the post-training split. The labeled pairs are not the positive pairs of this loss. The positive pairs were functions of single inputs.",
            ),
        ],
    )


def main():
    publish_graph()
    banks = [
        bank_temperature(),
        bank_test_time(),
        bank_tool(),
        bank_forward(),
        bank_reverse(),
        bank_pretext(),
        bank_contrastive(),
    ]
    explainers()
    snippets = {
        "temperature-sampling": "0.491648",
        "test-time-compute": "0.62285",
        "tool-using-agent": "41",
        "diffusion-forward-process": "0.99",
        "diffusion-reverse-step": "7.34776",
        "self-supervised-pretext": "42",
        "contrastive-loss": "0.34484",
    }
    bad = []
    for bnk in banks:
        deep = sum(1 for q in bnk.qs if q["type"] in DEEP_TYPES)
        need = deep_quota(len(bnk.qs))
        if deep < need:
            bad.append(f"{bnk.sid} deep {deep} < {need}")
        blob = json.dumps(bnk.qs)
        if snippets[bnk.sid] in blob:
            bad.append(f"{bnk.sid} worked token appears in the bank")
        print(f"{bnk.sid}: deep {deep}/{len(bnk.qs)}")
    for sid in IDS:
        path = os.path.join(ROOT, "skilltree", "explainers", sid + ".json")
        data = json.load(open(path, encoding="utf-8"))
        sections = data["sections"]
        n = words(sections)
        print(f"  {sid} explainer words {n}")
        if not 250 <= n <= 500:
            bad.append(f"{sid} explainer has {n} words")
        headings = [s["heading"] for s in sections]
        if headings != [
            "The idea",
            "Key equations",
            "Worked example",
            "Pitfalls",
            "Where this leads",
        ]:
            bad.append(f"{sid} headings {headings}")
        if snippets[sid] not in sections[2]["body_md"]:
            bad.append(f"{sid} worked example missing {snippets[sid]}")
        if not any(s.get("figure") for s in sections):
            bad.append(f"{sid} explainer has no figure")
    if bad:
        raise SystemExit("; ".join(bad))


if __name__ == "__main__":
    main()
