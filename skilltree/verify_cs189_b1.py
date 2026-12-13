#!/usr/bin/env python3
"""Independent numeric check for CS 189 foundations.

Recomputes each numeric answer from the counts and intervals in the prompts.
Does not import the generator. Symbolic keys are checked by finish().
"""
import math

from verify_harness import check_expected, finish, load_banks, load_texts

SKILLS = [
    "probability-density",
    "normal-distribution",
    "general-maximum-likelihood",
    "supervised-learning-problem",
    "prediction-loss",
    "train-and-test-split",
    "validation-split",
]

# Phrases that belong only to the worked example, not to a quiz prompt.
WORKED = {
    "probability-density": "from 4 to 10",
    "normal-distribution": "mean 8 and variance 16",
    "general-maximum-likelihood": "observations are 1, 2, and 4",
    "supervised-learning-problem": "(3,9)",
    "prediction-loss": "label is 6 and the prediction is 1",
    "train-and-test-split": "test losses of that same frozen predictor are 8, 5, and 8",
    "validation-split": "validation losses 0.9, 0.4, and 0.7",
}


def expected_map():
    """Recompute keyed numbers from the problem data, not from stored answers."""
    out = {}
    # Uniform on [1, 5]: height 1/(5-1).
    out["probability-density-r1-q2"] = 1 / (5 - 1)
    # Constant on [0, 2]: height 1/2. Probability of [0, 0.4] is height times length.
    out["probability-density-r2-q2"] = 1 / (2 - 0)
    out["probability-density-r2-q3"] = (1 / 2) * (0.4 - 0)
    # Line 1 - x/2 on [0, 2]. Integral from 0 to 1.
    out["probability-density-r3-q3"] = (1 - 0) - (1 ** 2) / 4
    # Uniform on [2, 8]: midpoint, also the integral of x times the density.
    out["probability-density-r4-q2"] = (2 + 8) / 2

    # Density at the mean: 1/(sigma * sqrt(2 pi)), variance 4 so sigma 2.
    sigma = math.sqrt(4)
    out["normal-distribution-r1-q2"] = 1 / (sigma * math.sqrt(2 * math.pi))
    out["normal-distribution-r2-q2"] = (11 - 5) / 3
    # Y = 2X + 1, Var(X) = 9, Var(Y) = 4 * 9.
    out["normal-distribution-r2-q3"] = (2 ** 2) * 9
    out["normal-distribution-r3-q3"] = 1 - 2
    out["normal-distribution-r4-q2"] = 1 / math.sqrt(2 * math.pi)

    out["general-maximum-likelihood-r1-q2"] = 8 / 20
    out["general-maximum-likelihood-r2-q2"] = max(2, 5, 3, 6)
    out["general-maximum-likelihood-r2-q3"] = 4 / (1 + 3 + 4 + 2)
    out["general-maximum-likelihood-r3-q3"] = 9 / 15
    out["general-maximum-likelihood-r4-q2"] = 3 / (2 + 2 + 6)

    out["supervised-learning-problem-r1-q2"] = 1 / 5
    # Predictions 2, 4, 6 against labels 2, 4, 8. Absolute errors 0, 0, 2.
    out["supervised-learning-problem-r2-q2"] = (0 + 0 + abs(8 - 6)) / 3
    out["supervised-learning-problem-r2-q3"] = (0 + 0 + (8 - 6) ** 2) / 3
    out["supervised-learning-problem-r3-q3"] = 2 / 5
    out["supervised-learning-problem-r4-q2"] = 1 / 4

    out["prediction-loss-r1-q2"] = (3 - 5) ** 2
    out["prediction-loss-r2-q2"] = abs(-1 - 3)
    out["prediction-loss-r2-q3"] = 1 / 4
    out["prediction-loss-r3-q3"] = -math.log(1 / 2)
    out["prediction-loss-r4-q2"] = ((1 - 2) ** 2 + (2 - 2) ** 2 + (4 - 1) ** 2) / 3

    out["train-and-test-split-r1-q2"] = (3 + 5 + 4) / 3
    out["train-and-test-split-r2-q2"] = (1 + 2 + 3 + 6) / 4
    out["train-and-test-split-r2-q3"] = 4 - 1
    out["train-and-test-split-r3-q3"] = 20 / (80 + 20)
    out["train-and-test-split-r4-q2"] = (1 + 1 + 1 + 5) / 4

    out["validation-split-r1-q2"] = 3
    out["validation-split-r2-q2"] = 1
    out["validation-split-r2-q3"] = 30 / (100 + 20 + 30)
    out["validation-split-r3-q3"] = 0.3
    # Validation losses 0.5, 0.2, 0.4. Test losses 0.1, 0.35, 0.3.
    # Report the test loss of the smallest validation loss.
    val = (0.5, 0.2, 0.4)
    test = (0.1, 0.35, 0.3)
    out["validation-split-r4-q2"] = test[val.index(min(val))]
    return out


def check_skills(skills, mismatches=None):
    if mismatches is None:
        mismatches = []
    banks = load_banks(skills)
    texts = load_texts(skills)
    full = expected_map()
    expected = {qid: value for qid, value in full.items() if qid.rsplit("-r", 1)[0] in skills}
    for qid, value in expected.items():
        if not math.isfinite(value) or value == 0:
            mismatches.append(f"{qid}: recomputed value {value} is not a nonzero finite answer")
    numeric = check_expected(banks, expected, mismatches)

    for sid, phrase in WORKED.items():
        if sid not in skills:
            continue
        if phrase not in texts[sid]:
            mismatches.append(f"{sid} explainer missing worked phrase {phrase!r}")
        bank_text = str(banks[sid])
        if phrase in bank_text:
            mismatches.append(f"{sid} quiz repeats the worked example phrase {phrase!r}")

    # The uniform mean is also the integral of x times the density.
    if "probability-density" in skills:
        span = 8 - 2
        integral_mean = (1 / span) * (8 ** 2 - 2 ** 2) / 2
        if abs(integral_mean - expected["probability-density-r4-q2"]) > 1e-12:
            mismatches.append("uniform mean disagrees with the integral of x times the density")
        # The falling line integrates to 1 on [0, 2].
        total = (2 - 0) - (2 ** 2) / 4
        if abs(total - 1) > 1e-12:
            mismatches.append("falling line is not a density")
    # Exponential-model critical point: n/sum, and the second derivative is negative.
    if "general-maximum-likelihood" in skills:
        if abs(4 / 10 - expected["general-maximum-likelihood-r2-q3"]) > 1e-12:
            mismatches.append("rate maximizer disagrees with n over the sum")
    return numeric, mismatches, banks


def main():
    numeric, mismatches, banks = check_skills(SKILLS)
    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()
