#!/usr/bin/env python3
"""Independent numeric check for Physics 7A batch physics7a-b2.

Recomputes each numeric answer from the values stated in the prompts, and
checks each symbolic key against the closed form named in that prompt.
Does not import the generator. finish() also checks symbolic self-consistency.
"""
import json
import math
import os
import re

from verify_harness import check_expected, finish, load_banks, load_texts

G = 9.80
GG = 6.67e-11

SKILLS = [
    "newton-gravitation",
    "gravitational-potential",
    "near-earth-gravity",
    "circular-orbits",
    "impulse-momentum",
    "momentum-conservation",
    "inelastic-collisions",
    "elastic-collisions",
    "center-of-mass-motion",
    "rotational-kinematics",
    "tangential-velocity",
    "torque",
    "moment-of-inertia",
    "rotational-second-law",
    "parallel-axis-theorem",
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
    "newton-gravitation": {"gravitational-potential"},
    "gravitational-potential": {"near-earth-gravity"},
    "near-earth-gravity": {"simple-pendulum"},
    "circular-orbits": {"bohr-postulates"},
    "impulse-momentum": {"momentum-conservation"},
    "momentum-conservation": {"inelastic-collisions"},
    "inelastic-collisions": {"elastic-collisions"},
    "elastic-collisions": {"center-of-mass-motion"},
    "center-of-mass-motion": {"rotational-kinematics"},
    "rotational-kinematics": {"tangential-velocity"},
    "tangential-velocity": {"moment-of-inertia"},
    "torque": {"rotational-second-law"},
    "moment-of-inertia": {"rotational-second-law"},
    "rotational-second-law": {"angular-momentum"},
    "parallel-axis-theorem": {"rotational-second-law"},
}

VIDEOS = {
    "newton-gravitation": "PIpnGilqefE",
    "gravitational-potential": "NV978__YP2E",
    "near-earth-gravity": "WKdfiNHSgqc",
    "circular-orbits": "x7z8TbDMHN4",
    "impulse-momentum": "E13h1E_Pc00",
    "momentum-conservation": "Kf0bBxmNeec",
    "inelastic-collisions": "C1XuwHLacao",
    "elastic-collisions": "CFbo_nBdBco",
    "center-of-mass-motion": "inAOV2d4P10",
    "rotational-kinematics": "0El-DqrCTZM",
    "tangential-velocity": "q-7RxCsCzZc",
    "torque": "D116V8rYR1s",
    "moment-of-inertia": "CHQOctEvtTY",
    "rotational-second-law": "dbvr-L5rxdg",
    "parallel-axis-theorem": "JrkimXqnCLw",
}

# Worked-example results, recomputed below and required to stay out of stems.
SNIPPETS = {
    "newton-gravitation": "3.84192e-08",
    "gravitational-potential": "-8.004e-07",
    "near-earth-gravity": "10.4192",
    "circular-orbits": "2236.63",
    "impulse-momentum": "2.553",
    "momentum-conservation": "0.675",
    "inelastic-collisions": "0.948837",
    "elastic-collisions": "3.264",
    "center-of-mass-motion": "2.81579",
    "rotational-kinematics": "4.768",
    "tangential-velocity": "1.196",
    "torque": "5.44",
    "moment-of-inertia": "0.172413",
    "rotational-second-law": "3.28",
    "parallel-axis-theorem": "0.14528",
}

# Symbolic keys, one per skill, matched to the names in the prompt.
SYMBOLIC = {
    "newton-gravitation-r2-q2": "G*M*m/r**2",
    "gravitational-potential-r2-q2": "-G*M*m/r",
    "near-earth-gravity-r2-q2": "G*M/R**2",
    "circular-orbits-r2-q2": "sqrt(G*M/r)",
    "impulse-momentum-r2-q2": "m*(vf-vi)",
    "momentum-conservation-r2-q2": "-m1*v1/m2",
    "inelastic-collisions-r2-q2": "(m1*v1+m2*v2)/(m1+m2)",
    "elastic-collisions-r2-q2": "2*m1*v1/(m1+m2)",
    "center-of-mass-motion-r2-q2": "(m1*x1+m2*x2)/(m1+m2)",
    "rotational-kinematics-r2-q2": "omega0*t+0.5*alpha*t**2",
    "tangential-velocity-r2-q2": "omega*r",
    "torque-r2-q2": "r*F*sin(phi)",
    "moment-of-inertia-r2-q2": "M*R**2/2",
    "rotational-second-law-r2-q2": "tau/Inertia",
    "parallel-axis-theorem-r2-q2": "Icm+M*d**2",
}


