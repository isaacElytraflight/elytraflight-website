#!/usr/bin/env python3
"""Independent numeric check for CS 189 batch cs189-b5.

Recomputes each numeric answer from the samples in the prompts. Does not
import the generator. Symbolic keys are checked by finish().
"""
import json
import math
import os
import re

from verify_harness import check_expected, finish, load_banks, load_texts

SKILLS = [
    "next-token-prediction",
    "pretraining-and-post-training",
    "markov-decision-process",
    "policy-return",
    "delegated-multi-agent",
    "reinforce-policy-gradient",
    "group-relative-policy",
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
    "next-token-prediction": {"pretraining-and-post-training", "temperature-sampling"},
    "pretraining-and-post-training": {"reinforce-policy-gradient", "group-relative-policy"},
    "markov-decision-process": {"policy-return", "tool-using-agent"},
    "policy-return": {"delegated-multi-agent", "reinforce-policy-gradient"},
    "delegated-multi-agent": {"reinforce-policy-gradient"},
    "reinforce-policy-gradient": {"group-relative-policy"},
    "group-relative-policy": {"tool-using-agent"},
}

VIDEOS = {
    "next-token-prediction": "r5RbHv3CIxw",
    "pretraining-and-post-training": "PWDhTBd3cZI",
    "markov-decision-process": "2iF9PRriA7w",
    "policy-return": "kJ2O3wAhBt8",
    "delegated-multi-agent": "qgb0gyrpiGk",
    "reinforce-policy-gradient": "boEO7tN7uoY",
    "group-relative-policy": "EX8-ucKOBbA",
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

    # Exponentiated scores 2, 6, 2. Observed middle token. Loss -ln(0.6).
    expected["next-token-prediction-r1-q2"] = -math.log(6 / 10)

    # Probabilities 1/2 and 1/8. Average negative log is 2 ln 2.
    expected["next-token-prediction-r2-q2"] = 0.5 * (-math.log(0.5) + -math.log(0.125))

    # Product of 1/2, 1/3, and 1/5.
    expected["next-token-prediction-r2-q3"] = (1 / 2) * (1 / 3) * (1 / 5)

    # Probabilities 1/3, 1/3, 1/9, 1/9. Average negative log.
    parts = (1 / 3, 1 / 3, 1 / 9, 1 / 9)
    expected["next-token-prediction-r4-q2"] = sum(-math.log(p) for p in parts) / 4

    # Corpus losses 0.4, 1.2, and 2. Average.
    expected["pretraining-and-post-training-r1-q2"] = (0.4 + 1.2 + 2.0) / 3

    # Preferred score 2, rejected score 1. Loss ln(1+exp(-1)).
    expected["pretraining-and-post-training-r2-q2"] = math.log(1 + math.exp(-1))

    # Gaps 0 and 1. Average of the two preference losses.
    loss0 = math.log(1 + math.exp(0))
    loss1 = math.log(1 + math.exp(-1))
    expected["pretraining-and-post-training-r2-q3"] = 0.5 * (loss0 + loss1)

    # Losses ln 2, ln 4, ln 8. Average is 2 ln 2.
    expected["pretraining-and-post-training-r4-q2"] = (
        math.log(2) + math.log(4) + math.log(8)
    ) / 3

    # Next-state probabilities 0.25 and 0.35. Remainder sums the column to 1.
    expected["markov-decision-process-r1-q2"] = 1 - 0.25 - 0.35

    # Stay 1/2, leave 1/2, and the other state returns with probability 1.
    expected["markov-decision-process-r2-q2"] = (1 / 2) * (1 / 2) + (1 / 2) * 1

    # Path probabilities 2/5 and 1/4.
    expected["markov-decision-process-r2-q3"] = (2 / 5) * (1 / 4)

    # Path probabilities 1/2, 1/3, and 1/5.
    expected["markov-decision-process-r4-q2"] = (1 / 2) * (1 / 3) * (1 / 5)

    # Rewards 2, 4, 8. Discount 1/2.
    expected["policy-return-r1-q2"] = 2 + (1 / 2) * 4 + (1 / 4) * 8

    # Constant reward 4, discount 1/2. Value 4/(1-1/2).
    expected["policy-return-r2-q2"] = 4 / (1 - 0.5)

    # Returns 15 and 5 with probabilities 0.2 and 0.8.
    expected["policy-return-r2-q3"] = 0.2 * 15 + 0.8 * 5

    # Rewards 1, 2, 4, 8. Discount 1/2.
    expected["policy-return-r4-q2"] = (
        1 + (1 / 2) * 2 + (1 / 4) * 4 + (1 / 8) * 8
    )

    # Person score u+v-4uv at (1, 1).
    expected["delegated-multi-agent-r1-q2"] = 1 + 1 - 4 * 1 * 1

    # Scores 10, -2, 4 with probabilities 1/2, 1/4, 1/4.
    expected["delegated-multi-agent-r2-q2"] = 0.5 * 10 + 0.25 * (-2) + 0.25 * 4

    # Person score 2 minus private scores 9 and 3.
    expected["delegated-multi-agent-r2-q3"] = 2 - (9 + 3)

    # Person rewards 4, 8, 4. Discount 1/2.
    expected["delegated-multi-agent-r4-q2"] = 4 + (1 / 2) * 8 + (1 / 4) * 4

    # Return 4 times gradient entries 3 and -1. Sum of the sample entries.
    expected["reinforce-policy-gradient-r1-q2"] = 4 * 3 + 4 * (-1)

    # Return 10, action-independent baseline 4, derivative 0.5.
    expected["reinforce-policy-gradient-r2-q2"] = (10 - 4) * 0.5

    # Return 4 times the sum of derivatives 2 and -5.
    expected["reinforce-policy-gradient-r2-q3"] = 4 * (2 + (-5))

    # Return 3 times derivative -2. No baseline.
    expected["reinforce-policy-gradient-r4-q2"] = 3 * (-2)

    # Rewards 3, 5, 10. Weight on 10 is 10 minus the mean.
    rewards_a = (3, 5, 10)
    expected["group-relative-policy-r1-q2"] = 10 - sum(rewards_a) / 3

    # Rewards 2, 6, 10. First weight times derivative 0.5.
    rewards_b = (2, 6, 10)
    expected["group-relative-policy-r2-q2"] = (2 - sum(rewards_b) / 3) * 0.5

    # Rewards 1, 1, 1, 5. Weight on 5.
    rewards_c = (1, 1, 1, 5)
    expected["group-relative-policy-r2-q3"] = 5 - sum(rewards_c) / 4

    # Rewards 8, 2, 2. First weight times derivative 3.
    rewards_d = (8, 2, 2)
    expected["group-relative-policy-r4-q2"] = (8 - sum(rewards_d) / 3) * 3

    numeric = check_expected(banks, expected, mismatches)

    # Worked examples use different numbers from the stems.
    token_loss = math.log(25 / 9)
    if show(token_loss) != show(math.log(25) - math.log(9)):
        mismatches.append("next-token worked loss identity drifted")
    pref_loss = math.log(1 + math.exp(-3))
    if not math.isfinite(pref_loss) or pref_loss <= 0:
        mismatches.append("preference worked loss is not a positive finite number")
    mdp_p = 0.55 * 0.45 + 0.45 * 0.2
    if abs(mdp_p - 0.3375) > 1e-12:
        mismatches.append(f"mdp worked path recomputed as {mdp_p}")
    if abs(9 + (1 / 5) * 20 + (1 / 25) * 25 - 14) > 1e-12:
        mismatches.append("policy worked return is not 14")
    if abs(7 / (1 - 1 / 6) - 8.4) > 1e-12:
        mismatches.append("policy worked infinite value is not 8.4")
    if abs(0.25 * 11 + 0.75 * 21 - 18.5) > 1e-12:
        mismatches.append("policy worked expectation is not 18.5")
    if abs(0.1 * 7 + 0.2 * 11 + 0.7 * (-6) - (-1.3)) > 1e-12:
        mismatches.append("delegated worked expectation is not -1.3")
    if abs(9 * 0.25 - 2.25) > 1e-12:
        mismatches.append("reinforce worked sample is not 2.25")
    if abs((11 + 14 + 17) / 3 - 14) > 1e-12:
        mismatches.append("group worked mean is not 14")

    snippets = {
        "next-token-prediction": show(token_loss),
        "pretraining-and-post-training": show(pref_loss),
        "markov-decision-process": show(mdp_p),
        "policy-return": "14",
        "delegated-multi-agent": "-1.3",
        "reinforce-policy-gradient": "2.25",
        "group-relative-policy": "14",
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
        if video.get("endorsed") is True:
            mismatches.append(f"{sid}: video endorsed must stay unset")
        url = video.get("url") or ""
        if VIDEOS[sid] not in url:
            mismatches.append(f"{sid}: video url {url}")
        if not video.get("title"):
            mismatches.append(f"{sid}: video title missing")

    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()
