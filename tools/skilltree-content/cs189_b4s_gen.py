#!/usr/bin/env python3
"""Generate CS 189 batch cs189-b4s banks and explainers.

Skills: dropout, weight-decay, convolutional-layer, pooling-layer,
scaled-dot-product-attention, multi-head-attention, positional-encoding.

Closed-form answers live here. skilltree/verify_cs189_b4s.py recomputes the
numeric ones and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value the previous step just produced, so swapping an adjacent pair leaves the
procedure incorrect. Parallel head maps are one step, not an order between heads.
The mask multiply and the 1/p scale commute, so that pair is not used as an order.

Diagrams are attached only where the stem names the drawn cells, grid, or bars.
Formula-only stems have no figure. Alt text does not state the graded number.
Worked-example result tokens are disjoint from that skill's stems.

Prerequisite facts taught inside the explainers, because those skills are still
coming soon: expectation of a mask, independence as a product of probabilities,
the dot product, exp and ln, and the unflipped window sum. The gradient step
for a penalty is defined here as well. Ridge regression is already a skill, and
this batch uses it only as the same sum of squares on a loss that need not be
linear least squares.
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
from figlib import b2b_arrow, b2b_box, b2b_rect, b2b_svg, b2b_text
from figure_bounds import geometry_message

IDS = [
    "dropout",
    "weight-decay",
    "convolutional-layer",
    "pooling-layer",
    "scaled-dot-product-attention",
    "multi-head-attention",
    "positional-encoding",
]

VIDEOS = {
    "dropout": {
        "url": "https://www.youtube.com/watch?v=ARq74QuavAo",
        "title": "Dropout: randomly keeping or zeroing hidden units during training",
    },
    "weight-decay": {
        "url": "https://www.youtube.com/watch?v=vGFW6-UkDqM",
        "title": "Weight decay: a squared penalty that shrinks the weights",
    },
    "convolutional-layer": {
        "url": "https://www.youtube.com/watch?v=KTB_OFoAQcc",
        "title": "A convolutional layer: one local filter reused across channels",
    },
    "pooling-layer": {
        "url": "https://www.youtube.com/watch?v=KKmCnwGzSv8",
        "title": "Pooling: replacing a window by its maximum or its average",
    },
    "scaled-dot-product-attention": {
        "url": "https://www.youtube.com/watch?v=c4vxarctsdA",
        "title": "Scaled dot-product attention: scores, a softmax, and values",
    },
    "multi-head-attention": {
        "url": "https://www.youtube.com/watch?v=HQn1QKQYXVg",
        "title": "Multi-head attention: several maps mixed by one output matrix",
    },
    "positional-encoding": {
        "url": "https://www.youtube.com/watch?v=IHu3QehUmrQ",
        "title": "Position in an attention model: making the result depend on order",
    },
}

PREV = {
    "dropout": ["weight-decay"],
    "weight-decay": ["convolutional-layer"],
    "convolutional-layer": ["pooling-layer"],
    "pooling-layer": ["scaled-dot-product-attention"],
    "scaled-dot-product-attention": ["multi-head-attention", "positional-encoding"],
    "multi-head-attention": ["positional-encoding"],
    "positional-encoding": ["next-token-prediction"],
}


def guard(svg):
    msg = geometry_message(ET.fromstring(svg))
    if msg:
        raise ValueError(msg)
    return svg


def show(x):
    return format(g(x), ".6g")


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


def parallel_heads(title):
    """Two heads side by side in time, each with its own arrow into one mix.

    A left-to-right chain would draw head A feeding head B. These heads do not.
    """
    w, h = 360, 128
    bw, bh = 96, 36
    ax, ay = 16, 16
    bx, by = 16, 76
    mx, my = 244, 46
    body = b2b_box(ax, ay, bw, bh, "head A")
    body += b2b_box(bx, by, bw, bh, "head B")
    body += b2b_box(mx, my, bw, bh, "mix")
    body += b2b_arrow(ax + bw + 2, ay + bh / 2, mx - 2, my + 10)
    body += b2b_arrow(bx + bw + 2, by + bh / 2, mx - 2, my + bh - 10)
    return guard(b2b_svg(w, h, body, title))


def cells(rows, title):
    """rows is a list of (side label, list of cell strings)."""
    cw, ch = 44, 34
    lab_w = 62
    n = max(len(vals) for _, vals in rows)
    width = lab_w + cw * n + 18
    height = 18 + len(rows) * (ch + 12) + 8
    body = ""
    for r, (label, vals) in enumerate(rows):
        y = 16 + r * (ch + 12)
        body += b2b_text(10, y + 22, label, anchor="start", size=12)
        for c, val in enumerate(vals):
            x = lab_w + c * cw
            body += b2b_rect(x, y, cw - 8, ch)
            body += b2b_text(x + (cw - 8) / 2, y + 22, val, size=14)
    return guard(b2b_svg(width, height, body, title))


def grid(rows, title):
    ch, cw = 34, 40
    rcount, ccount = len(rows), len(rows[0])
    x0, y0 = 16, 16
    width = x0 + cw * ccount + 16
    height = y0 + ch * rcount + 16
    body = ""
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            x = x0 + j * cw
            y = y0 + i * ch
            body += b2b_rect(x, y, cw - 6, ch - 6)
            body += b2b_text(x + (cw - 6) / 2, y + 20, val, size=14)
    return guard(b2b_svg(width, height, body, title))


def bars(pairs, title, xlabel, ylabel, w=300, h=190):
    left, right, top, bot = 48, w - 22, 28, h - 36
    peak = max(abs(ht) for _, ht in pairs) or 1
    n = len(pairs)
    gap = (right - left) / n
    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, xlabel, anchor="end", size=11)
    body += b2b_text(left + 8, 16, ylabel, anchor="start", size=11)
    for i, (lab, ht) in enumerate(pairs):
        cx = left + gap * (i + 0.5)
        bh = (bot - top - 18) * (abs(ht) / peak)
        bw = gap * 0.42
        x = cx - bw / 2
        y = bot - bh
        body += b2b_rect(x, y, bw, max(bh, 1), fill=True)
        body += b2b_text(cx, max(y - 8, 18), lab, size=12)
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


def bank_dropout():
    b = Bank("dropout")
    prev = PREV["dropout"]
    # Kept 4 scaled by 1/0.5, dropped 10. Sum 8.
    kept = 4 * (1 / 0.5) + 0 * 10
    assert kept == 8 and show(kept) == "8"
    # Masks keep, drop, keep on 2, 5, 8 with p = 1/2. Sum 4 + 0 + 16.
    triple = 2 * 2 + 0 + 8 * 2
    assert triple == 20 and show(triple) == "20"
    both = 0.5 * 0.5
    assert show(both) == "0.25"
    # Both kept, p = 1/2, values 3 and 6. Sum 6 + 12.
    pair = 3 * 2 + 6 * 2
    assert pair == 18 and show(pair) == "18"
    fig_pair = cells(
        [("value", ["4", "10"]), ("mask", ["keep", "drop"])],
        "two hidden units, one kept and one dropped",
    )
    alt_pair = "Two cells labeled 4 and 10. The first mask says keep and the second says drop. The scaled sum is not written."
    fig_three = cells(
        [("value", ["2", "5", "8"]), ("mask", ["keep", "drop", "keep"])],
        "three hidden units and their keep decisions",
    )
    alt_three = "Three cells labeled 2, 5, and 8, with masks keep, drop, and keep. The scaled sum is not written."
    fig_both = cells(
        [("value", ["3", "6"]), ("mask", ["keep", "keep"])],
        "two hidden units that are both kept",
    )
    alt_both = "Two cells labeled 3 and 6. Both masks say keep. The scaled sum is not written."

    b.mc(
        1,
        r"Inverted dropout keeps a hidden unit with probability \(p\) during training and scales a kept unit by \(1/p\). What does the same layer do at prediction time?",
        [
            r"It drops each unit with probability \(p\) and scales the kept units by \(1/p\).",
            r"It multiplies every unit by \(p\) and drops none.",
            "It keeps every unit and applies no extra scale.",
            r"It multiplies every unit by \(1/p\) and drops none.",
        ],
        2,
        r"Inverted dropout puts the \(1/p\) scale on the training step. At prediction time every unit is kept and that scale is not applied, so the output is the unmasked value. Scaling by \(p\) only at prediction is the other convention. Dropping units at prediction, or scaling by \(1/p\) there, would change the expectation the training scale was built to match.",
    )
    b.num(
        1,
        r"Inverted dropout multiplies a kept unit by \(1/p\) and replaces a dropped unit by 0. Here \(p = 1/2\). The drawing shows values 4 and 10, with the first unit kept and the second dropped. What is the sum of the two training outputs?",
        kept,
        "(unitless)",
        r"The scale is \(1/(1/2) = 2\). The kept output is \(4 \cdot 2 = 8\) and the dropped output is 0. The sum is 8. Adding the raw values gives 14, which ignores the mask. Scaling the dropped unit as well gives \(8 + 20 = 28\), which treats a drop as a keep.",
        fig_pair,
        alt_pair,
    )
    b.mc(
        1,
        r"A keep mask equals 1 with probability \(p\) and equals 0 otherwise. The training output is the mask times the hidden value, divided by \(p\). Why is the divisor \(p\)?",
        [
            "So the expected training output equals the unmasked hidden value.",
            r"So the expected training output equals the unmasked value divided by \(p\).",
            "So prediction can drop the same units the training step dropped.",
            r"So the expectation of the mask itself becomes \(1/p\).",
        ],
        0,
        r"The expectation of a random variable is the sum of each value times its probability. The mask has expectation \(1 \cdot p + 0 \cdot (1-p) = p\). Dividing by \(p\) therefore leaves the expected output equal to the hidden value. Leaving the divisor out makes the expectation \(p\) times the hidden value. The mask expectation stays \(p\). It does not become \(1/p\). Prediction does not replay the training drops.",
    )
    b.order(
        2,
        r"Put these steps in the order that applies inverted dropout to one hidden unit. The hidden value is 6 and the keep probability is \(1/2\). On this step the unit is kept.",
        [
            "Identify the current step as a training step rather than a prediction step.",
            "Because the step is training, draw the keep decision. The draw on this step is keep.",
            r"Because the draw is keep, multiply the hidden value 6 by \(1/(1/2)\), producing 12.",
            "Forward that product 12. Prediction will not reuse 12, because prediction applies no extra scale.",
        ],
        r"The keep draw happens only because the step is training, so the mode comes first. The scale is applied to the draw just obtained, so the product cannot precede the draw. The forwarded value is that product, so it is last. Drawing before the mode is known would also draw at prediction time, which this procedure does not do. Multiplying by the scale and by the mask commute when the mask is 1, which is why those two factors are one step rather than an order.",
    )
    b.num(
        2,
        r"Inverted dropout uses \(p = 1/2\). The drawing shows values 2, 5, and 8 with masks keep, drop, and keep. A kept unit is multiplied by \(1/p\) and a dropped unit becomes 0. What is the sum of the three training outputs?",
        triple,
        "(unitless)",
        r"The scale is 2. The outputs are \(2 \cdot 2 = 4\), 0, and \(8 \cdot 2 = 16\). The sum is 20. Summing the raw values gives 15. Treating the middle unit as kept gives \(4 + 10 + 16 = 30\).",
        fig_three,
        alt_three,
    )
    b.num(
        2,
        r"Two hidden units are each kept with probability \(1/2\), and the two keep decisions are independent. For independent decisions, the probability both occur is the product of the two probabilities. What is the probability that both units are kept?",
        both,
        "(unitless)",
        r"The product is \((1/2) \cdot (1/2) = 1/4\), which equals 0.25. Adding the probabilities gives 1, and that sum is not the probability both are kept. The probability that one particular unit is kept is 0.5, which stops after a single factor.",
    )
    b.sym(
        3,
        r"The hidden value is named h, the keep probability is named p, and the realized mask is named m. Inverted dropout outputs m times h, divided by p. Write that training output in m, h, and p.",
        "m*h/p",
        {"m": (0.0, 1.0), "h": (0.5, 4.0), "p": (0.2, 0.9)},
        r"The training output is \(m h / p\)."
        "\n• m*h drops the scale."
        "\n• h/p ignores the mask."
        "\n• m*p*h multiplies by the keep probability instead of dividing by it.",
        alternates=["(m/p)*h", "h*m/p", "m*(h/p)"],
    )
    b.mc(
        3,
        r"One convention multiplies by \(p\) only at prediction time and does not scale during training. Which statement is inverted dropout, the convention used here?",
        [
            r"Scale by \(p\) during training and by \(1/p\) at prediction.",
            r"Scale by \(p\) at prediction and do not scale during training.",
            "Drop units at prediction time and keep every unit during training.",
            r"Scale by \(1/p\) during training and do not scale at prediction.",
        ],
        3,
        r"Inverted dropout puts \(1/p\) on the training outputs and leaves prediction unscaled. The other convention does the opposite: no training scale, and a factor \(p\) at prediction. Dropping units at prediction is neither convention.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The keep probability is \(1/2\), the hidden value is 8, and this training step keeps the unit.",
        [
            "This step is a training step, and the unit was kept.",
            r"Inverted dropout multiplies a kept training unit by \(1/p\), and here \(1/p = 2\).",
            r"The training output is \(8 \cdot 2 = 16\).",
            "At prediction time the same unit is multiplied by 2 again, because the training scale stays on.",
        ],
        3,
        r"The first three steps match inverted dropout on a kept training unit: the output is 16. Prediction keeps the unit and does not multiply by 2. The prediction output is 8. Leaving the training scale on at prediction would apply \(1/p\) twice.",
        reasons=[
            "Prediction keeps every unit and does not apply the training scale.",
            "A kept training unit outputs 0, so the third step already failed.",
            "The scale 1/p equals 1/2 here, so the second step already failed.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about inverted dropout are true? Select every true statement.",
        [
            r"During training, each hidden unit is kept independently with probability \(p\).",
            r"A kept training unit is multiplied by \(1/p\), and a dropped unit outputs 0.",
            "At prediction time every unit is kept, with no extra scale.",
            r"At prediction time every unit is multiplied by \(p\).",
        ],
        [0, 1, 2],
        r"Training keeps units independently with probability \(p\), scales a kept unit by \(1/p\), and zeros a dropped unit. Prediction keeps every unit and does not apply that scale. Multiplying by \(p\) at prediction is the other convention.",
        preview=prev,
    )
    b.num(
        4,
        r"Inverted dropout uses \(p = 1/2\). The drawing shows values 3 and 6, and both units are kept. Each kept unit is multiplied by \(1/p\). What is the sum of the two training outputs?",
        pair,
        "(unitless)",
        r"The scale is 2. The outputs are \(3 \cdot 2 = 6\) and \(6 \cdot 2 = 12\). The sum is 18. The sum of the raw values is 9. Using the scale \(p = 1/2\) instead of \(1/p\) gives \(1.5 + 3 = 4.5\).",
        fig_both,
        alt_both,
        preview=prev,
    )
    b.mc(
        4,
        r"The mask equals 1 with probability \(p\) and equals 0 otherwise. Its expectation is the sum of each value times its probability. Which statement follows?",
        [
            r"The expectation of the mask is \(1/p\).",
            r"The expectation of the mask is \(p\), so dividing the masked value by \(p\) makes the expected training output equal the unmasked value.",
            "The expectation of the mask is 0, because the mask can be 0.",
            "The expectation of the mask is 1, because a kept unit is fully on.",
        ],
        1,
        r"The expectation is \(1 \cdot p + 0 \cdot (1-p) = p\). It is not 0, not 1, and not \(1/p\). Dividing by that expectation cancels it, which is why the expected training output equals the unmasked value.",
        preview=prev,
    )
    b.save()
    return b


def bank_weight():
    b = Bank("weight-decay")
    prev = PREV["weight-decay"]
    order_update = (1 - 0.1 * 2) * 4 - 0.1 * 3
    assert abs(order_update - 2.9) < 1e-12
    penalty = (0.2 / 2) * (3 ** 2 + 1 ** 2)
    assert penalty == 1 and show(penalty) == "1"
    updated = (1 - 0.2 * 0.5) * 5 - 0.2 * 1
    assert abs(updated - 4.3) < 1e-12 and show(updated) == "4.3"
    grad_sum = 4 * (2 + (-3))
    assert grad_sum == -4 and show(grad_sum) == "-4"
    # w = (6, 2), g = (1, 3), eta = 0.1, lambda = 5. Sum of new weights is 3.6.
    factor = 1 - 0.1 * 5
    new_sum = (factor * 6 - 0.1 * 1) + (factor * 2 - 0.1 * 3)
    assert abs(factor - 0.5) < 1e-12
    assert abs(new_sum - 3.6) < 1e-12 and show(new_sum) == "3.6"
    fig = bars([("3", 3), ("1", 1)], "two weights in the penalty", "weight", "value")
    alt = "Two bars labeled 3 and 1. The penalty value is not written."

    b.mc(
        1,
        "Weight decay changes the training loss of a network. What does it add?",
        [
            "The sum of the absolute values of the weights.",
            "The square of the data loss, with the weights unused.",
            "A positive multiple of the sum of squares of the weights.",
            "A penalty on the targets, with the weights unused.",
        ],
        2,
        r"The added term is a positive multiple of the sum of squares of the weights. A sum of absolute values is a different penalty. Squaring the data loss, or penalizing the targets, does not shrink the weights.",
    )
    b.num(
        1,
        r"The penalty is \((\lambda/2)\) times the sum of the squares of the weights, with \(\lambda = 0.2\). The drawing shows the weights 3 and 1. What is the penalty?",
        penalty,
        "(unitless)",
        r"The sum of squares is \(9 + 1 = 10\). Half of \(\lambda\) is 0.1, and \(0.1 \cdot 10 = 1\). Dropping the factor \(1/2\) gives \(0.2 \cdot 10 = 2\). Reporting the sum of squares alone gives 10. Reporting \(\lambda\) alone gives 0.2.",
        fig,
        alt,
    )
    b.mc(
        1,
        "Ridge regression adds a squared penalty to a linear least-squares loss and solves the shifted normal equations. Which statement describes weight decay?",
        [
            "It is the same quadratic penalty, on a loss that need not be linear least squares.",
            "It replaces the squared penalty with a sum of absolute values.",
            "It is used only when the data loss is linear least squares.",
            "It deletes the weights and solves for the targets.",
        ],
        0,
        r"The sum of squares is the same kind of penalty ridge uses. The data loss here is the network loss, so the penalty is taken into the gradient step instead of into a linear solve. It is not a sum of absolute values, and it does not require the data loss to be linear least squares.",
    )
    b.order(
        2,
        r"Put these steps in the order of one weight-decay update. The penalty is \((\lambda/2)\) times the square of the weight, so the penalty gradient is \(\lambda\) times the weight. The weight is 4, the data gradient is 3, the step length is 0.1, and \(\lambda = 2\).",
        [
            r"Multiply the step length 0.1 by \(\lambda = 2\), producing 0.2.",
            "Subtract that product from 1, producing the shrink factor 0.8.",
            "Multiply the current weight 4 by that shrink factor, producing 3.2.",
            "Subtract the step length times the data gradient, 0.3, from 3.2, producing 2.9.",
        ],
        r"The shrink factor is 1 minus the step length times \(\lambda\), so that product comes first and the subtraction from 1 comes second. The weight is multiplied by the factor just obtained, so 3.2 cannot precede the factor. The data term 0.3 is then subtracted from 3.2. Subtracting the data term before the shrink, and only then multiplying by 0.8, gives \(0.8 \cdot (4 - 0.3) = 2.96\), which is not this update. The update \((1 - 0.1 \cdot 2) \cdot 4 - 0.1 \cdot 3\) equals 2.9.",
    )
    b.num(
        2,
        r"One weight is 5. The data gradient is 1, the step length is 0.2, and \(\lambda = 0.5\). The penalty is \((\lambda/2)\) times the square, so the update multiplies the weight by \((1 - \eta\lambda)\) and then subtracts \(\eta\) times the data gradient. What is the updated weight?",
        updated,
        "(unitless)",
        r"The product \(\eta\lambda\) is \(0.2 \cdot 0.5 = 0.1\), so the shrink factor is 0.9. The updated weight is \(0.9 \cdot 5 - 0.2 \cdot 1 = 4.3\). Skipping the data term leaves 4.5. Skipping the shrink and only subtracting the data term leaves 4.8. Adding the data term instead of subtracting it gives 4.7.",
    )
    b.num(
        2,
        r"The penalty is \((\lambda/2)\) times the sum of squares, with \(\lambda = 4\). The weights are 2 and \(-3\). The gradient of this penalty is \(\lambda\) times the weight vector. What is the sum of the two entries of that gradient?",
        grad_sum,
        "(unitless)",
        r"The gradient entries are \(4 \cdot 2 = 8\) and \(4 \cdot (-3) = -12\). Their sum is \(-4\), which is also \(\lambda\) times the sum of the weights, \(4 \cdot (2 - 3)\). Dropping \(\lambda\) leaves the sum of the weights, \(-1\). Using \(2\lambda\) because the \(1/2\) was forgotten gives \(-8\).",
    )
    b.sym(
        3,
        r"One weight is named w. The data gradient is named g, the step length is named eta, and the penalty coefficient is named lam. The penalty is (lam/2) times the square of w, so the updated weight is (1 - eta*lam) times w, minus eta times g. Write that updated weight in w, g, eta, and lam.",
        "(1-eta*lam)*w-eta*g",
        {"w": (0.5, 4.0), "g": (-3.0, 3.0), "eta": (0.05, 0.4), "lam": (0.2, 2.0)},
        r"The updated weight is \((1 - \eta\lambda) w - \eta g\)."
        "\n• (1-eta*lam)*w drops the data term."
        "\n• w-eta*g drops the shrink."
        "\n• (1-eta*lam)*w+eta*g adds the data term instead of subtracting it.",
        alternates=["w-eta*(g+lam*w)", "w-eta*g-eta*lam*w", "(1-eta*lam)*w-(eta*g)"],
    )
    b.mc(
        3,
        r"The data gradient on a weight is 0. The coefficient \(\lambda\) is positive, and the step length \(\eta\) satisfies \(0 < \eta\lambda < 1\). The penalty is \((\lambda/2)\) times the square of the weight. What does one update do?",
        [
            "It leaves the weight unchanged, because the data gradient is 0.",
            r"It adds \(\lambda\) times the weight to the weight.",
            "It replaces the weight by the data gradient, which is 0.",
            r"It multiplies the weight by \((1 - \eta\lambda)\), so the weight moves closer to 0.",
        ],
        3,
        r"With a zero data gradient the update is \((1 - \eta\lambda)\) times the weight. That factor is strictly between 0 and 1, so the weight shrinks toward 0. A zero data gradient does not freeze the weight while the penalty is active. Adding \(\lambda\) times the weight would increase it.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The weight is 2, the data gradient is 3, the step length is 0.1, and \(\lambda = 2\). The penalty is \((\lambda/2)\) times the square of the weight.",
        [
            r"The penalty gradient is \(\lambda\) times the weight, which equals 4.",
            "The total gradient is the data gradient plus the penalty gradient, which equals 7.",
            r"The step length times that total gradient equals \(0.1 \cdot 7 = 0.7\).",
            r"The updated weight is \(2 + 0.7 = 2.7\), because the penalty pushes the weight up.",
        ],
        3,
        r"The penalty gradient, the total gradient 7, and the step 0.7 are right. The update subtracts that step. The new weight is \(2 - 0.7 = 1.3\), not \(2.7\). The penalty pulls the weight toward 0. It does not push a positive weight further up.",
        reasons=[
            "The update subtracts the step, so the new weight is 1.3, not 2.7.",
            "The penalty gradient is 2 times lambda times the weight, so the first step already failed.",
            "The data gradient is 3, so adding it to 4 cannot give 7.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about this weight decay are true? The penalty is \((\lambda/2)\) times the sum of squares of the weights. Select every true statement.",
        [
            "The penalty is the same kind of sum of squares that ridge regression adds.",
            "The data loss must be linear least squares.",
            r"The gradient of the penalty is \(\lambda\) times the weight vector.",
            r"If the data gradient is 0 and \(0 < \eta\lambda < 1\), the weight moves closer to 0.",
        ],
        [0, 2, 3],
        r"The sum of squares matches the ridge penalty, but the data loss need not be linear least squares. The factor \(1/2\) makes the penalty gradient \(\lambda\) times the weight. A zero data gradient still multiplies the weight by \((1 - \eta\lambda)\), which shrinks it when that factor is between 0 and 1.",
        preview=prev,
    )
    b.num(
        4,
        r"Two weights are 6 and 2. The data gradients are 1 and 3. The step length is 0.1 and \(\lambda = 5\). The penalty is \((\lambda/2)\) times the sum of squares, so each weight is multiplied by \((1 - \eta\lambda)\) and then loses \(\eta\) times its data gradient. What is the sum of the two updated weights?",
        new_sum,
        "(unitless)",
        r"The shrink factor is \(1 - 0.1 \cdot 5 = 0.5\). The updated weights are \(0.5 \cdot 6 - 0.1 \cdot 1 = 2.9\) and \(0.5 \cdot 2 - 0.1 \cdot 3 = 0.7\). Their sum is 3.6. The sum of the old weights is 8. Shrinking without the data term gives \(0.5 \cdot 8 = 4\).",
        preview=prev,
    )
    b.mc(
        4,
        r"The penalty used here is \((\lambda/2)\) times the sum of squares of the weights. Which gradient does that penalty contribute?",
        [
            r"\(2\lambda\) times the weight vector, the gradient one would get if the factor \(1/2\) were omitted.",
            r"\(\lambda\) times the weight vector.",
            r"\(\lambda\) times the data gradient.",
            "The zero vector, because a square has derivative 0.",
        ],
        1,
        r"Differentiating \((\lambda/2) w_i^2\) with respect to \(w_i\) gives \(\lambda w_i\). Omitting the \(1/2\) and still differentiating \(\lambda\) times the sum of squares gives \(2\lambda w_i\). The penalty gradient is not a multiple of the data gradient, and the derivative of a square is not 0.",
        preview=prev,
    )
    b.save()
    return b


def bank_conv():
    b = Bank("convolutional-layer")
    prev = PREV["convolutional-layer"]
    # Input 1, 3, 2, 4. Filter 1, 0, -1. No flip. Two full windows.
    y0 = 1 * 1 + 3 * 0 + 2 * (-1)
    y1 = 3 * 1 + 2 * 0 + 4 * (-1)
    assert (y0, y1) == (-1, -1)
    total = y0 + y1
    assert total == -2 and show(total) == "-2"
    weights = 3 * 3 * 4 * 2
    assert weights == 72 and show(weights) == "72"
    length = (10 - 4) // 2 + 1
    assert length == 4 and show(length) == "4"
    # 3 by 3 input, 2 by 2 filter with 1s on the main diagonal.
    grid_in = ((1, 2, 3), (0, 1, 4), (2, 0, 5))
    outs = []
    for i in range(2):
        for j in range(2):
            outs.append(grid_in[i][j] * 1 + grid_in[i][j + 1] * 0 + grid_in[i + 1][j] * 0 + grid_in[i + 1][j + 1] * 1)
    assert outs == [2, 6, 0, 6]
    grid_sum = sum(outs)
    assert grid_sum == 14 and show(grid_sum) == "14"
    fig = cells(
        [("input", ["1", "3", "2", "4"]), ("filter", ["1", "0", "-1"])],
        "an input row and a filter of width 3",
    )
    alt = "An input row labeled 1, 3, 2, 4 and a filter labeled 1, 0, -1. The window sums are not written."
    fig_grid = grid(
        [["1", "2", "3"], ["0", "1", "4"], ["2", "0", "5"]],
        "a 3 by 3 input",
    )
    alt_grid = "A 3 by 3 grid of inputs. The 2 by 2 window sums are not written."

    b.mc(
        1,
        "A convolutional layer uses one local filter at every spatial position. The image then becomes wider, and the filter stays the same. What happens to the number of weights?",
        [
            "It grows with the number of positions, because each position stores its own filter.",
            "It stays the same, because one filter is reused and the count does not include the number of positions.",
            "It drops to zero, because a convolutional layer has no weights.",
            "It shrinks, because a wider image forces the filter to flip and drop entries.",
        ],
        1,
        r"The same filter is dotted with every window, so the weight count is a property of the filter, the input channels, and the output channels. It does not grow when the image gains positions. The layer does have weights. It does not flip those weights away.",
    )
    b.num(
        1,
        r"The layer dots the filter with each full window and does not flip the filter. Stride is 1. The drawing shows the input 1, 3, 2, 4 and the filter 1, 0, \(-1\). There are two windows that lie fully on the input. What is the sum of the two outputs?",
        total,
        "(unitless)",
        r"The first window is 1, 3, 2 and gives \(1 \cdot 1 + 3 \cdot 0 + 2 \cdot (-1) = -1\). The second window is 3, 2, 4 and gives \(3 \cdot 1 + 2 \cdot 0 + 4 \cdot (-1) = -1\). The sum is \(-2\). Adding the four inputs gives 10. Flipping the filter to \(-1, 0, 1\) gives \(1 + 1 = 2\), which is the signal-style sum, not this layer.",
        fig,
        alt,
    )
    b.mc(
        1,
        "The input shifts one step to the right. Stride is 1, and every window that is scored still lies fully on the input. What happens to those outputs?",
        [
            "They shift one step to the right.",
            "They stay in the same positions, because the filter is shared.",
            "They reverse order, because the layer flips the filter.",
            "They all become 0, because a shift hangs every window off the input.",
        ],
        0,
        r"Where the window still lies fully on the input, a one-step shift of the input shifts the output by one step. Sharing the filter does not pin the outputs in place. This layer does not flip the filter, so it does not reverse the outputs. The stem keeps only windows that still fit, so those outputs are not all zero.",
    )
    b.order(
        2,
        r"Put these steps in the order that evaluates one window. The input window, from the left, is 2, 5, 1. The filter, in stored order, is 1, 0, \(-1\). The layer does not flip the filter.",
        [
            "Read the window in left-to-right order: 2, then 5, then 1.",
            r"Multiply those values by the stored weights 1, 0, and \(-1\), producing the products 2, 0, and \(-1\).",
            "Add those three products, producing 1.",
            "Store 1 as the output of this window. Do not start the next window in this step.",
        ],
        r"The products need the window values, so the read comes first. The sum needs those products, so the addition cannot precede the multiplications. The stored output is that sum, so it is last. Multiplying in flipped order would pair 2 with \(-1\) and produce a different sum. That flipped pairing is not one of these steps.",
    )
    b.num(
        2,
        r"One local filter is 3 by 3. There are 4 input channels and 2 output channels. Each output channel has its own filter on every input channel. How many weights are there? Do not count biases. The image is 32 by 32, and that size does not change the count.",
        weights,
        "(unitless)",
        r"One window has \(3 \cdot 3 = 9\) entries. Times 4 input channels is 36, and times 2 output channels is 72. Multiplying by the \(32 \cdot 32\) positions counts a separate filter at every position, which this layer does not store. Stopping after the input channels gives 36 and drops the output channels. Adding 2 biases gives 74, and the question excludes biases.",
    )
    b.num(
        2,
        r"The input length is \(n = 10\) and the filter width is \(k = 4\). The stride is \(s = 2\), there is no padding, and only full windows are kept. The number of outputs is the greatest integer that does not exceed \((n-k)/s\), plus 1. How many outputs are there?",
        length,
        "(unitless)",
        r"\((10-4)/2 = 3\), and the greatest integer that does not exceed 3 is 3. Adding 1 gives 4. The windows start at offsets 0, 2, 4, and 6. Stopping at 3 drops the final plus 1. Using stride 1 instead gives \(10 - 4 + 1 = 7\).",
    )
    b.sym(
        3,
        r"A window has two inputs, named x0 and x1, and the stored filter has two weights, named w0 and w1. The layer does not flip the filter. The output is x0 times w0, plus x1 times w1. Write that output in x0, w0, x1, and w1.",
        "x0*w0+x1*w1",
        {"x0": (-2.0, 2.0), "w0": (-2.0, 2.0), "x1": (-2.0, 2.0), "w1": (-2.0, 2.0)},
        r"The unflipped window sum is \(x_0 w_0 + x_1 w_1\)."
        "\n• x0*w1+x1*w0 flips the pairing."
        "\n• x0*w0 drops the second input."
        "\n• x0+w0+x1+w1 adds every number instead of forming the two products.",
        alternates=["w0*x0+w1*x1", "x1*w1+x0*w0"],
    )
    b.mc(
        3,
        "A signal convolution flips the second sequence before the window sum. What does this convolutional layer do?",
        [
            "It flips the filter, and the signal sum does not.",
            "It flips the filter, and the signal sum flips it as well.",
            "It dots the filter in stored order. The signal sum flips the second sequence first.",
            "It ignores the filter values, and so does the signal sum.",
        ],
        2,
        r"This layer multiplies the stored weights by the window in that stored order. The signal sum reverses the second sequence before multiplying. Using the flip here, or skipping it in the signal sum, computes the other operation.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The input is 1, 2, 3. The filter is 1, 1. Stride is 1, there is no padding, and the layer does not flip the filter.",
        [
            "The first full window is the inputs 1 and 2.",
            r"The first output dots the stored filter: \(1 \cdot 1 + 2 \cdot 1 = 3\).",
            "The second full window is the inputs 2 and 3.",
            r"The second output flips the filter and drops the second weight, so it equals \(2 \cdot 1 + 3 \cdot 0 = 2\).",
        ],
        3,
        r"The windows and the first output are right. The second output uses the same stored filter: \(2 \cdot 1 + 3 \cdot 1 = 5\). The layer does not flip the filter and does not drop a weight. The value 2 is that false step, not the output.",
        reasons=[
            "The second output is 2 times 1 plus 3 times 1, which equals 5.",
            "The first window is 2 and 3, so the first step already failed.",
            "The filter has a zero second weight, so the third step is the failure.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        "Which statements about a convolutional layer are true? Select every true statement.",
        [
            "The same filter weights are used at every spatial position.",
            "The number of weights grows with the number of positions in the image.",
            "The number of weights is the number of entries in one local filter, times the input channels, times the output channels.",
            "Where a shifted window still lies fully on the input, a shift of the input shifts the output by the same number of steps.",
        ],
        [0, 2, 3],
        r"One filter is reused, so the weight count is filter entries times input channels times output channels, and the image width is not a factor. A shift of the input shifts the output by the same number of steps wherever the window still fits. A count that grows with the number of positions describes a separate weight at every position.",
        preview=prev,
    )
    b.num(
        4,
        r"The drawing is a 3 by 3 input. A 2 by 2 filter has weights 1, 0 on the first row and 0, 1 on the second row, in that stored order. Stride is 1, there is no padding, and the layer does not flip the filter. Each output is the top-left input of its window plus the bottom-right input of its window. There are four windows. What is the sum of the four outputs?",
        grid_sum,
        "(unitless)",
        r"The four sums of the main diagonals are \(1+1 = 2\), \(2+4 = 6\), \(0+0 = 0\), and \(1+5 = 6\). The total is 14. Adding every input in the 3 by 3 grid gives 18, which is not a sum of window outputs. Using only the top-left of each window gives \(1+2+0+1 = 4\).",
        fig_grid,
        alt_grid,
        preview=prev,
    )
    b.mc(
        4,
        "A convolutional layer may add a bias after the window sum. These questions ask for weights unless they explicitly add biases. Which statement is right?",
        [
            "There is one bias per spatial position, and that bias is part of the weight count.",
            "There is one bias per input channel, and the weight count multiplies by that number a second time.",
            "Biases replace the filter, so the weight count is 0.",
            "A bias, when used, is one per output channel, and it is not in the weight count unless the question adds it.",
        ],
        3,
        r"The shared filter does not grow a bias at every position. One bias per output channel is the usual add-on, and the weight counts above exclude it unless a question says to add it. Biases do not replace the filter, and they are not a second copy of the input-channel factor.",
        preview=prev,
    )
    b.save()
    return b


def bank_pool():
    b = Bank("pooling-layer")
    prev = PREV["pooling-layer"]
    maximum = max(2, 8, 3)
    assert maximum == 8 and show(maximum) == "8"
    # Length 5, window 2, stride 2: windows (1, 4) and (2, 7). The final 3 is leftover.
    pooled = max(1, 4) + max(2, 7)
    assert pooled == 11 and show(pooled) == "11"
    averaged = (2 + 6) / 2 + (4 + 8) / 2
    assert averaged == 10 and show(averaged) == "10"
    block = (
        (1, 5, 2, 3),
        (4, 0, 8, 1),
        (2, 2, 0, 6),
        (7, 1, 3, 4),
    )
    quads = []
    for i in (0, 2):
        for j in (0, 2):
            window = [block[i + a][j + b] for a in (0, 1) for b in (0, 1)]
            quads.append(max(window))
    assert quads == [5, 8, 7, 6]
    quad_sum = sum(quads)
    assert quad_sum == 26 and show(quad_sum) == "26"
    fig = cells([("window", ["2", "8", "3"])], "three values in one window")
    alt = "Three cells labeled 2, 8, and 3. The pooled value is not written."
    fig_grid = grid(
        [["1", "5", "2", "3"], ["4", "0", "8", "1"], ["2", "2", "0", "6"], ["7", "1", "3", "4"]],
        "a 4 by 4 input for 2 by 2 pooling",
    )
    alt_grid = "A 4 by 4 grid of inputs. The four pooled values are not written."

    b.mc(
        1,
        "A pooling layer looks at a local window of a convolutional map. What does the pooling layer learn?",
        [
            "A coefficient on every entry of the window.",
            "One shared filter, the same object a convolutional layer learns.",
            "No weights. Each window is replaced by its maximum or by its average.",
            "A separate copy of the window at every position, with its own coefficients.",
        ],
        2,
        r"Pooling has no learned coefficients. It replaces the window by the maximum or the average and shortens the spatial axes. A shared filter, or a coefficient on every entry, is a convolution. A separate copy at every position is a different layer.",
    )
    b.num(
        1,
        r"Max pooling replaces a window by its largest entry. The drawing shows the window 2, 8, 3. What is the pooled value?",
        maximum,
        "(unitless)",
        r"The largest entry is 8. The average divides the sum of the three entries by 3, which is not the max. The leftmost entry is 2, which would be a fixed position rather than the maximum.",
        fig,
        alt,
    )
    b.mc(
        1,
        "A convolutional layer dots a filter with each window. How is pooling different?",
        [
            "Pooling has no learned coefficients. The convolutional sum dots a filter.",
            "Pooling flips the window, and the convolutional sum does not.",
            "Pooling lengthens the spatial axes. A convolution always lengthens them too.",
            "Pooling returns a weight vector. The convolutional sum returns a single bias.",
        ],
        0,
        r"The difference asked for here is the missing coefficients: pooling reduces a window without a filter, and the convolutional layer dots a filter. Pooling does not flip the window. It shortens the spatial axes rather than lengthening them. It returns one number, not a weight vector.",
    )
    b.order(
        2,
        "Put these steps in the order that computes an average pool of one window. The window is 1, 5, 3. There is no learned coefficient.",
        [
            "Read the window values 1, 5, and 3.",
            "Add those three values, producing 9.",
            "Divide that sum by the window length 3, producing 3.",
            "Write 3 as the pooled output. There is no weight to apply after that.",
        ],
        r"The sum needs the three values, so the read comes first. The division needs that sum, so it cannot precede the addition. The pooled output is the quotient, so it is written last. Dividing each entry by 3 and then adding is a different grouping, and it is not these steps. A max would skip the sum, which this average does not do.",
    )
    b.num(
        2,
        r"Max pooling uses a window of width 2 and a stride of 2. Only full windows are kept. The input is 1, 4, 2, 7, 3. What is the sum of the pooled outputs?",
        pooled,
        "(unitless)",
        r"The full windows are (1, 4) and (2, 7). Their maxima are 4 and 7, and the sum is 11. The final 3 does not fill a window, so it is not a third output. Including it as a window of one entry would add 3 and give 14. Averaging the two windows instead gives \(2.5 + 4.5 = 7\).",
    )
    b.num(
        2,
        r"Average pooling uses a window of width 2 and a stride of 2. Only full windows are kept. The input is 2, 6, 4, 8. The average of a window is the sum of its entries divided by the window length. What is the sum of the pooled outputs?",
        averaged,
        "(unitless)",
        r"The windows are (2, 6) and (4, 8). Their averages are 4 and 6, and the sum is 10. The sum of the maxima is \(6 + 8 = 14\). Dividing each window sum by 1 instead of by 2 gives \(8 + 12 = 20\).",
    )
    b.sym(
        3,
        r"A window has two entries, named a and b. Average pooling returns their sum divided by 2. There is no weight. Write that average in a and b.",
        "(a+b)/2",
        {"a": (-3.0, 3.0), "b": (-3.0, 3.0)},
        r"The average is \((a+b)/2\)."
        "\n• a+b is the sum, not the average."
        "\n• (a+b)/1 forgets the window length."
        "\n• a*b/2 multiplies the entries.",
        alternates=["a/2+b/2", "(b+a)/2", "0.5*(a+b)"],
    )
    b.mc(
        3,
        "Average pooling is applied to a window. Which value does it return?",
        [
            "The largest entry.",
            "The sum of the entries divided by the number of entries.",
            "The sum of the entries divided by one less than the number of entries.",
            "The product of the entries.",
        ],
        1,
        r"The average is the sum divided by the window length. The largest entry is the max, not the average. Dividing by one less than the length is a different spread calculation. The product is neither the max nor the average.",
    )
    b.find_error(
        3,
        "One step below is false. Select that step, and the reason it fails. The window is 1, 9, 2, and the layer is max pooling.",
        [
            "The window has three entries.",
            "The largest entry is 9.",
            "Max pooling returns that largest entry, so it returns 9.",
            "The returned 9 is a learned weight of the pooling layer.",
        ],
        3,
        r"The window, the largest entry, and the max-pool return value are right. Pooling has no learned weights. The 9 is an input entry, not a coefficient. Calling it a weight confuses this layer with a convolution.",
        reasons=[
            "Pooling has no learned weights. The 9 is the largest input, not a coefficient.",
            "The largest entry is 2, so the second step already failed.",
            "Max pooling returns the average, so the third step already failed.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        "Which statements about pooling are true? Select every true statement.",
        [
            "Max pooling returns the largest entry in the window.",
            "Average pooling returns the sum of the entries divided by the window length.",
            "The layer has no learned coefficients.",
            "Each window has a learned coefficient on every input.",
        ],
        [0, 1, 2],
        r"Max pooling returns the largest entry, average pooling returns the mean, and neither one has a learned coefficient. A coefficient on every input is a convolutional filter, not a pool.",
        preview=prev,
    )
    b.num(
        4,
        r"Max pooling uses a 2 by 2 window and a stride of 2 in both directions. Only full windows are kept. The drawing is the 4 by 4 input. What is the sum of the four pooled outputs?",
        quad_sum,
        "(unitless)",
        r"The four windows have maxima 5, 8, 7, and 6. Their sum is 26. The sum of every input in the grid is 49, which does not pool. Averaging each 2 by 2 window instead gives \(10/4 + 14/4 + 12/4 + 14/4 = 12.5\).",
        fig_grid,
        alt_grid,
        preview=prev,
    )
    b.mc(
        4,
        "An input has length 8. Max pooling uses a window of width 2 and a stride of 2, and only full windows are kept. Which statement is right?",
        [
            "There are 8 outputs, so the axis length is unchanged.",
            "There are 2 outputs, because the window width replaces the length.",
            "There are 4 outputs, so the axis is shorter than the input.",
            "There are 16 outputs, because the stride multiplies the length.",
        ],
        2,
        r"The windows start at offsets 0, 2, 4, and 6, so there are 4 outputs. The axis is shorter than 8. The window width is not itself the output count, and the stride does not multiply the length.",
        preview=prev,
    )
    b.save()
    return b


def bank_attention():
    b = Bank("scaled-dot-product-attention")
    prev = PREV["scaled-dot-product-attention"]
    score = (1 + 1 + 1 + 1) / math.sqrt(4)
    assert score == 2 and show(score) == "2"
    # Scores 0 and ln 4. Weights 1/5 and 4/5. Values 5 and 10.
    out_two = (1 / 5) * 5 + (4 / 5) * 10
    assert out_two == 9 and show(out_two) == "9"
    # Scores ln 2, 0, ln 2. Weights 2/5, 1/5, 2/5. Values 10, 0, 0.
    out_three = (2 / 5) * 10 + (1 / 5) * 0 + (2 / 5) * 0
    assert out_three == 4 and show(out_three) == "4"
    # Scores ln 3 and 0. Weights 3/4 and 1/4. Values 8 and 4.
    out_four = (3 / 4) * 8 + (1 / 4) * 4
    assert out_four == 7 and show(out_four) == "7"
    fig = cells(
        [("query", ["1", "1", "1", "1"]), ("key", ["1", "1", "1", "1"])],
        "a query and a key with four coordinates",
    )
    alt = "A query row and a key row, each with four cells labeled 1. The scaled score is not written."

    b.mc(
        1,
        "A query vector is compared with a key vector. Which quantity is the scaled score?",
        [
            "The dot product, with no division.",
            "The dot product divided by the square root of the key dimension.",
            "The square root of the dot product.",
            "The softmax weight, before any dot product is formed.",
        ],
        1,
        r"The score is the dot product divided by \(\sqrt{d}\), where \(d\) is the number of coordinates in the key. The bare dot product skips that division. The square root of the dot product is a different function. The softmax weight is computed from the scores. It is not the score itself.",
    )
    b.num(
        1,
        r"The dot product of two vectors is the sum of the coordinate-wise products. The scaled score divides that dot product by the square root of the key dimension. The drawing shows a query and a key, each equal to (1, 1, 1, 1), so the key dimension is 4. What is the scaled score?",
        score,
        "(unitless)",
        r"The dot product is \(1+1+1+1 = 4\). The square root of 4 is 2, so the scaled score is \(4/2 = 2\). Reporting the dot product alone gives 4. Dividing by the dimension 4, instead of by its square root, gives 1.",
        fig,
        alt,
    )
    b.mc(
        1,
        "The scaled scores have been turned into softmax weights. Those weights are positive and add to 1. What is the attention output?",
        [
            "The weighted sum of the value vectors, using those softmax weights.",
            "The unweighted sum of the keys.",
            "The value vector with the largest coordinate sum, and no other value.",
            "The query divided by the square root of the key dimension, with the values unused.",
        ],
        0,
        r"The output is the sum of softmax weight times value vector. The keys were used to form the scores. They are not summed in place of the values. A max over values is a pooling rule. Dividing the query by \(\sqrt{d}\) never uses the values.",
    )
    b.order(
        2,
        "Put these steps in the order that computes scaled dot-product attention for one query and several keys.",
        [
            "Form the dot product of the query with each key.",
            "Divide each of those dot products by the square root of the key dimension.",
            "Exponentiate each scaled score and divide by the sum of those exponentials, producing one weight per key.",
            "Multiply each value vector by its weight and add those products.",
        ],
        r"The scaled score divides a dot product, so the dot products come first. The softmax reads those scaled scores, so it cannot precede the division. The weighted sum reads the weights just produced, so it is last. A softmax of the unscaled dot products is a different map: dividing after the softmax does not undo the missing scale.",
    )
    b.num(
        2,
        r"Two scaled scores are 0 and \(\ln 4\). The natural exponential undoes the natural logarithm, so \(\exp(\ln 4) = 4\) and \(\exp(0) = 1\). The softmax weight on a score is its exponential divided by the sum of the exponentials. The value vectors are the scalars 5 and 10, in that order. What is the attention output?",
        out_two,
        "(unitless)",
        r"The exponentials are 1 and 4, and their sum is 5. The weights are \(1/5\) and \(4/5\). The output is \((1/5) \cdot 5 + (4/5) \cdot 10 = 1 + 8 = 9\). Swapping the weights gives \((4/5) \cdot 5 + (1/5) \cdot 10 = 6\). The unweighted sum of the values is 15.",
    )
    b.num(
        2,
        r"Three scaled scores are \(\ln 2\), 0, and \(\ln 2\). Use \(\exp(\ln 2) = 2\) and \(\exp(0) = 1\). The softmax weight on a score is its exponential divided by the sum of the exponentials. The value vectors are the scalars 10, 0, and 0, in that order. What is the attention output?",
        out_three,
        "(unitless)",
        r"The exponentials are 2, 1, and 2, and their sum is 5. The weights are \(2/5\), \(1/5\), and \(2/5\). The output is \((2/5) \cdot 10 + (1/5) \cdot 0 + (2/5) \cdot 0 = 4\). An equal weight of \(1/3\) on each value gives \(10/3\), which is not 4. The sum of the exponentials is 5, and that sum is not the output.",
    )
    b.sym(
        3,
        r"The query coordinates are named q1 and q2. The key coordinates are named k1 and k2. The key dimension is named d. The dot product is q1 times k1 plus q2 times k2. The scaled score divides that dot product by the square root of d. Write the scaled score in q1, k1, q2, k2, and d.",
        "(q1*k1+q2*k2)/sqrt(d)",
        {"q1": (-2.0, 2.0), "k1": (-2.0, 2.0), "q2": (-2.0, 2.0), "k2": (-2.0, 2.0), "d": (1.0, 9.0)},
        r"The scaled score is \((q_1 k_1 + q_2 k_2) / \sqrt{d}\)."
        "\n• q1*k1+q2*k2 drops the square root."
        "\n• (q1*k1+q2*k2)/d divides by the dimension instead of by its square root."
        "\n• (q1*k2+q2*k1)/sqrt(d) pairs each query coordinate with the other key coordinate.",
        alternates=["q1*k1/sqrt(d)+q2*k2/sqrt(d)", "(k1*q1+k2*q2)/sqrt(d)"],
    )
    b.mc(
        3,
        "The key coordinates are order one, and there are many of them. Why divide the dot product by the square root of the key dimension?",
        [
            "So the softmax weights add up to the key dimension.",
            "So the dot product is replaced by a maximum.",
            "So every scaled score equals 1.",
            "So a typical dot product does not grow like the square root of the dimension.",
        ],
        3,
        r"A sum of \(d\) order-one products has size on the order of \(\sqrt{d}\). Dividing by \(\sqrt{d}\) keeps a typical score from growing with that factor. The softmax weights still add to 1, not to \(d\). The division is not a maximum, and it does not force every score to equal 1.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The query is (2, 2) and the key is (2, 2).",
        [
            r"The dot product is \(2 \cdot 2 + 2 \cdot 2 = 8\).",
            "The key dimension is 2, the number of coordinates.",
            "The scaled score divides the dot product by the square root of the key dimension.",
            r"The square root of the key dimension 2 equals 2, so the scaled score equals \(8/2 = 4\).",
        ],
        3,
        r"The dot product is 8, the dimension is 2, and the score divides by the square root of that dimension. The square root of 2 is not 2. The scaled score is \(8 / \sqrt{2}\), not 4. Dividing by the dimension instead of by its square root is the false step.",
        reasons=[
            "The square root of 2 is not 2, so the score is 8 divided by the square root of 2.",
            "The dot product of (2, 2) with itself is 4, so the first step already failed.",
            "The key dimension is 4, because the two vectors were added.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about scaled dot-product attention are true? Select every true statement. The softmax weight on score \(s_i\) is \(\exp(s_i)\) divided by the sum of \(\exp(s_j)\) over every score.",
        [
            "The score of a query against a key is their dot product divided by the square root of the key dimension.",
            "The softmax weights are positive and add to 1.",
            "The output is the weighted sum of the value vectors.",
            "The output is the weighted sum of the key vectors, and the values are unused.",
        ],
        [0, 1, 2],
        r"The score is the scaled dot product, the softmax weights are positive and add to 1, and the output mixes the values. Mixing the keys instead of the values drops the value vectors.",
        preview=prev,
    )
    b.num(
        4,
        r"Two scaled scores are \(\ln 3\) and 0. Use \(\exp(\ln 3) = 3\) and \(\exp(0) = 1\). The softmax weight on a score is its exponential divided by the sum of the exponentials. The value vectors are the scalars 8 and 4, in that order. What is the attention output?",
        out_four,
        "(unitless)",
        r"The exponentials are 3 and 1, and their sum is 4. The weights are \(3/4\) and \(1/4\). The output is \((3/4) \cdot 8 + (1/4) \cdot 4 = 6 + 1 = 7\). Swapping the weights gives \((1/4) \cdot 8 + (3/4) \cdot 4 = 5\). The sum of the values is 12.",
        preview=prev,
    )
    b.mc(
        4,
        r"The natural exponential undoes the natural logarithm. For a positive number \(u\), which identity is the one used to turn a score \(\ln u\) into a softmax numerator?",
        [
            r"\(\exp(\ln u) = 0\).",
            r"\(\exp(\ln u) = \ln u\).",
            r"\(\exp(\ln u) = u\).",
            r"\(\exp(\ln u) = u^2\).",
        ],
        2,
        r"By the definition used here, \(\exp(\ln u) = u\) for \(u > 0\). That is why a score of \(\ln 4\) has exponential 4, and a score of \(\ln 3\) has exponential 3. The exponential is not 0, not the logarithm itself, and not the square.",
        preview=prev,
    )
    b.save()
    return b


def bank_heads():
    b = Bank("multi-head-attention")
    prev = PREV["multi-head-attention"]
    concat_sum = 1 + 3 + 2 + 0
    assert concat_sum == 6 and show(concat_sum) == "6"
    # m = 2, h = 2, r = v = 1. Per head 2*1*3 = 6, two heads 12, output 2*2 = 4, total 16.
    per_head = 2 * 1 * 3
    total_w = per_head * 2 + (2 * 1) * 2
    assert total_w == 16 and show(total_w) == "16"
    mixed = 3 * 1 + 1 * 0 + 0 * 0 + 4 * 1
    assert mixed == 7 and show(mixed) == "7"
    # Concat (2, 5, 1, 1). Rows (1, 0, 0, 1) and (0, 1, 0, 0). Outputs 3 and 5.
    row_a = 2 * 1 + 5 * 0 + 1 * 0 + 1 * 1
    row_b = 2 * 0 + 5 * 1 + 1 * 0 + 1 * 0
    assert (row_a, row_b) == (3, 5)
    out_sum = row_a + row_b
    assert out_sum == 8 and show(out_sum) == "8"
    fig = cells(
        [("head A", ["1", "3"]), ("head B", ["2", "0"])],
        "two head output vectors",
    )
    alt = "Two rows labeled head A and head B, with cells 1, 3 and 2, 0. The concatenated sum is not written."

    b.mc(
        1,
        "Multi-head attention runs several attention maps on one input. What is true of the heads?",
        [
            "Each head has its own query, key, and value maps, and those maps need not agree.",
            "Every head is required to use the same three maps.",
            "A head skips attention and returns the input unchanged.",
            "The head outputs are reduced by a maximum, and there is no output matrix.",
        ],
        0,
        r"Each head learns its own linear maps, so the heads can use different notions of similarity. Nothing in the architecture forces the maps to be copies. Each head does run attention. The outputs are concatenated and mixed by a matrix, not reduced by a maximum.",
    )
    b.num(
        1,
        r"Two heads emit the vectors in the drawing: (1, 3) and (2, 0). Concatenation writes the first vector and then the second. What is the sum of the entries of the concatenated vector?",
        concat_sum,
        "(unitless)",
        r"The concatenated vector is (1, 3, 2, 0). The sum of the entries is 6. The sum of the two head-wise dot products is \(1 \cdot 3 + 2 \cdot 0 = 3\), which is not the sum of the entries. Dropping the second head leaves \(1 + 3 = 4\).",
        fig,
        alt,
    )
    b.mc(
        1,
        "Each head has emitted one vector. What happens next in multi-head attention?",
        [
            "The vectors are added entrywise, and that sum is the final output, with no further matrix.",
            "The longest vector is kept and the other heads are dropped.",
            "The vectors are concatenated, and one output matrix multiplies that concatenation.",
            "Each vector is replaced by its dot product with itself.",
        ],
        2,
        r"The head vectors are concatenated in head order, and one output matrix mixes that long vector. An entrywise sum would require the vectors to share a length and would skip the output matrix. Keeping only the longest vector drops heads. A dot product of a vector with itself is one number, not the mix.",
    )
    b.order(
        2,
        "Put these steps in the order that evaluates multi-head attention. The heads use different maps, and those maps are applied to the same input.",
        [
            "Apply each head's own query, key, and value maps to the input vector.",
            "Run scaled dot-product attention inside each head, producing one vector per head.",
            "Concatenate those head vectors in head order, producing one long vector.",
            "Multiply that long vector by the output matrix.",
        ],
        r"Attention inside a head needs that head's query, key, and value, so the maps come first. The concatenation needs the head vectors, so it cannot precede attention. The output matrix multiplies the concatenation, so it is last. The heads are parallel with each other, which is why they share the first two steps instead of being ordered as head A then head B.",
    )
    b.num(
        2,
        r"The input vector has length 2. There are 2 heads. Inside a head, the query, the key, and the value each have length 1, so each of those three matrices has \(2 \cdot 1\) entries. The concatenation of the head outputs has length \(2 \cdot 1\). The output matrix maps that concatenation to a vector of length 2. Biases are not counted. How many weight entries are there?",
        total_w,
        "(unitless)",
        r"Each head has \(3 \cdot 2 = 6\) entries, and two heads have 12. The output matrix has \(2 \cdot 2 = 4\) entries. The total is 16. Stopping before the output matrix gives 12. Counting one head only gives \(6 + 4 = 10\), which still mis-sizes the concatenation.",
    )
    b.num(
        2,
        r"The concatenated head vector is (3, 1, 0, 4). The output matrix is a single row (1, 0, 0, 1), and there is no bias. The output entry is the dot product of that row with the concatenated vector. What is the output?",
        mixed,
        "(unitless)",
        r"The dot product is \(3 \cdot 1 + 1 \cdot 0 + 0 \cdot 0 + 4 \cdot 1 = 7\). The sum of the concatenated entries is 8. The first entry alone is 3.",
    )
    b.sym(
        3,
        r"There are h heads, and each head emits a vector of length v. The concatenation has length h times v. Write that length in h and v.",
        "h*v",
        {"h": (1.0, 6.0), "v": (1.0, 6.0)},
        r"The concatenated length is \(h v\)."
        "\n• h+v adds the two counts."
        "\n• h counts only the heads and drops the value length."
        "\n• v counts only one head.",
        alternates=["v*h"],
    )
    b.mc(
        3,
        "Two heads happen to learn the same query, key, and value maps. Their attention outputs then agree. What does the architecture require?",
        [
            "The maps are tied together, so they must agree.",
            "Nothing forces the maps to agree. Agreement is only what those particular learned maps did.",
            "The second head must use the negatives of the first head's maps.",
            "The second head is not allowed to learn maps of its own.",
        ],
        1,
        r"Each head has its own maps. They agree only if the learned values agree. The architecture does not tie them, does not force them to be negatives, and does not forbid the second head from learning.",
    )
    b.find_error(
        3,
        "One step below is false. Select that step, and the reason it fails.",
        [
            "Each head applies its own query, key, and value maps to the input.",
            "Each head runs scaled dot-product attention and emits one vector.",
            "Those vectors are concatenated in head order.",
            "Concatenation is the last map, so no output matrix multiplies the concatenated vector.",
        ],
        3,
        r"The separate maps, the attention inside each head, and the concatenation are right. An output matrix still multiplies the concatenation. Stopping at the concatenation omits that mix.",
        reasons=[
            "An output matrix still multiplies the concatenation.",
            "The heads must share one projection, so the first step already failed.",
            "Attention inside a head does not emit a vector, so the second step already failed.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        "Which statements about multi-head attention are true? Select every true statement.",
        [
            "Different heads can use different query, key, and value maps.",
            "The head outputs are concatenated.",
            "One linear map mixes the concatenated vector.",
            "Every head must use one shared projection.",
        ],
        [0, 1, 2],
        r"The heads may use different maps, their outputs are concatenated, and one output matrix mixes that vector. A required shared projection would remove the separate maps.",
        preview=prev,
    )
    b.num(
        4,
        r"The concatenated vector is (2, 5, 1, 1). The output matrix has two rows, (1, 0, 0, 1) and (0, 1, 0, 0), and there is no bias. Each output coordinate is the dot product of one row with the concatenated vector. What is the sum of the two output coordinates?",
        out_sum,
        "(unitless)",
        r"The first coordinate is \(2 \cdot 1 + 1 \cdot 1 = 3\). The second is \(5 \cdot 1 = 5\). The sum is 8. The sum of the concatenated entries is 9, which adds the unused third entry. Reading only the first coordinate gives 3.",
        preview=prev,
    )
    b.mc(
        4,
        "The maps in multi-head attention are reused at every token position. Which count matches the weights?",
        [
            "The count grows with the number of token positions, because each position has its own maps.",
            "The count excludes the output matrix, because concatenation is the last linear map.",
            "The count stores one shared projection even when the heads use different maps.",
            "The count includes each head's own maps and the output matrix, and it does not grow with the number of positions.",
        ],
        3,
        r"The maps are shared across positions, so the position count is not a factor. Each head contributes its own query, key, and value matrices, and the output matrix is included. Dropping the output matrix, or forcing one shared projection, undercounts the maps this layer stores.",
        preview=prev,
    )
    b.save()
    return b


def bank_position():
    b = Bank("positional-encoding")
    prev = PREV["positional-encoding"]
    one = (2 + 4) + (3 + 0)
    assert one == 9 and show(one) == "9"
    # Attention inputs (6, 3) and (1, 6). Their dot product is 24.
    two = 6 * 1 + 3 * 6
    assert two == 24 and show(two) == "24"
    same = 4 + 3
    assert same == 7 and show(same) == "7"
    # Contents (1, 0) and (0, 2), positions (1, 1) and (0, 1).
    # Query is the first sum (2, 1). Dot with itself is 5.
    q = (1 + 1, 0 + 1)
    dot_self = q[0] * q[0] + q[1] * q[1]
    assert q == (2, 1) and dot_self == 5 and show(dot_self) == "5"
    fig = cells(
        [("content", ["2", "3"]), ("position", ["4", "0"])],
        "a content vector and a position vector",
    )
    alt = "A content row labeled 2, 3 and a position row labeled 4, 0. Their sum is not written."

    b.mc(
        1,
        "Attention compares vectors by dot products. No position vector is added, and no score depends on the index. What does a permutation of the tokens do?",
        [
            "It leaves every output in its original place.",
            "It makes every output 0.",
            "It permutes the outputs in the same way.",
            "It changes the dot product into a maximum over coordinates.",
        ],
        2,
        r"Without a position term, the arithmetic sees only the content vectors. Permuting the tokens permutes those vectors, and the outputs permute the same way. The outputs do not stay put, they do not all become 0, and the dot product does not become a maximum.",
    )
    b.num(
        1,
        r"The attention input at one index is the content vector plus a position vector. The drawing shows the content (2, 3) and the position (4, 0). What is the sum of the two coordinates of that attention input?",
        one,
        "(unitless)",
        r"The sum vector is (6, 3). The sum of its coordinates is 9. The sum of the content coordinates alone is 5. The sum of the position coordinates alone is 4. The dot product of the two vectors is \(2 \cdot 4 + 3 \cdot 0 = 8\), which is not the sum of the added coordinates.",
        fig,
        alt,
    )
    b.mc(
        1,
        "Which change can make an attention result depend on order?",
        [
            "Add a vector that depends on the index to each content vector.",
            "Divide every content vector by the square root of the key dimension, and add nothing about the index.",
            "Replace the softmax by an average that ignores the index.",
            "Use the same content vector at every index, with no position term.",
        ],
        0,
        r"Adding an index-dependent vector puts the index into the vectors that attention reads. Scaling by \(1/\sqrt{d}\) does not name an index. An average that ignores the index, or a repeated content vector with no position term, still cannot tell which token was first.",
    )
    b.order(
        2,
        r"Put these steps in the order that builds the attention input at the first index and then scores it. The content at that index is (2, 1). The position vector for that index is (3, 0). The key it is dotted with is (1, 2). The key dimension is 2.",
        [
            "Read the content vector (2, 1), which does not contain the index.",
            "Add the position vector (3, 0) to that content, producing (5, 1).",
            "Dot that sum with the key (1, 2), producing 7.",
            "Divide that dot product by the square root of the key dimension. The division uses the dot that already includes the position.",
        ],
        r"The position is added to the content, so the content is read first and the sum is second. The dot product uses that sum, so it cannot precede the addition. The scaling divides the dot product just obtained, so it is last. Dotting the content (2, 1) with the key before adding the position gives \(2 \cdot 1 + 1 \cdot 2 = 4\), not 7.",
    )
    b.num(
        2,
        r"Two tokens have contents (2, 3) and (1, 1). The position vectors are (4, 0) and (0, 5), in that order. Each attention input is the content plus the position at the same index. The dot product is the sum of coordinate-wise products. What is the dot product of the two attention inputs?",
        two,
        "(unitless)",
        r"The sums are (6, 3) and (1, 6). Their dot product is \(6 \cdot 1 + 3 \cdot 6 = 24\). The contents alone have dot product \(2 \cdot 1 + 3 \cdot 1 = 5\). Swapping the position vectors gives (2, 8) and (5, 1), whose dot product is \(2 \cdot 5 + 8 \cdot 1 = 18\). Adding every coordinate instead of forming the dot product gives 16.",
    )
    b.num(
        2,
        r"A query and two keys have content dot products 4 and 4. The score used here is that dot product plus a bias that depends on the offset. The bias is 3 when the key is at the same index as the query, and the bias is \(-1\) when the key is one index away. What is the score against the key at the same index?",
        same,
        "(unitless)",
        r"The same-index score is \(4 + 3 = 7\). The other score is \(4 + (-1) = 3\). Using the bias alone gives 3 and drops the dot product. Adding the two biases gives 2, which is not a score against either key.",
    )
    b.sym(
        3,
        r"One coordinate of a content vector is named x, and the matching coordinate of the position vector is named p. The attention input on that coordinate is their sum. Write that sum in x and p.",
        "x+p",
        {"x": (-3.0, 3.0), "p": (-3.0, 3.0)},
        r"The attention input coordinate is \(x + p\)."
        "\n• x*p multiplies the two coordinates."
        "\n• x drops the position."
        "\n• p-x subtracts the content.",
        alternates=["p+x"],
    )
    b.mc(
        3,
        "An offset bias depends on the difference between the query index and the key index. Two keys have the same content vector. Where does the bias enter, and what can it do?",
        [
            "It replaces the value vectors and is never added to a score.",
            "It is added into the score, so the two keys can receive different scores.",
            "It is added to the key dimension.",
            "It flips a convolutional filter before the window sum.",
        ],
        1,
        r"The offset bias is added into the score. Equal contents can then receive different scores because the offsets differ. It does not replace the values, it does not change the key dimension, and it is not a filter flip.",
    )
    b.find_error(
        3,
        "One step below is false. Select that step, and the reason it fails. No position vector is added, and no score depends on an index.",
        [
            "A score is then a dot product of content vectors.",
            "Swapping two tokens swaps those content vectors.",
            "The dot products of the swapped contents are the swapped dot products.",
            "The outputs stay in the original order, because attention sorts the tokens back.",
        ],
        3,
        r"Without a position term, scores are content dot products, a swap of tokens swaps the contents, and the dot products swap with them. The outputs permute with the tokens. Attention does not sort the tokens back into the original order.",
        reasons=[
            "The outputs permute with the tokens. Attention does not restore the original order.",
            "A dot product reads the index even when no position term is present, so the first step already failed.",
            "Swapping tokens does not swap their content vectors, so the second step already failed.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        "Which statements about position in an attention model are true? Select every true statement.",
        [
            "Adding a position vector to each token can make the result depend on order.",
            "A score bias that depends on the offset between indices can make the result depend on order.",
            "With neither of those, a permutation of the tokens permutes the outputs the same way.",
            "The dot product reads the index even when no position vector and no offset bias are present.",
        ],
        [0, 1, 2],
        r"Either an added position vector or an offset bias can put order into the computation. With neither, permuting the tokens permutes the outputs the same way. A bare dot product of content vectors does not read the index.",
        preview=prev,
    )
    b.num(
        4,
        r"Two contents are (1, 0) and (0, 2). The position vectors are (1, 1) and (0, 1), in that order. Each attention input is the content plus the matching position. The query is the first attention input. The dot product is the sum of coordinate-wise products. This question stops at that dot product and does not divide by a square root. What is the dot product of the query with itself?",
        dot_self,
        "(unitless)",
        r"The first attention input is (2, 1). Its dot product with itself is \(2 \cdot 2 + 1 \cdot 1 = 5\). The content (1, 0) dotted with itself is 1, which drops the position. The query dotted with the second attention input (0, 3) is 3, which is a different key.",
        preview=prev,
    )
    b.mc(
        4,
        r"One position map sets the even coordinate at a position to the sine of (the position divided by a positive scale), and the next coordinate to the cosine of that same angle. Sine of 0 is 0 and cosine of 0 is 1. At position 0 the angle of the first pair is 0. What is that first pair?",
        [
            "The even coordinate is 0 and the next coordinate is 1.",
            "Both coordinates are 0.",
            "Both coordinates are 1.",
            "The even coordinate is 1 and the next coordinate is 0.",
        ],
        0,
        r"The even coordinate is the sine of 0, which is 0, and the next coordinate is the cosine of 0, which is 1. Swapping those two values swaps sine and cosine. A pair of zeros, or a pair of ones, matches neither function at 0.",
        preview=prev,
    )
    b.save()
    return b


def explainers():
    drop_fig = blocks(["unit", "mask", "scale"], "a unit, then a mask, then a scale")
    decay_fig = blocks(["grad", "penalty", "step"], "a data gradient, a penalty, and a step")
    conv_fig = cells(
        [("window", ["x1", "x2", "x3"]), ("filter", ["w1", "w2", "w3"])],
        "a filter lined up with one window",
    )
    pool_fig = cells([("window", ["a", "b", "c"])], "one pooling window")
    attn_fig = blocks(["query", "score", "values"], "a query, a score, and the values")
    head_fig = parallel_heads("two heads joined by one mix")
    pos_fig = blocks(["content", "plus p", "attend"], "content plus a position, then attention")

    worked_drop = 13 / 0.4
    assert show(worked_drop) == "32.5"
    worked_decay = (1 - 0.05 * 8) * 9 - 0.05 * 11
    assert show(worked_decay) == "4.85"
    assert 6 * 3 + 1 * 1 == 19
    attn_out = (1 / 6) * 6 + (5 / 6) * 3
    assert show(attn_out) == "3.5"
    # m = 11, h = 2, r = v = 1. Per head 33, two heads 66, output 22, total 88.
    assert 11 * 3 * 2 + 2 * 11 == 88
    assert show(4.5 + 1.5 + 2 + (-0.5)) == "7.5"

    save_explainer(
        "dropout",
        "Dropout",
        [
            sec(
                "The idea",
                r"A feedforward layer emits one number per hidden unit, and the next layer reads that vector. During training, dropout randomly hides some units so the next layer cannot rely on any single one. Each unit is kept independently with probability \(p\) and set to zero otherwise. The expectation of a random variable is the sum of each possible value times its probability. A keep mask equals 1 with probability \(p\) and equals 0 with probability \(1-p\), so its expectation is \(p\). When two keep decisions are independent, the probability both happen is the product of the two probabilities.",
            ),
            sec(
                "Key equations",
                r"Inverted dropout multiplies a kept unit by \(1/p\) and leaves a dropped unit at 0. If the unmasked value is \(h\) and the mask is \(m\), the training output is \((m/p) h\). Because the expectation of \(m\) is \(p\), the expectation of that output is \(h\). The scale is what makes the expectation match the unmasked value. At prediction time every unit is kept and the extra scale is not applied, so the prediction output is \(h\). A different convention multiplies by \(p\) only at prediction and does not scale during training. These questions use the inverted convention. The drawing shows the unit, the mask, and the scale, and it does not mark a number.",
                drop_fig,
                "Three boxes in a row: unit, mask, and scale. No numeric output is written.",
            ),
            sec(
                "Worked example",
                r"The keep probability is 0.4 and the hidden value is 13. On a training step that keeps the unit, the output is \(13/0.4 = 32.5\). A second unit whose value is 11 and whose mask is 0 contributes 0 on that step. The expected training output of the first unit, averaging over the mask, is still 13, not 32.5. At prediction time the first unit contributes 13, with no division by 0.4.",
            ),
            sec(
                "Pitfalls",
                r"Do not apply \(1/p\) at prediction time when the training step already scaled by \(1/p\). Do not forget the scale during training and still call the procedure inverted dropout. Do not replace the expectation by one realized scaled value: 32.5 is one keep, and the expectation is 13. Do not add the keep probabilities when the question asks for the probability that two independent units are both kept. That probability is the product. A dropped unit contributes 0 even when its unmasked value is large.",
            ),
            sec(
                "Where this leads",
                r"The mask is a training-time change to the hidden vector. A later penalty on the weights is a different control: it adds a multiple of the sum of squares of the weights to the loss. That penalty does not randomly zero a unit. Both controls can be present. Neither one replaces the other.",
            ),
        ],
    )
    save_explainer(
        "weight-decay",
        "Weight decay",
        [
            sec(
                "The idea",
                r"A feedforward network is trained by moving the weights against a data loss. The gradient of that loss is the vector of partial derivatives with respect to the weights. One step of length \(\eta > 0\) replaces a weight \(w\) by \(w - \eta g\), where \(g\) is the matching derivative, before any penalty is added. Weight decay adds a penalty that grows with the squares of the weights. Ridge regression adds the same kind of squared penalty to a linear least-squares loss and solves the shifted normal equations. Here the data loss is the network loss. It need not be linear least squares, so the penalty enters the gradient step instead of a linear solve.",
            ),
            sec(
                "Key equations",
                r"With a positive coefficient \(\lambda\), the penalty in these questions is \((\lambda/2)\) times the sum of the squares of the weights. The factor \(1/2\) makes the gradient of the penalty equal to \(\lambda\) times the weight vector. If \(g\) is the data gradient, the update subtracts \(\eta\) times \((g + \lambda w)\). That is the same as multiplying the current weight by \((1 - \eta\lambda)\) and then subtracting \(\eta g\). The drawing names the data gradient, the penalty, and the step, and it does not mark an updated weight.",
                decay_fig,
                "Three boxes in a row: grad, penalty, and step. No updated weight is written.",
            ),
            sec(
                "Worked example",
                r"One weight is 9, the data gradient is 11, the step length is 0.05, and \(\lambda = 8\). The product of the step length and \(\lambda\) is 0.4, so the shrink factor is 0.6. The updated weight is \(0.6 \cdot 9 - 0.05 \cdot 11 = 5.4 - 0.55 = 4.85\). Dropping the data term would leave 5.4. Adding the data term instead of subtracting it would push the weight the wrong way.",
            ),
            sec(
                "Pitfalls",
                r"Do not drop the factor \(1/2\) and still use a penalty gradient of \(\lambda w\). Without that factor, the gradient of \(\lambda\) times the sum of squares is \(2\lambda w\). Do not apply the penalty to the targets. Do not claim the data loss has to be linear least squares. When the data gradient is 0, a positive \(\lambda\) and a step length with \(0 < \eta\lambda < 1\) still multiply the weight by \((1 - \eta\lambda)\), so the weight moves closer to 0. Do not add the step when the update says to subtract it.",
            ),
            sec(
                "Where this leads",
                r"The same sum of squares can be applied to the entries of a later local filter. That filter reuses one set of weights at every position. The penalty still depends on those weights, not on how many positions the input has.",
            ),
        ],
    )
    save_explainer(
        "convolutional-layer",
        "A convolutional layer",
        [
            sec(
                "The idea",
                r"A feedforward layer can use a different weight for every input coordinate. A convolutional layer reuses one local filter at every position. The output on one window is a finite sum: over each offset in the filter, multiply the input at that offset by the matching weight, then add. In the signal sense, a convolution flips the second sequence before that sum. This layer does not flip. The weights are stored in the order they are dotted with each window.",
            ),
            sec(
                "Key equations",
                r"For a one-dimensional input and a filter of width \(k\), the output whose window starts at a position is the sum of input times stored weight over the offsets in the filter. Only windows that lie entirely on the input are kept. With stride \(s\), the next window starts \(s\) steps later. The number of such windows on a length-\(n\) input, with no extra border values, is the greatest integer that does not exceed \((n-k)/s\), plus 1. A two-dimensional filter does the same on a rectangle. Several input channels give the filter a window on each channel, and those windows are added. Each output channel has its own filter. The number of weights is the number of entries in one local window, times the input channels, times the output channels. It does not grow with the number of positions. A one-step shift of the input shifts the output by one step wherever the window still lies fully on the input. The drawing lines a filter up with one window and does not write the sum.",
                conv_fig,
                "A window row labeled x1, x2, x3 and a filter row labeled w1, w2, w3. No sum is written.",
            ),
            sec(
                "Worked example",
                r"The input is 6, 1, 3 and the filter is 3, 1, with stride 1 and no border fill. The first window gives \(6 \cdot 3 + 1 \cdot 1 = 19\). The second window gives \(1 \cdot 3 + 3 \cdot 1 = 6\). The filter is not reversed. Pairing the first window with 1 then 3 would be a different sum. An input of length 3 and a filter of width 2 produce two outputs.",
            ),
            sec(
                "Pitfalls",
                r"Do not flip the filter unless the question asks for the signal-style sum. Do not let the weight count grow with the image width. Do not drop an input channel or an output channel from that product. A bias, when a layer uses one, is one per output channel rather than one per position, and these questions exclude it unless they say to add it. Do not start a window that hangs off the input when the question keeps only full windows.",
            ),
            sec(
                "Where this leads",
                r"A later layer can replace the weighted window sum by the maximum or the average of the same kind of window. That layer has no weights. It is not this filter.",
            ),
        ],
    )
    save_explainer(
        "pooling-layer",
        "Pooling",
        [
            sec(
                "The idea",
                r"A convolutional layer dots a filter with each window. Pooling also looks at a local window, but it has no coefficients. It replaces the window by one number, either the largest entry or the average of the entries, and it shortens the spatial axes.",
            ),
            sec(
                "Key equations",
                r"On a window of values, the max is the largest entry and the average is the sum of the entries divided by how many there are. There is no weight to learn. With stride \(s\), the next window starts \(s\) steps later, and a window that would hang off the input is not used. A two-dimensional window uses the same rule on a rectangle. The number of full windows follows the same count as a filter of that width and stride. The drawing marks one window and does not mark a pooled number.",
                pool_fig,
                "Three cells labeled a, b, and c. The pooled value is not written.",
            ),
            sec(
                "Worked example",
                r"The window is 13, 4, 1. The maximum is 13. The average is \((13+4+1)/3 = 6\). Multiplying 13 by a coefficient would be a convolution, and this layer has no coefficient. A stride that leaves a leftover entry outside every full window drops that entry.",
            ),
            sec(
                "Pitfalls",
                r"Do not treat the pooled number as a learned weight. Do not average when the question asks for the max, and do not take the max when it asks for the average. Do not divide the sum by one less than the window length. Do not include a partial window when the question keeps only full windows. Do not flip the window: pooling does not use the signal-convolution flip.",
            ),
            sec(
                "Where this leads",
                r"The number that leaves a pooling window does not depend on a query. A later attention map builds weights from a query and keys, then forms a weighted sum of values. Those weights are not a max, and they are not a fixed average.",
            ),
        ],
    )
    save_explainer(
        "scaled-dot-product-attention",
        "Scaled dot-product attention",
        [
            sec(
                "The idea",
                r"A query vector asks how much each key should contribute. The comparison is a dot product: the sum of the coordinate-wise products of the two vectors. The natural exponential \(\exp\) is positive for every real input, and the natural logarithm \(\ln\) undoes it, so \(\exp(\ln u) = u\) whenever \(u > 0\). The scores become positive weights that add to 1 by a softmax. The output is the matching weighted sum of value vectors.",
            ),
            sec(
                "Key equations",
                r"If the query and a key have \(d\) coordinates, their dot product is the sum of the \(d\) products. The scaled score is that dot product divided by \(\sqrt{d}\). The division keeps a typical dot product from growing like \(\sqrt{d}\) when the coordinates are order one. For scores \(s_i\), the softmax weight on score \(i\) is \(\exp(s_i)\) divided by the sum of \(\exp(s_j)\) over every score. The output is the sum of weight \(i\) times value vector \(i\). The drawing names the query, the score, and the values, and it does not write a number.",
                attn_fig,
                "Three boxes in a row: query, score, and values. No score value is written.",
            ),
            sec(
                "Worked example",
                r"Two scaled scores are 0 and \(\ln 5\). The exponentials are 1 and 5, so the weights are \(1/6\) and \(5/6\). Values 6 and 3 then give \((1/6) \cdot 6 + (5/6) \cdot 3 = 3.5\). Separately, a query and a key of length 25 whose only nonzero coordinates are 15 and 5 have dot product 75. Dividing by \(\sqrt{25} = 5\) gives the scaled score 15. Skipping that square root would leave the score at 75.",
            ),
            sec(
                "Pitfalls",
                r"Do not skip the division by \(\sqrt{d}\). Dividing by \(d\) instead of by \(\sqrt{d}\) is a different score. Do not average the values when the question asks for the softmax weighted sum. Do not forget that \(\exp(\ln u) = u\). The softmax weights are positive and add to 1, and a larger score gets a larger weight. Dividing the values by \(\sqrt{d}\), instead of dividing the dot product, is a different map.",
            ),
            sec(
                "Where this leads",
                r"One query map, one key map, and one value map make a single attention output. A later layer can run several of these maps from different linear projections of the same input and mix them. The dot product also does not know the index of a token unless a position vector, or a bias that depends on the offset between indices, was added first.",
            ),
        ],
    )
    save_explainer(
        "multi-head-attention",
        "Multi-head attention",
        [
            sec(
                "The idea",
                r"Scaled dot-product attention uses one query map, one key map, and one value map. Multi-head attention runs several of those maps on the same input. Each head has its own learned linear maps, so each head can use a different notion of similarity. The heads are not copies of one shared projection unless the learned maps happen to agree.",
            ),
            sec(
                "Key equations",
                r"A head reads the input vector. If that vector has length \(m\), and the head's query and key have length \(r\), each of the query and key matrices has \(m r\) entries. If the value has length \(v\), the value matrix has \(m v\) entries. Attention inside the head then produces a vector of length \(v\). With \(h\) heads, the concatenation has length \(h v\). One output matrix multiplies that concatenation. If the output length is \(m\), the output matrix has \(h v m\) entries. These questions do not add biases, and the maps are reused at every token position, so the position count is not a factor. The drawing shows head A and head B each with its own arrow into one mix. Neither arrow runs from one head to the other, and the drawing does not write a count.",
                head_fig,
                "Head A and head B each have an arrow into one mix box. Neither head points at the other. No weight count is written.",
            ),
            sec(
                "Worked example",
                r"Let the input length be 11, let there be two heads, and let each head's query, key, and value have length 1. Each head has three matrices with 11 entries each, so 33 entries per head and 66 for both heads. The concatenation has length 2. The output matrix, back to length 11, has \(2 \cdot 11 = 22\) entries. The total is 88. Sharing one projection across the heads would not match this count, because each head's matrices are its own.",
            ),
            sec(
                "Pitfalls",
                r"Do not count the sequence length. The maps are reused at every position. Do not forget the output matrix: concatenation alone is not the last map. Do not force the heads to use equal matrices. Do not add a bias per position into the weight count when the question excludes biases. Do not order head A before head B as if the two maps depended on each other. They are separate.",
            ),
            sec(
                "Where this leads",
                r"The heads still do not know which token came first. A later position vector, added to each token before these maps, or a score bias that depends on the offset between positions, is what makes the result depend on order.",
            ),
        ],
    )
    save_explainer(
        "positional-encoding",
        "Position in an attention model",
        [
            sec(
                "The idea",
                r"Scaled dot-product attention compares vectors by dot products. If the vectors are only the token contents, the index of a token never enters the arithmetic. Permuting the tokens permutes the outputs in the same way, and the model cannot tell which token came first. Position is an extra input that depends on the index.",
            ),
            sec(
                "Key equations",
                r"One construction adds a position vector to the content vector, and attention reads the sum. Another construction leaves the contents alone and adds a bias, depending on the offset between the query index and the key index, into the score. A sinusoidal choice sets the even coordinate \(2i\) at position \(t\) to \(\sin(t / 10000^{2i/d})\), and the next coordinate to \(\cos(t / 10000^{2i/d})\). The power is inside the denominator, and that whole quotient is the angle. Sine of 0 is 0 and cosine of 0 is 1, so at position 0 the first pair is 0 and then 1. The drawing shows content, the added position, and attention, and it does not write a sum.",
                pos_fig,
                "Three boxes in a row: content, plus p, and attend. No coordinate sum is written.",
            ),
            sec(
                "Worked example",
                r"The content (4.5, 2) plus the position (1.5, \(-0.5\)) equals (6, 1.5). The sum of the coordinates is 7.5. Using the content alone would have summed to 6.5. The sinusoidal pair at position 0 sums to 1, which is a different construction and not this 7.5.",
            ),
            sec(
                "Pitfalls",
                r"Do not claim the dot product reads the index when no position vector and no offset bias are present. Do not swap the contents, leave the position vectors unswapped, and still expect the same vectors: the sums change. Do not treat a position vector as a convolutional filter. It is added to the token, or the offset enters the score. Do not treat the sinusoidal pair and a separately chosen position vector as the same numbers.",
            ),
            sec(
                "Where this leads",
                r"Once each token carries an index, a later next-token loss can train the attention maps to predict the following token. The position signal is part of the input to that prediction. It is not the loss.",
            ),
        ],
    )


def main():
    publish_graph()
    banks = [
        bank_dropout(),
        bank_weight(),
        bank_conv(),
        bank_pool(),
        bank_attention(),
        bank_heads(),
        bank_position(),
    ]
    explainers()
    snippets = {
        "dropout": "32.5",
        "weight-decay": "4.85",
        "convolutional-layer": "19",
        "pooling-layer": "13",
        "scaled-dot-product-attention": "3.5",
        "multi-head-attention": "88",
        "positional-encoding": "7.5",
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