def show(x):
    return format(float(f"{float(x):.6g}"), ".6g")


def words(sections):
    text = " ".join(s["body_md"] for s in sections)
    text = re.sub(r"<svg[\s\S]*?</svg>", " ", text)
    text = re.sub(r"\\\(|\\\)|\\\[|\\\]", " ", text)
    text = re.sub(r"\\[a-zA-Z]+", " ", text)
    return len(re.findall(r"[A-Za-z0-9']+", text))


def _equivalent(left, right):
    import sympy as sp
    if sp.simplify(left - right) == 0:
        return True
    try:
        return bool(left.equals(right))
    except Exception:
        return False


def _parse(text, names):
    import sympy as sp
    from sympy.parsing.sympy_parser import (
        convert_xor,
        implicit_multiplication_application,
        parse_expr,
        standard_transformations,
    )
    local = {name: sp.Symbol(name) for name in names}
    local.update({
        "sqrt": sp.sqrt,
        "sin": sp.sin,
        "cos": sp.cos,
        "tan": sp.tan,
        "pi": sp.pi,
    })
    trans = standard_transformations + (convert_xor, implicit_multiplication_application)
    return parse_expr(text, local_dict=local, transformations=trans, evaluate=True)


def check_symbolic_forms(banks, mismatches):
    seen = set()
    for bank in banks.values():
        for q in bank["questions"]:
            if q.get("type") != "symbolic":
                continue
            qid = q["id"]
            seen.add(qid)
            if qid not in SYMBOLIC:
                mismatches.append(f"{qid}: symbolic question has no independent form")
                continue
            names = [spec["name"] for spec in q.get("variables") or []]
            try:
                got = _parse(q["answer"], names)
                exp = _parse(SYMBOLIC[qid], names)
            except Exception as exc:
                mismatches.append(f"{qid}: could not parse symbolic key ({exc})")
                continue
            if not _equivalent(got, exp):
                mismatches.append(f"{qid}: key {q['answer']!r} != {SYMBOLIC[qid]}")
            for alt in q.get("alternates") or []:
                try:
                    alt_sp = _parse(alt, names)
                except Exception as exc:
                    mismatches.append(f"{qid}: alternate {alt!r} failed ({exc})")
                    continue
                if not _equivalent(alt_sp, exp):
                    mismatches.append(f"{qid}: alternate {alt!r} != {SYMBOLIC[qid]}")
    for qid in SYMBOLIC:
        if qid not in seen:
            mismatches.append(f"{qid}: expected symbolic question is missing")


