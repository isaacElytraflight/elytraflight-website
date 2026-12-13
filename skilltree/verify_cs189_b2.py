#!/usr/bin/env python3
"""Independent numeric check for CS 189 batch cs189-b2.

Recomputes each numeric answer from the samples in the prompts. Does not
import the generator. Symbolic keys are checked by finish().
"""
import math
import re

import numpy as np

from verify_harness import check_expected, finish, load_banks, load_texts

SKILLS = [
    "k-nearest-neighbors",
    "k-means-clustering",
    "pca-reconstruction",
    "kernel-density-estimate",
    "gaussian-mixture-model",
    "expectation-maximization",
    "bias-variance-tradeoff",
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
    "k-nearest-neighbors": {"bias-variance-tradeoff"},
    "k-means-clustering": {"gaussian-mixture-model"},
    "pca-reconstruction": {"principal-components-regression", "low-rank-approximation"},
    "kernel-density-estimate": {"gaussian-mixture-model"},
    "gaussian-mixture-model": {"expectation-maximization"},
    "expectation-maximization": {"logistic-regression"},
    "bias-variance-tradeoff": {"ridge-regression", "weight-decay"},
}


def gauss(x, mean, var):
    z = (x - mean) ** 2 / (2.0 * var)
    return math.exp(-z) / math.sqrt(2.0 * math.pi * var)


def sqdist(a, b):
    a = np.asarray(a, dtype=float)
    b = np.asarray(b, dtype=float)
    return float(np.sum((a - b) ** 2))


def box_density(samples, width, query):
    """Average of box bumps of height 1/2 on [-1, 1], scaled by 1/width."""
    hits = 0.0
    for sample in samples:
        if abs((query - sample) / width) <= 1.0:
            hits += 0.5 / width
    return hits / len(samples)


