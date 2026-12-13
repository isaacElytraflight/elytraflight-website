#!/usr/bin/env python3
"""Independent numeric check for Physics 7A batch physics7a-b1.

Recomputes each numeric answer from the values stated in the prompts.
Does not import the generator. Symbolic keys are checked by finish().
"""
import json
import math
import os
import re

from verify_harness import check_expected, finish, load_banks, load_texts

G = 9.80

SKILLS = [
    "one-dimensional-motion",
    "constant-acceleration",
    "planar-components",
    "projectile-motion",
    "centripetal-acceleration",
    "free-body-diagram",
    "newton-first-law",
    "newton-second-law",
    "newton-third-law",
    "static-friction",
    "kinetic-friction",
    "centripetal-force",
    "constant-force-work",
    "variable-force-work",
    "work-energy-theorem",
    "potential-energy",
    "mechanical-energy",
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
    "one-dimensional-motion": {"constant-acceleration"},
    "constant-acceleration": {"projectile-motion"},
    "planar-components": {"projectile-motion"},
    "projectile-motion": {"mechanical-energy"},
    "centripetal-acceleration": {"centripetal-force"},
    "free-body-diagram": {"newton-first-law"},
    "newton-first-law": {"newton-second-law"},
    "newton-second-law": {"newton-third-law"},
    "newton-third-law": {"newton-gravitation"},
    "static-friction": {"kinetic-friction"},
    "kinetic-friction": {"work-energy-theorem"},
    "centripetal-force": {"circular-orbits"},
    "constant-force-work": {"variable-force-work"},
    "variable-force-work": {"work-energy-theorem"},
    "work-energy-theorem": {"potential-energy"},
    "potential-energy": {"mechanical-energy"},
    "mechanical-energy": {"elastic-collisions"},
}

VIDEOS = {
    "one-dimensional-motion": "4dCrkp8qgLU",
    "constant-acceleration": "85w_6DI10vQ",
    "planar-components": "w3BhzYI6zXU",
    "projectile-motion": "8NLzuURxFwY",
    "centripetal-acceleration": "ZbLirQuT9uU",
    "free-body-diagram": "i447NWNpScM",
    "newton-first-law": "1XSyyjcEHo0",
    "newton-second-law": "xzA6IBWUEDE",
    "newton-third-law": "y61_VPKH2B4",
    "static-friction": "3EbUa5ZDybg",
    "kinetic-friction": "eUpZ0yyFNyc",
    "centripetal-force": "SZj6DuB0vvo",
    "constant-force-work": "p9938IIEhXU",
    "variable-force-work": "y2gItciXGk0",
    "work-energy-theorem": "nnMirzeTepQ",
    "potential-energy": "wtwIEKZZBYA",
    "mechanical-energy": "OTK9JrKC6EY",
}

