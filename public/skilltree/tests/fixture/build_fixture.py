#!/usr/bin/env python3
"""Write the frozen fixture tree the browser behavior tests load.

The tree is not the live catalog. It is about fifty skills in four courses,
with a long prerequisite chain so Fit still zooms into lights mode. Re-run
this script only when the behavior tests need a different shape, then commit
the JSON it writes. Content batches do not run it.
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 48">'
    '<rect x="8" y="10" width="36" height="22" fill="none" stroke="#333"/>'
    '<path d="M52 21 H140" stroke="#333" fill="none"/>'
    "</svg>"
)
VIDEO = {
    "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "title": "Fixture clip",
    "start": 0,
}


def skill(sid, name, prereqs, status=None, video=None):
    row = {"id": sid, "name": name, "prereqs": list(prereqs)}
    if status:
        row["status"] = status
    if video:
        row["video"] = video
    return row


def mc(sid, rnd, n, prompt, correct=0):
    return {
        "id": "%s-r%d-q%d" % (sid, rnd, n),
        "round": rnd,
        "type": "mc",
        "prompt": prompt,
        "options": ["First", "Second", "Third", "Fourth"],
        "correct_index": correct,
        "explanation": "The fixture grades option %d for %s." % (correct, sid),
    }


def questions_for(sid, numeric=False, katex=False):
    out = []
    for rnd in (1, 2, 3, 4):
        for n in (1, 2, 3):
            if rnd == 1 and n == 1 and numeric:
                out.append({
                    "id": "%s-r1-q1" % sid,
                    "round": 1,
                    "type": "numeric",
                    "prompt": "The fixture bias is \\(V_{GS}\\).",
                    "answer": 2,
                    "tolerance": 0.02,
                    "unit": "V",
                    "explanation": "The fixture numeric prompt is 2 volts.",
                })
                continue
            if rnd == 1 and n == 1 and katex:
                out.append({
                    "id": "%s-r1-q1" % sid,
                    "round": 1,
                    "type": "mc",
                    "prompt": "The drain current follows \\(I_D\\).",
                    "options": ["Square law", "Linear", "Open", "Short"],
                    "correct_index": 0,
                    "explanation": "The fixture marks the square-law choice.",
                    "figure": SVG,
                    "figure_alt": "A block with a wire to the right.",
                })
                continue
            out.append(mc(sid, rnd, n, "Fixture prompt %d for %s." % (n, sid)))
    return out


def main():
    chain = ["fix-c%02d" % i for i in range(1, 19)]
    skills = []
    for i, sid in enumerate(chain):
        skills.append(skill(sid, "Chain step %d" % i, [] if i == 0 else [chain[i - 1]]))
    skills[-1]["prereqs"].append("electrostatics")
    me_chain = ["me-m%02d" % i for i in range(1, 13)]
    for i, sid in enumerate(me_chain):
        skills.append(skill(sid, "Dynamics step %d" % (i + 1), [] if i == 0 else [me_chain[i - 1]]))
    skills.extend([
        skill("lti-def", "Linear time-invariant systems and superposition", [], video=VIDEO),
        skill("cx-exp", "Complex exponentials and Euler's relations", []),
        skill(
            "sinusoid-resp",
            "Sinusoidal steady state using complex exponentials",
            ["cx-exp", "lti-def"],
        ),
        skill("rc-lpf", "RC low-pass cutoff", ["lti-def"], video=VIDEO),
        skill("lti-circuits", "LTI analysis of RC circuits", ["rc-lpf", chain[-1]]),
        skill("ss-base", "MOS terminals", []),
        skill("ss-model", "MOS small-signal model", ["ss-base"]),
        skill("phasors", "Phasors and impedance of R, L, C", ["sinusoid-resp"]),
        skill("tf", "Transfer functions", ["sinusoid-resp"], video=VIDEO),
        skill("pole-zero", "Poles and zeros of a transfer function", ["tf"]),
        skill("bode", "Bode plots: magnitude and phase", ["pole-zero"], video=VIDEO),
        skill("bode-circuits", "Bode plots of circuit transfer functions", ["bode"]),
        skill("electrostatics", "Electrostatics of a capacitor", []),
        skill("stability", "Closed-loop stability and margins", ["bode", "pole-zero"]),
        skill("half-circuit", "Differential half circuits", ["lti-def"]),
        skill("cs-intro", "Common-source amplifier", ["tf"]),
        skill("square-law", "Saturation: pinch-off and the square law", []),
        skill("bjt-action", "Transistor action and current gain", []),
        skill("ro", "Output resistance", []),
        skill("cd", "Common-drain amplifier", []),
        skill("discrete-time", "Discrete-time systems and sampling", []),
        skill("rn-important-subsets", "Key subsets of R^n", []),
        skill("gaussian-random-vectors", "Gaussian random vectors", []),
        skill("optimization-problem-formulation", "Formulating an optimization problem", ["rn-important-subsets"]),
        skill(
            "finite-horizon-sequence",
            "Finite-horizon decision sequence",
            ["discrete-time", "optimization-problem-formulation", "gaussian-random-vectors"],
        ),
        skill("trajectory-optimization", "Trajectory planning as optimization", ["finite-horizon-sequence"]),
        skill("optimality-over-convex-set", "Optimality over a convex set", ["trajectory-optimization"]),
        skill("soon-skill", "A skill that is not ready yet", [], status="coming-soon"),
    ])
    retired = {
        "saturation": "square-law",
        "bjt-gain": "bjt-action",
        "margins": "stability",
        "clm": "ro",
        "cd-real": "cd",
        "body-amp": "cd",
    }
    by_id = {row["id"]: row for row in skills}
    assert len(by_id) == len(skills)

    def chapter(box_id, title, color, members):
        return {
            "id": box_id,
            "title": title,
            "kind": "chapter",
            "color_index": color,
            "skills": members,
        }

    ee_children = ["ee105-ch1", "ee105-ch2", "ee105-ch8", "ee105-ch11", "ee105-ch17"]
    me_children = ["me132/m1", "me132/m3", "me132/m4", "me132/m9"]
    am_children = ["am08/ch5", "am08/ch8", "am08/ch9", "am08/ch99"]
    nlo_children = ["nlo-tugraz/l1", "nlo-tugraz/l2", "nlo-tugraz/l12"]
    boxes = [
        {
            "id": "ee105-ucb",
            "title": "Microelectronic devices and circuits",
            "tab_title": "Microelectronic Devices and Circuits (Berkeley EE 105)",
            "kind": "course",
            "children": ee_children,
        },
        chapter("ee105-ch1", "Linear Time-Invariant Systems", 1, chain + [
            "lti-def", "cx-exp", "sinusoid-resp", "rc-lpf", "lti-circuits", "ss-base", "ss-model",
        ]),
        chapter("ee105-ch2", "AC Circuits and AC Analysis", 2, ["phasors", "tf", "pole-zero", "bode", "bode-circuits"]),
        chapter("ee105-ch8", "MOSFET Device Physics", 8, ["square-law"]),
        chapter("ee105-ch11", "Bipolar Junction Transistors", 11, ["bjt-action"]),
        chapter("ee105-ch17", "Feedback and Op-Amps", 17, [
            "stability", "electrostatics", "half-circuit", "cs-intro", "ro",
        ]),
        {
            "id": "me132",
            "title": "Dynamic systems and feedback",
            "tab_title": "Dynamic Systems and Feedback (Berkeley ME 132)",
            "kind": "course",
            "children": me_children,
        },
        chapter("me132/m1", "Course introduction", 1, ["cd"] + ["me-m%02d" % i for i in range(1, 13)]),
        chapter("me132/m3", "Signals and transfer functions", 3, [
            "lti-def", "cx-exp", "sinusoid-resp", "tf", "pole-zero", "bode",
        ]),
        chapter("me132/m4", "Stability", 4, ["stability"]),
        chapter("me132/m9", "Planning sequences", 9, ["finite-horizon-sequence"]),
        {
            "id": "am08",
            "title": "Feedback Systems",
            "tab_title": "Feedback Systems (Generic)",
            "kind": "textbook",
            "children": am_children,
        },
        chapter("am08/ch5", "Linear systems", 5, ["lti-def", "discrete-time"]),
        chapter("am08/ch8", "Frequency response", 8, ["cx-exp", "sinusoid-resp", "tf", "pole-zero", "bode"]),
        chapter("am08/ch9", "Loop stability", 9, ["stability"]),
        chapter("am08/ch99", "Linear algebra, estimation, and adaptation", 12, ["gaussian-random-vectors"]),
        {
            "id": "nlo-tugraz",
            "title": "Nonlinear optimization",
            "tab_title": "Nonlinear Optimization (TU Graz)",
            "kind": "course",
            "children": nlo_children,
        },
        chapter("nlo-tugraz/l1", "Models", 1, ["optimization-problem-formulation", "trajectory-optimization"]),
        chapter("nlo-tugraz/l2", "Sets and vectors", 2, ["rn-important-subsets", "gaussian-random-vectors"]),
        chapter("nlo-tugraz/l12", "Later topics", 12, ["optimality-over-convex-set", "soon-skill"]),
    ]
    placed = []
    for box in boxes:
        placed.extend(box.get("skills") or [])
    missing = [row["id"] for row in skills if row["id"] not in placed]
    if missing:
        raise SystemExit("skills missing from the fixture boxes: " + ", ".join(missing))

    banks_dir = os.path.join(HERE, "banks")
    exp_dir = os.path.join(HERE, "explainers")
    os.makedirs(banks_dir, exist_ok=True)
    os.makedirs(exp_dir, exist_ok=True)
    for name in os.listdir(banks_dir):
        os.remove(os.path.join(banks_dir, name))
    for name in os.listdir(exp_dir):
        os.remove(os.path.join(exp_dir, name))

    banks_meta = {}
    explainers_meta = {}
    for row in skills:
        if row.get("status") == "coming-soon":
            continue
        sid = row["id"]
        bank = {
            "skill_id": sid,
            "version": 1,
            "questions": questions_for(
                sid,
                numeric=(sid == "cs-intro"),
                katex=(sid == "square-law"),
            ),
        }
        path = os.path.join(banks_dir, sid + ".json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(bank, fh, indent=2)
            fh.write("\n")
        rounds = {}
        for q in bank["questions"]:
            rounds[str(q["round"])] = rounds.get(str(q["round"]), 0) + 1
        banks_meta[sid] = {
            "version": 1,
            "questionCount": len(bank["questions"]),
            "rounds": rounds,
            "hash": "fixture",
            "file": "banks/%s.json" % sid,
        }
        if sid == "bode":
            sections = [{
                "heading": "The idea",
                "body_md": "A Bode plot shows gain and phase. The corner is near \\(\\omega_c\\).",
                "figure": SVG,
                "figure_alt": "A block with a wire to the right.",
            }]
            title = row["name"]
        else:
            sections = [{
                "heading": "The idea",
                "body_md": "Fixture notes for %s." % row["name"],
            }]
            title = row["name"]
        explainer = {"id": sid, "title": title, "version": 1, "sections": sections}
        with open(os.path.join(exp_dir, sid + ".json"), "w", encoding="utf-8") as fh:
            json.dump(explainer, fh, indent=2)
            fh.write("\n")
        explainers_meta[sid] = {
            "hash": "fixture",
            "file": "explainers/%s.json" % sid,
            "sectionCount": len(sections),
            "version": 1,
        }

    collections = {"version": 1, "boxes": boxes}
    skills_doc = {
        "course": "Elytraflight's Skill Tree",
        "version": 4,
        "chapters": {},
        "skills": skills,
        "banks": banks_meta,
        "explainers": explainers_meta,
        "playable": sorted(banks_meta),
        "retired": retired,
    }
    manifest = {
        "version": 1,
        "generated": "fixture",
        "skills": {"file": "skills.json", "hash": "fixture"},
        "collections": {"file": "collections.json", "hash": "fixture", "boxCount": len(boxes)},
        "banks": banks_meta,
        "explainers": explainers_meta,
    }
    for name, doc in (
        ("collections.json", collections),
        ("skills.json", skills_doc),
        ("manifest.json", manifest),
    ):
        with open(os.path.join(HERE, name), "w", encoding="utf-8") as fh:
            json.dump(doc, fh, indent=2)
            fh.write("\n")
    print("fixture skills %d playable %d boxes %d" % (len(skills), len(banks_meta), len(boxes)))


if __name__ == "__main__":
    main()