def assign_means(points, centers):
    """One assignment and one mean update. Returns new centers and the new sum of squares."""
    points = [np.asarray(p, dtype=float) for p in points]
    centers = [np.asarray(c, dtype=float) for c in centers]
    groups = [[] for _ in centers]
    for point in points:
        dists = [sqdist(point, center) for center in centers]
        groups[int(np.argmin(dists))].append(point)
    updated = []
    total = 0.0
    for group, center in zip(groups, centers):
        if not group:
            updated.append(center)
            continue
        mean = np.mean(np.stack(group, axis=0), axis=0)
        updated.append(mean)
        for point in group:
            total += sqdist(point, mean)
    return updated, total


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

    # Neighbor distances. Squared Euclidean, then a square root only where the stem asks for it.
    train = np.array([[0.0, 0.0], [3.0, 0.0], [0.0, 4.0]])
    query = np.array([1.0, 1.0])
    d2 = np.sum((train - query) ** 2, axis=1)
    expected["k-nearest-neighbors-r1-q2"] = math.sqrt(float(np.min(d2)))

    train = np.array([[0.0, 0.0], [4.0, 0.0], [0.0, 3.0]])
    d2 = np.sum((train - query) ** 2, axis=1)
    expected["k-nearest-neighbors-r2-q2"] = float(np.sort(d2)[1])

    train = np.array([[0.0, 0.0], [2.0, 0.0], [0.0, 2.0], [5.0, 5.0]])
    labels = np.array([1, -1, -1, -1])
    query = np.array([0.5, 0.5])
    d2 = np.sum((train - query) ** 2, axis=1)
    nearest = np.argsort(d2)[:3]
    expected["k-nearest-neighbors-r2-q3"] = float(np.sum(labels[nearest] == -1))

    train = np.array([[0.0, 0.0], [6.0, 0.0], [0.0, 8.0], [1.0, 1.0]])
    query = np.array([2.0, 2.0])
    d2 = np.sum((train - query) ** 2, axis=1)
    expected["k-nearest-neighbors-r4-q2"] = float(np.sort(d2)[1])

    # k-means: one assign-and-mean pass.
    updated, _ = assign_means([[0.0], [2.0], [10.0]], [[0.0], [9.0]])
    expected["k-means-clustering-r1-q2"] = float(updated[0][0])

    updated, _ = assign_means(
        [[0.0, 0.0], [0.0, 2.0], [6.0, 1.0], [6.0, 3.0]],
        [[1.0, 1.0], [5.0, 1.0]],
    )
    expected["k-means-clustering-r2-q2"] = float(updated[0][1])

    updated, total = assign_means([[0.0], [2.0], [10.0]], [[0.0], [10.0]])
    expected["k-means-clustering-r2-q3"] = total

    _, total = assign_means(
        [[0.0, 0.0], [3.0, 0.0], [12.0, 1.0]],
        [[1.0, 1.0], [9.0, 1.0]],
    )
    expected["k-means-clustering-r4-q2"] = total

    # Centered rows (2, -2), (-2, -2), (0, 4). Keep the unit vector (0, 1).
    rows = np.array([[2.0, -2.0], [-2.0, -2.0], [0.0, 4.0]])
    direction = np.array([0.0, 1.0])
    scores = rows @ direction
    reconstructed = np.outer(scores, direction)
    discarded = rows - reconstructed
    expected["pca-reconstruction-r1-q2"] = float(np.sum(discarded[0] ** 2))
    expected["pca-reconstruction-r2-q2"] = float(np.sum(discarded ** 2))
    expected["pca-reconstruction-r2-q3"] = float(np.sum(reconstructed ** 2))
    # Covariance eigenvalues 8 and 8/3. Kept share is the larger one.
    cov_eigs = np.array([8.0, 8.0 / 3.0])
    expected["pca-reconstruction-r4-q2"] = float(np.max(cov_eigs) / np.sum(cov_eigs))

    expected["kernel-density-estimate-r1-q2"] = box_density([0.0, 2.0, 4.0], 1.0, 1.0)
    expected["kernel-density-estimate-r2-q2"] = box_density([0.0, 0.0, 3.0], 1.0, 3.0)
    expected["kernel-density-estimate-r2-q3"] = box_density([0.0, 4.0], 2.0, 2.0)
    expected["kernel-density-estimate-r4-q2"] = box_density([1.0, 2.0, 3.0], 2.0, 0.0)

    d0 = gauss(0.0, 0.0, 1.0)
    d3 = gauss(0.0, 3.0, 1.0)
    expected["gaussian-mixture-model-r1-q2"] = 0.5 * d0 + 0.5 * d3
    expected["gaussian-mixture-model-r2-q2"] = 1.0 - 0.2 - 0.5
    d2 = gauss(0.0, 2.0, 1.0)
    expected["gaussian-mixture-model-r2-q3"] = 0.25 * d0 + 0.75 * d2
    expected["gaussian-mixture-model-r4-q2"] = (0.5 * d0) / (0.5 * d0 + 0.5 * d3)

    # Responsibilities 0.75 and 0.25 on points 0 and 4.
    mass = 0.75 + 0.25
    weighted = 0.75 * 0.0 + 0.25 * 4.0
    mean = weighted / mass
    expected["expectation-maximization-r1-q2"] = mean
    variance = (0.75 * (0.0 - mean) ** 2 + 0.25 * (4.0 - mean) ** 2) / mass
    expected["expectation-maximization-r2-q2"] = variance
    expected["expectation-maximization-r2-q3"] = (1.0 + 1.0 + 0.0) / 3.0

    r_at_0 = (0.5 * gauss(0.0, 0.0, 1.0)) / (
        0.5 * gauss(0.0, 0.0, 1.0) + 0.5 * gauss(0.0, 2.0, 1.0)
    )
    r_at_2 = (0.5 * gauss(2.0, 0.0, 1.0)) / (
        0.5 * gauss(2.0, 0.0, 1.0) + 0.5 * gauss(2.0, 2.0, 1.0)
    )
    em_mass = r_at_0 + r_at_2
    expected["expectation-maximization-r4-q2"] = (r_at_0 * 0.0 + r_at_2 * 2.0) / em_mass

    values = np.array([2.0, 4.0, 6.0])
    pred_var = float(np.mean((values - np.mean(values)) ** 2))
    expected["bias-variance-tradeoff-r1-q2"] = 4.0 + 2.0 ** 2 + 3.0
    expected["bias-variance-tradeoff-r2-q2"] = pred_var
    expected["bias-variance-tradeoff-r2-q3"] = 1.0 + (4.0 - 1.0) ** 2 + pred_var
    values = np.array([0.0, 0.0, 6.0])
    pred_mean = float(np.mean(values))
    pred_var = float(np.mean((values - pred_mean) ** 2))
    expected["bias-variance-tradeoff-r4-q2"] = 5.0 + (pred_mean - 2.0) ** 2 + pred_var

    numeric = check_expected(banks, expected, mismatches)

    # Worked examples use different numbers from the stems. Recompute them here.
    worked_density = 0.4 * gauss(4.0, -1.0, 1.0) + 0.6 * gauss(4.0, 4.0, 1.0)
    worked_density_token = format(float(f"{worked_density:.6g}"), ".6g")
    em_mean = 0.3 * (-1.0) + 0.7 * 5.0
    em_var = 0.3 * (-1.0 - em_mean) ** 2 + 0.7 * (5.0 - em_mean) ** 2
    bias_values = np.array([9.0, 12.0, 21.0])
    bias_mean = float(np.mean(bias_values))
    bias_var = float(np.mean((bias_values - bias_mean) ** 2))
    bias_total = 17.0 + (bias_mean - 20.0) ** 2 + bias_var

    snippets = {
        "k-nearest-neighbors": "(8,1)",
        "k-means-clustering": "14.5",
        "pca-reconstruction": "54",
        "kernel-density-estimate": "frac{1}{12}",
        "gaussian-mixture-model": worked_density_token,
        "expectation-maximization": f"{em_var:.2f}",
        "bias-variance-tradeoff": str(int(bias_total)) if bias_total == int(bias_total) else str(bias_total),
    }
    if abs(em_mean - 3.2) > 1e-12 or abs(em_var - 7.56) > 1e-12:
        mismatches.append("EM worked mean or variance did not recompute to 3.2 and 7.56")
    if abs(bias_var - 26.0) > 1e-12 or abs(bias_total - 79.0) > 1e-12:
        mismatches.append("bias worked variance or total did not recompute to 26 and 79")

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

    # Explainer structure. load_texts returns a JSON string of the whole file.
    import json
    import os
    exp_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "explainers")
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

    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()
