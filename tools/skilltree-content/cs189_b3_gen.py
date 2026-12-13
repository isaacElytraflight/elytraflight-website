#!/usr/bin/env python3
"""Generate CS 189 batch cs189-b3 banks and explainers.

Skills: logistic-regression, logistic-decision-boundary,
logistic-regression-gradient, empirical-risk.

Also cross-lists three skills that already have banks:
maximum-a-posteriori-estimation into cs189/density,
lasso-regression into cs189/prediction,
heavy-ball-method into cs189/gradients.

Closed-form answers live here. skilltree/verify_cs189_b3.py recomputes the
numeric ones and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value the previous step just produced, so swapping an adjacent pair leaves the
procedure incorrect.

Diagrams are attached only where the stem names the drawn point, the boundary
line, or the loss bars. Formula-only stems have no figure. Alt text does not
state the graded number.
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
    b2b_arrow, b2b_circle, b2b_dot, b2b_line, b2b_poly, b2b_rect, b2b_svg, b2b_text,
)
from figure_bounds import geometry_message

IDS = [
    "logistic-regression",
    "logistic-decision-boundary",
    "logistic-regression-gradient",
    "empirical-risk",
]

VIDEOS = {
    "logistic-regression": {
        "url": "https://www.youtube.com/watch?v=yIYKR4sgzI8",
        "title": "A sigmoid probability for a binary label",
    },
    "logistic-decision-boundary": {
        "url": "https://www.youtube.com/watch?v=KJJFfRXFbuc",
        "title": "Where a predicted label flips",
    },
    "logistic-regression-gradient": {
        "url": "https://www.youtube.com/watch?v=MW7EZJqSgxI",
        "title": "The derivative of the logistic loss in the weight",
    },
    "empirical-risk": {
        "url": "https://www.youtube.com/watch?v=zAsgRxMXeZM",
        "title": "The average loss on a training sample",
    },
}

PREV = {
    "logistic-regression": [
        "logistic-decision-boundary",
        "logistic-regression-gradient",
    ],
    "logistic-decision-boundary": ["logistic-regression-gradient"],
    "logistic-regression-gradient": ["stochastic-gradient-descent"],
    "empirical-risk": ["stochastic-gradient-descent"],
}

CROSS = (
    ("cs189/density", "general-maximum-likelihood", "maximum-a-posteriori-estimation"),
    ("cs189/prediction", "ridge-regression", "lasso-regression"),
    ("cs189/gradients", "gradient-descent", "heavy-ball-method"),
)


def guard(svg):
    msg = geometry_message(ET.fromstring(svg))
    if msg:
        raise ValueError(msg)
    return svg


def show(x):
    return format(g(x), ".6g")


def scatter(points, title, query=None, w=300, h=210):
    """Filled points, and an open circle for a query. No scores are drawn."""
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    if query is not None:
        xs.append(query[0])
        ys.append(query[1])
    xmin, xmax = min(xs), max(xs)
    ymin, ymax = min(ys), max(ys)
    dx = (xmax - xmin) or 1.0
    dy = (ymax - ymin) or 1.0
    xmin -= 0.55 * dx
    xmax += 0.55 * dx
    ymin -= 0.55 * dy
    ymax += 0.55 * dy
    left, right, top, bot = 44, w - 24, 28, h - 34

    def X(x):
        return left + (x - xmin) / (xmax - xmin) * (right - left)

    def Y(y):
        return bot - (y - ymin) / (ymax - ymin) * (bot - top)

    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, "x1", anchor="end", size=11)
    body += b2b_text(left + 8, 16, "x2", anchor="start", size=11)

    def label(x, y, text, dy=-12):
        px, py = X(x), Y(y)
        ly = py + dy
        if ly < 16:
            ly = py + 14
        if ly > h - 12:
            ly = py - 12
        lx = min(max(px, 18), w - 18)
        return b2b_text(lx, ly, text, size=11)

    for x, y, lab in points:
        body += b2b_dot(X(x), Y(y))
        body += label(x, y, lab)
    if query is not None:
        body += b2b_circle(X(query[0]), Y(query[1]), 5)
        body += label(query[0], query[1], query[2], dy=16)
    return guard(b2b_svg(w, h, body, title))


def number_line(marks, title, w=320, h=96):
    xs = [m[0] for m in marks]
    lo, hi = min(xs) - 1.4, max(xs) + 1.4
    left, right, y = 36, w - 28, 48

    def X(x):
        return left + (x - lo) / (hi - lo) * (right - left)

    body = b2b_arrow(left, y, right, y)
    body += b2b_text(right, y + 18, "x", anchor="end", size=11)
    for x, lab in marks:
        body += b2b_line(X(x), y - 7, X(x), y + 7)
        body += b2b_dot(X(x), y)
        body += b2b_text(X(x), y - 16, lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def clip_segment(w1, w2, bias, xmin, xmax, ymin, ymax):
    pts = []

    def add(x, y):
        if xmin - 1e-8 <= x <= xmax + 1e-8 and ymin - 1e-8 <= y <= ymax + 1e-8:
            x = min(max(x, xmin), xmax)
            y = min(max(y, ymin), ymax)
            if not any(abs(x - q[0]) < 1e-6 and abs(y - q[1]) < 1e-6 for q in pts):
                pts.append((x, y))

    if abs(w2) > 1e-12:
        add(xmin, (-bias - w1 * xmin) / w2)
        add(xmax, (-bias - w1 * xmax) / w2)
    if abs(w1) > 1e-12:
        add((-bias - w2 * ymin) / w1, ymin)
        add((-bias - w2 * ymax) / w1, ymax)
    if len(pts) < 2:
        return pts
    best = None
    best_d = -1.0
    for i in range(len(pts)):
        for j in range(i + 1, len(pts)):
            d = (pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2
            if d > best_d:
                best_d = d
                best = (pts[i], pts[j])
    return list(best)


def boundary_fig(w1, w2, bias, point, title, pad=2.4, w=300, h=210):
    """The zero-score line and one point. The distance is not labeled."""
    px, py, plab = point
    xmin, xmax = px - pad, px + pad
    ymin, ymax = py - pad, py + pad
    seg = clip_segment(w1, w2, bias, xmin, xmax, ymin, ymax)
    if len(seg) < 2:
        raise ValueError("boundary line missed the window: " + title)
    left, right, top, bot = 44, w - 24, 28, h - 34

    def X(x):
        return left + (x - xmin) / (xmax - xmin) * (right - left)

    def Y(y):
        return bot - (y - ymin) / (ymax - ymin) * (bot - top)

    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, "x1", anchor="end", size=11)
    body += b2b_text(left + 8, 16, "x2", anchor="start", size=11)
    body += b2b_line(X(seg[0][0]), Y(seg[0][1]), X(seg[1][0]), Y(seg[1][1]), sw=2.2)
    body += b2b_dot(X(px), Y(py))
    ly = Y(py) - 14
    if ly < 18:
        ly = Y(py) + 16
    body += b2b_text(min(max(X(px), 20), w - 20), ly, plab, size=11)
    return guard(b2b_svg(w, h, body, title))


def sigmoid_fig():
    """Sigmoid from score -4 to 4. No height is marked."""
    w, h = 320, 180
    left, right, top, bot = 46, w - 28, 28, h - 36
    xmin, xmax = -4.0, 4.0
    ymin, ymax = -0.08, 1.12

    def X(x):
        return left + (x - xmin) / (xmax - xmin) * (right - left)

    def Y(y):
        return bot - (y - ymin) / (ymax - ymin) * (bot - top)

    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, "score", anchor="end", size=11)
    body += b2b_text(left + 8, 16, "probability", anchor="start", size=11)
    pts = []
    n = 80
    for i in range(n + 1):
        x = xmin + (xmax - xmin) * i / n
        y = 1 / (1 + math.exp(-x))
        pts.append((X(x), Y(y)))
    body += b2b_poly(pts, sw=2.2)
    return guard(b2b_svg(w, h, body, "a sigmoid curve"))


def bars(pairs, title, w=300, h=190):
    """Loss bars. The average is not written."""
    left, right, top, bot = 48, w - 22, 28, h - 36
    peak = max(ht for _, ht in pairs)
    n = len(pairs)
    gap = (right - left) / n
    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, "row", anchor="end", size=11)
    body += b2b_text(left + 8, 16, "loss", anchor="start", size=11)
    for i, (lab, ht) in enumerate(pairs):
        cx = left + gap * (i + 0.5)
        bh = (bot - top - 10) * (ht / peak)
        bw = gap * 0.46
        x = cx - bw / 2
        y = bot - bh
        body += b2b_rect(x, y, bw, bh, fill=True)
        body += b2b_text(cx, max(y - 8, 18), lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def insert_skill(text, box_id, after_skill, skill_id):
    start = text.find(f'"id": "{box_id}"')
    if start < 0:
        raise SystemExit(f"missing box {box_id}")
    skills_key = text.find('"skills"', start)
    end = text.find("]", skills_key)
    block = text[skills_key:end]
    if f'"{skill_id}"' in block:
        return text
    needle = f'"{after_skill}",\n'
    at = text.find(needle, skills_key)
    if at < 0 or at > end:
        raise SystemExit(f"anchor {after_skill} not in {box_id}")
    line = f'        "{skill_id}",\n'
    insert_at = at + len(needle)
    return text[:insert_at] + line + text[insert_at:]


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
        skill["video"] = video
    for sid in (
        "maximum-a-posteriori-estimation",
        "lasso-regression",
        "heavy-ball-method",
    ):
        if sid not in by_id:
            raise SystemExit("missing cross-list skill " + sid)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(graph, f, indent=2)
        f.write("\n")

    col_path = os.path.join(ROOT, "skilltree", "collections.json")
    with open(col_path, encoding="utf-8") as f:
        text = f.read()
    for box_id, after_skill, skill_id in CROSS:
        text = insert_skill(text, box_id, after_skill, skill_id)
    json.loads(text)
    with open(col_path, "w", encoding="utf-8") as f:
        f.write(text)


def bank_logistic():
    b = Bank("logistic-regression")
    prev = PREV["logistic-regression"]
    p_neg2 = 1 / (1 + math.exp(2))
    assert show(p_neg2) == "0.119203"
    fig_r1 = scatter([(1, 3, "(1, 3)")], "the feature point (1, 3)")
    alt_r1 = "One filled point in the feature plane. No score or probability is marked."
    fig_r4 = scatter([(math.log(2), math.log(2), "q")], "the feature point used for the probability")
    alt_r4 = "One filled point in the feature plane. No probability is marked."

    b.mc(
        1,
        r"A logistic model is given a feature vector. What does it return?",
        [
            "The probability of label 1, equal to the sigmoid of a linear score in the features.",
            "The squared distance from the feature vector to the nearest stored training point.",
            "A label in {+1, -1} equal to the sign of a squared residual.",
            "The height of an average of bumps centered at the training features.",
        ],
        0,
        r"The returned number is a probability of the binary label 1. It is the sigmoid of a score that is linear in the features. A distance to a stored point is a neighbor rule. A bump height is a density estimate. A squared residual is a different loss, and this model does not return that residual's sign.",
    )
    b.num(
        1,
        r"The probability of label 1 is \(1/(1+\exp(-z))\), where the score is \(z = w\cdot x + b\). Here \(\exp\) is the exponential, weights are \((2,-1)\), the feature vector is \((1,3)\), and the bias \(b\) is \(-1\). The figure shows that feature point. What is the predicted probability of label 1?",
        p_neg2,
        "(unitless)",
        r"The score is \(2\cdot 1 + (-1)\cdot 3 + (-1) = -2\). The probability is \(1/(1+\exp(2))\), which equals "
        + show(p_neg2)
        + r". Flipping the sign inside the exponential computes the probability of label 0 instead, about 0.881. Reporting the score \(-2\) skips the sigmoid.",
        fig_r1,
        alt_r1,
    )
    b.mc(
        1,
        r"Which description of the training loss is right? The probability of an observed label is the sigmoid of the score when the label is 1, and one minus that sigmoid when the label is 0. \(\log\) is the natural logarithm.",
        [
            "The loss averages the squared gap between the label and the Euclidean length of the feature vector.",
            "The loss is the logarithm of the sum, over rows, of the probabilities of label 1.",
            "The loss averages the negative log of the probability of each observed label, and that loss is convex in the weights.",
            "The loss is the Euclidean distance from the weight vector to the origin.",
        ],
        2,
        r"The likelihood of a row is the probability of its observed label. Minimizing the average negative log of those probabilities is maximum likelihood for independent rows, because log turns the product into a sum and is an increasing function. That average is convex in the weights. It is not a squared gap, not the log of a sum of probabilities, and not the length of the weight vector.",
    )
    b.order(
        2,
        r"Put these steps in the order that computes the negative log likelihood of one row. The label is 0 or 1. The probability of label 1 is the sigmoid of the linear score. The probability of label 0 is one minus that value. \(\log\) is the natural logarithm.",
        [
            "Form the linear score by adding the bias to the sum of each weight times the matching feature.",
            "Pass that score through the sigmoid to obtain the probability of label 1.",
            "Keep the sigmoid value if the observed label is 1, and keep one minus that value if the observed label is 0.",
            "Negate the natural logarithm of the probability just kept.",
        ],
        r"The sigmoid needs the score, so the score comes first. The probability of the observed label is read from that sigmoid value, so it cannot be chosen before the sigmoid is known. The negative log is taken of the probability just chosen, so it is last. Skipping the choice of label would log the probability of label 1 even when the row is labeled 0.",
    )
    b.num(
        2,
        r"The probability of label 1 is \(1/(1+\exp(-z))\), and \(\log\) is the natural logarithm, the inverse of \(\exp\). The score \(z\) equals \(\log 3\), and the observed label is 1. What is the predicted probability of label 1?",
        0.75,
        "(unitless)",
        r"\(\exp(-\log 3) = 1/3\), so the denominator is \(1 + 1/3 = 4/3\). The probability is the reciprocal \(3/4 = 0.75\). Leaving the reciprocal undone reports \(4/3\), which is larger than 1 and cannot be a probability. Using \(\exp(\log 3) = 3\) in place of \(\exp(-\log 3)\) builds the probability of label 0.",
    )
    b.num(
        2,
        r"Two training rows both have score 0. One label is 1 and the other is 0. The probability of label 1 is \(1/(1+\exp(-z))\), so at score 0 it equals \(1/2\). The probability of label 0 is one minus the probability of label 1. The loss on a row is the negative natural log of the probability of its observed label. What is the average of the two losses?",
        math.log(2),
        "(unitless)",
        r"Each observed label has probability \(1/2\). Each loss is \(-\log(1/2) = \log 2\). The average of two equal losses is \(\log 2\), which equals "
        + show(math.log(2))
        + r". Adding the losses and forgetting the division by 2 doubles the result. Averaging the probabilities instead of the losses returns \(1/2\), which is not a loss.",
    )
    b.sym(
        3,
        r"The score is the number \(s\). The probability of label 1 is 1 divided by 1 plus \(\exp(-s)\), where \(\exp\) is the exponential. Write that probability in \(s\).",
        "1/(1+exp(-s))",
        {"s": (-2, 2)},
        r"The sigmoid is \(1/(1+\exp(-s))\). Multiplying the numerator and denominator by \(\exp(s)\) gives the same value as \(\exp(s)/(\exp(s)+1)\)."
        "\n"
        r"• \(1/(1+\exp(s))\) flips the sign and returns the probability of label 0."
        "\n"
        r"• \(\exp(-s)\) is only the extra term in the denominator."
        "\n"
        r"• \(s\) itself is the score, not a probability.",
        ["exp(s)/(exp(s)+1)", "1/(1+1/exp(s))"],
    )
    b.mc(
        3,
        r"A row is labeled 1, and the model assigns probability 0.7 to label 1. The loss on a row is the negative natural log of the probability of the observed label. Which statement is true?",
        [
            "The loss on the row is 0, because 0.7 is on the same side of 1/2 as the label.",
            r"The probability is on the label-1 side of 1/2, and the loss is still \(-\log 0.7\), which is positive.",
            "The row is counted wrong, because a matching label requires the probability to be exactly 1.",
            "The probability is replaced by 1 before the loss is computed, so the loss becomes 0.",
        ],
        1,
        r"Label 1 is the side where the probability exceeds \(1/2\). The value 0.7 is on that side, and the loss is still \(-\log 0.7 > 0\), because the model did not assign probability 1 to the observed label. A finite score never makes the sigmoid exactly 0 or exactly 1. Replacing 0.7 by 1 would hide that gap.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The probability of label 1 is \(1/(1+\exp(-z))\). The score \(z\) equals \(\log 3\), and \(\log\) is the natural logarithm.",
        [
            r"\(\exp(-\log 3)\) equals \(1/3\).",
            r"\(1 + 1/3\) equals \(4/3\).",
            r"The probability of label 1 equals \(4/3\).",
            r"A probability of label 1 lies strictly between 0 and 1.",
        ],
        2,
        r"The first two steps are the right denominator: \(1 + \exp(-\log 3) = 4/3\). The probability is the reciprocal of that denominator, \(3/4\), not \(4/3\). A value above 1 cannot be the probability of label 1. The last step is the reason \(4/3\) is impossible, and it is true.",
        reasons=[
            "The probability is the reciprocal of 4/3, which equals 3/4.",
            "exp of -log 3 equals 3, so the first step already failed.",
            "A probability of label 1 may exceed 1 when the score is positive.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about this logistic model are true? The label is 0 or 1. Select every true statement.",
        [
            "The probability of label 1 is the sigmoid of a linear score in the features.",
            "The training loss averages the negative natural log of the probability of each observed label.",
            "That average loss is convex in the weights.",
            "The model stores every training row and returns the majority label among the nearest rows.",
            "A probability of 0.7 on an observed label of 1 means the loss on that row is 0.",
        ],
        [0, 1, 2],
        r"The model returns a sigmoid probability, and training minimizes the average negative log probability of the observed labels. That loss is convex in the weights, so a local minimizer is global, though it need not be unique. The model does not store rows for a neighbor vote. A probability of 0.7 on the observed label still has a positive negative-log loss.",
        preview=prev,
    )
    b.num(
        4,
        r"The probability of label 1 is \(1/(1+\exp(-z))\), with score \(z = w\cdot x + b\). Weights are \((1,1)\), the bias is 0, and the feature vector is \((\log 2, \log 2)\), where \(\log\) is the natural logarithm. The figure shows that feature point. What is the predicted probability of label 1?",
        0.8,
        "(unitless)",
        r"The score is \(\log 2 + \log 2 = \log 4\). Then \(\exp(-\log 4) = 1/4\), and the probability is \(1/(1+1/4) = 4/5 = 0.8\). Using only one copy of \(\log 2\) produces \(2/3\), not \(0.8\). Reporting the score \(\log 4\) skips the sigmoid.",
        fig_r4,
        alt_r4,
        prev,
    )
    b.mc(
        4,
        r"The average negative log likelihood of this model is convex in the weights. Which claim follows from that convexity?",
        [
            "Every positive step length reaches a minimizer in a single update.",
            "Every training set has a unique minimizer.",
            "The loss is linear in the weights, so the gradient does not depend on the weights.",
            "Any local minimizer is a global minimizer.",
        ],
        3,
        r"A convex function cannot have a local minimizer that is worse than some other feasible point, so a local minimizer is global. Convexity does not make the minimizer unique: different weights can induce the same scores on the training rows. It does not make the loss linear, and it does not make one gradient step finish the search. A finite minimizer also need not exist if a separating score can be scaled without bound.",
        preview=prev,
    )
    b.save()
    return b


def bank_boundary():
    b = Bank("logistic-decision-boundary")
    prev = PREV["logistic-decision-boundary"]
    fig_r1 = boundary_fig(3, 4, 1, (1, 2, "p"), "boundary and the point (1, 2)")
    alt_line = "A straight line and one filled point. No length is marked."
    fig_r2 = boundary_fig(0, 2, -2, (5, 3, "p"), "horizontal boundary and the point (5, 3)")
    fig_r2b = boundary_fig(6, 8, -3, (1, 1, "p"), "boundary and the point (1, 1)")
    fig_r4 = boundary_fig(8, -6, 2, (0, 2, "p"), "boundary and the point (0, 2)")

    b.mc(
        1,
        r"The probability of label 1 is the sigmoid of a linear score, and the predicted label is 1 when that probability exceeds 1/2. Where does the predicted label flip?",
        [
            "Where the Euclidean length of the feature vector equals 1.",
            "Where the linear score is zero. That set is a hyperplane, and the probability of label 1 there is 1/2.",
            "Where the predicted probability equals the average of the training labels.",
            "Where the weight vector is the zero vector.",
        ],
        1,
        r"The sigmoid equals \(1/2\) exactly when the score is 0, and it is larger than \(1/2\) exactly when the score is positive. The set where a nonzero linear score vanishes is a hyperplane. The length of the feature vector and the average training label do not locate that set. A zero weight vector makes the score a constant, so it does not draw the hyperplane.",
    )
    b.num(
        1,
        r"The score is \(w\cdot x + b\). Predict label 1 when the score is positive. The Euclidean distance from \(x\) to the zero-score line is the absolute score divided by the Euclidean norm of \(w\), and that norm is positive. Weights are \((3,4)\), the bias is 1, and the point is \((1,2)\). The figure shows the point and the zero-score line. What is the Euclidean distance?",
        2.4,
        "(unitless)",
        r"The score is \(3\cdot 1 + 4\cdot 2 + 1 = 12\). The Euclidean norm of \((3,4)\) is \(\sqrt{9+16} = 5\). The distance is \(12/5 = 2.4\). Dividing by the squared norm 25 produces \(0.48\). Reporting the raw score 12 skips the division by 5.",
        fig_r1,
        alt_line,
    )
    b.mc(
        1,
        r"The weights and the bias are both multiplied by 2. The distance formula divides the absolute score by the Euclidean norm of the weights. What stays the same?",
        [
            "The zero-score set stays the same, and so does the Euclidean distance from any point to that set.",
            "Every predicted probability stays the same, because the sigmoid does not change when the score doubles.",
            "The labels on the two open half-spaces both flip.",
            "The Euclidean norm of the weight vector stays the same.",
        ],
        0,
        r"Multiplying the weights and the bias by 2 multiplies every score by 2, so the score is zero at the same points. The absolute score and the weight norm both double, so their ratio, the distance, is unchanged. The sigmoid of a doubled score is not the original probability. A positive scale does not swap the two open half-spaces. The weight norm itself doubles.",
    )
    b.order(
        2,
        r"Put these steps in the order that reports the Euclidean distance from a point to the zero-score line. The weight norm is positive. The distance is the absolute score divided by that norm.",
        [
            "Compute the linear score of the point.",
            "Replace that score by its absolute value.",
            "Divide that absolute value by the Euclidean norm of the weight vector.",
            "Report the quotient as the Euclidean distance to the boundary.",
        ],
        r"The absolute value is taken of the score, so the score is computed first. The division uses that absolute value, so it cannot come before the absolute value. The reported distance is the quotient, so it is named only after the division. Dividing the signed score can return a negative number, which is not a Euclidean distance.",
    )
    b.num(
        2,
        r"The score is \(w\cdot x + b\). The Euclidean distance to the zero-score line is the absolute score divided by the Euclidean norm of \(w\). Weights are \((0,2)\), the bias is \(-2\), and the point is \((5,3)\). The figure shows the point and the zero-score line. What is the Euclidean distance?",
        2,
        "(unitless)",
        r"The score is \(0\cdot 5 + 2\cdot 3 + (-2) = 4\). The Euclidean norm of \((0,2)\) is 2. The distance is \(4/2 = 2\). The zero-score line is the horizontal line where the second coordinate equals 1, and the point sits 2 units above it. Reporting the score 4 skips the division. Dividing by the squared norm 4 produces 1.",
        fig_r2,
        alt_line,
    )
    b.num(
        2,
        r"The score is \(w\cdot x + b\). The Euclidean distance to the zero-score line is the absolute score divided by the Euclidean norm of \(w\). Weights are \((6,8)\), the bias is \(-3\), and the point is \((1,1)\). The figure shows the point and the zero-score line. What is the Euclidean distance?",
        1.1,
        "(unitless)",
        r"The score is \(6\cdot 1 + 8\cdot 1 + (-3) = 11\). The Euclidean norm of \((6,8)\) is \(\sqrt{36+64} = 10\). The distance is \(11/10 = 1.1\). Dividing by the squared norm 100 produces \(0.11\). The 1-norm of the weights is 14, and \(11/14\) is a different length.",
        fig_r2b,
        alt_line,
    )
    b.sym(
        3,
        r"The linear score \(s\) is positive, and \(r\) is the Euclidean norm of the weight vector, with \(r > 0\). The Euclidean distance to the zero-score line is the absolute score divided by that norm. Write the distance in \(s\) and \(r\).",
        "s/r",
        {"s": (0.3, 4), "r": (0.3, 4)},
        r"The score is already positive, so the absolute value is \(s\). Dividing by the norm \(r\) gives \(s/r\)."
        "\n"
        r"• \(s\cdot r\) multiplies by the norm instead of dividing."
        "\n"
        r"• \(s/r^2\) divides by the squared norm."
        "\n"
        r"• \(r/s\) inverts the ratio.",
        ["s/(r)"],
    )
    b.mc(
        3,
        r"A point has linear score exactly 0. The probability of label 1 is the sigmoid of the score, and the Euclidean distance to the boundary divides the absolute score by the weight norm. Which statement is true?",
        [
            "The probability of label 1 is 1, because the score matches a boundary used in training.",
            "The Euclidean distance from the point to the boundary equals the norm of the weight vector.",
            "The predicted label is 1, because a score of 0 is nonnegative.",
            "The point lies on the boundary, the probability of label 1 is 1/2, and the Euclidean distance to the boundary is 0.",
        ],
        3,
        r"The sigmoid of 0 is \(1/2\), so the point is the flip between the two labels, not a confident label-1 point. The absolute score is 0, so the distance is 0 whenever the weight norm is positive. A nonnegative score is not the same rule as a positive score. The distance is not the weight norm.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The distance is the absolute score divided by the Euclidean norm of the weights. Weights are \((3,4)\), the bias is 0, and the point is \((2,2)\).",
        [
            r"The score is \(3\cdot 2 + 4\cdot 2 + 0 = 14\).",
            r"The Euclidean norm of \((3,4)\) is 5.",
            r"The distance is \(14/25\).",
            r"The score is positive, so the predicted label is 1.",
        ],
        2,
        r"The score 14 and the norm 5 are right, and a positive score does predict label 1. The distance divides by the norm 5, so it equals \(14/5\), not \(14/25\). The number 25 is the square of the norm.",
        reasons=[
            "Divide the score by the norm 5, not by the squared norm 25.",
            "The score should have been 3+4, which equals 7.",
            "A positive score makes the Euclidean distance negative.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about the logistic decision boundary are true? The weight norm is positive. Select every true statement.",
        [
            "The predicted label flips where the linear score is zero.",
            "That zero set is a hyperplane in the features.",
            "The Euclidean distance from a point to the hyperplane is the absolute score divided by the Euclidean norm of the weights.",
            "Multiplying the weights and the bias by 2 moves the hyperplane to a different set of points.",
            "The distance equals the absolute score for every weight vector, with no division.",
        ],
        [0, 1, 2],
        r"The label flips on the zero-score hyperplane. The distance formula divides by the weight norm. A positive scale of the weights and the bias leaves both the hyperplane and the distances unchanged, because the score and the norm scale together. Dropping the division is right only when the norm happens to be 1, not for every weight vector.",
        preview=prev,
    )
    b.num(
        4,
        r"The score is \(w\cdot x + b\). The Euclidean distance to the zero-score line is the absolute score divided by the Euclidean norm of \(w\). Weights are \((8,-6)\), the bias is 2, and the point is \((0,2)\). The figure shows the point and the zero-score line. What is the Euclidean distance?",
        1,
        "(unitless)",
        r"The score is \(8\cdot 0 + (-6)\cdot 2 + 2 = -10\). The absolute score is 10. The Euclidean norm of \((8,-6)\) is \(\sqrt{64+36} = 10\). The distance is \(10/10 = 1\). Reporting the signed score \(-10\), or the signed ratio \(-1\), drops the absolute value. Dividing by the squared norm 100 produces \(0.1\).",
        fig_r4,
        alt_line,
        prev,
    )
    b.mc(
        4,
        r"Two logistic models have the same zero-score hyperplane. The second model's weights are twice the first model's weights, and its bias is twice the first model's bias, so every score doubles. The distance formula divides the absolute score by the weight norm. What differs between the two models?",
        [
            "Which open half-space is predicted as label 1.",
            "The Euclidean distance from a point off the hyperplane to the hyperplane.",
            "The predicted probabilities. The hyperplane and the distances stay the same.",
            "Nothing differs, because the sigmoid of a score equals the sigmoid of twice that score.",
        ],
        2,
        r"Doubling the weights and the bias doubles every score, so the sigmoid values change, while the sign of each score stays the same. The zero set is unchanged. The absolute score and the weight norm both double, so every distance is unchanged. The sigmoid is not linear, so it does not ignore the doubling.",
        preview=prev,
    )
    b.save()
    return b


def bank_gradient():
    b = Bank("logistic-regression-gradient")
    prev = PREV["logistic-regression-gradient"]
    fig_r2 = number_line([(2, "y=1"), (4, "y=0")], "two scalar features")
    alt_r2 = "A number line with marks at two feature values. No gradient is marked."
    fig_r4 = scatter([(2, 0, "y=1"), (0, 4, "y=0")], "two feature points")
    alt_r4 = "Two filled points in the feature plane, labeled by their labels. No gradient arrow is drawn."

    b.mc(
        1,
        r"The training loss is the average, over the rows, of the negative log likelihood of the observed label. The probability of label 1 is the sigmoid of the linear score. What is the gradient of that average with respect to the weight vector?",
        [
            "The average of (label minus predicted probability) times the feature vector.",
            "The average of (predicted probability minus label) times the feature vector.",
            "The weight vector divided by the number of rows.",
            "The feature vector of the single row whose label is 1.",
        ],
        1,
        r"Differentiating one row's negative log likelihood in the score produces predicted probability minus label. The chain rule then multiplies by the feature vector, because the score is linear in the weights. The average loss has the average of those vectors as its gradient. Swapping the subtraction flips the sign. The weight vector and a single labeled row are not that average.",
    )
    b.num(
        1,
        r"One training row has scalar feature \(x = 4\) and label \(y = 1\). The weight is the scalar 0, there is no bias, and the score is the weight times the feature, so the score is 0. The probability of label 1 is \(1/(1+\exp(-z))\), which equals \(1/2\) at score 0. The derivative of this one row's negative log likelihood, with respect to the weight, is (probability minus label) times the feature. What is that derivative?",
        -2,
        "(unitless)",
        r"The factor is \(1/2 - 1 = -1/2\). Times the feature 4, the derivative is \(-2\). The opposite subtraction, label minus probability, produces \(+2\) and points the update the wrong way. Forgetting to multiply by the feature leaves \(-1/2\).",
    )
    b.mc(
        1,
        r"The gradient above is the average of (predicted probability minus label) times the feature vector. Which statement about a zero of that gradient is right?",
        [
            "In general it is given by a linear formula in the labels.",
            "It is the average of the feature vectors, for every training set.",
            "One update of any positive step length lands on it.",
            "In general there is no closed-form zero. Searching for one is an iterative calculation.",
        ],
        3,
        r"The factor (probability minus label) depends on the sigmoid of the current score, so the equation that sets the gradient to zero is not a linear formula in the labels. The average of the features ignores the labels and the probabilities. A single step of a fixed length is not a general solution. An iterative method, such as stepping opposite the gradient, is how a zero is sought, and a finite zero need not exist when the rows are separable.",
    )
    b.order(
        2,
        r"Put these steps in the order of one gradient step on the average negative log likelihood. The probability of label 1 is the sigmoid of the linear score. The step length is positive.",
        [
            "On each training row, compute the linear score, then the sigmoid probability of label 1.",
            "On each row, multiply (that probability minus the observed label) by the feature vector.",
            "Average those vectors across the rows. The average is the gradient.",
            "Subtract a positive step length times that average from the current weight vector.",
        ],
        r"The probability is a function of the score, so the score is formed before the sigmoid. The product uses that probability, so it comes next. The gradient of the average is the average of the products, so the average comes before the step. The step subtracts a positive multiple of that average. Adding the average would move toward larger loss.",
    )
    b.num(
        2,
        r"Two rows use scalar features, the weight is 0, and there is no bias, so each score is 0 and each probability of label 1 is \(1/2\). Row 1 has feature 2 and label 1. Row 2 has feature 4 and label 0. The figure marks those two feature values. The gradient of the average negative log likelihood is the average of (probability minus label) times the feature. What is that gradient?",
        0.5,
        "(unitless)",
        r"Row 1 contributes \((1/2 - 1)\cdot 2 = -1\). Row 2 contributes \((1/2 - 0)\cdot 4 = 2\). The average is \((-1 + 2)/2 = 1/2\). The sum \(-1 + 2 = 1\) has not yet been divided by 2. Swapping each subtraction produces \(-1/2\).",
        fig_r2,
        alt_r2,
    )
    b.num(
        2,
        r"One row has scalar feature 2 and label 0. The weight is 0 and there is no bias, so the score is 0 and the probability of label 1 is \(1/2\). The derivative of this row's negative log likelihood is (probability minus label) times the feature. A descent step subtracts a step length of \(0.2\) times that derivative from the weight. What is the updated weight?",
        -0.2,
        "(unitless)",
        r"The derivative is \((1/2 - 0)\cdot 2 = 1\). The updated weight is \(0 - 0.2\cdot 1 = -0.2\). Adding the derivative instead of subtracting it produces \(+0.2\). Using label minus probability produces derivative \(-1\), and subtracting \(0.2\) times that negative number produces \(+0.2\).",
    )
    b.sym(
        3,
        r"One row has predicted probability \(p\) of label 1, observed label \(y\), and scalar feature \(x\). The loss is the negative log likelihood of that one row. Its derivative with respect to the scalar weight is (probability minus label) times the feature, because the score's derivative in the weight is the feature. Write that derivative in \(p\), \(y\), and \(x\).",
        "(p-y)*x",
        {"p": (0.05, 0.95), "y": (0.05, 0.95), "x": (0.3, 3)},
        r"The derivative in the score is \(p - y\), and the chain rule multiplies by \(x\)."
        "\n"
        r"• \((y-p)\cdot x\) flips the sign and climbs the loss."
        "\n"
        r"• \(p-y\) stops before multiplying by the feature."
        "\n"
        r"• \(p\cdot y\cdot x\) multiplies the label instead of subtracting it.",
        ["p*x-y*x", "x*(p-y)"],
    )
    b.mc(
        3,
        r"One row has label 1, predicted probability below 1, and a positive scalar feature. A descent step uses a positive step length and subtracts the step length times the derivative (probability minus label) times the feature. What does the step do to the weight?",
        [
            "It increases the weight. The derivative is negative, and subtracting a negative number increases the weight.",
            "It decreases the weight, because the label is larger than the probability.",
            "It leaves the weight unchanged, because a probability below 1 has derivative zero.",
            "It replaces the weight by the predicted probability.",
        ],
        0,
        r"The factor is probability minus 1, which is negative, and the feature is positive, so the derivative is negative. Subtracting a negative derivative increases the weight, which increases the score and moves the probability up toward the label 1. The comparison 'label larger than probability' is true and is exactly why the derivative is negative. It is not a reason to decrease the weight. The derivative is zero only when the probability already equals the label.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. One row has feature 2, label 1, and predicted probability 0.25. The derivative of the row loss is (probability minus label) times the feature. A descent step uses a positive step length.",
        [
            r"The factor, probability minus label, equals \(0.25 - 1 = -0.75\).",
            r"The derivative equals that factor times the feature, \(-0.75 \cdot 2 = -1.5\).",
            r"A descent step adds a positive step length times this derivative to the weight.",
            r"Subtracting a negative number from the weight increases the weight.",
        ],
        2,
        r"The factor \(-0.75\) and the product \(-1.5\) match (probability minus label) times the feature. A descent step subtracts a positive multiple of the derivative. Adding it moves toward larger loss. The last step is true of subtraction and is what a correct descent step does with this negative derivative.",
        reasons=[
            "A descent step subtracts a positive step length times the derivative.",
            "The factor should have been the label minus the probability.",
            "The feature is added to the factor instead of multiplied.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about the gradient of the average logistic negative log likelihood are true? Select every true statement.",
        [
            "The gradient is the average of (predicted probability minus label) times the feature vector.",
            "In general that gradient has no closed-form zero.",
            "A descent step subtracts a positive multiple of the gradient from the weights.",
            "The gradient is (label minus predicted probability) times the feature vector.",
            "Setting the gradient to zero gives each weight as the average of the labels.",
        ],
        [0, 1, 2],
        r"The average of (probability minus label) times the feature is the gradient, and a descent step subtracts a positive multiple of it. There is no general closed form for a zero, because the probability depends on the weights through the sigmoid. The opposite subtraction flips the sign. The average of the labels is not the solution of that equation.",
        preview=prev,
    )
    b.num(
        4,
        r"Two rows have weight vector \((0,0)\) and bias 0, so each score is 0 and each probability of label 1 is \(1/2\). Row 1 has feature vector \((2,0)\) and label 1. Row 2 has feature vector \((0,4)\) and label 0. The figure shows those two points. The gradient of the average loss is the average of (probability minus label) times the feature vector. What is the second coordinate of that gradient?",
        1,
        "(unitless)",
        r"Row 1 contributes \((1/2-1)\cdot(2,0) = (-1, 0)\). Row 2 contributes \((1/2-0)\cdot(0,4) = (0, 2)\). The average is \((-1/2, 1)\). The second coordinate is 1. The unaveraged second coordinate 2 has not been divided by the row count. The opposite subtraction makes the second coordinate \(-1\).",
        fig_r4,
        alt_r4,
        prev,
    )
    b.mc(
        4,
        r"The gradient of the average loss uses every training row. Which statement is right?",
        [
            "Replacing the average by the first row's term gives the same vector on every training set.",
            "The average is the zero vector whenever every label is 0 or 1.",
            "The average uses every row. One row's term equals that average only in special cases, not in general.",
            "Convexity makes the gradient a constant vector, so the number of rows does not matter.",
        ],
        2,
        r"The gradient is an average, so every row enters it. One row's term has the same length and direction as that average only for particular samples. Labels in {0, 1} do not force the factors (probability minus label) to cancel. Convexity does not make the gradient constant. A later step can draw one row as a noisy stand-in for the average. That draw is not the average itself.",
        preview=prev,
    )
    b.save()
    return b


def bank_empirical():
    b = Bank("empirical-risk")
    prev = PREV["empirical-risk"]
    fig_r1 = bars([("1", 1), ("1", 1), ("7", 7)], "three training losses")
    alt_r1 = "Three bars for three training losses. The average is not marked."
    fig_r4 = bars([("1", 1), ("3", 3), ("5", 5), ("7", 7)], "four training losses")
    alt_r4 = "Four bars for four training losses. The average is not marked."

    b.mc(
        1,
        r"A loss scores one prediction against one label. The training sample has a finite list of rows. What is the empirical risk of a predictor?",
        [
            "The expected loss of a fresh draw from the population that produced the rows.",
            "The largest loss among the training rows.",
            "The average of the losses on the training rows.",
            "The smallest loss among the training rows.",
        ],
        2,
        r"The empirical risk is the average training loss. The expectation of a fresh draw from the population is a different number, and nothing in the definition forces the two to be equal. The largest row and the smallest row are single terms, not the average.",
    )
    b.num(
        1,
        r"Three training rows have losses 1, 1, and 7. The figure shows those three losses as bars. The empirical risk is the average of the training losses. What is the empirical risk?",
        3,
        "(unitless)",
        r"The sum is \(1+1+7 = 9\). There are 3 rows, so the average is \(9/3 = 3\). The sum 9 has not been divided by the row count. The largest loss 7 is one term, not the average.",
        fig_r1,
        alt_r1,
    )
    b.mc(
        1,
        r"A weight vector minimizes the empirical risk on the training rows. The population risk is the expected loss of a fresh draw from the same population. What follows?",
        [
            "The weight vector need not minimize the expected loss of a fresh draw.",
            "The weight vector minimizes the expected loss of a fresh draw.",
            "The empirical risk equals the fresh expected loss at every weight vector.",
            "The gradient of the empirical risk equals the gradient of the loss on the first training row.",
        ],
        0,
        r"The training average and the expectation of a fresh draw are different functions of the weights. A minimizer of one need not minimize the other. They are not equal at every weight vector. The gradient of the average is the average of the per-example gradients, not automatically the first row's gradient.",
    )
    b.order(
        2,
        r"Put these steps in the order that builds the gradient of the empirical risk from per-example gradients. The empirical risk is the average of the training losses.",
        [
            "Compute the gradient of the loss on each training row.",
            "Add those gradient vectors together.",
            "Divide that sum by the number of rows.",
            "Use the quotient as the gradient of the empirical risk.",
        ],
        r"The sum is a sum of the per-example gradients, so those gradients come first. The quotient divides that sum, so the addition comes before the division. The gradient of the average is defined to be that quotient, so it is named last. Dividing before adding would divide each vector by the row count and still need a sum, which is a different order than the one stated here, and skipping the division returns the gradient of the sum rather than of the average.",
    )
    b.num(
        2,
        r"Three training rows have scalar per-example loss gradients 2, 3, and 7. The gradient of the empirical risk is the average of the per-example gradients. What is that average?",
        4,
        "(unitless)",
        r"The sum is \(2+3+7 = 12\). The average over 3 rows is \(12/3 = 4\). The sum 12 is the gradient of the total loss, not of the average. The middle value 3 is one term. The average is 4, which is none of the three terms.",
    )
    b.num(
        2,
        r"Three training rows have losses 2, 4, and 6. The empirical risk is their average. At the same predictor, the expected loss of a fresh draw from the population is 9. How much larger is that fresh expected loss than the empirical risk?",
        5,
        "(unitless)",
        r"The empirical risk is \((2+4+6)/3 = 4\). The fresh expected loss exceeds it by \(9 - 4 = 5\). Subtracting the sum 12 from 9 answers a different comparison. Using only the first loss, \(9 - 2 = 7\), ignores the other two rows.",
    )
    b.sym(
        3,
        r"The sum of the training losses is \(s\), and the number of training rows is \(n\). The empirical risk is the average of those losses. Write the empirical risk in \(s\) and \(n\).",
        "s/n",
        {"s": (0.4, 8), "n": (0.5, 5)},
        r"The average divides the sum by the row count, so the empirical risk is \(s/n\)."
        "\n"
        r"• \(s\cdot n\) multiplies by the row count."
        "\n"
        r"• \(n/s\) inverts the ratio."
        "\n"
        r"• \(s\) is the total loss, not the average.",
        ["s/(n)"],
    )
    b.mc(
        3,
        r"Each training row is equally likely, and one row is drawn from the training sample with that uniform distribution. The expectation of a random variable is the sum of each value times its probability. The loss of the drawn row is the random variable. Which statement is true?",
        [
            "The expected value of the drawn row's loss equals the expected loss of a fresh draw from the population.",
            "The expected value equals the loss on the first row only.",
            "The expected value equals the sum of the training losses, with no division.",
            r"The expected value equals the empirical risk, because each row has probability \(1/n\) and the expectation is the average.",
        ],
        3,
        r"With probability \(1/n\) on each of \(n\) rows, the expectation is \((1/n)\) times the sum of the losses, which is the empirical risk. A fresh draw from the population can use a different distribution, so its expectation is not this average. The first row is one term. The sum without division is \(n\) times the expectation.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The empirical risk is the average of the training losses. The losses are 3, 5, and 7.",
        [
            r"The sum of the three losses is 15.",
            r"The training sample has 3 rows.",
            r"The empirical risk is \(15\cdot 3 = 45\).",
            r"The gradient of the empirical risk is the average of the per-example gradients.",
        ],
        2,
        r"The sum 15 and the row count 3 are right. The average divides, so the empirical risk is \(15/3 = 5\), not the product 45. The last step is the matching fact about the gradient of an average, and it is true.",
        reasons=[
            "The average divides the sum by 3, so the empirical risk is 5.",
            "The sum of 3, 5, and 7 is 16, so the first step already failed.",
            "The empirical risk is the product of the sum and the row count, so 45 is right.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about empirical risk are true? Select every true statement.",
        [
            "The empirical risk is the average of the losses on the training rows.",
            "Its gradient is the average of the per-example gradients.",
            "A minimizer of the empirical risk need not minimize the expected loss of a fresh draw from the population.",
            "By definition, the empirical risk is the expected loss of a fresh population draw.",
            "The row count cancels, so the empirical risk equals the sum of the training losses.",
        ],
        [0, 1, 2],
        r"The empirical risk is the training average, and the gradient of that average is the average of the gradients. Minimizing the training average need not minimize the fresh expectation. The fresh expectation is a different function. Dropping the division by the row count leaves the total loss, not the average.",
        preview=prev,
    )
    b.num(
        4,
        r"Four training rows have losses 1, 3, 5, and 7. The figure shows those losses as bars. One row is drawn uniformly from these four. The expectation of a uniform draw is the average of the four losses, and that average is the empirical risk. What is that common value?",
        4,
        "(unitless)",
        r"The sum is \(1+3+5+7 = 16\). The average over 4 rows is \(16/4 = 4\). Because the draw is uniform, each row has probability \(1/4\), and the expected loss of the drawn row equals this same average. The sum 16 is four times the expectation. The middle pair averages to \((3+5)/2 = 4\) on its own, and the outer pair averages to \((1+7)/2 = 4\) on its own, so each pair matches the average of all four.",
        fig_r4,
        alt_r4,
        prev,
        version=2,
    )
    b.mc(
        4,
        r"Which vector is the gradient of the empirical risk?",
        [
            "The gradient of the loss on the first training row only.",
            "The average of the per-example gradients.",
            "The per-example gradient with the largest Euclidean norm.",
            "The empirical risk itself, a single number, used as the step direction.",
        ],
        1,
        r"Differentiating a finite average gives the average of the derivatives, so the gradient of the empirical risk is the average of the per-example gradients. The first row and the longest row are single terms. The empirical risk is a scalar summary of the losses. It is not itself the vector that a descent step subtracts.",
        preview=prev,
    )
    b.save()
    return b


def sec(heading, body, fig=None, alt=None):
    item = {"heading": heading, "body_md": body}
    if fig is not None:
        item["figure"] = fig
        item["figure_alt"] = alt
    return item


def explainers():
    sigmoid = sigmoid_fig()
    log_fig = scatter([(0, math.log(5), "q")], "worked feature point")
    bound_fig = boundary_fig(5, 12, -1, (1, 1, "p"), "worked boundary and point", pad=2.2)
    grad_fig = scatter([(12, 12, "y=1")], "worked feature point")
    risk_fig = bars([("8", 8), ("8", 8), ("14", 14)], "worked training losses")

    save_explainer(
        "logistic-regression",
        "Logistic regression",
        [
            sec(
                "The idea",
                r"A logistic model assigns a probability to a binary label. Each training row carries a label that is either 0 or 1, and a feature vector of real numbers. A weight vector has one entry per feature. The score of a row is the sum of weight times feature, plus a bias. That sum is the linear combination of the features. The bias is the weight on an extra feature that always equals 1.",
            ),
            sec(
                "Key equations",
                r"The exponential \(\exp\) is always positive, \(\exp(0) = 1\), and \(\exp(-z) = 1/\exp(z)\). The natural logarithm \(\log\) is its inverse: \(\log(\exp(z)) = z\), \(\log 1 = 0\), and \(\log\) of a number strictly between 0 and 1 is negative. The probability of label 1 is the sigmoid of the score \(z\),"
                "\n\n"
                r"\[\sigma(z) = \frac{1}{1+\exp(-z)}.\]"
                "\n\n"
                r"Then \(1-\sigma(z) = \sigma(-z)\), and \(\sigma(0) = 1/2\). The figure draws this curve and marks no chosen score. The observed label has probability \(\sigma(z)\) when the label is 1 and \(1-\sigma(z)\) when the label is 0. Independent rows have likelihood equal to the product of those probabilities. Because \(\log\) is increasing, maximizing the product minimizes the average of the negative logs. That average is the training loss. The second derivative in the score, \(\sigma(z)(1-\sigma(z))\), is nonnegative, and the score is linear in the weights, so the average loss is convex in the weights. A local minimizer is a global minimizer. It need not be unique.",
                sigmoid,
                "A smooth curve that rises from near zero toward one as the score increases. No height is marked at a chosen score.",
            ),
            sec(
                "Worked example",
                r"Weights are \((0,1)\), the bias is 0, and the features are \((0, \log 5)\). The score is \(\log 5\). Then \(\exp(-\log 5) = 1/5\), and the probability of label 1 is \(1/(1+1/5) = 5/6\), which equals 0.833333. The figure shows the feature point and not this probability. If the observed label is 1, the loss on the row is \(-\log(5/6) = \log(6/5)\), which equals 0.182322. Averaging two such equal losses leaves the same number. Replacing the loss by the squared gap between the label and the probability is a different training objective.",
                log_fig,
                "One filled point in the feature plane. No probability is marked.",
            ),
            sec(
                "Pitfalls",
                r"Putting \(\exp(z)\) in the denominator instead of \(\exp(-z)\) computes the probability of label 0. A probability above 1 means the reciprocal was skipped. The loss uses the probability of the observed label, not always the probability of label 1. A probability of 0.7 on a label of 1 is on the correct side of \(1/2\) and still has a positive loss. A finite score never makes the sigmoid exactly 0 or exactly 1. If the rows are linearly separable, scaling the weights can drive the average loss toward 0 without the loss attaining a minimum at any finite weight vector.",
            ),
            sec(
                "Where this leads",
                r"The predicted label flips where the score is zero, on a hyperplane. The Euclidean distance from a point to that hyperplane is the absolute score divided by the Euclidean norm of the weights. Training still needs a derivative: the gradient of the average loss is the average of (predicted probability minus label) times the feature vector, and that equation has no closed-form zero in general.",
            ),
        ],
    )
    save_explainer(
        "logistic-decision-boundary",
        "The logistic decision boundary",
        [
            sec(
                "The idea",
                r"The logistic probability of label 1 exceeds \(1/2\) exactly when the linear score is positive, and it is below \(1/2\) exactly when the score is negative. The predicted label therefore flips where the score is zero. For a weight vector that is not zero, that set is a hyperplane in the features: a line in two dimensions, a plane in three, and the same kind of flat set in higher dimensions.",
            ),
            sec(
                "Key equations",
                r"Write the score as \(w\cdot x + b\). The Euclidean norm \(\lVert w\rVert\) is the square root of the sum of the squares of the entries of \(w\). If \(w\cdot x_1 + b = 0\) and \(w\cdot x_2 + b = 0\), then \(w\cdot(x_2-x_1) = 0\), so \(w\) is perpendicular to every direction that stays inside the hyperplane. The unit vector \(w/\lVert w\rVert\) is a unit normal. Moving from a point on the hyperplane along that unit normal by the signed amount \((w\cdot x+b)/\lVert w\rVert\) reaches \(x\). The Euclidean distance is the absolute value"
                "\n\n"
                r"\[\frac{|w\cdot x+b|}{\lVert w\rVert},\]"
                "\n\n"
                r"provided \(\lVert w\rVert > 0\). The figure uses the worked numbers below and does not print this quotient. Multiplying \(w\) and \(b\) by a positive constant multiplies the score and the norm by the same constant, so the hyperplane and the distances stay the same. The probabilities change, because the sigmoid is not linear.",
                bound_fig,
                "A straight line and one filled point. No length is marked.",
            ),
            sec(
                "Worked example",
                r"Weights are \((5,12)\), the bias is \(-1\), and the point is \((1,1)\). The score is \(5+12-1 = 16\). The norm is \(\sqrt{25+144} = 13\). The distance is \(16/13\), which equals 1.23077. The score is positive, so the predicted label is 1 and the probability of label 1 is the sigmoid of 16, which is close to 1 and is not equal to the distance. Dividing 16 by \(13^2\) would use the squared norm.",
            ),
            sec(
                "Pitfalls",
                r"A negative score still has a positive distance. Dropping the absolute value can return a negative number, and a Euclidean distance is not negative. Dividing by \(\lVert w\rVert^2\), or by the sum of absolute values of the weights, is a different formula. If the weight vector is zero, the score is the constant bias and there is no hyperplane to measure unless that constant is zero, in which case every point is a zero of the score. Multiplying the weights and the bias by \(-1\) flips every label and leaves the distances unchanged.",
            ),
            sec(
                "Where this leads",
                r"Knowing the side of the hyperplane does not by itself produce the weights. The average negative log likelihood is convex in the weights, and its gradient is the average of (predicted probability minus label) times the feature vector. A descent step subtracts a positive multiple of that gradient. The distance above is a geometric reading of the score. It is not that gradient.",
            ),
        ],
    )
    save_explainer(
        "logistic-regression-gradient",
        "Gradient of the logistic loss",
        [
            sec(
                "The idea",
                r"The training loss is the average, over the rows, of the negative natural log of the probability of the observed label. The probability of label 1 is the sigmoid of a linear score. There is no general closed-form weight vector that sets the gradient of this average to zero, because the probability depends on the weights through the sigmoid. A minimizer, when one is sought, is computed by an iterative method.",
            ),
            sec(
                "Key equations",
                r"Let \(z\) be the score and \(\sigma(z)\) the probability of label 1. The derivative of \(\sigma\) is \(\sigma(z)(1-\sigma(z))\). For label \(y\), the row loss is \(-y\log\sigma(z) - (1-y)\log(1-\sigma(z))\). Differentiating in \(z\) cancels to \(\sigma(z) - y\). The score of a scalar weight is the weight times the feature \(x\), so the chain rule multiplies by \(x\). For a weight vector the same factor multiplies the feature vector. On \(n\) rows the gradient of the average loss is"
                "\n\n"
                r"\[\frac{1}{n}\sum_{i=1}^{n}(\sigma(z_i)-y_i)\, x_i.\]"
                "\n\n"
                r"A descent step subtracts a positive step length times this gradient. The figure shows the single feature point of the worked row and does not draw the gradient. The derivative with respect to the bias is the same average of \((\sigma(z_i)-y_i)\), because the bias is the weight on a feature that equals 1.",
                grad_fig,
                "One filled point in the feature plane. No arrow is drawn.",
            ),
            sec(
                "Worked example",
                r"One row has features \((12,12)\), label 1, and predicted probability \(0.75\). The factor is \(0.75-1 = -0.25\). Times the feature vector, the gradient contribution is \((-3,-3)\). With one row, the average is that same vector. A step length of \(0.1\) subtracts \(0.1\cdot(-3,-3)\), so both weights increase by \(0.3\). The opposite factor, label minus probability, would have decreased the weights and pushed the probability of label 1 downward.",
            ),
            sec(
                "Pitfalls",
                r"The subtraction is probability minus label, not label minus probability. Forgetting the feature leaves a scalar. Forgetting to divide by the number of rows differentiates the sum of the losses rather than the average. Adding the gradient, instead of subtracting it, increases the loss when the step length is positive. If a hyperplane already separates the labels, the loss can keep falling as the weights grow, and a finite zero of the gradient need not exist. Convexity still says that any local minimizer is global. It does not say the minimizer is unique.",
            ),
            sec(
                "Where this leads",
                r"The vector just formed uses every training row. A later step can draw one row, or a small batch of rows, and use that term in place of the average. If the row is drawn uniformly, the expected value of its gradient equals the full average, because the expectation of a uniform draw is the average. One draw itself is not the average. The empirical risk is the general name of an average training loss, and this gradient is that idea specialized to the logistic negative log likelihood.",
            ),
        ],
    )
    save_explainer(
        "empirical-risk",
        "Empirical risk",
        [
            sec(
                "The idea",
                r"A loss scores one prediction against one label. It is a nonnegative number for the losses used here, and the training sample is a finite list of rows. The empirical risk of a predictor is the average of the losses on those rows. The expectation of a random variable is the sum of each value times its probability. Those two sentences are the whole definition.",
            ),
            sec(
                "Key equations",
                r"If a row index is drawn uniformly from \(n\) training rows, each row has probability \(1/n\). The expected loss of that drawn row is"
                "\n\n"
                r"\[\frac{1}{n}\sum_{i=1}^{n} \ell_i.\]"
                "\n\n"
                r"That is the empirical risk. The bars in the figure are the worked losses 8, 8, and 14, and the average is not printed on them. A fresh pair drawn from the population has its own expectation. Nothing forces that population expectation to equal the training average. The derivative of a finite sum is the sum of the derivatives, so the gradient of the average is the average of the per-example gradients. A weight vector that minimizes the training average need not minimize the fresh expectation.",
                risk_fig,
                "Three bars for three training losses. The average is not marked.",
            ),
            sec(
                "Worked example",
                r"The training losses are 8, 8, and 14. Their sum is 30 and the empirical risk is \(30/3 = 10\). The per-example gradients are the scalars 11, 11, and 17. Their average is \(39/3 = 13\), and that average is the derivative of the empirical risk. At the same predictor, a fresh draw has expected loss 18. The fresh value exceeds the empirical risk by 8. Minimizing the training average does not by itself make 18 as small as possible.",
            ),
            sec(
                "Pitfalls",
                r"Do not drop the division by the number of rows. The sum of the losses is \(n\) times the empirical risk. Do not replace the average by the largest loss, or by the first row alone. Do not treat the training average as the definition of the fresh expected loss. A uniform draw from the training rows really does have expectation equal to the empirical risk. A fresh population draw is a different experiment. The gradient of the average is the average of the gradients, not the gradient of one preferred row, and not the scalar empirical risk used as if it were a direction.",
            ),
            sec(
                "Where this leads",
                r"A full gradient step subtracts a positive step length times the average of the per-example gradients. A later method draws one row uniformly and steps using that row's gradient instead. The expected value of the drawn gradient equals the full average. The drawn gradient on a single try is still random, so the step length is often reduced as the updates continue. The logistic average negative log likelihood is one empirical risk. Its per-example gradient is (predicted probability minus label) times the feature vector.",
            ),
        ],
    )


def main():
    assert show(1 / (1 + math.exp(2))) == "0.119203"
    assert show(math.log(2)) == "0.693147"
    assert show(5 / 6) == "0.833333"
    assert show(math.log(6 / 5)) == "0.182322"
    assert show(16 / 13) == "1.23077"
    assert abs((0.75 - 1) * 12 - (-3)) < 1e-12
    publish_graph()
    banks = [bank_logistic(), bank_boundary(), bank_gradient(), bank_empirical()]
    explainers()
    snippets = {
        "logistic-regression": "0.833333",
        "logistic-decision-boundary": "1.23077",
        "logistic-regression-gradient": "(-3,-3)",
        "empirical-risk": "8, 8, and 14",
    }
    for b in banks:
        deep = sum(1 for q in b.qs if q["type"] in DEEP_TYPES)
        need = deep_quota(len(b.qs))
        if deep < need:
            raise SystemExit(f"{b.sid} deep {deep} < {need}")
        for q in b.qs:
            if snippets[b.sid] in q.get("prompt", ""):
                raise SystemExit(f"{q['id']} contains the worked token")
        print(f"{b.sid}: deep {deep}/{len(b.qs)}")
    for sid in IDS:
        path = os.path.join(ROOT, "skilltree", "explainers", sid + ".json")
        sections = json.load(open(path, encoding="utf-8"))["sections"]
        n = words(sections)
        print(f"  {sid} explainer words {n}")
        if not 250 <= n <= 500:
            raise SystemExit(f"{sid} explainer has {n} words")
        headings = [s["heading"] for s in sections]
        if headings != [
            "The idea",
            "Key equations",
            "Worked example",
            "Pitfalls",
            "Where this leads",
        ]:
            raise SystemExit(f"{sid} headings {headings}")
        if snippets[sid] not in sections[2]["body_md"]:
            raise SystemExit(f"{sid} worked example missing {snippets[sid]}")


if __name__ == "__main__":
    main()
