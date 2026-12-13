#!/usr/bin/env python3
"""Independent numeric check for CS 189 batch cs189-b4.

Recomputes each numeric answer from the samples in the prompts. Does not
import the generator. Symbolic keys are checked by finish().
"""
import json
import math
import os
import re

from verify_harness import check_expected, finish, load_banks, load_texts

SKILLS = [
    "activation-functions",
    "feedforward-network",
    "output-layer-and-loss",
    "layer-gradient",
    "weight-initialization",
    "batch-normalization",
]

HEADINGS = [
    "The idea",
    "Key equations",
    "Worked example",
    "Pitfalls",
    "Where this leads",
]

DEEP = {"symbolic", "order", "error", "multi"}

PREV = {
    "activation-functions": {"feedforward-network"},
    "feedforward-network": {"output-layer-and-loss", "layer-gradient"},
    "output-layer-and-loss": {"next-token-prediction", "layer-gradient"},
    "layer-gradient": {"stochastic-gradient-descent", "weight-decay"},
    "weight-initialization": {"batch-normalization"},
    "batch-normalization": {"dropout"},
}

VIDEOS = {
    "activation-functions": "68BZ5f7P94E",
    "feedforward-network": "aircAruvnKk",
    "output-layer-and-loss": "oTNjTejgYOQ",
    "layer-gradient": "5ogmEkujoqE",
    "weight-initialization": "tYFO434Lpm0",
    "batch-normalization": "dXB-KQYkzNU",
}


def show(x):
    return format(float(f"{float(x):.6g}"), ".6g")


def words(sections):
    text = " ".join(s["body_md"] for s in sections)
    text = re.sub(r"<svg[\s\S]*?</svg>", " ", text)
    text = re.sub(r"\\\(|\\\)|\\\[|\\\]", " ", text)
    text = re.sub(r"\\[a-zA-Z]+", " ", text)
    return len(re.findall(r"[A-Za-z0-9']+", text))


