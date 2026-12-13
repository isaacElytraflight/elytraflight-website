#!/usr/bin/env python3
"""Independent numeric check for CS 189 batch cs189-b6.

Recomputes each numeric answer from the samples in the prompts. Does not
import the generator. Symbolic keys are checked by finish().
"""
import json
import math
import os
import re

from verify_harness import check_expected, finish, load_banks, load_texts

SKILLS = [
    "temperature-sampling",
    "test-time-compute",
    "tool-using-agent",
    "diffusion-forward-process",
    "diffusion-reverse-step",
    "self-supervised-pretext",
    "contrastive-loss",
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
    "temperature-sampling": {"test-time-compute"},
    "test-time-compute": {"tool-using-agent"},
    "tool-using-agent": {"diffusion-forward-process"},
    "diffusion-forward-process": {"diffusion-reverse-step"},
    "diffusion-reverse-step": {"self-supervised-pretext"},
    "self-supervised-pretext": {"contrastive-loss"},
    "contrastive-loss": {"pretraining-and-post-training"},
}

VIDEOS = {
    "temperature-sampling": "LESFVoTzRrI",
    "test-time-compute": "DAlC8mL5ZlI",
    "tool-using-agent": "h8gMhXYAv1k",
    "diffusion-forward-process": "r2dmwF3Ea0w",
    "diffusion-reverse-step": "Cnj7rIACqqg",
    "self-supervised-pretext": "KUgaA0MUryY",
    "contrastive-loss": "dC3_IKaBXTk",
}