# Worked-example results, recomputed below and required to stay out of stems.
SNIPPETS = {
    "one-dimensional-motion": "4.948",
    "constant-acceleration": "14.55",
    "planar-components": "2.70601",
    "projectile-motion": "1.71429",
    "centripetal-acceleration": "9.75676",
    "free-body-diagram": "72.5",
    "newton-first-law": "13.7",
    "newton-second-law": "3.9",
    "newton-third-law": "10.5",
    "static-friction": "9.604",
    "kinetic-friction": "1.764",
    "centripetal-force": "5.12",
    "constant-force-work": "17.6",
    "variable-force-work": "4.05",
    "work-energy-theorem": "13.2",
    "potential-energy": "28.028",
    "mechanical-energy": "5.14393",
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

    # v = 3 - t at t = 4, from x = 5 + 3t - (1/2)t^2.
    expected["one-dimensional-motion-r1-q2"] = 3 - 4
    # Integral of 8 - 1.5t from 2 to 6. Antiderivative 8t - 0.75 t^2.
    expected["one-dimensional-motion-r2-q1"] = (8 * 6 - 0.75 * 36) - (8 * 2 - 0.75 * 4)
    # a = d/dt (2 + 4t^2) = 8t at t = 1.5.
    expected["one-dimensional-motion-r3-q1"] = 8 * 1.5
    # x = 2 + integral of (1 + 0.4t) from 0 to 5.
    expected["one-dimensional-motion-r4-q1"] = 2 + (5 + 0.2 * 25)

    # v = 6 + 1.25*4.
    expected["constant-acceleration-r1-q2"] = 6 + 1.25 * 4
    # Stop from 18 m/s at a = -2.5: distance = v^2 / (2*2.5).
    expected["constant-acceleration-r2-q1"] = (18 ** 2) / (2 * 2.5)
    # x = 3 + (-2)*4 + (1/2)*0.8*16.
    expected["constant-acceleration-r3-q1"] = 3 + (-2) * 4 + 0.5 * 0.8 * 16
    # t = (16 - 4) / 3.
    expected["constant-acceleration-r4-q1"] = (16 - 4) / 3

    # Speed of components 9 and 12.
    expected["planar-components-r1-q2"] = math.hypot(9, 12)
    # vx stays 4. vy = 6 + (-2)*2. Speed is the hypotenuse.
    expected["planar-components-r2-q1"] = math.hypot(4, 6 + (-2) * 2)
    # vy = 4 - 2t at t = 3.
    expected["planar-components-r3-q1"] = 4 - 2 * 3
    # Components 5.5 and 2.
    expected["planar-components-r4-q1"] = math.hypot(5.5, 2)

    # Time to the top: 15.68 / g.
    expected["projectile-motion-r1-q2"] = 15.68 / G
    # Level-ground range at 24 m/s and 30 degrees: v^2 sin(2*30) / g.
    expected["projectile-motion-r2-q1"] = (24 ** 2) * math.sin(math.radians(60)) / G
    # Horizontal launch from 20 m: t = sqrt(2*20/g).
    expected["projectile-motion-r3-q1"] = math.sqrt(2 * 20 / G)
    # Horizontal 20 m/s from 12 m: range = 20 * sqrt(2*12/g).
    expected["projectile-motion-r4-q1"] = 20 * math.sqrt(2 * 12 / G)

    # v^2/r = 25/2.5.
    expected["centripetal-acceleration-r1-q2"] = (5 ** 2) / 2.5
    # v = sqrt(a r) = sqrt(7.2*0.8).
    expected["centripetal-acceleration-r2-q1"] = math.sqrt(7.2 * 0.8)
    # Speed = 2*pi*r/T with r = 0.4 m and T = 0.5 s.
    expected["centripetal-acceleration-r3-q1"] = 2 * math.pi * 0.4 / 0.5
    # a = omega^2 r = 3.5^2 * 1.2.
    expected["centripetal-acceleration-r4-q1"] = (3.5 ** 2) * 1.2

    # Book on a table, no other contact: weight and normal force.
    expected["free-body-diagram-r1-q2"] = 2
    # Rough surface plus one rope: weight, normal, tension, friction.
    expected["free-body-diagram-r2-q1"] = 4
    # Normal is perpendicular to a 28 degree incline, so 90 - 28 from the horizontal.
    expected["free-body-diagram-r3-q1"] = 90 - 28
    # Rough incline, no rope: weight, normal, friction.
    expected["free-body-diagram-r4-q1"] = 3

    # Eastward 18 N and 22 N need an equal westward force.
    expected["newton-first-law-r1-q2"] = 18 + 22
    # Constant velocity: normal force equals the weight.
    expected["newton-first-law-r2-q1"] = 60 * G
    # Known sum 8 + 3 - 5 must be canceled.
    expected["newton-first-law-r3-q1"] = -(8 + 3 - 5)
    # String balances the weight plus a 6 N downward pull.
    expected["newton-first-law-r4-q1"] = 2.5 * G + 6

    # a = 14/3.5.
    expected["newton-second-law-r1-q2"] = 14 / 3.5
    # Frictionless incline: a = g sin 30 degrees, positive downhill.
    expected["newton-second-law-r2-q1"] = G * math.sin(math.radians(30))
    # Elevator accelerating upward: N = m(g + a).
    expected["newton-second-law-r3-q1"] = 8 * (G + 1.5)
    # From rest, distance = (1/2)(F/m)t^2 with F = 22 N, m = 4 kg, t = 3 s.
    expected["newton-second-law-r4-q1"] = 0.5 * (22 / 4) * (3 ** 2)

    # Contact force on the 3 kg front block: m_front * F / (m_rear + m_front).
    expected["newton-third-law-r1-q2"] = 3 * (20 / (2 + 3))
    # Earth accelerates toward a 2.5 kg book: mg / M_earth.
    expected["newton-third-law-r2-q1"] = 2.5 * G / 6.0e24
    # Equal forces: lighter acceleration over heavier acceleration is 72/48.
    expected["newton-third-law-r3-q1"] = 72 / 48
    # Contact force on the 6 kg front block.
    expected["newton-third-law-r4-q1"] = 6 * (32 / (2 + 6))

    # Maximum static friction on a horizontal surface: mu_s * m * g.
    expected["static-friction-r1-q2"] = 0.35 * 6 * G
    expected["static-friction-r2-q1"] = 0.40 * 5 * G
    # On the verge, mu_s = tan 25 degrees.
    expected["static-friction-r3-q1"] = math.tan(math.radians(25))
    # Net push 30 - 14 is below mu_s * m * g, so friction equals the net push.
    net_push = 30 - 14
    static_max = 0.25 * 8 * G
    if not net_push < static_max:
        mismatches.append("static-friction-r4-q1: push is not below the maximum")
    expected["static-friction-r4-q1"] = net_push

    # Horizontal kinetic friction only: a = mu_k * g.
    expected["kinetic-friction-r1-q2"] = 0.22 * G
    # Stop from 8 m/s: distance = v^2 / (2 mu_k g).
    expected["kinetic-friction-r2-q1"] = (8 ** 2) / (2 * 0.25 * G)
    # Down the incline: g (sin 30 - mu_k cos 30).
    expected["kinetic-friction-r3-q1"] = G * (
        math.sin(math.radians(30)) - 0.15 * math.cos(math.radians(30))
    )
    # Pull 40 N, friction mu_k * m * g, mass 10 kg.
    expected["kinetic-friction-r4-q1"] = (40 - 0.30 * 10 * G) / 10

    # Horizontal string: T = m v^2 / r.
    expected["centripetal-force-r1-q2"] = 0.40 * (6 ** 2) / 1.2
    # Bottom of a vertical circle: T = m v^2/r + m g.
    expected["centripetal-force-r2-q1"] = 1.5 * (5 ** 2) / 2 + 1.5 * G
    # v = sqrt(T r / m).
    expected["centripetal-force-r3-q1"] = math.sqrt(15 * 0.8 / 0.5)
    # Top of a vertical circle: T = m v^2/r - m g.
    expected["centripetal-force-r4-q1"] = 0.5 * ((4 ** 2) / 0.6 - G)

    # Parallel force and displacement.
    expected["constant-force-work-r1-q2"] = 18 * 2.5
    # 25 N at 60 degrees to a 4 m displacement.
    expected["constant-force-work-r2-q1"] = 25 * 4 * math.cos(math.radians(60))
    # Fx dx + Fy dy.
    expected["constant-force-work-r3-q1"] = 5 * 3 + (-2) * 4
    # Lift at constant velocity: the lifting force equals the weight.
    expected["constant-force-work-r4-q1"] = 4 * G * 1.5

    # Integral of 5x from 0 to 3.
    expected["variable-force-work-r1-q2"] = 0.5 * 5 * (3 ** 2)
    # Integral of 12 - 4x from 0 to 2. Antiderivative 12x - 2x^2.
    expected["variable-force-work-r2-q1"] = (12 * 2 - 2 * (2 ** 2)) - 0
    # Work by the spring: (1/2) k (xi^2 - xf^2).
    expected["variable-force-work-r3-q1"] = 0.5 * 150 * (0.10 ** 2 - 0.30 ** 2)
    # Integral of 3x^2 from 1 to 3 is x^3 evaluated at the endpoints.
    expected["variable-force-work-r4-q1"] = (3 ** 3) - (1 ** 3)

    # Net work = (1/2) m (vf^2 - vi^2).
    expected["work-energy-theorem-r1-q2"] = 0.5 * 3 * (6 ** 2 - 2 ** 2)
    # vf = sqrt(vi^2 + 2W/m).
    expected["work-energy-theorem-r2-q1"] = math.sqrt(3 ** 2 + 2 * 50 / 4)
    # Kf = (1/2) m vi^2 + W_friction, then speed.
    kinetic_left = 0.5 * 2 * (7 ** 2) + (-30)
    expected["work-energy-theorem-r3-q1"] = math.sqrt(2 * kinetic_left / 2)
    # Net force (40 - 12) over 3 m, from rest.
    expected["work-energy-theorem-r4-q1"] = math.sqrt(2 * ((40 - 12) * 3) / 5)

    # U = m g y.
    expected["potential-energy-r1-q2"] = 2.5 * G * 3.2
    # U = (1/2) k x^2.
    expected["potential-energy-r2-q1"] = 0.5 * 120 * (0.25 ** 2)
    # F = -dU/dx for U = 5x^2 - 2x, at x = 0.6.
    expected["potential-energy-r3-q1"] = -(10 * 0.6 - 2)
    # Delta U = m g Delta y.
    expected["potential-energy-r4-q1"] = 0.8 * G * 2.5

    # Kf = Ki + Ui - Uf.
    expected["mechanical-energy-r1-q2"] = 12 + 28 - 9
    # Spring energy (1/2) k x^2 becomes (1/2) m v^2.
    spring_u = 0.5 * 180 * (0.20 ** 2)
    expected["mechanical-energy-r2-q1"] = math.sqrt(2 * spring_u / 0.45)
    # Released from rest: v = sqrt(2 g h).
    expected["mechanical-energy-r3-q1"] = math.sqrt(2 * G * 2.4)
    # E = (1/2) m vi^2 + m g yi, then speed at yf.
    bead_e = 0.5 * 0.60 * (3 ** 2) + 0.60 * G * 1.8
    bead_u = 0.60 * G * 0.50
    expected["mechanical-energy-r4-q1"] = math.sqrt(2 * (bead_e - bead_u) / 0.60)

    # Worked-example tokens, from the numbers in the explainers.
    worked = {
        "one-dimensional-motion": 1.05 * (2.4 ** 2) - 1.1,
        "constant-acceleration": 2.3 * 3 + 0.5 * 1.7 * 9,
        "planar-components": math.hypot(1.25, 2.4),
        "projectile-motion": 2 * 8.40 / G,
        "centripetal-acceleration": (1.9 ** 2) / 0.37,
        "free-body-diagram": 90 - 17.5,
        "newton-first-law": 13.7,
        "newton-second-law": 9.36 / 2.4,
        "newton-third-law": 3.5 * (15 / 5.0),
        "static-friction": 0.28 * 3.5 * G,
        "kinetic-friction": 0.18 * G,
        "centripetal-force": 0.25 * (3.2 ** 2) / 0.50,
        "constant-force-work": 6.4 * 2.75,
        "variable-force-work": 1.25 * (1.8 ** 2),
        "work-energy-theorem": 0.55 * (25 - 1),
        "potential-energy": 1.3 * G * 2.2,
        "mechanical-energy": math.sqrt(2 * G * 1.35),
    }
    for sid, value in worked.items():
        if show(value) != SNIPPETS[sid]:
            mismatches.append(f"{sid} worked token {show(value)} != {SNIPPETS[sid]}")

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
        url = video.get("url") or ""
        if VIDEOS[sid] not in url:
            mismatches.append(f"{sid}: video url {url}")
        if not video.get("title"):
            mismatches.append(f"{sid}: video title missing")

    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()