def main():
    mismatches = []
    banks = load_banks(SKILLS)
    texts = load_texts(SKILLS)
    expected = {}

    # Rectified outputs of -5, 2, and 4. Sum is 6.
    expected["activation-functions-r1-q2"] = max(-5, 0) + max(2, 0) + max(4, 0)

    # Sigmoid derivative at 0 is (1/2)*(1/2).
    expected["activation-functions-r2-q2"] = 0.5 * (1 - 0.5)

    # Local derivatives 1 and 0. Backpropagated sum is 2*1 + 5*0.
    expected["activation-functions-r2-q3"] = 2 * 1 + 5 * 0

    # Pre-activation 2*4-3 = 5, rectified 5, then (1/2)*5+1.
    pre = 2 * 4 + (-3)
    if pre != 5:
        mismatches.append(f"activation final pre-activation recomputed as {pre}")
    expected["activation-functions-r4-q2"] = 0.5 * max(pre, 0) + 1

    # Affine unit: 2*3 + 1*1 - 2.
    expected["feedforward-network-r1-q2"] = 2 * 3 + 1 * 1 + (-2)

    # Hidden pre-activations 1 and 9, both positive. Output 2*1 + (-1)*9 + 4.
    h1 = 1 * 2 + 3 * 0 + (-1)
    h2 = 4 * 2 + (-1) * 0 + 1
    if (h1, h2) != (1, 9):
        mismatches.append(f"feedforward hidden recomputed as {(h1, h2)}")
    expected["feedforward-network-r2-q2"] = 2 * h1 + (-1) * h2 + 4

    # Weight entries only: 3*2 + 1*3.
    expected["feedforward-network-r2-q3"] = 3 * 2 + 1 * 3

    # Hidden 2*3 + (-2)*1 + 1 = 5, output 3*5 - 4.
    hidden = 2 * 3 + (-2) * 1 + 1
    if hidden != 5:
        mismatches.append(f"feedforward r4 hidden recomputed as {hidden}")
    expected["feedforward-network-r4-q2"] = 3 * hidden + (-4)

    # Squared error (4-1)^2.
    expected["output-layer-and-loss-r1-q2"] = (4 - 1) ** 2

    # Softmax of exp scores 4, 1, 1. First probability 4/6.
    exps = (math.exp(math.log(4)), math.exp(0), math.exp(0))
    expected["output-layer-and-loss-r2-q2"] = exps[0] / sum(exps)

    # Negative log of that probability.
    expected["output-layer-and-loss-r2-q3"] = -math.log(exps[0] / sum(exps))

    # Scores log 5 and log 3. Loss of the second class is -log(3/8).
    p_second = 3 / (5 + 3)
    expected["output-layer-and-loss-r4-q2"] = -math.log(p_second)

    # Outer-product entry sum (2-3)*(4+1).
    expected["layer-gradient-r1-q2"] = (2 + (-3)) * (4 + 1)

    # Upstream (5, 4), local derivatives (1, 0), input (3, 2). Entry (1, 2) is 5*2.
    delta0 = 5 * 1
    expected["layer-gradient-r2-q2"] = delta0 * 2

    # Average of bias derivatives 2 and 8.
    expected["layer-gradient-r2-q3"] = (2 + 8) / 2

    # Column (1, 2, 3) times input 4. Sum of entries.
    expected["layer-gradient-r4-q2"] = (1 + 2 + 3) * 4

    # Linear weight variance 1/8.
    expected["weight-initialization-r1-q2"] = 1 / 8

    # Four weights, variance 0.25, input variance 2.
    expected["weight-initialization-r2-q2"] = 4 * 0.25 * 2

    # Rectified second-moment target: weight variance 2/10.
    expected["weight-initialization-r2-q3"] = 2 / 10

    # Unscaled weights, fan-in 5, input variance 1.
    expected["weight-initialization-r4-q2"] = 5 * 1 * 1

    # Values 1 and 5. Mean 3, standard deviation 2, first normalized value -1.
    mu = (1 + 5) / 2
    sigma = math.sqrt(((1 - mu) ** 2 + (5 - mu) ** 2) / 2)
    expected["batch-normalization-r1-q2"] = (1 - mu) / sigma

    # Scale 4 and shift 2 on that normalized value.
    expected["batch-normalization-r2-q2"] = 4 * ((1 - mu) / sigma) + 2

    # Values 2, 2, 8. Third normalized value is sqrt(2).
    vals = (2, 2, 8)
    mu3 = sum(vals) / len(vals)
    var3 = sum((v - mu3) ** 2 for v in vals) / len(vals)
    expected["batch-normalization-r2-q3"] = (8 - mu3) / math.sqrt(var3)

    # Stored mean 6, stored standard deviation 3, new value 15.
    expected["batch-normalization-r4-q2"] = (15 - 6) / math.sqrt(9)

    numeric = check_expected(banks, expected, mismatches)

    # Worked examples use different numbers from the stems.
    if show(0.5 * 0.5) != "0.25":
        mismatches.append("sigmoid derivative token drifted")
    worked_act = 8 * 1
    if worked_act != 8:
        mismatches.append("activation worked product is not 8")
    if abs(8 * 0.5 + 2.5 - 6.5) > 1e-12 or abs(0.4 * 6.5 + 0.7 - 3.3) > 1e-12:
        mismatches.append("feedforward worked arithmetic drifted")
    if abs(7 / 18 - 0.3888888888888889) > 1e-12:
        mismatches.append("output worked probability is not 7/18")
    if show(7 / 18) != "0.388889" or show(math.log(18 / 7)) != "0.944462":
        mismatches.append("output worked tokens drifted")
    if 7 * 6 != 42 or 7 * 9 != 63:
        mismatches.append("layer worked outer product drifted")
    if show(1 / 6) != "0.166667" or show(2 / 6) != "0.333333":
        mismatches.append("weight worked variances drifted")
    dev = (11 - 17) ** 2
    batch_std = math.sqrt((dev + 0 + dev) / 3)
    batch_norm = (11 - 17) / batch_std
    if show(batch_std) != "4.89898" or show(batch_norm) != "-1.22474":
        mismatches.append(
            f"batch worked tokens {show(batch_std)} and {show(batch_norm)}"
        )

    snippets = {
        "activation-functions": "contributed nothing",
        "feedforward-network": "6.5",
        "output-layer-and-loss": "0.388889",
        "layer-gradient": "42",
        "weight-initialization": "0.166667",
        "batch-normalization": "-1.22474",
    }
    for sid, bank in banks.items():
        rounds = {1: 0, 2: 0, 3: 0, 4: 0}
        deep = 0
        for q in bank["questions"]:
            rounds[q["round"]] += 1
            if q["type"] in DEEP:
                deep += 1
            expl = q.get("explanation") or ""
            if len(expl) < 60:
                mismatches.append(f"{q['id']}: explanation shorter than 60 characters")
            if re.search(r"\b(option|choice)\s+[A-D]\b", expl):
                mismatches.append(f"{q['id']}: explanation refers to an option letter")
            if q["round"] == 4:
                if set(q.get("preview") or []) != PREV[sid]:
                    mismatches.append(f"{q['id']}: preview {q.get('preview')}")
            elif q.get("preview"):
                mismatches.append(f"{q['id']}: preview outside round 4")
            if snippets[sid] in q.get("prompt", ""):
                mismatches.append(f"{q['id']}: worked-example token appears in the stem")
        if rounds != {1: 3, 2: 3, 3: 3, 4: 3}:
            mismatches.append(f"{sid}: round counts {rounds}")
        if deep < 3:
            mismatches.append(f"{sid}: deep count {deep}")
        if snippets[sid] not in texts[sid]:
            mismatches.append(f"{sid}: explainer missing worked token {snippets[sid]!r}")

    root = os.path.dirname(os.path.abspath(__file__))
    graph = json.load(open(os.path.join(root, "skills.json"), encoding="utf-8"))
    by_id = {s["id"]: s for s in graph["skills"]}
    exp_dir = os.path.join(root, "explainers")
    for sid in SKILLS:
        data = json.load(open(os.path.join(exp_dir, sid + ".json"), encoding="utf-8"))
        sections = data["sections"]
        headings = [s["heading"] for s in sections]
        if headings != HEADINGS:
            mismatches.append(f"{sid}: headings {headings}")
        n = words(sections)
        if not 250 <= n <= 500:
            mismatches.append(f"{sid}: explainer has {n} words")
        if not any(s.get("figure") for s in sections):
            mismatches.append(f"{sid}: explainer has no figure")
        worked = sections[2]["body_md"]
        if snippets[sid] not in worked:
            mismatches.append(f"{sid}: worked example missing {snippets[sid]!r}")
        if "endorsed" in json.dumps(data):
            mismatches.append(f"{sid}: explainer mentions endorsed")
        skill = by_id[sid]
        if skill.get("status") == "coming-soon":
            mismatches.append(f"{sid}: still coming soon")
        video = skill.get("video") or {}
        if video.get("endorsed"):
            mismatches.append(f"{sid}: video endorsed must stay unset")
        url = video.get("url") or ""
        if VIDEOS[sid] not in url:
            mismatches.append(f"{sid}: video url {url}")
        if not video.get("title"):
            mismatches.append(f"{sid}: video title missing")

    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()
