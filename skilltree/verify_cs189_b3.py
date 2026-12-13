#!/usr/bin/env python3
"""Independent numeric check for CS 189 batch cs189-b3.

Recomputes each numeric answer from the samples in the prompts. Does not
import the generator. Symbolic keys are checked by finish().
"""
import json
import math
import os
import re

from verify_harness import check_expected, finish, load_banks, load_texts

SKILLS = [
    "logistic-regression",
    "logistic-decision-boundary",
    "logistic-regression-gradient",
    "empirical-risk",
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
    "logistic-regression": {
        "logistic-decision-boundary",
        "logistic-regression-gradient",
    },
    "logistic-decision-boundary": {"logistic-regression-gradient"},
    "logistic-regression-gradient": {"stochastic-gradient-descent"},
    "empirical-risk": {"stochastic-gradient-descent"},
}


def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))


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

    # Score 2*1 + (-1)*3 + (-1) = -2. Probability of label 1.
    score = 2 * 1 + (-1) * 3 + (-1)
    if score != -2:
        mismatches.append(f"logistic r1 score recomputed as {score}")
    expected["logistic-regression-r1-q2"] = sigmoid(score)

    # Score log(3), label 1. Sigmoid(log 3) = 3/4.
    expected["logistic-regression-r2-q2"] = sigmoid(math.log(3))

    # Two rows at score 0, labels 1 and 0. Each loss is log(2). Average is log(2).
    if abs(sigmoid(0) - 0.5) > 1e-12:
        mismatches.append("sigmoid(0) is not 1/2")
    expected["logistic-regression-r2-q3"] = -math.log(sigmoid(0))

    # Score log(2)+log(2) = log(4). Probability 4/5.
    expected["logistic-regression-r4-q2"] = sigmoid(math.log(2) + math.log(2))

    # Score 3*1+4*2+1 = 12, norm 5, distance 12/5.
    score = 3 * 1 + 4 * 2 + 1
    norm = math.sqrt(3 * 3 + 4 * 4)
    expected["logistic-decision-boundary-r1-q2"] = abs(score) / norm

    # Score 2*3 + (-2) = 4, norm 2, distance 2.
    score = 0 * 5 + 2 * 3 + (-2)
    norm = math.sqrt(0 + 2 * 2)
    expected["logistic-decision-boundary-r2-q2"] = abs(score) / norm

    # Score 6+8-3 = 11, norm 10, distance 1.1.
    score = 6 * 1 + 8 * 1 + (-3)
    norm = math.sqrt(6 * 6 + 8 * 8)
    expected["logistic-decision-boundary-r2-q3"] = abs(score) / norm

    # Score -6*2+2 = -10, norm 10, distance 1.
    score = 8 * 0 + (-6) * 2 + 2
    norm = math.sqrt(8 * 8 + (-6) * (-6))
    expected["logistic-decision-boundary-r4-q2"] = abs(score) / norm

    # One row, x=4, y=1, p=1/2. Derivative (p-y)*x = -2.
    expected["logistic-regression-gradient-r1-q2"] = (0.5 - 1) * 4

    # Two rows at p=1/2. Terms -1 and 2. Average 1/2.
    term1 = (0.5 - 1) * 2
    term2 = (0.5 - 0) * 4
    expected["logistic-regression-gradient-r2-q2"] = (term1 + term2) / 2

    # One row, x=2, y=0, p=1/2. Derivative 1. Step 0.2 subtracts 0.2.
    deriv = (0.5 - 0) * 2
    expected["logistic-regression-gradient-r2-q3"] = 0 - 0.2 * deriv

    # Rows (2,0) label 1 and (0,4) label 0, p=1/2. Second coordinate of the average.
    g1 = (0.5 - 1) * 0
    g2 = (0.5 - 0) * 4
    expected["logistic-regression-gradient-r4-q2"] = (g1 + g2) / 2

    # Losses 1, 1, 7. Average 3.
    losses = (1, 1, 7)
    expected["empirical-risk-r1-q2"] = sum(losses) / len(losses)

    # Gradients 2, 3, 7. Average 4.
    grads = (2, 3, 7)
    expected["empirical-risk-r2-q2"] = sum(grads) / len(grads)

    # Losses 2, 4, 6 average to 4. Fresh expectation 9. Gap 5.
    losses = (2, 4, 6)
    risk = sum(losses) / len(losses)
    expected["empirical-risk-r2-q3"] = 9 - risk

    # Losses 1, 3, 5, 7. Uniform expectation equals the average 4.
    losses = (1, 3, 5, 7)
    expected["empirical-risk-r4-q2"] = sum(losses) / len(losses)

    numeric = check_expected(banks, expected, mismatches)

    # Worked examples use different numbers from the stems.
    worked_prob = sigmoid(math.log(5))
    worked_loss = -math.log(worked_prob)
    if abs(worked_prob - 5 / 6) > 1e-12:
        mismatches.append("logistic worked probability is not 5/6")
    if show(worked_prob) != "0.833333" or show(worked_loss) != "0.182322":
        mismatches.append(
            f"logistic worked tokens {show(worked_prob)} and {show(worked_loss)}"
        )
    worked_distance = 16 / 13
    if abs(5 + 12 - 1 - 16) > 1e-12 or abs(math.sqrt(25 + 144) - 13) > 1e-12:
        mismatches.append("boundary worked score or norm is not 16 and 13")
    if show(worked_distance) != "1.23077":
        mismatches.append("boundary worked token " + show(worked_distance))
    worked_grad = (0.75 - 1) * 12
    if abs(worked_grad - (-3)) > 1e-12:
        mismatches.append("gradient worked coordinate is not -3")
    risk_losses = (8, 8, 14)
    risk_grads = (11, 11, 17)
    if abs(sum(risk_losses) / 3 - 10) > 1e-12:
        mismatches.append("empirical worked average is not 10")
    if abs(sum(risk_grads) / 3 - 13) > 1e-12:
        mismatches.append("empirical worked gradient average is not 13")
    if abs((18 - 10) - 8) > 1e-12:
        mismatches.append("empirical worked gap is not 8")

    snippets = {
        "logistic-regression": "0.833333",
        "logistic-decision-boundary": "1.23077",
        "logistic-regression-gradient": "(-3,-3)",
        "empirical-risk": "8, 8, and 14",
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
        if "endorsed" in json.dumps(data):
            mismatches.append(f"{sid}: explainer mentions endorsed")

    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()
