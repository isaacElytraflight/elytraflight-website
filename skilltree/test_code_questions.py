#!/usr/bin/env python3
"""Schema and build passthrough checks for type:code questions."""
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "tools", "skilltree-content"))

from build import assert_question, normalize_bank_question  # noqa: E402


def check(name, cond, detail=""):
    if not cond:
        raise SystemExit("FAIL " + name + ((" " + detail) if detail else ""))
    print("ok", name)


def numeric_q(sid, rnd, k):
    return {
        "id": f"{sid}-r{rnd}-q{k}",
        "round": rnd,
        "type": "numeric",
        "prompt": "How many?",
        "explanation": "The count is 4 because the two pairs each contribute 2, and adding the pairs is the whole.",
        "answer": 4,
        "unit": "(unitless)",
        "tolerance": 0.02,
        "version": 1,
    }


def code_q(sid="fixture"):
    return {
        "id": f"{sid}-r1-q1",
        "round": 1,
        "type": "code",
        "prompt": "Write add(a, b) so it returns the sum.",
        "explanation": "Add the two arguments and return that value. A print without a return leaves the tests looking at None.",
        "language": "python",
        "starter_code": "def add(a, b):\n    pass\n",
        "tests": [
            {"name": "adds two numbers", "code": "assert add(2, 3) == 5"},
            "assert add(0, 0) == 0",
        ],
        "timeout_ms": 5000,
        "solution_code": "def add(a, b):\n    return a + b\n",
        "version": 1,
    }


def bank_with(sid, replacement):
    questions = []
    for rnd in (1, 2, 3, 4):
        for k in (1, 2, 3):
            q = numeric_q(sid, rnd, k)
            if (rnd, k) == (1, 1):
                q = dict(replacement)
                q["id"] = f"{sid}-r{rnd}-q{k}"
                q["round"] = rnd
            if rnd == 4:
                q["preview"] = ["later"]
            questions.append(q)
    return {"skill_id": sid, "version": 1, "questions": questions}


def skills_doc(sid):
    return {"skills": [
        {"id": "core", "name": "Core", "chapter": 1, "prereqs": []},
        {"id": sid, "name": "Fixture", "chapter": 1, "prereqs": ["core"]},
        {"id": "later", "name": "Later", "chapter": 1, "prereqs": [sid]},
    ]}


def run_schema(bank):
    tmp = tempfile.mkdtemp(prefix="sg-code-")
    try:
        sid = bank["skill_id"]
        with open(os.path.join(tmp, sid + ".json"), "w", encoding="utf-8") as handle:
            json.dump(bank, handle)
        skills = os.path.join(tmp, "skills.json")
        with open(skills, "w", encoding="utf-8") as handle:
            json.dump(skills_doc(sid), handle)
        env = os.environ.copy()
        env["VALIDATE_SKILLS"] = sid
        proc = subprocess.run(
            [sys.executable, os.path.join(HERE, "validate_bank.py"), tmp, skills],
            cwd=ROOT, text=True, capture_output=True, env=env,
        )
        return proc.returncode, proc.stdout + proc.stderr
    finally:
        shutil.rmtree(tmp)


def test_schema():
    code, text = run_schema(bank_with("fixture", code_q()))
    check("valid code question", code == 0, text)
    bad_lang = code_q()
    bad_lang["language"] = "java"
    code, text = run_schema(bank_with("fixture", bad_lang))
    check("reject unknown language", code != 0 and "language" in text, text)
    missing_tests = code_q()
    missing_tests["tests"] = []
    code, text = run_schema(bank_with("fixture", missing_tests))
    check("reject empty tests", code != 0 and "tests" in text, text)
    bad_timeout = code_q()
    bad_timeout["timeout_ms"] = 10
    code, text = run_schema(bank_with("fixture", bad_timeout))
    check("reject tiny timeout", code != 0 and "timeout_ms" in text, text)
    extra = code_q()
    extra["answer"] = 1
    code, text = run_schema(bank_with("fixture", extra))
    check("reject unexpected field", code != 0 and "unexpected field" in text, text)
    empty_solution = code_q()
    empty_solution["solution_code"] = "  "
    code, text = run_schema(bank_with("fixture", empty_solution))
    check("reject empty solution", code != 0 and "solution_code" in text, text)
    mixed = code_q()
    mixed["language"] = "Python"
    code, text = run_schema(bank_with("fixture", mixed))
    check("reject mixed-case language", code != 0 and "language" in text, text)


def test_build_passthrough():
    raw = code_q()
    raw["secret"] = "drop me"
    kept = normalize_bank_question(raw)
    check("keeps language", kept.get("language") == "python")
    check("keeps starter", kept.get("starter_code") == raw["starter_code"])
    check("keeps tests", kept.get("tests") == raw["tests"])
    check("keeps timeout", kept.get("timeout_ms") == 5000)
    check("keeps solution", kept.get("solution_code") == raw["solution_code"])
    check("drops unknown", "secret" not in kept)
    assert_question(kept)
    check("assert accepts code", True)
    broken = dict(kept)
    broken["tests"] = []
    try:
        assert_question(broken)
    except AssertionError:
        check("assert rejects empty tests", True)
    else:
        check("assert rejects empty tests", False)
    mixed = dict(kept)
    mixed["language"] = "Python"
    assert_question(mixed)
    check("build accepts mixed-case language", mixed["language"] == "python")


if __name__ == "__main__":
    test_schema()
    test_build_passthrough()
    print("all code-question checks passed")