def main():
    mismatches = []
    banks = load_banks(SKILLS)
    texts = load_texts(SKILLS)
    expected = {}

    # F = G * 4.0e3 * 3.0e3 / (2.0 m)^2.
    expected["newton-gravitation-r1-q2"] = GG * 4.0e3 * 3.0e3 / (2.0 ** 2)
    # Inverse square: doubling the separation divides the force by 4.
    expected["newton-gravitation-r2-q1"] = 2.40e-6 / 4
    # Test mass at x = 1 m. Left pull is -G*2/1^2, right pull is +G*8/3^2.
    expected["newton-gravitation-r3-q1"] = GG * (8.0 / 9.0 - 2.0)
    # F = G * 5.00e24 * 250 / (7.00e6)^2.
    expected["newton-gravitation-r4-q1"] = GG * 5.00e24 * 250 / (7.00e6 ** 2)

    # U = -G * 2.0e5 * 4 / 3.
    expected["gravitational-potential-r1-q2"] = -GG * 2.0e5 * 4.0 / 3.0
    # Escape speed sqrt(2GM/r) from r = 7.0e6 m, M = 6.0e24 kg.
    expected["gravitational-potential-r2-q1"] = math.sqrt(2 * GG * 6.0e24 / 7.0e6)
    # Delta U = GMm (1/ri - 1/rf), outward from 2.0e7 m to 4.0e7 m.
    expected["gravitational-potential-r3-q1"] = GG * 5.0e24 * 800 * (1 / 2.0e7 - 1 / 4.0e7)
    # v2^2 = v1^2 + 2GM (1/r2 - 1/r1), r1 = 2.0e7 m, r2 = 5.0e7 m.
    expected["gravitational-potential-r4-q1"] = math.sqrt(
        6000 ** 2 + 2 * GG * 4.0e24 * (1 / 5.0e7 - 1 / 2.0e7)
    )

    # g = GM/R^2 at the surface.
    expected["near-earth-gravity-r1-q2"] = GG * 5.4e24 / (6.1e6 ** 2)
    # m g h with h much smaller than the radius.
    expected["near-earth-gravity-r2-q1"] = 3.5 * G * 12
    # g(R+h) with h = 0.10 R, so the factor is 1/1.21.
    expected["near-earth-gravity-r3-q1"] = 9.80 / (1.1 ** 2)
    # Same inverse-square factor, h = 2.00e5 m, R = 6.40e6 m.
    expected["near-earth-gravity-r4-q1"] = 9.80 * (6.40e6 / (6.40e6 + 2.00e5)) ** 2

    # v = sqrt(GM/r).
    expected["circular-orbits-r1-q2"] = math.sqrt(GG * 5.0e24 / 8.0e6)
    # T = 2 pi sqrt(r^3 / GM). Different mass and radius from the speed problem.
    expected["circular-orbits-r2-q1"] = 2 * math.pi * math.sqrt((9.0e6) ** 3 / (GG * 6.0e24))
    # r = GM / v^2.
    expected["circular-orbits-r3-q1"] = GG * 4.0e24 / (5000 ** 2)
    # Period scales as r^{3/2}. Radius times 4 multiplies the period by 4^{1.5}.
    expected["circular-orbits-r4-q1"] = 7200 * (4 ** 1.5)

    # J = m (vf - vi).
    expected["impulse-momentum-r1-q2"] = 0.50 * (9.0 - 4.0)
    # Average force = Delta p / Delta t, with a reversal from -2 to +6.
    expected["impulse-momentum-r2-q1"] = 1.2 * (6 - (-2)) / 0.08
    # Two successive constant forces: sum of F * t.
    expected["impulse-momentum-r3-q1"] = 30 * 0.20 + 10 * 0.50
    # Rebound: Delta v = vf - vi = -8 - (+6), magnitude m |Delta v|.
    expected["impulse-momentum-r4-q1"] = 0.20 * (6 + 8)

    # From rest, the other speed is m1 v1 / m2.
    expected["momentum-conservation-r1-q2"] = 70 * 0.40 / 50
    # Shell split: (m v - m1 v1) / m2.
    expected["momentum-conservation-r2-q1"] = (4.0 * 15 - 1.5 * 28) / 2.5
    # Three pieces from rest. Third velocity cancels the known momenta.
    expected["momentum-conservation-r3-q1"] = -(1.0 * 4 + 2.0 * (-3)) / 3.0
    # Person and package from rest: person's speed is m_pkg v_pkg / m_person.
    expected["momentum-conservation-r4-q1"] = 2.0 * 5.0 / 40

    # Perfectly inelastic, target at rest: v = m1 v1 / (m1 + m2).
    expected["inelastic-collisions-r1-q2"] = (2.0 * 6.0) / (2.0 + 4.0)
    # Stick: 3 kg at 4 m/s and 1 kg at -2 m/s. Loss is Ki - Kf.
    v_stick = (3.0 * 4.0 + 1.0 * (-2.0)) / 4.0
    ki = 0.5 * 3.0 * 16 + 0.5 * 1.0 * 4
    kf = 0.5 * 4.0 * v_stick ** 2
    expected["inelastic-collisions-r2-q1"] = ki - kf
    # 2 kg at 8 m/s hits 2 kg at rest. Outgoing speeds 5 and 3. Loss of KE.
    expected["inelastic-collisions-r3-q1"] = 0.5 * 2.0 * 64 - (0.5 * 2.0 * 25 + 0.5 * 2.0 * 9)
    # Ballistic pendulum style: 0.020 kg at 80 m/s into 0.980 kg at rest.
    expected["inelastic-collisions-r4-q1"] = 0.020 * 80 / (0.020 + 0.980)

    # Elastic, target at rest: target final speed 2 m1 v1 / (m1 + m2).
    expected["elastic-collisions-r1-q2"] = 2 * 2.0 * 3.0 / (2.0 + 1.0)
    # v2f = (2 m1 v1 + (m2 - m1) v2) / (m1 + m2).
    expected["elastic-collisions-r2-q1"] = (2 * 2.0 * 5.0 + (3.0 - 2.0) * (-1.0)) / 5.0
    # Light projectile on a heavy target at rest: v1f = (m1 - m2) v1 / (m1 + m2).
    expected["elastic-collisions-r3-q1"] = ((0.2 - 5.0) / 5.2) * 6.0
    # v1f = ((m1 - m2) v1 + 2 m2 v2) / (m1 + m2).
    expected["elastic-collisions-r4-q1"] = ((4.0 - 2.0) * 3.0 + 2 * 2.0 * 1.0) / 6.0

    # x_cm = (3 kg * 4 m) / 5 kg, the other mass at the origin.
    expected["center-of-mass-motion-r1-q2"] = (3.0 * 4.0) / 5.0
    # v_cm = (2*4 + 6*(-1)) / 8.
    expected["center-of-mass-motion-r2-q1"] = (2.0 * 4.0 + 6.0 * (-1.0)) / 8.0
    # a_cm = F_ext / M, then Delta v = a t.
    expected["center-of-mass-motion-r3-q1"] = (8.0 / (1.5 + 2.5)) * 3.0
    # Three particles: 1 kg at 0, 2 kg at 3 m, 4 kg at 6 m.
    expected["center-of-mass-motion-r4-q1"] = (1.0 * 0 + 2.0 * 3.0 + 4.0 * 6.0) / 7.0

    # omega = omega0 + alpha t.
    expected["rotational-kinematics-r1-q2"] = 1.4 + 0.75 * 6
    # theta = omega0 t + (1/2) alpha t^2, alpha negative.
    expected["rotational-kinematics-r2-q1"] = 3 * 4 + 0.5 * (-0.5) * 16
    # Stop from omega0 = 12 rad/s at alpha = -2: theta = omega0^2 / (2 |alpha|).
    expected["rotational-kinematics-r3-q1"] = (12 ** 2) / (2 * 2)
    # Still spinning: theta = 1.2*3.5 + (1/2)*(-0.20)*(3.5)^2.
    expected["rotational-kinematics-r4-q1"] = 1.2 * 3.5 + 0.5 * (-0.20) * (3.5 ** 2)

    # v = omega r.
    expected["tangential-velocity-r1-q2"] = 3.5 * 0.80
    # Centripetal acceleration omega^2 r.
    expected["tangential-velocity-r2-q1"] = (6.0 ** 2) * 0.25
    # Arc length s = r theta, theta in radians.
    expected["tangential-velocity-r3-q1"] = 0.32 * 2.5
    # Linear acceleration magnitude hypot(alpha r, omega^2 r).
    expected["tangential-velocity-r4-q1"] = math.hypot(3 * 0.40, (5 ** 2) * 0.40)

    # Perpendicular: tau = r F.
    expected["torque-r1-q2"] = 0.35 * 18
    # tau = r F sin(40 degrees).
    expected["torque-r2-q1"] = 0.80 * 15 * math.sin(math.radians(40))
    # Counterclockwise positive: +12*0.30 and -8*0.70.
    expected["torque-r3-q1"] = 12 * 0.30 - 8 * 0.70
    # Door: + r F sin(65 degrees).
    expected["torque-r4-q1"] = 0.85 * 40 * math.sin(math.radians(65))

    # I = sum m r^2 for three particles.
    expected["moment-of-inertia-r1-q2"] = 0.20 * (0.40 ** 2) + 0.50 * (0.30 ** 2) + 0.10 * (0.80 ** 2)
    # Solid disk about its axis: (1/2) M R^2.
    expected["moment-of-inertia-r2-q1"] = 0.5 * 3.0 * (0.20 ** 2)
    # Thin rod about its center: (1/12) M L^2.
    expected["moment-of-inertia-r3-q1"] = (1.0 / 12.0) * 2.0 * (0.90 ** 2)
    # Disk moment plus a point mass m r^2.
    expected["moment-of-inertia-r4-q1"] = 0.080 + 1.5 * (0.40 ** 2)

    # alpha = tau / I.
    expected["rotational-second-law-r1-q2"] = 2.8 / 0.35
    # Pulley: a = m g / (m + I/R^2).
    expected["rotational-second-law-r2-q1"] = 0.50 * G / (0.50 + 0.020 / (0.10 ** 2))
    # Net torque 6.0 - 1.5, divided by I.
    expected["rotational-second-law-r3-q1"] = (6.0 - 1.5) / 0.45
    # From rest, omega = (tau_net / I) * t.
    expected["rotational-second-law-r4-q1"] = ((5.0 - 0.8) / 0.20) * 1.6

    # I = Icm + M d^2.
    expected["parallel-axis-theorem-r1-q2"] = 0.20 + 4.0 * (0.30 ** 2)
    # Rod about one end: (1/3) M L^2.
    expected["parallel-axis-theorem-r2-q1"] = (1.0 / 3.0) * 3.0 * (1.2 ** 2)
    # Disk about a rim point: (3/2) M R^2.
    expected["parallel-axis-theorem-r3-q1"] = 1.5 * 2.0 * (0.25 ** 2)
    # Sphere about a tangent axis: (7/5) M R^2.
    expected["parallel-axis-theorem-r4-q1"] = (7.0 / 5.0) * 1.5 * (0.20 ** 2)

    # A constant-g answer of 9.80 must not sit inside the 2% tolerance of r4.
    surface = expected["near-earth-gravity-r4-q1"]
    if abs(surface - 9.80) / abs(surface) <= 0.02:
        mismatches.append("near-earth-gravity-r4-q1: within 2% of the constant-g value 9.80")

    worked = {
        "newton-gravitation": GG * 12 * 12 / 0.25,
        "gravitational-potential": -GG * 3.0e4 * 2.0 / 5.0,
        "near-earth-gravity": GG * 6.2e24 / (6.3e6) ** 2,
        "circular-orbits": math.sqrt(GG * 1.5e23 / 2.0e6),
        "impulse-momentum": 0.37 * (8.4 - 1.5),
        "momentum-conservation": 0.35 * 5.4 / 2.8,
        "inelastic-collisions": 1.7 * 2.4 / 4.3,
        "elastic-collisions": 2 * 1.7 * 2.4 / 2.5,
        "center-of-mass-motion": (1.1 * 0.40 + 2.7 * 3.80) / 3.8,
        "rotational-kinematics": 2.3 * 1.6 + 0.5 * 0.85 * (1.6 ** 2),
        "tangential-velocity": 5.2 * 0.23,
        "torque": 0.32 * 17,
        "moment-of-inertia": 0.45 * (0.55 ** 2) + 0.28 * (0.36 ** 2),
        "rotational-second-law": 2.46 / 0.75,
        "parallel-axis-theorem": 0.074 + 2.2 * (0.18 ** 2),
    }
    for sid, value in worked.items():
        if show(value) != SNIPPETS[sid]:
            mismatches.append(f"{sid} worked token {show(value)} != {SNIPPETS[sid]}")

    check_symbolic_forms(banks, mismatches)
    numeric = check_expected(banks, expected, mismatches)

    for sid, bank in banks.items():
        rounds = {1: 0, 2: 0, 3: 0, 4: 0}
        deep = 0
        figs = 0
        for q in bank["questions"]:
            rounds[q["round"]] += 1
            if q["type"] in DEEP:
                deep += 1
            if q.get("figure"):
                figs += 1
            expl = q.get("explanation") or ""
            if len(expl) < 60:
                mismatches.append(f"{q['id']}: explanation shorter than 60 characters")
            if re.search(r"\b(option|choice)\s+[A-D]\b", expl, re.I):
                mismatches.append(f"{q['id']}: explanation refers to an option letter")
            if q["round"] == 4:
                if set(q.get("preview") or []) != PREV[sid]:
                    mismatches.append(f"{q['id']}: preview {q.get('preview')}")
            elif q.get("preview"):
                mismatches.append(f"{q['id']}: preview outside round 4")
            if SNIPPETS[sid] in (q.get("prompt") or ""):
                mismatches.append(f"{q['id']}: worked-example token appears in the stem")
            if q.get("type") == "numeric" and float(q["answer"]) == 0:
                mismatches.append(f"{q['id']}: zero numeric answer")
            if q.get("type") == "numeric" and q.get("tolerance") != 0.02:
                mismatches.append(f"{q['id']}: tolerance {q.get('tolerance')}")
        if rounds != {1: 3, 2: 3, 3: 3, 4: 3}:
            mismatches.append(f"{sid}: round counts {rounds}")
        if deep < 3:
            mismatches.append(f"{sid}: deep count {deep}")
        if figs * 2 < len(bank["questions"]):
            mismatches.append(f"{sid}: figures {figs} are under half the questions")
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
        worked_body = sections[2]["body_md"]
        if SNIPPETS[sid] not in worked_body:
            mismatches.append(f"{sid}: worked example missing {SNIPPETS[sid]!r}")
        if "endorsed" in json.dumps(data):
            mismatches.append(f"{sid}: explainer mentions endorsed")
        skill = by_id[sid]
        if skill.get("status") == "coming-soon":
            mismatches.append(f"{sid}: still coming soon")
        video = skill.get("video") or {}
        if video.get("endorsed"):
            mismatches.append(f"{sid}: video endorsed must stay unset")
        if "endorsed" in video:
            mismatches.append(f"{sid}: video carries an endorsed key")
        url = video.get("url") or ""
        if VIDEOS[sid] not in url:
            mismatches.append(f"{sid}: video url {url}")
        if not video.get("title"):
            mismatches.append(f"{sid}: video title missing")

    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()
