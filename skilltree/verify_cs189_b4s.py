#!/usr/bin/env python3
"""Independent numeric check for CS 189 batch cs189-b4s.

Recomputes each numeric answer from the samples in the prompts. Does not
import the generator. Symbolic keys are checked by finish().
"""
import json
import math
import os
import re

from verify_harness import check_expected, finish, load_banks, load_texts

SKILLS = [
    "dropout",
    "weight-decay",
    "convolutional-layer",
    "pooling-layer",
    "scaled-dot-product-attention",
    "multi-head-attention",
    "positional-encoding",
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
    "dropout": {"weight-decay"},
    "weight-decay": {"convolutional-layer"},
    "convolutional-layer": {"pooling-layer"},
    "pooling-layer": {"scaled-dot-product-attention"},
    "scaled-dot-product-attention": {"multi-head-attention", "positional-encoding"},
    "multi-head-attention": {"positional-encoding"},
    "positional-encoding": {"next-token-prediction"},
}

VIDEOS = {
    "dropout": "ARq74QuavAo",
    "weight-decay": "vGFW6-UkDqM",
    "convolutional-layer": "KTB_OFoAQcc",
    "pooling-layer": "KKmCnwGzSv8",
    "scaled-dot-product-attention": "c4vxarctsdA",
    "multi-head-attention": "HQn1QKQYXVg",
    "positional-encoding": "IHu3QehUmrQ",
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

    # Inverted dropout, p = 1/2. Values 4 and 10, masks keep and drop.
    scale = 1 / 0.5
    if scale != 2:
        mismatches.append(f"dropout scale recomputed as {scale}")
    expected["dropout-r1-q2"] = 4 * scale + 0

    # Values 2, 5, 8 with masks keep, drop, keep.
    expected["dropout-r2-q2"] = 2 * scale + 0 + 8 * scale

    # Two independent keeps at probability 1/2.
    expected["dropout-r2-q3"] = 0.5 * 0.5

    # Values 3 and 6, both kept.
    expected["dropout-r4-q2"] = 3 * scale + 6 * scale

    # Penalty (0.2/2) * (3^2 + 1^2).
    expected["weight-decay-r1-q2"] = (0.2 / 2) * (3 ** 2 + 1 ** 2)

    # w = 5, g = 1, eta = 0.2, lambda = 0.5.
    expected["weight-decay-r2-q2"] = (1 - 0.2 * 0.5) * 5 - 0.2 * 1

    # Gradient lambda * w for w = (2, -3), lambda = 4. Sum of entries.
    expected["weight-decay-r2-q3"] = 4 * (2 + (-3))

    # w = (6, 2), g = (1, 3), eta = 0.1, lambda = 5.
    shrink = 1 - 0.1 * 5
    if abs(shrink - 0.5) > 1e-12:
        mismatches.append(f"weight-decay shrink recomputed as {shrink}")
    expected["weight-decay-r4-q2"] = (shrink * 6 - 0.1 * 1) + (shrink * 2 - 0.1 * 3)

    # Input 1, 3, 2, 4. Filter 1, 0, -1. No flip.
    first = 1 * 1 + 3 * 0 + 2 * (-1)
    second = 3 * 1 + 2 * 0 + 4 * (-1)
    if (first, second) != (-1, -1):
        mismatches.append(f"conv windows recomputed as {(first, second)}")
    expected["convolutional-layer-r1-q2"] = first + second

    # 3 by 3 filter, 4 input channels, 2 output channels.
    expected["convolutional-layer-r2-q2"] = 3 * 3 * 4 * 2

    # n = 10, k = 4, stride 2, full windows only.
    expected["convolutional-layer-r2-q3"] = (10 - 4) // 2 + 1

    # 3 by 3 input, 2 by 2 diagonal filter. Sum of four window diagonals.
    grid = ((1, 2, 3), (0, 1, 4), (2, 0, 5))
    diag = 0
    for i in range(2):
        for j in range(2):
            diag += grid[i][j] + grid[i + 1][j + 1]
    expected["convolutional-layer-r4-q2"] = diag

    # Max of 2, 8, 3.
    expected["pooling-layer-r1-q2"] = max(2, 8, 3)

    # Windows (1, 4) and (2, 7). The final 3 is not a full window.
    expected["pooling-layer-r2-q2"] = max(1, 4) + max(2, 7)

    # Averages of (2, 6) and (4, 8).
    expected["pooling-layer-r2-q3"] = (2 + 6) / 2 + (4 + 8) / 2

    # 2 by 2 max pool, stride 2, on the 4 by 4 grid.
    block = (
        (1, 5, 2, 3),
        (4, 0, 8, 1),
        (2, 2, 0, 6),
        (7, 1, 3, 4),
    )
    quad = 0
    for i in (0, 2):
        for j in (0, 2):
            window = [block[i + a][j + b] for a in (0, 1) for b in (0, 1)]
            quad += max(window)
    expected["pooling-layer-r4-q2"] = quad

    # Dot product of two length-4 all-ones vectors, divided by sqrt(4).
    expected["scaled-dot-product-attention-r1-q2"] = 4 / math.sqrt(4)

    # Scores 0 and ln 4. Weights 1/5 and 4/5. Values 5 and 10.
    expected["scaled-dot-product-attention-r2-q2"] = (1 / 5) * 5 + (4 / 5) * 10

    # Scores ln 2, 0, ln 2. Weights 2/5, 1/5, 2/5. Values 10, 0, 0.
    expected["scaled-dot-product-attention-r2-q3"] = (2 / 5) * 10

    # Scores ln 3 and 0. Weights 3/4 and 1/4. Values 8 and 4.
    expected["scaled-dot-product-attention-r4-q2"] = (3 / 4) * 8 + (1 / 4) * 4

    # Head vectors (1, 3) and (2, 0).
    expected["multi-head-attention-r1-q2"] = 1 + 3 + 2 + 0

    # m = 2, h = 2, query/key/value length 1, output length 2, no biases.
    expected["multi-head-attention-r2-q2"] = (2 * 1 * 3) * 2 + (2 * 1) * 2

    # Row (1, 0, 0, 1) dotted with (3, 1, 0, 4).
    expected["multi-head-attention-r2-q3"] = 3 * 1 + 4 * 1

    # Rows (1, 0, 0, 1) and (0, 1, 0, 0) on (2, 5, 1, 1).
    expected["multi-head-attention-r4-q2"] = (2 * 1 + 1 * 1) + (5 * 1)

    # Content (2, 3) plus position (4, 0). Sum of coordinates.
    expected["positional-encoding-r1-q2"] = (2 + 4) + (3 + 0)

    # Attention inputs (6, 3) and (1, 6).
    expected["positional-encoding-r2-q2"] = 6 * 1 + 3 * 6

    # Content dot 4 plus same-index bias 3.
    expected["positional-encoding-r2-q3"] = 4 + 3

    # Content (1, 0) plus position (1, 1) is (2, 1). Dot with itself.
    expected["positional-encoding-r4-q2"] = 2 * 2 + 1 * 1

    numeric = check_expected(banks, expected, mismatches)

    # Worked examples use different numbers from the stems.
    if show(13 / 0.4) != "32.5":
        mismatches.append("dropout worked scale drifted")
    decay = (1 - 0.05 * 8) * 9 - 0.05 * 11
    if show(decay) != "4.85":
        mismatches.append(f"weight-decay worked token {show(decay)}")
    if 6 * 3 + 1 * 1 != 19:
        mismatches.append("conv worked window drifted")
    if max(13, 4, 1) != 13:
        mismatches.append("pooling worked max drifted")
    attn = (1 / 6) * 6 + (5 / 6) * 3
    if show(attn) != "3.5":
        mismatches.append(f"attention worked token {show(attn)}")
    if 11 * 3 * 2 + 2 * 11 != 88:
        mismatches.append("multi-head worked count drifted")
    if show(4.5 + 1.5 + 2 - 0.5) != "7.5":
        mismatches.append("position worked sum drifted")

    snippets = {
        "dropout": "32.5",
        "weight-decay": "4.85",
        "convolutional-layer": "19",
        "pooling-layer": "13",
        "scaled-dot-product-attention": "3.5",
        "multi-head-attention": "88",
        "positional-encoding": "7.5",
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