SNIPPETS = {
    "temperature-sampling": "0.491648",
    "test-time-compute": "0.62285",
    "tool-using-agent": "41",
    "diffusion-forward-process": "0.99",
    "diffusion-reverse-step": "7.34776",
    "self-supervised-pretext": "42",
    "contrastive-loss": "0.34484",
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

    # Scores 0 and ln 4 at temperature 1. Exponentials 1 and 4.
    expected["temperature-sampling-r1-q2"] = 4 / 5

    # Same scores at temperature 1/2. Second exponential is 4^2 = 16.
    expected["temperature-sampling-r2-q1"] = 16 / 17

    # Scores 0, ln 3, ln 3 at temperature 1. Exponentials 1, 3, 3.
    expected["temperature-sampling-r3-q1"] = 1 / 7

    # Scores 0 and ln 4 at temperature 2. Second exponential is 4^(1/2) = 2.
    expected["temperature-sampling-r4-q1"] = 2 / 3

    # Two independent samples, each correct with probability 1/2.
    expected["test-time-compute-r1-q2"] = 1 - (0.5 ** 2)

    # Majority of three independent samples with success probability 0.6.
    expected["test-time-compute-r2-q1"] = 3 * (0.6 ** 2) * (1 - 0.6) + 0.6 ** 3

    # Five samples, nine forward steps each.
    expected["test-time-compute-r3-q1"] = 5 * 9

    # Majority of three independent samples with success probability 0.7.
    expected["test-time-compute-r4-q1"] = 3 * (0.7 ** 2) * (1 - 0.7) + 0.7 ** 3

    # Three tool calls and then a final answer.
    expected["tool-using-agent-r1-q2"] = 3 + 1

    # Six tool calls until the limit, one observation each.
    expected["tool-using-agent-r2-q1"] = 6

    # Four tool calls and then a final answer.
    expected["tool-using-agent-r3-q1"] = 4 + 1

    # Five tool calls and then a final answer.
    expected["tool-using-agent-r4-q1"] = 5 + 1

    # Variance-preserving step, scale 1/2, constant clean sample.
    expected["diffusion-forward-process-r1-q2"] = 1 - 0.5 ** 2

    # Two variance-preserving steps, scales 0.5 and 0.8, constant clean sample.
    expected["diffusion-forward-process-r2-q1"] = 1 - (0.5 * 0.8) ** 2

    # Noise coefficient at scale 0.6.
    expected["diffusion-forward-process-r3-q1"] = math.sqrt(1 - 0.6 ** 2)

    # Mean vector 0.3*(6, 8). Squared length is the scale squared times 36+64.
    expected["diffusion-forward-process-r4-q1"] = (0.3 ** 2) * (6 ** 2 + 8 ** 2)

    # One squared residual, prediction 0.8 against noise 0.3.
    expected["diffusion-reverse-step-r1-q2"] = (0.8 - 0.3) ** 2

    # Average of squared residuals (1.5-0.5) and (2.5-0.5).
    expected["diffusion-reverse-step-r2-q1"] = ((1.5 - 0.5) ** 2 + (2.5 - 0.5) ** 2) / 2

    # Clean estimate (1.7 - 0.6*0.5) / 0.8 from retention 0.64.
    expected["diffusion-reverse-step-r3-q1"] = (1.7 - math.sqrt(0.36) * 0.5) / math.sqrt(0.64)

    # 12 images times 4 rotations, 30 images times 2 masks, 8 documents times 5 masks.
    # The round-4 count repeats the rotation pairs and ignores 15 downstream labels.
    expected["self-supervised-pretext-r1-q2"] = 12 * 4
    expected["self-supervised-pretext-r2-q1"] = 30 * 2
    expected["self-supervised-pretext-r3-q1"] = 8 * 5
    expected["self-supervised-pretext-r4-q1"] = 12 * 4

    # One tied negative: -ln(1/2). Positive ln 3 against 0. Positive ln 4 against two zeros.
    # Unit vectors (0.6, 0.8) and (-0.8, 0.6): dots 1 and 0.
    expected["contrastive-loss-r1-q2"] = math.log(2)
    expected["contrastive-loss-r2-q1"] = -math.log(3 / 4)
    expected["contrastive-loss-r3-q1"] = -math.log(4 / 6)
    expected["contrastive-loss-r4-q1"] = -math.log(math.e / (math.e + 1))

    # Reverse mean. One-step retention 1/2, previous cumulative retention 1/2,
    # noisy value 1, clean estimate 3.
    alpha = 0.5
    previous = 0.5
    denom = 1 - alpha * previous
    expected["diffusion-reverse-step-r4-q1"] = (
        math.sqrt(alpha) * (1 - previous) * 1 + math.sqrt(previous) * (1 - alpha) * 3
    ) / denom

    # Worked-example tokens, recomputed here and required to stay out of stems.
    temp_p = (11 ** 0.2) / (11 ** 0.2 + 13 ** 0.2)
    if show(temp_p) != SNIPPETS["temperature-sampling"]:
        mismatches.append(f"temperature worked token {show(temp_p)}")
    tt = 1 - (0.85 ** 6)
    if show(tt) != SNIPPETS["test-time-compute"]:
        mismatches.append(f"test-time worked token {show(tt)}")
    fwd = 1 - 0.1 ** 2
    if show(fwd) != SNIPPETS["diffusion-forward-process"]:
        mismatches.append(f"forward worked token {show(fwd)}")
    rev = (8 - 4 * math.sqrt(0.51)) / 0.7
    if show(rev) != SNIPPETS["diffusion-reverse-step"]:
        mismatches.append(f"reverse worked token {show(rev)}")
    if show(math.log(24 / 17)) != SNIPPETS["contrastive-loss"]:
        mismatches.append("contrastive worked token")
    if show(7 * 6) != SNIPPETS["self-supervised-pretext"]:
        mismatches.append("pretext worked token")

    numeric = check_expected(banks, expected, mismatches)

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
            if SNIPPETS[sid] in (q.get("prompt") or ""):
                mismatches.append(f"{q['id']}: worked-example token appears in the stem")
        if rounds != {1: 3, 2: 3, 3: 3, 4: 3}:
            mismatches.append(f"{sid}: round counts {rounds}")
        if deep < 3:
            mismatches.append(f"{sid}: deep count {deep}")
        if SNIPPETS[sid] not in texts[sid]:
            mismatches.append(f"{sid}: explainer missing worked token {SNIPPETS[sid]!r}")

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
        worked = sections[2]["body_md"]
        if SNIPPETS[sid] not in worked:
            mismatches.append(f"{sid}: worked example missing {SNIPPETS[sid]!r}")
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
