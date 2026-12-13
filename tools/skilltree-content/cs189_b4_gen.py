#!/usr/bin/env python3
"""Generate CS 189 batch cs189-b4 banks and explainers.

Skills: activation-functions, feedforward-network, output-layer-and-loss,
layer-gradient, weight-initialization, batch-normalization.

Closed-form answers live here. skilltree/verify_cs189_b4.py recomputes the
numeric ones and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value the previous step just produced, so swapping an adjacent pair leaves the
procedure incorrect.

Diagrams are attached only where the stem names the drawn marks, bars, grid,
or stages. Formula-only stems have no figure. Alt text does not state the
graded number. Worked-example numbers are disjoint from that skill's stems.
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
    b2b_arrow, b2b_box, b2b_dot, b2b_line, b2b_poly, b2b_rect, b2b_svg, b2b_text,
)
from figure_bounds import geometry_message

IDS = [
    "activation-functions",
    "feedforward-network",
    "output-layer-and-loss",
    "layer-gradient",
    "weight-initialization",
    "batch-normalization",
]

VIDEOS = {
    "activation-functions": {
        "url": "https://www.youtube.com/watch?v=68BZ5f7P94E",
        "title": "A rectified linear unit: zero on negatives, identity on positives",
    },
    "feedforward-network": {
        "url": "https://www.youtube.com/watch?v=aircAruvnKk",
        "title": "A network as a stack of simple maps",
    },
    "output-layer-and-loss": {
        "url": "https://www.youtube.com/watch?v=oTNjTejgYOQ",
        "title": "A softmax output and the negative log probability of the class",
    },
    "layer-gradient": {
        "url": "https://www.youtube.com/watch?v=5ogmEkujoqE",
        "title": "Parent concept: the chain rule that multiplies a layer's local derivative into the weight gradient",
    },
    "weight-initialization": {
        "url": "https://www.youtube.com/watch?v=tYFO434Lpm0",
        "title": "Choosing the variance of the initial weights from the fan-in",
    },
    "batch-normalization": {
        "url": "https://www.youtube.com/watch?v=dXB-KQYkzNU",
        "title": "Normalizing a unit with the minibatch mean and standard deviation",
    },
}

PREV = {
    "activation-functions": ["feedforward-network"],
    "feedforward-network": ["output-layer-and-loss", "layer-gradient"],
    "output-layer-and-loss": ["next-token-prediction", "layer-gradient"],
    "layer-gradient": ["stochastic-gradient-descent", "weight-decay"],
    "weight-initialization": ["batch-normalization"],
    "batch-normalization": ["dropout"],
}

WEIGHT_SUMMARY = (
    "If the weights into a unit are drawn independently with mean zero, the variance of a "
    "pre-activation is the fan-in times the variance of one weight, times the variance of a "
    "typical input, while the map into that unit is linear. When a typical input coordinate "
    "has variance 1, variance 1 over the fan-in keeps the pre-activation variance at 1 for a "
    "linear unit, and for a tanh unit near zero. A rectified linear unit of a symmetric "
    "pre-activation has second moment equal to half the pre-activation second moment, so the "
    "weight variance that keeps that output second moment at 1 is 2 over the fan-in. A "
    "variance that ignores the fan-in makes pre-activations explode or vanish as depth grows."
)


def guard(svg):
    msg = geometry_message(ET.fromstring(svg))
    if msg:
        raise ValueError(msg)
    return svg


def show(x):
    return format(g(x), ".6g")


def number_line(marks, title, w=320, h=96):
    xs = [m[0] for m in marks]
    lo, hi = min(xs) - 1.6, max(xs) + 1.6
    left, right, y = 36, w - 28, 48

    def X(x):
        return left + (x - lo) / (hi - lo) * (right - left)

    body = b2b_arrow(left, y, right, y)
    body += b2b_text(right, y + 18, "z", anchor="end", size=11)
    for x, lab in marks:
        body += b2b_line(X(x), y - 7, X(x), y + 7)
        body += b2b_dot(X(x), y)
        body += b2b_text(X(x), y - 16, lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def one_point(px, py, lab, title, w=300, h=210):
    xmin, xmax = px - 2.2, px + 2.2
    ymin, ymax = py - 2.2, py + 2.2
    left, right, top, bot = 44, w - 24, 28, h - 34

    def X(x):
        return left + (x - xmin) / (xmax - xmin) * (right - left)

    def Y(y):
        return bot - (y - ymin) / (ymax - ymin) * (bot - top)

    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, "x1", anchor="end", size=11)
    body += b2b_text(left + 8, 16, "x2", anchor="start", size=11)
    body += b2b_dot(X(px), Y(py))
    ly = Y(py) - 14
    if ly < 18:
        ly = Y(py) + 16
    body += b2b_text(min(max(X(px), 20), w - 20), ly, lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def relu_curve():
    w, h = 320, 180
    left, right, top, bot = 46, w - 28, 28, h - 36
    xmin, xmax = -2.0, 2.0
    ymin, ymax = -0.3, 2.35

    def X(x):
        return left + (x - xmin) / (xmax - xmin) * (right - left)

    def Y(y):
        return bot - (y - ymin) / (ymax - ymin) * (bot - top)

    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, "z", anchor="end", size=11)
    body += b2b_text(left + 8, 16, "output", anchor="start", size=11)
    pts = []
    n = 40
    for i in range(n + 1):
        x = xmin + (xmax - xmin) * i / n
        pts.append((X(x), Y(max(x, 0.0))))
    body += b2b_poly(pts, sw=2.2)
    return guard(b2b_svg(w, h, body, "a rectified linear unit"))


def blocks(names, title, w=420, h=108):
    n = len(names)
    gap = (w - 28) / n
    bw, bh, y = min(78, gap * 0.72), 36, 34
    body = ""
    centers = []
    for i, name in enumerate(names):
        x = 14 + gap * i + (gap - bw) / 2
        body += b2b_box(x, y, bw, bh, name)
        centers.append((x, x + bw))
    for i in range(n - 1):
        body += b2b_arrow(centers[i][1] + 1, y + bh / 2, centers[i + 1][0] - 1, y + bh / 2)
    return guard(b2b_svg(w, h, body, title))


def bars(pairs, title, xlabel, ylabel, w=300, h=190):
    left, right, top, bot = 48, w - 22, 28, h - 36
    peak = max(ht for _, ht in pairs) or 1
    n = len(pairs)
    gap = (right - left) / n
    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, xlabel, anchor="end", size=11)
    body += b2b_text(left + 8, 16, ylabel, anchor="start", size=11)
    for i, (lab, ht) in enumerate(pairs):
        cx = left + gap * (i + 0.5)
        bh = (bot - top - 16) * (ht / peak)
        bw = gap * 0.46
        x = cx - bw / 2
        y = bot - bh
        body += b2b_rect(x, y, bw, max(bh, 1), fill=True)
        body += b2b_text(cx, max(y - 8, 18), lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def outer_grid(d_labs, x_labs, title):
    rows, cols = len(d_labs), len(x_labs)
    cw, ch = 64, 36
    x0, y0 = 86, 40
    w = x0 + cw * cols + 24
    h = y0 + ch * rows + 28
    body = b2b_text(x0 + cw * cols / 2, 18, "input", size=11)
    body += b2b_text(28, y0 + ch * rows / 2 + 4, "grad", size=11)
    for j, lab in enumerate(x_labs):
        body += b2b_text(x0 + cw * (j + 0.5), 32, lab, size=12)
    for i, lab in enumerate(d_labs):
        body += b2b_text(x0 - 16, y0 + ch * (i + 0.5) + 4, lab, size=12, anchor="end")
        for j in range(cols):
            body += b2b_rect(x0 + cw * j + 4, y0 + ch * i + 2, cw - 10, ch - 8)
    return guard(b2b_svg(w, h, body, title))


def fan_sketch():
    """Four arrows into one unit. The count is not a graded fan-in."""
    w, h = 280, 150
    body = b2b_box(168, 52, 78, 40, "unit")
    for i, y in enumerate((36, 62, 88, 114)):
        body += b2b_arrow(28, y, 166, 72)
        body += b2b_text(18, y + 4, str(i + 1), anchor="end", size=11)
    return guard(b2b_svg(w, h, body, "four arrows into one unit"))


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
    by_id["weight-initialization"]["summary"] = WEIGHT_SUMMARY
    with open(path, "w", encoding="utf-8") as f:
        json.dump(graph, f, indent=2)
        f.write("\n")


def bank_activation():
    b = Bank("activation-functions")
    prev = PREV["activation-functions"]
    line = number_line([(-5, "-5"), (2, "2"), (4, "4")], "three pre-activations")
    alt_line = "Three marks on a number line, labeled with the pre-activations. The rectified sum is not written."
    stages = blocks(["input", "affine", "ReLU", "affine"], "two affine stages around a rectified unit")
    alt_stages = "Four boxes in a row: input, affine, ReLU, and affine. No numeric output is written."
    total = max(-5, 0) + max(2, 0) + max(4, 0)
    assert show(total) == "6"
    slope = 0.5 * 0.5
    assert show(slope) == "0.25"
    back = 2 * 1 + 5 * 0
    assert show(back) == "2"
    hidden = 2 * 4 + (-3)
    assert hidden == 5
    final = 0.5 * hidden + 1
    assert show(final) == "3.5"

    b.mc(
        1,
        r"A rectified linear unit is applied to the pre-activation \(-3\). What is the output?",
        [
            "The output is 0, because a negative pre-activation is replaced by zero.",
            r"The output is \(-3\), because the unit is the identity on every input.",
            "The output is 3, because the unit returns the absolute value.",
            "The output is 1, because a negative input is a saturated probability.",
        ],
        0,
        r"On a negative input the rectified linear unit returns 0. It is the identity only for positive inputs, so \(-3\) is not kept. The absolute value would be 3, and a probability of 1 is a different map.",
    )
    b.num(
        1,
        r"A rectified linear unit returns 0 on a negative input and returns the input when the input is positive. The figure marks the pre-activations \(-5\), \(2\), and \(4\). What is the sum of the three outputs?",
        total,
        "(unitless)",
        r"The outputs are \(0\), \(2\), and \(4\). Their sum is \(6\). Adding the raw pre-activations instead gives \(1\), which keeps the negative entry. Replacing every entry by its absolute value gives \(11\).",
        line,
        alt_line,
    )
    b.mc(
        1,
        r"The pre-activation is \(4\), which is positive. What is the derivative of the rectified linear unit there?",
        [
            r"The derivative is \(0\), because every rectified output has slope zero.",
            r"The derivative is \(1\), the slope of the identity on a positive input.",
            r"The derivative is \(4\), equal to the pre-activation itself.",
            "The derivative is undefined at every positive input, not only at the kink.",
        ],
        1,
        r"Off the kink, the slope is \(0\) on negatives and \(1\) on positives. At \(4\) the slope is \(1\). The value \(4\) is the output, not the slope. The kink, where a single derivative is not defined, is at \(0\).",
    )
    b.order(
        2,
        r"Put these steps in the order that differentiates a loss through one rectified linear unit. The weight is \(3\), the input is \(1\), and the bias is \(-5\). The upstream derivative of the loss, with respect to the unit's output, is \(6\).",
        [
            r"Multiply the weight \(3\) by the input \(1\) and add the bias \(-5\), producing the pre-activation.",
            "Compare that pre-activation with zero and record that the result is negative.",
            r"Set the local derivative to \(0\), because the comparison found a negative value.",
            r"Multiply the upstream derivative \(6\) by that local derivative.",
        ],
        r"The sign is a property of the pre-activation, so the pre-activation comes first. The local derivative is read from that sign, so it cannot be chosen before the comparison. The upstream factor is scaled by the local derivative just obtained, so the product is last. Swapping the comparison with the product would scale \(6\) before the side of zero is known.",
    )
    b.num(
        2,
        r"The sigmoid of a score \(z\) is \(1/(1+\exp(-z))\), and its derivative in \(z\) is that value times one minus that value. At score \(0\) the sigmoid equals \(1/2\). What is the derivative at score \(0\)?",
        slope,
        "(unitless)",
        r"The derivative is \((1/2)\cdot(1/2) = 1/4\), which equals \(0.25\). Reporting the sigmoid value \(1/2\) skips the product. The rectified linear unit's positive slope is \(1\), which is a different map.",
    )
    b.num(
        2,
        r"Two coordinates use a rectified linear unit. The upstream derivatives, with respect to the two outputs, are \(2\) and \(5\). The pre-activations are \(3\) and \(-2\). Off the kink, the local derivative is \(1\) on a positive pre-activation and \(0\) on a negative one. What is the sum of the two derivatives of the loss with respect to the two pre-activations?",
        back,
        "(unitless)",
        r"The local derivatives are \(1\) and \(0\). The backpropagated values are \(2\cdot 1 = 2\) and \(5\cdot 0 = 0\). Their sum is \(2\). Adding the upstream derivatives without the local factors gives \(7\). Using slope \(1\) on the negative coordinate gives \(7\) as well.",
    )
    b.sym(
        3,
        r"The sigmoid output is the number \(s\). Its derivative with respect to the score is \(s\) times \(1-s\). Write that derivative in \(s\).",
        "s*(1-s)",
        {"s": (0.05, 0.95)},
        r"The derivative is \(s(1-s)\), which is the same as \(s-s^2\)."
        "\n• \\(s\\) alone is the output, not the slope."
        "\n• \\(1-s\\) is the complementary probability, not the slope."
        "\n• \\(s(1+s)\\) adds the factor instead of subtracting it.",
        alternates=["s-s^2", "s-s*s", "(1-s)*s"],
    )
    b.mc(
        3,
        r"At the kink, where the pre-activation is exactly \(0\), which statement about the rectified linear unit is right?",
        [
            r"The derivative must be \(-1\), matching the slope on the negative side.",
            r"The output must be \(1\), because the kink is a probability.",
            r"Any subgradient between \(0\) and \(1\), including \(0\), is valid.",
            "The output equals the upstream derivative, whatever that derivative is.",
        ],
        2,
        r"The left-hand slope is \(0\) and the right-hand slope is \(1\), so any value between them is a subgradient. The output at \(0\) is \(0\), not \(1\). A required slope of \(-1\) is the slope of the identity with a sign flip, which this unit does not have. The upstream derivative is a different factor.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The pre-activation is \(2\). The upstream derivative of the loss, with respect to the rectified output, is \(5\).",
        [
            r"The pre-activation \(2\) is positive.",
            r"The rectified output of \(2\) is \(2\).",
            r"The local derivative on that positive input is \(1\).",
            r"The upstream derivative \(5\) times the local derivative equals \(0\), because a positive output blocks the gradient.",
        ],
        3,
        r"The first three steps match the positive side: the output is \(2\) and the local derivative is \(1\). Multiplying the upstream derivative by \(1\) leaves \(5\), so the claim that the product is \(0\) is the false step. A positive rectified output does not block the gradient. Blocking, local derivative \(0\), is what a negative pre-activation does.",
        reasons=[
            "The local derivative is 1, so the product equals 5, not 0.",
            "The rectified output of a positive input is 0.",
            "The pre-activation 2 is negative, so the first step already failed.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about a rectified linear unit are true? It is applied separately to each coordinate. Select every true statement.",
        [
            "A negative input is sent to 0.",
            "The derivative at a positive input is 1.",
            "The derivative at the kink 0 is required to be exactly 1 and cannot be 0.",
            "The same scalar map is used at every coordinate, with no mixing across coordinates.",
        ],
        [0, 1, 3],
        r"Negatives go to 0, and the slope on positives is 1. The map is coordinatewise. At the kink, every subgradient from 0 through 1 is valid, so a requirement that the derivative equal 1, and not 0, is false.",
        preview=prev,
    )
    b.num(
        4,
        r"One input equals \(4\). The first affine map uses weight \(2\) and bias \(-3\), and a rectified linear unit is applied to that pre-activation. The second affine map uses weight \(1/2\) and bias \(1\), with no further nonlinearity. The figure shows those stages and does not mark the final value. What is the final value?",
        final,
        "(unitless)",
        r"The first pre-activation is \(2\cdot 4 + (-3) = 5\), and the rectified output is \(5\). The second map gives \((1/2)\cdot 5 + 1 = 3.5\). Skipping the rectification is harmless here only because \(5\) is positive. Using bias \(-3\) after the rectification, instead of before it, is a different network.",
        stages,
        alt_stages,
        preview=prev,
    )
    b.mc(
        4,
        r"Why does a coordinatewise nonlinearity let a stack of maps represent something one affine map cannot?",
        [
            "Because a matrix product is undefined unless a nonlinearity is inserted.",
            "Because the nonlinearity forces every pre-activation to be positive.",
            "Because the nonlinearity replaces the bias, so the bias is never used.",
            "Because without it, a stack of affine maps composes into one affine map, which cannot bend.",
        ],
        3,
        r"An affine map followed by an affine map is still affine: the matrices multiply and the biases pass through linearly. A rectified linear unit bends, so the composition is not affine. A matrix product does not need a nonlinearity to be defined. The unit does not delete the bias, and it does not make every pre-activation positive. It makes the output nonnegative.",
        preview=prev,
    )
    b.save()
    return b


def bank_feedforward():
    b = Bank("feedforward-network")
    prev = PREV["feedforward-network"]
    dot = 2 * 3 + 1 * 1 + (-2)
    assert show(dot) == "5"
    h1 = 1 * 2 + 3 * 0 + (-1)
    h2 = 4 * 2 + (-1) * 0 + 1
    assert (h1, h2) == (1, 9)
    out = 2 * h1 + (-1) * h2 + 4
    assert show(out) == "-3"
    count = 3 * 2 + 1 * 3
    assert count == 9
    z4 = 2 * 3 + (-2) * 1 + 1
    assert z4 == 5
    y4 = 3 * z4 + (-4)
    assert show(y4) == "11"
    pt = one_point(3, 1, "p", "the input point")
    alt_pt = "One filled point in the input plane. The affine value is not marked."
    stages = blocks(["input", "affine", "ReLU", "affine"], "a two-stage feedforward map")
    alt_stages = "Four boxes in a row: input, affine, ReLU, and affine. No output value is written."

    b.mc(
        1,
        r"What is a feedforward network with one hidden layer?",
        [
            "A single matrix product, with no bias and no nonlinearity.",
            "An affine map, then a coordinatewise nonlinearity, then another affine map.",
            "A loop that feeds the output back in as the next input on every step.",
            "A stored table of training inputs, with the output copied from the nearest row.",
        ],
        1,
        r"Each layer is an affine map, a matrix product plus a bias, and a hidden layer applies a scalar nonlinearity to each coordinate of that result. The next affine map reads that vector. A loop would be recurrent. A nearest-row table is a neighbor rule. One matrix product with no bias is only a piece of the depth-one case.",
    )
    b.num(
        1,
        r"The product of a matrix and a column vector has \(i\)-th entry equal to the sum over \(j\) of entry \(i,j\) times the \(j\)-th input. One unit uses weights \((2,1)\) and bias \(-2\). The input is \((3,1)\), and the figure marks that point as \(p\). There is no nonlinearity. What is the unit's output?",
        dot,
        "(unitless)",
        r"The output is \(2\cdot 3 + 1\cdot 1 + (-2) = 5\). Dropping the bias leaves \(7\). Multiplying the two weights by each other, instead of by the matching inputs, does not form the matrix-vector product.",
        pt,
        alt_pt,
    )
    b.mc(
        1,
        r"The input of layer \(\ell+1\) is which vector?",
        [
            "The raw training label, copied forward unchanged.",
            r"The bias of layer \(\ell\), with the hidden vector discarded.",
            r"The output of layer \(\ell\).",
            "The sum of every earlier input, including the network input, with no weights.",
        ],
        2,
        r"A feedforward stack passes the output of one layer in as the input of the next. The label is a training target, not that hidden vector. The bias is added inside the affine map. It is not a substitute for the hidden vector. An unweighted sum of every earlier input is a different architecture.",
    )
    b.order(
        2,
        r"Put these steps in the order that evaluates a two-layer feedforward map. The hidden nonlinearity is a rectified linear unit, applied to each coordinate. The second map is affine and has no further nonlinearity.",
        [
            "Multiply the input by the first weight matrix and add the first bias, producing the hidden pre-activation.",
            "Apply the rectified linear unit to each coordinate of that pre-activation, producing the hidden vector.",
            "Multiply that hidden vector by the next weight matrix and add the next bias.",
            "Read the network output from the second affine value just formed.",
        ],
        r"The hidden nonlinearity needs the first pre-activation, so the first affine map comes first. The second matrix multiplies the hidden vector, so it cannot run before the rectified linear unit. The output is that second affine value, so it is read last. Skipping the hidden vector and multiplying the second matrix by the raw input evaluates a different map.",
    )
    b.num(
        2,
        r"The input is \((2,0)\). The first affine map has two units. The first unit has weights \((1,3)\) and bias \(-1\). The second unit has weights \((4,-1)\) and bias \(1\). A rectified linear unit is applied to each unit. The output unit has weights \((2,-1)\) on that hidden vector and bias \(4\). The figure shows the stages and does not mark the value. What is the network output?",
        out,
        "(unitless)",
        r"The hidden pre-activations are \(1\cdot 2 + 3\cdot 0 + (-1) = 1\) and \(4\cdot 2 + (-1)\cdot 0 + 1 = 9\). Both are positive, so the hidden vector is \((1,9)\). The output is \(2\cdot 1 + (-1)\cdot 9 + 4 = -3\). Dropping the rectified linear unit does not change this particular input, because both hidden pre-activations are already positive. Using \(9\) with the wrong sign in the output weight gives \(15\).",
        stages,
        alt_stages,
    )
    b.num(
        2,
        r"A network has \(2\) inputs, \(3\) hidden units, and \(1\) output unit. Count entries in the two weight matrices only. Do not count biases. How many weight entries are there?",
        count,
        "(unitless)",
        r"The first matrix is \(3\) by \(2\), so it has \(6\) entries. The second matrix is \(1\) by \(3\), so it has \(3\) entries. The total is \(9\). Adding the \(3\) hidden biases and the \(1\) output bias gives \(13\), which counts parameters the question excludes. The product \(2\cdot 3\cdot 1 = 6\) equals only the first matrix and drops the three entries of the second.",
    )
    b.sym(
        3,
        r"One unit forms an affine value from two inputs. The weights are named w1 and w2, the inputs are named x1 and x2, and the bias is named b. The matrix-vector product contributes w1 times x1 plus w2 times x2. Write the unit's affine value in w1, x1, w2, x2, and b.",
        "w1*x1+w2*x2+b",
        {"w1": (-2, 2), "x1": (-2, 2), "w2": (-2, 2), "x2": (-2, 2), "b": (-2, 2)},
        r"The affine value is \(w_1 x_1 + w_2 x_2 + b\)."
        "\n• w1*x1 + w2*x2 drops the bias."
        "\n• w1*w2 + x1*x2 + b multiplies the weights together instead of weighting the inputs."
        "\n• w1*x2 + w2*x1 + b pairs each weight with the other input.",
        alternates=["b+w1*x1+w2*x2", "w1*x1+b+w2*x2"],
    )
    b.mc(
        3,
        r"Two affine maps are composed, and there is no nonlinearity between them. What is the composition?",
        [
            "A quadratic map, because two matrices were used.",
            "A coordinatewise rectified linear unit, because depth creates a kink by itself.",
            "An undefined map, because a bias cannot pass through a second matrix.",
            "One affine map: the weight matrices multiply, and the biases combine linearly.",
        ],
        3,
        r"If \(z = W_2(W_1 x + b_1) + b_2\), then \(z = (W_2 W_1)x + (W_2 b_1 + b_2)\). That is one matrix and one bias. Depth without a nonlinearity does not create a kink and does not make the map quadratic. The bias \(b_1\) is multiplied by \(W_2\). It is not discarded, and it does not make the product undefined.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The network is one hidden layer with a coordinatewise rectified linear unit, then an affine output.",
        [
            r"The first map multiplies the input by a weight matrix and adds a bias.",
            r"A rectified linear unit is applied separately to each coordinate of that result.",
            r"The output map multiplies the rectified vector by the next weight matrix and adds the next bias.",
            r"Deleting the rectified linear unit leaves a map that cannot be written as one affine map, because a product of two matrices is not a matrix.",
        ],
        3,
        r"The first three steps are the feedforward evaluation. Deleting the nonlinearity leaves \(W_2(W_1 x + b_1) + b_2\), which is the single affine map \((W_2 W_1)x + (W_2 b_1 + b_2)\). A product of two matrices is a matrix. The false step is the claim that this composition is not affine.",
        reasons=[
            "Two affine maps with nothing nonlinear between them compose into one affine map.",
            "The rectified linear unit is applied after the output matrix, not between the maps.",
            "The first map is not allowed to add a bias.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about a feedforward network are true? Select every true statement.",
        [
            "After the first layer, each layer reads the previous layer's output.",
            "A single affine map is the depth-one case.",
            "With no nonlinearity, a stack of affine maps is still one affine map.",
            "Every function this depth can represent is also represented by one affine map, nonlinearity included.",
        ],
        [0, 1, 2],
        r"The stack passes each output forward, the depth-one case is one affine map, and affine maps compose into an affine map. A coordinatewise nonlinearity bends, so the full network is not limited to one affine map. The last claim fails.",
        preview=prev,
    )
    b.num(
        4,
        r"The input is \((3,1)\). One hidden unit has weights \((2,-2)\) and bias \(1\), followed by a rectified linear unit. The output weight on that hidden unit is \(3\) and the output bias is \(-4\). The figure shows the stages and does not mark the value. What is the network output?",
        y4,
        "(unitless)",
        r"The hidden pre-activation is \(2\cdot 3 + (-2)\cdot 1 + 1 = 5\). The rectified value is \(5\). The output is \(3\cdot 5 + (-4) = 11\). Stopping at the hidden value returns \(5\). Forgetting the rectification is harmless on this input because \(5\) is positive, but forgetting the output bias returns \(15\).",
        stages,
        alt_stages,
        preview=prev,
    )
    b.mc(
        4,
        r"A regression head and a training loss are attached to this network's output. Which description matches the feedforward map itself, before that head is specialized?",
        [
            "The map is the composition of affine maps and coordinatewise nonlinearities. The output vector is whatever the last affine map emits.",
            "The map always ends in a probability vector, even when the last affine map is left unrestricted.",
            "The map's only legal output is a single squared error.",
            "The map stores the training rows and returns a neighbor label, so the weight matrices are unused at prediction time.",
        ],
        0,
        r"The feedforward map produces the last layer's vector. Matching that vector to squared error, or to a softmax and a class loss, is a later choice about the output and the loss. The map does not by itself turn every vector into probabilities, and it is not a neighbor lookup.",
        preview=prev,
    )
    b.save()
    return b


def bank_output():
    b = Bank("output-layer-and-loss")
    prev = PREV["output-layer-and-loss"]
    sq = (4 - 1) ** 2
    assert show(sq) == "9"
    prob = 4 / (4 + 1 + 1)
    assert show(prob) == "0.666667"
    nll = -math.log(prob)
    assert show(nll) == "0.405465"
    loss = -math.log(3 / (5 + 3))
    assert show(loss) == "0.980829"
    assert show(3 / 8) == "0.375"
    pair = bars([("4", 4), ("1", 1)], "a prediction and a target", "item", "value")
    alt_pair = "Two bars labeled 4 and 1, for the prediction and the target. The squared gap is not written."

    b.mc(
        1,
        r"A network's last affine map emits an unrestricted real number, and the target is a real number. Which training loss matches that output?",
        [
            "The negative log of a softmax probability, as if the real target were a class index.",
            "The Euclidean length of the weight vector, with the target unused.",
            "Squared error: the square of (the prediction minus the target).",
            "The absolute value of the prediction alone, with the target unused.",
        ],
        2,
        r"An unrestricted real prediction is scored by the square of (the prediction minus the target). A softmax negative log is the match for a class label, not for an unrestricted real target. The length of the weights is a penalty on the weights. The absolute value of the prediction ignores the target.",
        version=2,
    )
    b.num(
        1,
        r"Squared error is the square of (the prediction minus the target). The prediction is \(4\) and the target is \(1\). The figure shows those two values and does not mark the square. What is the squared error?",
        sq,
        "(unitless)",
        r"The gap is \(4-1 = 3\), and the square is \(9\). Reporting the gap \(3\) skips the square. Squaring the prediction alone gives \(16\), which ignores the target. Half of \(9\) is a different convention that this question does not use.",
        pair,
        alt_pair,
        version=2,
    )
    b.mc(
        1,
        r"A softmax turns a vector of real scores into what?",
        [
            "An unrestricted real vector that need not be nonnegative.",
            "The class index of the largest score, with no probabilities.",
            "A single squared error against a real target.",
            r"A vector of nonnegative numbers that sum to \(1\).",
        ],
        3,
        r"Each score \(s_k\) contributes \(\exp(s_k)\), and dividing by the sum of those exponentials makes the entries nonnegative and summing to \(1\). The exponential is always positive, so no entry is negative. The map does not by itself pick a class index, and it is not squared error.",
    )
    b.order(
        2,
        r"Put these steps in the order that computes the negative log probability of the observed class. The scores are real numbers. \(\exp\) is the exponential and \(\log\) is the natural logarithm, so \(\log(\exp(s)) = s\).",
        [
            "Exponentiate every score.",
            "Add those exponentials to form the normalizer.",
            "Divide the exponential of the observed class by that normalizer.",
            "Negate the natural log of the quotient just formed.",
        ],
        r"The normalizer is the sum of the exponentials, so the exponentials come first and the sum second. The class probability divides by that sum, so it cannot be formed earlier. The loss is the negative log of the probability just formed, so it is last. Logging a raw score skips the normalizer.",
    )
    b.num(
        2,
        r"Three scores are \(\log 4\), \(0\), and \(0\), where \(\log\) is the natural logarithm and \(\exp\) is its inverse, so \(\exp(\log 4) = 4\) and \(\exp(0) = 1\). The softmax probability of a class is its exponential divided by the sum of the exponentials. What is the probability of the first class?",
        prob,
        "(unitless)",
        r"The exponentials are \(4\), \(1\), and \(1\). Their sum is \(6\). The first probability is \(4/6 = 0.666667\). Reporting \(4\) skips the division. Dividing by \(3\), the number of classes, instead of by the sum of the exponentials, gives \(4/3\), which is larger than \(1\).",
    )
    b.num(
        2,
        r"Use the same three scores, \(\log 4\), \(0\), and \(0\). The observed class is the first class. The loss is the negative natural log of that class's softmax probability. \(\log\) is the natural logarithm. What is the loss?",
        nll,
        "(unitless)",
        r"The first probability is \(4/6 = 2/3\). The loss is \(-\log(2/3) = \log(3/2)\), which equals \(0.405465\). Reporting the probability \(0.666667\) skips the negative log. The negative log of \(4\), ignoring the normalizer, is a different number.",
    )
    b.sym(
        3,
        r"The prediction is \(p\) and the real target is \(y\). Squared error is the square of their difference. Write that squared error in \(p\) and \(y\).",
        "(p-y)^2",
        {"p": (-3, 5), "y": (-3, 5)},
        r"The squared error is \((p-y)^2\), which equals \((y-p)^2\)."
        "\n• \\(p-y\\) is the gap, not its square."
        "\n• \\(p^2-y^2\\) expands a different product."
        "\n• \\(p^2+y^2\\) drops the cross term and does not equal the square of the gap.",
        alternates=["(y-p)^2", "(p-y)*(p-y)", "(y-p)*(y-p)"],
    )
    b.mc(
        3,
        r"The same constant is subtracted from every score before the softmax. What happens to the class probabilities?",
        [
            "They stay the same, because every exponential is multiplied by the same positive factor, which cancels in the ratio.",
            "They are each multiplied by that constant.",
            "They reverse their order.",
            r"They sum to the constant instead of summing to \(1\).",
        ],
        0,
        r"Subtracting \(c\) multiplies every exponential by \(\exp(-c)\). That factor appears in the numerator and in the sum, so it cancels. The probabilities are unchanged and still sum to \(1\). They are not scaled by \(c\), and their order is unchanged.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The output is a softmax over class scores, and one class was observed.",
        [
            r"Each score is exponentiated.",
            r"Each exponential is divided by the sum of the exponentials.",
            r"The loss is the negative natural log of the probability of the observed class.",
            r"That loss equals the square of the gap between the observed-class probability and \(1\).",
        ],
        3,
        r"The first three steps are the softmax and the negative log probability of the observed class. Squared error between that probability and \(1\) is a different loss. It is not the negative log. The false step is the identification of the two losses.",
        reasons=[
            "The class loss is the negative log of the softmax probability, not squared error on that probability.",
            "The exponentials are added and then left unnormalized.",
            "The loss always uses the largest probability, even when that class was not observed.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about matching an output to a loss are true? Select every true statement.",
        [
            "An unrestricted real target is trained with squared error.",
            "A class label is trained with the negative log of its softmax probability.",
            "A softmax output is a vector of nonnegative numbers that sum to 1.",
            "Squared error on a probability is the same objective as the negative log of that probability.",
        ],
        [0, 1, 2],
        r"Squared error matches a real target, and the negative log of the softmax probability matches a class. The softmax entries are nonnegative and sum to \(1\). The square of a probability gap is not the negative log of that probability, so the last claim fails.",
        preview=prev,
    )
    b.num(
        4,
        r"Two class scores are \(\log 5\) and \(\log 3\). \(\exp(\log 5) = 5\) and \(\exp(\log 3) = 3\). The observed class is the second class. The loss is the negative natural log of that class's softmax probability. What is the loss?",
        loss,
        "(unitless)",
        r"The exponentials are \(5\) and \(3\), and the sum is \(8\). The second probability is \(3/8 = 0.375\). The loss is \(-\log(3/8) = \log(8/3)\), which equals \(0.980829\). Reporting \(0.375\) stops at the probability. The negative log of the first probability, \(5/8\), is the loss for the other class.",
        preview=prev,
    )
    b.mc(
        4,
        r"A later model predicts the next discrete token by a softmax over token scores and scores the observed token by the negative log of its probability. Which output already uses that same pair?",
        [
            "An unrestricted real output trained by the length of the weight vector.",
            "A multiclass output: a softmax of the scores, trained by the negative log probability of the observed class.",
            "A rectified linear unit trained by ignoring the target.",
            "A nearest-row lookup that returns a stored label with no scores.",
        ],
        1,
        r"A class label and a next token are both one observed index in a discrete set. Both are matched by a softmax and the negative log of the observed entry's probability. Squared error matches a real target. A rectified unit and a neighbor lookup are different maps.",
        preview=prev,
    )
    b.save()
    return b


def bank_layer():
    b = Bank("layer-gradient")
    prev = PREV["layer-gradient"]
    dlt = (2, -3)
    xx = (4, 1)
    total = sum(d * x for d in dlt for x in xx)
    assert total == (2 + -3) * (4 + 1)
    assert show(total) == "-5"
    entry = 5 * 2
    assert show(entry) == "10"
    bias = (2 + 8) / 2
    assert show(bias) == "5"
    column = (1 + 2 + 3) * 4
    assert show(column) == "24"
    grid = outer_grid(["2", "-3"], ["4", "1"], "pre-activation gradient and layer input")
    alt_grid = "A 2 by 2 grid. The row labels are the pre-activation gradient and the column labels are the layer input. The products are not written."

    b.mc(
        1,
        r"For a layer with pre-activation \(z = Wx + b\) and a coordinatewise nonlinearity after \(z\), the gradient of the loss with respect to \(W\) is which matrix?",
        [
            "The inner product of the upstream gradient with the layer input, a single number.",
            r"The elementwise product of \(W\) with itself.",
            "The Jacobian of the nonlinearity alone, with the layer input ignored.",
            "The outer product of the pre-activation gradient and the layer input.",
        ],
        3,
        r"Let \(\delta\) be the gradient of the loss with respect to \(z\). Then the gradient with respect to \(W\) is the outer product \(\delta\) times the row vector \(x\). Entry \(i,j\) is \(\delta_i x_j\). An inner product would be one number, not a matrix the shape of \(W\). The nonlinearity's local derivative is already inside \(\delta\). It is not a replacement for \(x\).",
    )
    b.num(
        1,
        r"The pre-activation gradient is \((2,-3)\) and the layer input is \((4,1)\). The weight gradient is their outer product: the sum of its entries equals the sum of the gradient entries times the sum of the input entries. The figure labels those two vectors and does not fill the products. What is the sum of the entries of the weight gradient?",
        total,
        "(unitless)",
        r"The entry sum is \((2 + (-3))(4 + 1) = (-1)\cdot 5 = -5\). The four entries are \(8\), \(2\), \(-12\), and \(-3\), which add to the same \(-5\). Reporting only the first entry \(8\) drops the rest. Adding the two vectors coordinatewise is not the outer product.",
        grid,
        alt_grid,
    )
    b.mc(
        1,
        r"The upstream gradient is the derivative of the loss with respect to the nonlinearity's output. How does the local derivative of the nonlinearity enter the pre-activation gradient?",
        [
            "It multiplies the upstream gradient, one coordinate at a time.",
            "It is added to the layer input before the outer product.",
            "It replaces the weight matrix.",
            "It is ignored, because reverse mode differentiates only the matrix product.",
        ],
        0,
        r"If \(y = \varphi(z)\) coordinatewise and \(g\) is the upstream gradient in \(y\), then \(\delta_i = g_i \varphi'(z_i)\). The local derivative scales the upstream coordinate. It is not added to the input, and it does not replace \(W\). Reverse mode on this layer includes that factor. Dropping it would differentiate the matrix product as if \(\varphi\) were the identity.",
    )
    b.order(
        2,
        r"Put these steps in the order that produces the gradient of the loss with respect to one layer's weight matrix. The nonlinearity is coordinatewise.",
        [
            "Multiply the upstream output-gradient by the local derivative of the nonlinearity, one coordinate at a time, producing the pre-activation gradient.",
            "Form the outer product of that pre-activation gradient with the layer input.",
            "Identify that outer product as the matrix of partial derivatives of the loss with respect to the weights.",
            r"Read the partial derivative for the weight in row \(i\) and column \(j\) as the matching entry of the matrix just identified.",
        ],
        r"The outer product uses the pre-activation gradient, so the local scaling comes first. The matrix of weight derivatives is that outer product, so the identification comes after the product is formed. A single entry is read from the identified matrix, so it is last. Reading \(\delta_i x_j\) before \(\delta\) exists skips the local derivative.",
    )
    b.num(
        2,
        r"The upstream gradient is \((5,4)\). The pre-activations are \(1\) and \(-2\). The nonlinearity is a rectified linear unit, so the local derivatives are \(1\) and \(0\). The layer input is \((3,2)\). The weight-gradient entry in row \(1\), column \(2\) is the first pre-activation gradient times the second input. What is that entry?",
        entry,
        "(unitless)",
        r"The pre-activation gradient is \((5\cdot 1,\ 4\cdot 0) = (5,0)\). Row \(1\), column \(2\) is \(5\cdot 2 = 10\). Using the second upstream value \(4\) instead of the blocked second coordinate gives \(8\) if it is paired with the second input, which is a different entry and is actually \(0\). Adding \(5+2\) instead of multiplying gives \(7\).",
    )
    b.num(
        2,
        r"A bias is a weight on a constant input of \(1\), so the derivative of the loss with respect to a unit's bias equals that unit's pre-activation gradient. Two examples have first-unit pre-activation gradients \(2\) and \(8\). The training loss is the average of the example losses, so the bias derivative is the average of those two gradients. What is the derivative with respect to the first bias?",
        bias,
        "(unitless)",
        r"The average is \((2+8)/2 = 5\). The sum \(10\) is the derivative of the total of the two losses, not of the average. The first example alone returns \(2\). Multiplying \(2\cdot 8\) is not an average.",
    )
    b.sym(
        3,
        r"The pre-activation gradient's relevant coordinate is \(d\), and the relevant layer input is \(x\). The matching weight-gradient entry is the product of those two numbers. Write that entry in \(d\) and \(x\).",
        "d*x",
        {"d": (-3, 3), "x": (0.5, 4)},
        r"The entry is \(d x\)."
        "\n• \\(d+x\\) adds the factors."
        "\n• \\(d/x\\) divides them."
        "\n• \\(d\\) alone drops the layer input.",
        alternates=["x*d", "d*x*1"],
    )
    b.mc(
        3,
        r"The summary of this layer's weight gradient says the outer product is reverse mode on that layer. Which reading is right?",
        [
            "Reverse mode is a different algorithm, so the outer product must not be used inside it.",
            "The outer product is the reverse-mode step for this layer: an upstream gradient, times the local derivative, outer-producted with the layer input.",
            "Reverse mode replaces the outer product by the transpose of the weight matrix alone.",
            "The outer product is needed only when the nonlinearity is the identity, so a rectified linear unit has no weight gradient.",
        ],
        1,
        r"Reverse mode pushes a gradient from the loss back through each local map. For this layer the local maps are the coordinatewise derivative and the matrix product, and the weight piece of that push is the outer product. It is not a second algorithm. The transpose of \(W\) pushes a gradient onto the layer input. It is not the gradient with respect to \(W\). A rectified unit still has a weight gradient. The local derivative is \(0\) or \(1\), and the outer product still uses it.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The pre-activation is \(3\), the upstream derivative is \(4\), and the layer input's second coordinate is \(5\). The nonlinearity is a rectified linear unit.",
        [
            r"The local derivative of the rectified linear unit at pre-activation \(3\) is \(1\).",
            r"The pre-activation gradient is \(4\cdot 1 = 4\).",
            r"The layer input's second coordinate is \(5\).",
            r"The weight-gradient entry in row \(1\), column \(2\) equals \(4+5\).",
        ],
        3,
        r"The local derivative on a positive pre-activation is \(1\), so the pre-activation gradient is \(4\), and the stated input coordinate \(5\) is the value given in the question. The weight-gradient entry is the product \(4\cdot 5 = 20\), not the sum \(4+5\). The false step is the sum.",
        reasons=[
            "The entry is the product 4 times 5, which equals 20, not the sum.",
            "The local derivative at a positive pre-activation is 0, so the second step already failed.",
            "The input coordinate is added to the upstream derivative before the local derivative is applied.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about this layer's weight gradient are true? Select every true statement.",
        [
            "It is the outer product of the pre-activation gradient and the layer input.",
            "The pre-activation gradient is the upstream gradient times the local derivative, coordinate by coordinate.",
            "Forming that outer product is a second algorithm, different from reverse mode.",
            "Replacing the outer product by the inner product still yields the weight matrix.",
        ],
        [0, 1],
        r"The weight gradient is the outer product, and the pre-activation gradient scales the upstream gradient by the local derivative. That outer product is reverse mode on this layer, not a second algorithm. An inner product is a scalar, not the weight matrix.",
        preview=prev,
    )
    b.num(
        4,
        r"The pre-activation gradient is \((1,2,3)\) and the layer input is the single number \(4\). The weight gradient is a column with three entries, each the matching gradient coordinate times \(4\). What is the sum of those three entries?",
        column,
        "(unitless)",
        r"The entries are \(4\), \(8\), and \(12\). Their sum is \(24\), which is also \((1+2+3)\cdot 4\). The middle entry alone is \(8\). Forgetting to multiply by the input returns \(6\), the sum of the gradient coordinates.",
        preview=prev,
    )
    b.mc(
        4,
        r"A later update subtracts a positive step length times a weight gradient, sometimes using one training row in place of the average. Which object from this layer is that update consuming?",
        [
            "The forward output of the nonlinearity, used as if it were already a gradient.",
            "The bias vector only, with the weight matrix held fixed forever.",
            "The outer-product weight gradient of the layer.",
            r"The matrix \(W\) itself, subtracted from the input.",
        ],
        2,
        r"A descent step subtracts a positive multiple of the gradient of the loss with respect to the weights. For this layer that gradient is the outer product. The forward output is not that gradient. Holding the weights fixed means no step is taken. Subtracting \(W\) from the input is not a gradient step.",
        preview=prev,
    )
    b.save()
    return b


def bank_weight():
    b = Bank("weight-initialization")
    prev = PREV["weight-initialization"]
    v_lin = 1 / 8
    assert show(v_lin) == "0.125"
    var_z = 4 * 0.25 * 2
    assert show(var_z) == "2"
    v_relu = 2 / 10
    assert show(v_relu) == "0.2"
    blown = 5 * 1 * 1
    assert show(blown) == "5"
    arrows = fan_sketch()
    alt_arrows = "Four arrows enter one unit. No weight variance is written."

    b.mc(
        1,
        r"The weights into one linear unit are drawn independently with mean zero. Each input has mean zero and the same variance, and the weights are independent of the inputs. The fan-in is the number of those weights. What is the variance of the pre-activation, ignoring the bias?",
        [
            "The fan-in divided by the weight variance.",
            "The fan-in, times the variance of one weight, times the variance of one input.",
            "The sum of the weights, with no variances.",
            "The variance of the training loss.",
        ],
        1,
        r"A mean-zero weight times an independent input has variance equal to the weight variance times the input's expected square. When the input also has mean zero, that expected square is the input variance. Independent terms add their variances, so the pre-activation variance is the fan-in times one weight's variance times one input's variance. The other claims swap the formula, drop the variances, or name the loss.",
    )
    b.num(
        1,
        r"A linear unit has fan-in \(8\). Each input has mean zero and variance \(1\), and the weights are independent with mean zero. The figure shows four arrows into a unit and is only a picture of fan-in, not the number \(8\). What weight variance keeps the pre-activation variance at \(1\)?",
        v_lin,
        "(unitless)",
        r"The pre-activation variance is \(8\) times the weight variance times \(1\). Setting that equal to \(1\) gives weight variance \(1/8 = 0.125\). Using \(8\) itself makes the pre-activation variance \(64\). The rectified-linear choice \(2/8 = 0.25\) is the rule for a different target.",
        arrows,
        alt_arrows,
    )
    b.mc(
        1,
        r"Near zero, a tanh unit has derivative \(1\) and is nearly the identity. Which weight variance does that unit use when each input has mean zero and variance \(1\)?",
        [
            r"Variance \(0\), because a bounded unit must start at the zero function.",
            "Variance equal to the fan-in, so the pre-activation variance equals the square of the fan-in.",
            r"Variance \(2\) over the fan-in, the rectified-linear second-moment rule.",
            r"Variance \(1\) over the fan-in, the same rule as a linear unit.",
        ],
        3,
        r"Where tanh is nearly the identity, the linear calculation applies, so variance \(1\) over the fan-in keeps the pre-activation variance at \(1\). The factor \(2\) belongs to the rectified linear unit's second-moment target. Variance \(0\) freezes the unit. Variance equal to the fan-in inflates the pre-activation.",
    )
    b.order(
        2,
        r"Put these steps in the order that draws the initial weights of one linear unit. Each input has mean zero and variance \(1\). The weights are independent and have mean zero.",
        [
            "Count the fan-in, the number of incoming weights.",
            r"Set each weight's variance to \(1\) divided by that fan-in.",
            "Draw the weights independently from a mean-zero distribution with the variance just set.",
        ],
        r"The variance \(1\) over the fan-in needs the fan-in, so the count comes first. The draw uses that variance, so it comes after the variance is set. Drawing first and rescaling afterward is a different procedure from the one asked. Swapping the count with the draw would sample a variance that has not been computed.",
    )
    b.num(
        2,
        r"Four independent mean-zero weights each have variance \(0.25\). Each of the four inputs has mean zero and variance \(2\), and is independent of the weights. The unit is linear and the bias is \(0\). What is the pre-activation variance?",
        var_z,
        "(unitless)",
        r"Each input has mean zero, so its expected square equals its variance \(2\). Each product then has variance \(0.25\cdot 2 = 0.5\), because the weight has mean zero and is independent of the input. Four independent products add to \(4\cdot 0.5 = 2\). Forgetting the input variance \(2\) leaves \(1\). Multiplying by the fan-in twice gives \(8\).",
    )
    b.num(
        2,
        r"A rectified linear unit follows a symmetric mean-zero pre-activation. The expected square of the rectified output is half the expected square of the pre-activation. Each input has mean zero and variance \(1\), the fan-in is \(10\), and the weights are independent with mean zero. What weight variance makes the rectified output's expected square equal \(1\)?",
        v_relu,
        "(unitless)",
        r"Half of the pre-activation variance should equal \(1\), so the pre-activation variance should equal \(2\). With input variance \(1\), that variance is \(10\) times the weight variance. The weight variance is \(2/10 = 0.2\). The linear choice \(1/10 = 0.1\) leaves the rectified second moment at \(1/2\), not at \(1\).",
    )
    b.sym(
        3,
        r"Let \(n\) be the fan-in, \(v\) the variance of one mean-zero weight, and \(u\) the variance of one mean-zero input. The weights are independent of each other and of the inputs, and the unit is linear with bias \(0\). The pre-activation variance is the product of those three numbers. Write that variance in \(n\), \(v\), and \(u\).",
        "n*v*u",
        {"n": (1, 12), "v": (0.05, 2), "u": (0.2, 3)},
        r"The variance is \(n v u\)."
        "\n• \\(v/n\\) divides in the wrong place and drops \\(u\\)."
        "\n• \\(n+v+u\\) adds the factors."
        "\n• \\(n v\\) drops the input variance.",
        alternates=["v*n*u", "u*n*v", "n*(v*u)"],
    )
    b.mc(
        3,
        r"Every weight is drawn with variance \(1\), ignoring the fan-in. Inputs have mean zero and variance \(1\), weights are independent with mean zero, and the unit is linear. What happens to a pre-activation as the fan-in grows?",
        [
            "Its variance grows in proportion to the fan-in.",
            r"Its variance stays \(1\), because each weight already has variance \(1\).",
            "Its variance shrinks in proportion to the fan-in, because more weights always cancel.",
            "Its mean becomes the fan-in, because mean-zero weights stop being mean zero.",
        ],
        0,
        r"The pre-activation variance equals the fan-in times \(1\) times \(1\). It grows with the fan-in. It does not stay at \(1\), and independent mean-zero terms do not cancel in the variance. They add. The mean of the pre-activation stays \(0\).",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. Four incoming weights are independent and have mean zero. Each input has mean zero and variance \(1\). The unit is linear.",
        [
            r"The fan-in is \(4\).",
            r"The pre-activation variance equals \(4\) times the variance of one weight.",
            r"A weight variance of \(1/4\) is the linear choice that targets pre-activation variance \(1\).",
            r"With that weight variance, the pre-activation variance equals \(4\).",
        ],
        3,
        r"The fan-in is \(4\), and the linear formula multiplies the weight variance by \(4\). Weight variance \(1/4\) therefore gives pre-activation variance \(4\cdot(1/4) = 1\), not \(4\). The false step is the claim that the pre-activation variance equals \(4\).",
        reasons=[
            "Fan-in times 1/4 times input variance 1 equals 1, not 4.",
            "The weights must have mean 1, so the second step's factor of 4 is illegal.",
            "Input variance 1 means the pre-activation variance equals the fan-in with no factor from the weights.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about these initial weights are true? Weights are independent and have mean zero, and each input has mean zero. Select every true statement.",
        [
            "For a linear unit, the pre-activation variance is the fan-in times the weight variance times the input variance.",
            r"When each input has variance \(1\), weight variance \(1\) over the fan-in keeps a linear pre-activation variance at \(1\).",
            "A weight variance that ignores the fan-in lets pre-activation variances grow or shrink as depth and fan-in change.",
            r"For a rectified linear unit, weight variance \(2\) over the fan-in is what keeps the pre-activation variance at \(1\).",
        ],
        [0, 1, 2],
        r"The linear product formula and the \(1\) over fan-in rule are the mean-zero calculation. Ignoring the fan-in leaves a variance that scales with depth. The factor \(2\) does not keep the pre-activation variance at \(1\). It targets the rectified output's second moment, and the pre-activation variance is then \(2\).",
        preview=prev,
    )
    b.num(
        4,
        r"A linear unit has fan-in \(5\). Each weight is drawn with variance \(1\), and each input has mean zero and variance \(1\). The weights are independent with mean zero, and the bias is \(0\). What is the pre-activation variance?",
        blown,
        "(unitless)",
        r"The variance is \(5\cdot 1\cdot 1 = 5\). The scaled choice \(1/5\) would have kept it at \(1\). Reporting the weight variance \(1\) ignores the fan-in. A rectified second-moment target is a different question. This unit is linear.",
        preview=prev,
    )
    b.mc(
        4,
        r"Minibatch normalization later rescales each unit using batch statistics, then applies a learned scale and shift. What does the fan-in rule do that this later rescaling does not?",
        [
            "It chooses the variance of the initial weights, before any batch statistic is computed.",
            "It subtracts a batch mean on every forward pass.",
            "It replaces the coordinatewise nonlinearity.",
            "It sets the learning-rate schedule.",
        ],
        0,
        r"The fan-in rule is a choice of the distribution the weights are drawn from at the start. Batch normalization uses the values on a minibatch during training. It does not choose that initial distribution. It also does not remove the nonlinearity or set the step length.",
        preview=prev,
    )
    b.save()
    return b


def bank_batch():
    b = Bank("batch-normalization")
    prev = PREV["batch-normalization"]
    mean = (1 + 5) / 2
    var = ((1 - mean) ** 2 + (5 - mean) ** 2) / 2
    std = math.sqrt(var)
    norm = (1 - mean) / std
    assert mean == 3 and std == 2 and show(norm) == "-1"
    scaled = 4 * norm + 2
    assert show(scaled) == "-2"
    vals = (2, 2, 8)
    mu = sum(vals) / 3
    second = sum((v - mu) ** 2 for v in vals) / 3
    third = (8 - mu) / math.sqrt(second)
    assert show(third) == "1.41421"
    pred = (15 - 6) / 3
    assert show(pred) == "3"
    line = number_line([(1, "1"), (5, "5")], "two batch values")
    alt_line = "Two marks on a number line, labeled 1 and 5. The normalized value is not written."

    b.mc(
        1,
        r"During training, batch normalization changes one unit's values on a minibatch by which steps?",
        [
            "It multiplies every value by the fan-in and does not use the batch.",
            "It replaces each value by the batch maximum.",
            "It subtracts the batch mean and divides by the batch standard deviation, then applies a learned scale and shift.",
            r"It sets every value to \(0\) or \(1\) by a rectified linear unit.",
        ],
        2,
        r"The training transform subtracts the mean of this unit on the minibatch, divides by the batch standard deviation, and then applies a learned scale and shift. The fan-in rule is an initialization choice, not this transform. The batch maximum is a different reduction. A rectified linear unit is a nonlinearity, not a normalization.",
    )
    b.num(
        1,
        r"A unit takes the two values \(1\) and \(5\) on a minibatch. The batch mean is their average. The batch variance is the average of the squared deviations from that mean, dividing by \(2\), not by \(1\). The batch standard deviation is the square root of that variance. No stabilizer is added. The figure marks the two values and does not mark the normalized result. What is the normalized value of the first entry, before any learned scale and shift?",
        norm,
        "(unitless)",
        r"The mean is \(3\). The squared deviations are \(4\) and \(4\), so the average is \(4\) and the standard deviation is \(2\). The first normalized value is \((1-3)/2 = -1\). Dividing by the variance \(4\) instead of the standard deviation gives \(-0.5\). Using the second value gives \(+1\).",
        line,
        alt_line,
    )
    b.mc(
        1,
        r"After the mean is removed and the standard deviation divides the value, what else is applied?",
        [
            "A learned scale multiplies the normalized value, and a learned shift is added.",
            "The fan-in is added to the normalized value.",
            "The value is replaced by its rectified linear unit, and the scale is discarded.",
            "The value is multiplied by the batch size and the shift is the batch maximum.",
        ],
        0,
        r"The normalized value is multiplied by a learned scale and then a learned shift is added. Those two numbers are parameters. They are not the fan-in, not a rectified linear unit, and not the batch size.",
    )
    b.order(
        2,
        r"Put these steps in the order that normalizes one unit on a minibatch during training. The standard deviation uses the average squared deviation from the batch mean. A learned scale and shift come last.",
        [
            "Average the unit's values on the minibatch to get the batch mean.",
            "Average the squared deviations from that mean, then take the square root, to get the batch standard deviation.",
            "Subtract the mean from each value and divide by that standard deviation.",
            "Multiply each result by the learned scale and add the learned shift.",
        ],
        r"The squared deviations need the mean, so the mean comes first. The division uses the standard deviation just computed, so it cannot come before the square root. The learned scale and shift are applied to the normalized values, so they are last. Scaling before subtracting the mean is a different transform.",
    )
    b.num(
        2,
        r"Use the minibatch values \(1\) and \(5\) again. The normalized first value, before the learned scale and shift, is \(-1\). The learned scale is \(4\) and the learned shift is \(2\). What is the first output?",
        scaled,
        "(unitless)",
        r"The output is \(4\cdot(-1) + 2 = -2\). Forgetting the shift leaves \(-4\). Adding the scale to the normalized value, instead of multiplying, gives \(3\). The second raw value \(5\) is not the output.",
    )
    b.num(
        2,
        r"A unit takes the three values \(2\), \(2\), and \(8\). The batch mean is their average. The batch variance divides the sum of squared deviations by \(3\). No stabilizer is added. What is the normalized third value, before the learned scale and shift?",
        third,
        "(unitless)",
        r"The mean is \(4\). The squared deviations are \(4\), \(4\), and \(16\), and their average is \(8\). The standard deviation is \(\sqrt{8}\). The third normalized value is \((8-4)/\sqrt{8} = \sqrt{2}\), which equals \(1.41421\). Dividing by \(8\) instead of by \(\sqrt{8}\) gives \(0.5\). Dividing the sum of squares by \(2\) instead of by \(3\) uses a different variance.",
    )
    b.sym(
        3,
        r"A normalized value, before the learned scale and shift, is the raw value \(x\) minus the batch mean \(m\), divided by the batch standard deviation \(s\). Write that normalized value in \(x\), \(m\), and \(s\).",
        "(x-m)/s",
        {"x": (-2, 6), "m": (-2, 4), "s": (0.5, 3)},
        r"The normalized value is \((x-m)/s\)."
        "\n• \\((x-m)\\cdot s\\) multiplies by the standard deviation."
        "\n• \\(x/s - m\\) subtracts the mean after the division only from the raw value's scale, and it is not the same expression."
        "\n• \\(x-m\\) stops before the division.",
        alternates=["(x-m)*1/s", "x/s-m/s"],
    )
    b.mc(
        3,
        r"At prediction time, one new example arrives. Which mean and variance normalize a unit?",
        [
            "The mean and variance of that single new example.",
            "The fan-in and the initial weight variance.",
            "A fresh minibatch that must be collected before any prediction.",
            "Running estimates of the mean and variance stored from training.",
        ],
        3,
        r"Prediction uses the mean and variance accumulated during training. A single new example does not define a batch mean. Using the example as its own mean would subtract the value from itself. The fan-in rule is not this pair of statistics. Prediction does not wait for a new minibatch.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. Training saw the values \(1\) and \(5\). The variance divides by the batch size \(2\).",
        [
            r"The batch mean of \(1\) and \(5\) is \(3\).",
            r"The average squared deviation is \(4\), so the batch standard deviation is \(2\).",
            r"During training, the first value normalizes to \((1-3)/2 = -1\).",
            r"At prediction time a new value is normalized with its own mean, which is itself, so the normalized value is \(0\).",
        ],
        3,
        r"The training arithmetic is right: the mean is \(3\), the standard deviation is \(2\), and the first training value normalizes to \(-1\). Prediction does not use the new example as its own mean. It uses the mean and variance stored from training. The false step is the prediction rule.",
        reasons=[
            "Prediction uses the mean and variance stored from training, not the new example's own mean.",
            "The batch mean of 1 and 5 is 5, so the first step already failed.",
            "Training divides by the variance 4, not by the standard deviation 2.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about batch normalization are true? Select every true statement.",
        [
            "Training uses the minibatch mean and the minibatch standard deviation.",
            "A learned scale and shift are applied after that normalization.",
            "Prediction uses mean and variance estimates stored from training.",
            "The normalization chooses the initial weight variance.",
            "Prediction normalizes a new example by the mean of that example alone.",
        ],
        [0, 1, 2],
        r"Training uses the batch statistics, then a learned scale and shift. Prediction uses the stored training estimates. The initial weight variance is a separate choice, and a single new example is not its own batch.",
        preview=prev,
    )
    b.num(
        4,
        r"At prediction time the stored mean is \(6\) and the stored variance is \(9\), using the same average-squared-deviation definition, so the stored standard deviation is \(3\). No stabilizer is added. A new activation equals \(15\). What is the normalized value, before the learned scale and shift?",
        pred,
        "(unitless)",
        r"The normalized value is \((15-6)/3 = 3\). Using the new value as its own mean gives \(0\), which is the single-example mistake. Dividing by the variance \(9\) instead of the standard deviation gives \(1\). The stored mean \(6\) alone is not the normalized value.",
        preview=prev,
    )
    b.mc(
        4,
        r"Dropout later keeps or zeroes hidden units during training. How is that different from batch normalization?",
        [
            "Batch normalization deletes the learned scale, while dropout learns that scale.",
            "Batch normalization rescales a unit with batch statistics. It does not randomly replace units by zero.",
            "They are the same map, because a batch mean of zero is a dropped unit.",
            "Batch normalization is applied only at prediction time, and dropout is the training version of the same division.",
        ],
        1,
        r"Batch normalization subtracts a mean and divides by a standard deviation, then applies a learned scale and shift. Dropout randomly keeps or zeroes units. A zero mean is not a dropped unit. The normalization runs during training with batch statistics and at prediction time with stored statistics. It is not prediction-only.",
        preview=prev,
    )
    b.save()
    return b


def explainers():
    curve = relu_curve()
    net = blocks(["input", "affine", "ReLU", "affine"], "a feedforward stack")
    # Worked exponentials 7 and 11. The normalized probability is not labeled.
    softmax_bars = bars([("7", 7), ("11", 11)], "two exponentiated scores", "class", "exp")
    grid = outer_grid(["d1", "d2"], ["x1", "x2"], "a pre-activation gradient and a layer input")
    arrows = fan_sketch()
    worked_line = number_line([(11, "11"), (17, "17"), (23, "23")], "three worked batch values")

    save_explainer(
        "activation-functions",
        "Coordinatewise nonlinearities",
        [
            sec(
                "The idea",
                r"A coordinatewise nonlinearity applies one scalar function separately to each entry of a vector. Coordinate \(i\) does not see coordinate \(j\). The rectified linear unit returns \(0\) when its input is negative and returns the input when the input is positive. An affine map is a matrix product plus a bias. It cannot bend. Two affine maps with nothing between them are still one affine map, because matrices multiply and biases pass through linearly. The nonlinearity is what lets a stack represent a bend.",
            ),
            sec(
                "Key equations",
                r"Write \(\rho(z)\) for the rectified linear unit. Then \(\rho(z) = 0\) for \(z < 0\) and \(\rho(z) = z\) for \(z > 0\), which is the same number as \((z+|z|)/2\). Off the kink at \(0\), the derivative is \(0\) on the negative side and \(1\) on the positive side. At the kink, any subgradient between \(0\) and \(1\) is valid, and a common choice is \(0\). The derivative of a composition multiplies. If a loss depends on \(z\) only through \(y = \rho(z)\), the derivative of the loss in \(z\) is its derivative in \(y\), times \(\rho'(z)\). The sigmoid \(1/(1+\exp(-z))\) is a different coordinatewise map. Its derivative equals the output times one minus the output, and that product is at most \(1/4\). The figure draws the rectified unit and marks no chosen input.",
                curve,
                "A curve that is flat on the negative side and rises with slope one on the positive side. No input is marked.",
            ),
            sec(
                "Worked example",
                r"The pre-activation is \(7\), which is positive, so the rectified output is \(7\) and the local derivative is \(1\). An upstream derivative of \(8\) times that local derivative equals \(8\). If the pre-activation had been the negative of \(7\), the output would have been \(0\) and the local derivative would have been \(0\), so the same upstream derivative would have contributed nothing. At the kink the output is \(0\), and the subgradient may be any number from \(0\) to \(1\).",
            ),
            sec(
                "Pitfalls",
                r"The derivative on a negative input is \(0\), not \(-1\) and not the positive slope \(1\). The output on a negative input is \(0\), not the absolute value. At \(0\) there is not one required derivative. A sigmoid slope is a different function: it is small far from \(0\), while the rectified slope is exactly \(0\) or exactly \(1\) off the kink. A map that mixes coordinates before the scalar function is not coordinatewise.",
            ),
            sec(
                "Where this leads",
                r"The rectified vector is the input of the next affine map. A feedforward network alternates those maps: affine, coordinatewise nonlinearity, affine. The local derivative computed here is the factor a later layer multiplies into an upstream derivative when it forms a weight gradient. Without the nonlinearity, that whole stack would collapse to one affine map.",
            ),
        ],
    )
    save_explainer(
        "feedforward-network",
        "A feedforward network",
        [
            sec(
                "The idea",
                r"A feedforward network is a composition of maps. Each map is an affine function followed, except possibly at the output, by a scalar nonlinearity applied one coordinate at a time. The input of one layer is the output of the previous layer. There is no loop that feeds the output back in as the next input. A single affine map is the depth-one case. It cannot represent every function the composition can, once a nonlinearity sits between affine maps.",
            ),
            sec(
                "Key equations",
                r"The product of a matrix \(W\) and a column vector \(x\) is the vector whose \(i\)-th entry is the sum over \(j\) of \(W_{ij} x_j\). Adding a bias vector \(b\) gives the affine map \(Wx+b\). A coordinatewise nonlinearity \(\varphi\) then sends each coordinate of that vector through the same scalar function. One hidden layer is"
                "\n\n"
                r"\[h = \varphi(W_1 x + b_1), \qquad y = W_2 h + b_2.\]"
                "\n\n"
                r"If \(\varphi\) is removed, \(y = (W_2 W_1)x + (W_2 b_1 + b_2)\), which is one affine map. The figure shows the stages and marks no numeric value. The last vector \(y\) is the network output. Matching it to a loss is a later choice.",
                net,
                "Four boxes in a row: input, affine, ReLU, and affine. No numeric value is written.",
            ),
            sec(
                "Worked example",
                r"One input equals \(8\). A hidden unit uses weight \(0.5\) and bias \(2.5\). The pre-activation is \(6.5\), which is positive, so a rectified linear unit leaves \(6.5\). An output weight \(0.4\) and output bias \(0.7\) then give \(0.4\cdot 6.5 + 0.7 = 3.3\). Deleting the rectified linear unit does not change this particular input, because \(6.5\) is already positive. It would change an input that drove the hidden pre-activation negative. Two affine stages with the rectified unit removed would still be one affine map.",
            ),
            sec(
                "Pitfalls",
                r"Do not multiply a weight by another weight when the matrix-vector product asks for a weight times an input. Do not drop the bias. Do not feed the raw input to the second matrix when a hidden vector sits between them. Do not describe a stack of affine maps, with no nonlinearity, as if it could bend. Depth without a nonlinearity does not create a kink. A loop that reuses the output as the next input is a different model.",
            ),
            sec(
                "Where this leads",
                r"The last affine vector can be scored by squared error when the target is real, or by a softmax and a negative log probability when the target is a class. The gradient of the loss with respect to one layer's weights is an outer product of a backpropagated vector and that layer's input. Both of those calculations start from the composition defined here.",
            ),
        ],
    )
    save_explainer(
        "output-layer-and-loss",
        "Matching the output to the loss",
        [
            sec(
                "The idea",
                r"The last vector of a feedforward map is not yet a loss. The loss has to match the kind of target. A real target, a number that is not a class index, pairs with an unrestricted real prediction and with squared error. A class target pairs with a softmax of real scores and with the negative log probability of the observed class. Using squared error on a probability, or a softmax on an unrestricted real target, mixes two different output models.",
            ),
            sec(
                "Key equations",
                r"The exponential \(\exp\) is always positive, \(\exp(0) = 1\), and the natural logarithm \(\log\) is its inverse, so \(\log(\exp(s)) = s\). The log of a number strictly between \(0\) and \(1\) is negative. Squared error of a prediction \(p\) against a real target \(y\) is \((p-y)^2\). For class scores \(s_k\), the softmax probability of class \(k\) is"
                "\n\n"
                r"\[p_k = \frac{\exp(s_k)}{\sum_j \exp(s_j)}.\]"
                "\n\n"
                r"The entries are positive and sum to \(1\). If class \(c\) is observed, the loss is \(-\log p_c\). Independent rows contribute a product of probabilities, and the log of a product is a sum of logs, so a sum of these losses is the negative log of that product. Subtracting the same constant from every score multiplies every exponential by the same factor, which cancels in the ratio. The bars show two exponentiated scores and do not mark a probability.",
                softmax_bars,
                "Two bars for two exponentiated scores. The normalized probability is not marked.",
            ),
            sec(
                "Worked example",
                r"The scores are \(\log 7\) and \(\log 11\). The exponentials are \(7\) and \(11\), and the sum is \(18\). The probability of the first class is \(7/18\), which equals \(0.388889\). If that class is observed, the loss is \(-\log(7/18) = \log(18/7)\), which equals \(0.944462\). The probability \(0.388889\) is not itself the loss. Squared error between \(0.388889\) and \(1\) would be a different number and a different objective.",
            ),
            sec(
                "Pitfalls",
                r"Do not train a class with squared error on the probability, and do not train a real target with a softmax. Do not forget to divide by the sum of the exponentials. An unnormalized exponential can exceed \(1\) and is not a probability. Do not take the negative log of the largest probability when a different class was observed. Do not report the probability when the question asks for the loss. A constant shift of every score does not change the softmax.",
            ),
            sec(
                "Where this leads",
                r"A later model that predicts one discrete token uses this same pair: a softmax over token scores, and the negative log probability of the observed token. Training either loss still needs a derivative of the loss with respect to the weights of a layer. That derivative is the layer gradient, an outer product, not a new output map.",
            ),
        ],
    )
    save_explainer(
        "layer-gradient",
        "The gradient of one layer",
        [
            sec(
                "The idea",
                r"Reverse mode pushes a derivative from the loss back toward the inputs. On one layer, that push has two local pieces: the coordinatewise nonlinearity, and the affine map that formed the pre-activation. The result for the weight matrix is an outer product. It is reverse mode on that layer, not a second algorithm beside reverse mode.",
            ),
            sec(
                "Key equations",
                r"Let the pre-activation be \(z = Wx + b\), and let \(y = \varphi(z)\) with \(\varphi\) applied one coordinate at a time. If \(g\) is the gradient of the loss with respect to \(y\), the pre-activation gradient has coordinates \(\delta_i = g_i \varphi'(z_i)\). The outer product of the column \(\delta\) and the row \(x\) is the matrix whose entry \(i,j\) is \(\delta_i x_j\). That matrix is the gradient of the loss with respect to \(W\). The gradient with respect to the bias \(b\) is \(\delta\) itself, because the bias is a weight on an input that equals \(1\). The figure labels the two vectors and does not fill the products. If the training loss averages several examples, the weight gradient averages the per-example outer products. The derivative of a sum is the sum of the derivatives, so the derivative of an average is the average of the derivatives.",
                grid,
                "An empty grid. Row labels are gradient coordinates and column labels are input coordinates. No product is written.",
            ),
            sec(
                "Worked example",
                r"The pre-activation gradient is the single number \(7\), and the layer input is \((6,9)\). The weight gradient is the row \((7\cdot 6,\ 7\cdot 9) = (42, 63)\). The sum of the entries is \(105\). If a rectified linear unit had local derivative \(0\) at this unit, \(\delta\) would have been \(0\) and both entries would have been \(0\). Adding \(7+6\) instead of multiplying would not be entry \(42\).",
            ),
            sec(
                "Pitfalls",
                r"Do not add the pre-activation gradient to the input. The entry is a product. Do not replace the outer product by an inner product and still call the result a weight matrix. An inner product is one number. Do not skip the local derivative of the nonlinearity. Do not transpose the roles: column \(j\) carries the layer input, not a second copy of \(\delta\). The transpose of \(W\) is used when a gradient is pushed onto \(x\). It is not the gradient with respect to \(W\).",
            ),
            sec(
                "Where this leads",
                r"A descent step subtracts a positive step length times this weight gradient. A later stochastic step may use one training row's outer product in place of the average. A quadratic penalty on the weights adds its own term to the same update. Both of those procedures consume the matrix defined here.",
            ),
        ],
    )
    save_explainer(
        "weight-initialization",
        "Scaling the initial weights",
        [
            sec(
                "The idea",
                r"Before training, the weights are random. Their scale matters because a pre-activation is a sum of many products. The variance of a random variable is the expected square of its deviation from its mean. If the mean is \(0\), the variance equals the expected square. Independent mean-zero weights keep that sum from starting at an extreme scale, provided each weight's variance is chosen from the fan-in, the number of incoming weights.",
            ),
            sec(
                "Key equations",
                r"The weights are independent, each with mean \(0\), and independent of the inputs. The variance of one such weight times an independent mean-zero input equals the weight variance times the input variance. Variances of independent sums add. With fan-in \(n\), weight variance \(v\), and input variance \(u\), a linear pre-activation has variance \(n v u\). When \(u = 1\), the choice \(v = 1/n\) keeps that variance at \(1\). Near zero, tanh is nearly the identity, so it uses the same choice. A symmetric mean-zero pre-activation has mirror-image halves. A rectified linear unit keeps only the positive half, so the expected square of the rectified output is half the pre-activation's expected square. Targeting that output second moment at \(1\) requires pre-activation variance \(2\), hence \(v = 2/n\). The figure shows the arrows and states no variance.",
                arrows,
                "Four arrows enter one unit. No variance is written.",
            ),
            sec(
                "Worked example",
                r"The fan-in is \(6\) and each input has mean zero and variance \(1\). For a linear unit the weight variance \(1/6\) equals \(0.166667\), and the pre-activation variance equals \(1\). For a rectified linear unit with a symmetric pre-activation, the weight variance that targets output second moment \(1\) is \(2/6\), which equals \(0.333333\). Using \(0.166667\) on that rectified unit would leave the output second moment at half of the target.",
            ),
            sec(
                "Pitfalls",
                r"Do not say that \(2\) over the fan-in keeps the pre-activation variance at \(1\). It keeps the rectified second moment near \(1\), and the pre-activation variance is then \(2\). The half-second-moment fact uses symmetry about zero. It is a statement about the expected square, not about the variance of the rectified output, because that output has a positive mean. Do not draw every weight with variance \(1\) and ignore the fan-in. The pre-activation variance then grows with the fan-in, and a deep stack can explode or vanish. Do not apply the linear rule to a rectified unit and call the targets identical.",
            ),
            sec(
                "Where this leads",
                r"The draw happens once, at the start. A later minibatch normalization rescales each unit from the statistics of the current batch and then applies a learned scale and shift. That rescaling does not choose the initial weight variance. The fan-in rule is the choice the normalization does not make.",
            ),
        ],
    )
    save_explainer(
        "batch-normalization",
        "Normalizing a minibatch",
        [
            sec(
                "The idea",
                r"On a minibatch, one unit produces one number per example. Those numbers have a mean, the average of the entries, and a spread. Batch normalization subtracts the batch mean and divides by the batch standard deviation, then applies a learned scale and a learned shift. The standard deviation here is the square root of the average squared deviation from the mean, dividing by the batch size, not by one less. At prediction time the mean and variance are running estimates stored from training, not the statistics of one new example.",
            ),
            sec(
                "Key equations",
                r"For values \(v_1,\ldots,v_m\), the batch mean is \(\mu = (1/m)\sum_i v_i\). The batch variance in this skill is \((1/m)\sum_i (v_i-\mu)^2\), and \(\sigma\) is its square root. The normalized value is \((v_i-\mu)/\sigma\), when \(\sigma > 0\). A small positive stabilizer inside the square root is often added so a constant batch does not divide by zero. The questions below that have a positive variance set that stabilizer to \(0\). A learned scale \(\gamma\) and shift \(\beta\) then give \(\gamma\) times the normalized value, plus \(\beta\). The figure marks three raw values and does not mark a normalized result. This division uses the batch. It does not set the variance of the initial weights.",
                worked_line,
                "Three marks on a number line. The normalized result is not written.",
            ),
            sec(
                "Worked example",
                r"The three values are \(11\), \(17\), and \(23\). Their mean is \(17\). The squared deviations are \(36\), \(0\), and \(36\), and the average is \(24\). The standard deviation is \(\sqrt{24}\), which equals \(4.89898\). The first normalized value is \((11-17)/4.89898 = -1.22474\), before any learned scale and shift. A scale of \(7\) and a shift of \(0.4\) would give \(7\cdot(-1.22474) + 0.4\). Using \(11\) as its own mean would have produced \(0\), which is not this batch calculation.",
            ),
            sec(
                "Pitfalls",
                r"Do not divide by the variance when the formula asks for the standard deviation. Do not divide the sum of squared deviations by one less than the batch size when this definition divides by the batch size. Do not skip the learned scale and shift if the question includes them, and do not invent them if the question stops at the normalized value. At prediction time, do not normalize a new example by its own mean. A single example minus itself is \(0\). Do not treat this normalization as a choice of the initial weight variance.",
            ),
            sec(
                "Where this leads",
                r"The fan-in rule chooses the distribution of the weights at the start. Batch normalization rescales activations on each minibatch after that. A later training mask, dropout, randomly keeps or zeroes hidden units. That mask is not a mean and a standard deviation. The two procedures can both be present. Neither one is the other.",
            ),
        ],
    )


def main():
    assert show((1 + 5) / 2) == "3"
    assert show(math.sqrt(2)) == "1.41421"
    assert show(-6 / math.sqrt(24)) == "-1.22474"
    assert show(math.sqrt(24)) == "4.89898"
    assert show(7 / 18) == "0.388889"
    assert show(math.log(18 / 7)) == "0.944462"
    assert show(1 / 6) == "0.166667"
    assert abs(8 * 0.5 + 2.5 - 6.5) < 1e-12
    publish_graph()
    banks = [
        bank_activation(),
        bank_feedforward(),
        bank_output(),
        bank_layer(),
        bank_weight(),
        bank_batch(),
    ]
    explainers()
    snippets = {
        "activation-functions": "contributed nothing",
        "feedforward-network": "6.5",
        "output-layer-and-loss": "0.388889",
        "layer-gradient": "42",
        "weight-initialization": "0.166667",
        "batch-normalization": "-1.22474",
    }
    bad = []
    for bnk in banks:
        deep = sum(1 for q in bnk.qs if q["type"] in DEEP_TYPES)
        need = deep_quota(len(bnk.qs))
        if deep < need:
            bad.append(f"{bnk.sid} deep {deep} < {need}")
        for q in bnk.qs:
            if snippets[bnk.sid] in q.get("prompt", ""):
                bad.append(f"{q['id']} contains the worked token")
        print(f"{bnk.sid}: deep {deep}/{len(bnk.qs)}")
    for sid in IDS:
        path = os.path.join(ROOT, "skilltree", "explainers", sid + ".json")
        sections = json.load(open(path, encoding="utf-8"))["sections"]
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
