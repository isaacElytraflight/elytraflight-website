#!/usr/bin/env python3
"""Independent numeric check for Physics 7A batch physics7a-b3.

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
RHO = 1000.0
I0 = 1.00e-12

SKILLS = [
    "angular-momentum",
    "angular-momentum-conservation",
    "static-equilibrium",
    "fluid-pressure",
    "buoyant-force",
    "volume-flow-rate",
    "bernoulli-principle",
    "simple-harmonic-motion",
    "oscillator-energy",
    "simple-pendulum",
    "traveling-waves",
    "wave-speed-string",
    "wave-superposition",
    "standing-waves",
    "string-harmonics",
    "sound-waves",
    "sound-intensity",
    "doppler-effect",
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
    "angular-momentum": {"angular-momentum-conservation"},
    "angular-momentum-conservation": {"static-equilibrium"},
    "static-equilibrium": {"fluid-pressure"},
    "fluid-pressure": {"buoyant-force"},
    "buoyant-force": {"volume-flow-rate"},
    "volume-flow-rate": {"bernoulli-principle"},
    "bernoulli-principle": {"simple-harmonic-motion"},
    "simple-harmonic-motion": {"oscillator-energy"},
    "oscillator-energy": {"simple-pendulum"},
    "simple-pendulum": {"traveling-waves"},
    "traveling-waves": {"wave-speed-string"},
    "wave-speed-string": {"string-harmonics"},
    "wave-superposition": {"standing-waves"},
    "standing-waves": {"string-harmonics"},
    "string-harmonics": {"sound-waves"},
    "sound-waves": {"sound-intensity"},
    "sound-intensity": {"doppler-effect"},
    "doppler-effect": {"relativistic-doppler"},
}

VIDEOS = {
    "angular-momentum": "noZr4jX8HIw",
    "angular-momentum-conservation": "vfmLI150g4w",
    "static-equilibrium": "qGvFAl5CK_c",
    "fluid-pressure": "p_WLHzF1SdI",
    "buoyant-force": "NYWG5eXRBFQ",
    "volume-flow-rate": "iGOGtjgSnJQ",
    "bernoulli-principle": "DW4rItB20h4",
    "simple-harmonic-motion": "eRZSzGKDfwU",
    "oscillator-energy": "QvnmfBqdVIQ",
    "simple-pendulum": "Dv5R543h3XM",
    "traveling-waves": "TfYCnOvNnFU",
    "wave-speed-string": "ihH9w0JqNVU",
    "wave-superposition": "JUCLoczzwPo",
    "standing-waves": "gT0IqL1dyyk",
    "string-harmonics": "0Rfushlee0U",
    "sound-waves": "TsQL-sXZOLc",
    "sound-intensity": "6ZQYALZqZNQ",
    "doppler-effect": "WiTQxNaKAYA",
}

# Worked-example results, recomputed below and required to stay out of stems.
SNIPPETS = {
    "angular-momentum": "3.182",
    "angular-momentum-conservation": "6.5625",
    "static-equilibrium": "0.2275",
    "fluid-pressure": "18130",
    "buoyant-force": "166.6",
    "volume-flow-rate": "6.125",
    "bernoulli-principle": "158500",
    "simple-harmonic-motion": "15.8114",
    "oscillator-energy": "0.4608",
    "simple-pendulum": "1.58038",
    "traveling-waves": "4.76",
    "wave-speed-string": "46.9042",
    "wave-superposition": "0.037",
    "standing-waves": "0.43",
    "string-harmonics": "15.8784",
    "sound-waves": "1.19512",
    "sound-intensity": "0.00141471",
    "doppler-effect": "393.222",
}

SYMBOLIC = {
    "angular-momentum-r2-q2": "Inertia*omega",
    "angular-momentum-conservation-r2-q2": "I1*omega1/I2",
    "static-equilibrium-r2-q2": "m1*d/m2",
    "fluid-pressure-r2-q2": "P0+rho*g*h",
    "buoyant-force-r2-q2": "rho*V*g",
    "volume-flow-rate-r2-q2": "A1*v1/A2",
    "bernoulli-principle-r2-q2": "P1+0.5*rho*(v1**2-v2**2)",
    "simple-harmonic-motion-r2-q2": "sqrt(k/m)",
    "oscillator-energy-r2-q2": "0.5*k*A**2",
    "simple-pendulum-r2-q2": "2*pi*sqrt(L/g)",
    "traveling-waves-r2-q2": "f*lam",
    "wave-speed-string-r2-q2": "sqrt(Tension/mu)",
    "wave-superposition-r2-q2": "A1+A2",
    "standing-waves-r2-q2": "lam/2",
    "string-harmonics-r2-q2": "n*v/(2*L)",
    "sound-waves-r2-q2": "vsnd/f",
    "sound-intensity-r2-q2": "Power/(4*pi*r**2)",
    "doppler-effect-r2-q2": "f*(v+vo)/(v-vs)",
}


def show(x):
    return format(float(f"{float(x):.6g}"), ".6g")


def words(sections):
    """Prose words only. Math inside \\( \\) or \\[ \\] does not count."""
    text = "\n".join(s["body_md"] for s in sections)
    text = re.sub(r"\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]", " ", text)
    text = re.sub(r"[#*_`>|]", " ", text)
    return len(text.split())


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

    # Solid disk about its axis: L = (1/2) M R^2 omega.
    expected["angular-momentum-r1-q2"] = 0.5 * 1.6 * (0.25 ** 2) * 8.0
    # Particle with velocity perpendicular to the position: L = m v r.
    expected["angular-momentum-r2-q1"] = 0.40 * 6.0 * 0.75
    # Steady torque adds tau * Delta t to the angular momentum.
    expected["angular-momentum-r3-q1"] = 1.10 + 0.64 * 2.5
    # Clockwise is the negative sense: L = -I omega.
    expected["angular-momentum-r4-q1"] = 0.38 * (-6.5)

    # I1 omega1 = I2 omega2, so the later speed is the initial L over the later I.
    expected["angular-momentum-conservation-r1-q2"] = 3.2 * 1.5 / 0.80
    # Skater: omega2 = I1 omega1 / I2.
    expected["angular-momentum-conservation-r2-q1"] = 5.4 * 0.80 / 1.8
    # Disks lock. Only the spinning disk carries L; the final moment is the sum.
    expected["angular-momentum-conservation-r3-q1"] = (0.25 * 10.0) / (0.25 + 0.75)
    # Platform plus weights. Final moment drops the weights that moved in.
    expected["angular-momentum-conservation-r4-q1"] = (2.4 + 4.6) * 1.2 / (2.4 + 1.1)

    # Seesaw: m1 g d1 = m2 g x, and g cancels.
    expected["static-equilibrium-r1-q2"] = 30 * 1.60 / 48
    # Uniform beam. Torque about the left end: N_R * 3.0 = 180 * 2.0.
    expected["static-equilibrium-r2-q1"] = 180 * 2.0 / 3.0
    # Cable at 30 degrees. Weight's torque is m g * 1.0; cable lever is 2.0 * sin 30.
    expected["static-equilibrium-r3-q1"] = (6.0 * G * 1.0) / (2.0 * math.sin(math.radians(30)))
    # Left support: total weight minus the right support from torques about the left end.
    expected["static-equilibrium-r4-q1"] = 250.0 - (250.0 * 2.0 / 5.0)

    # Gauge pressure rho g h.
    expected["fluid-pressure-r1-q2"] = RHO * G * 3.2
    # Absolute pressure is the atmosphere plus rho g h.
    expected["fluid-pressure-r2-q1"] = 1.01e5 + RHO * G * 5.0
    # Mercury column: the density is mercury's, not water's.
    expected["fluid-pressure-r3-q1"] = 13600 * G * 0.40
    # Force on a hatch is gauge pressure times area.
    expected["fluid-pressure-r4-q1"] = RHO * G * 2.4 * 0.15

    # Fully submerged: F_B = rho_fluid * V * g.
    expected["buoyant-force-r1-q2"] = RHO * 0.035 * G
    # Floating: displaced volume is the block volume times the density ratio.
    expected["buoyant-force-r2-q1"] = 0.080 * 650 / 1000
    # Apparent weight is the true weight minus the buoyant force.
    expected["buoyant-force-r3-q1"] = 3.5 * G - RHO * 4.0e-4 * G
    # Fraction of the ice above seawater is 1 minus the density ratio.
    expected["buoyant-force-r4-q1"] = 1.0 - 917.0 / 1024.0

    # Continuity: A1 v1 = A2 v2.
    expected["volume-flow-rate-r1-q2"] = 0.050 * 1.2 / 0.020
    # Volume flow is the cross-sectional area times the speed.
    expected["volume-flow-rate-r2-q1"] = math.pi * (0.030 ** 2) * 2.5
    # Area scales with the square of the radius.
    expected["volume-flow-rate-r3-q1"] = (0.030 / 0.010) ** 2 * 0.50
    # Volume delivered is the volume flow times the time.
    expected["volume-flow-rate-r4-q1"] = math.pi * (0.040 ** 2) * 1.5 * 40

    # Same height: P2 = P1 + (1/2) rho (v1^2 - v2^2).
    expected["bernoulli-principle-r1-q2"] = 1.40e5 + 0.5 * RHO * (2.0 ** 2 - 5.0 ** 2)
    # Same speed: the higher station is lower in pressure by rho g h.
    expected["bernoulli-principle-r2-q1"] = 1.80e5 - RHO * G * 2.5
    # Torricelli: v = sqrt(2 g h).
    expected["bernoulli-principle-r3-q1"] = math.sqrt(2 * G * 3.2)
    # Both speed and height change. Height is measured upward.
    expected["bernoulli-principle-r4-q1"] = (
        2.20e5 + 0.5 * RHO * (1.5 ** 2 - 4.0 ** 2) + RHO * G * (3.0 - 1.0)
    )

    # omega = sqrt(k/m).
    expected["simple-harmonic-motion-r1-q2"] = math.sqrt(180 / 0.45)
    # T = 2 pi sqrt(m/k).
    expected["simple-harmonic-motion-r2-q1"] = 2 * math.pi * math.sqrt(0.50 / 80)
    # Greatest speed is omega A.
    expected["simple-harmonic-motion-r3-q1"] = math.sqrt(100 / 0.25) * 0.08
    # Released from rest: x = A cos(omega t), argument in radians.
    expected["simple-harmonic-motion-r4-q1"] = 0.20 * math.cos(1.2)

    # Total energy is (1/2) k A^2.
    expected["oscillator-energy-r1-q2"] = 0.5 * 250 * (0.06 ** 2)
    # Kinetic energy is the total minus the spring energy at that displacement.
    expected["oscillator-energy-r2-q1"] = 0.5 * 160 * (0.10 ** 2) - 0.5 * 160 * (0.06 ** 2)
    # v = omega sqrt(A^2 - x^2).
    expected["oscillator-energy-r3-q1"] = math.sqrt(160 / 0.40) * math.sqrt(0.10 ** 2 - 0.06 ** 2)
    # A = sqrt(2 E / k).
    expected["oscillator-energy-r4-q1"] = math.sqrt(2 * 0.72 / 100)

    # Small-angle period 2 pi sqrt(L/g).
    expected["simple-pendulum-r1-q2"] = 2 * math.pi * math.sqrt(1.2 / G)
    # L = g (T / 2 pi)^2.
    expected["simple-pendulum-r2-q1"] = G * (2.00 / (2 * math.pi)) ** 2
    # Same formula at a smaller g.
    expected["simple-pendulum-r3-q1"] = 2 * math.pi * math.sqrt(0.90 / 1.60)
    # g = L (2 pi / T)^2.
    expected["simple-pendulum-r4-q1"] = 0.50 * (2 * math.pi / 1.50) ** 2

    # v = f lambda.
    expected["traveling-waves-r1-q2"] = 0.50 * 24
    # k = 2 pi / lambda.
    expected["traveling-waves-r2-q1"] = 2 * math.pi / 0.40
    # cos(kx - omega t) has speed omega / k, toward positive x.
    expected["traveling-waves-r3-q1"] = 20 / 5.0
    # Time is distance over the crest speed.
    expected["traveling-waves-r4-q1"] = 6.0 / 2.5

    # v = sqrt(T / mu).
    expected["wave-speed-string-r1-q2"] = math.sqrt(64 / 0.040)
    # mu is the string's mass divided by its length.
    expected["wave-speed-string-r2-q1"] = math.sqrt(45 / 0.020)
    # T = mu v^2.
    expected["wave-speed-string-r3-q1"] = (25 ** 2) * 0.016
    # Time to cross the string is the length over the wave speed.
    expected["wave-speed-string-r4-q1"] = 12 / math.sqrt(36 / 0.009)

    # In phase, the amplitudes add.
    expected["wave-superposition-r1-q2"] = 0.040 + 0.025
    # Opposite phase, the amplitudes subtract.
    expected["wave-superposition-r2-q1"] = 0.090 - 0.035
    # A path difference of 1.5 wavelengths is opposite phase.
    expected["wave-superposition-r3-q1"] = 0.050 - 0.020
    # A = sqrt(A1^2 + A2^2 + 2 A1 A2 cos phi), and cos 60 degrees is 1/2.
    expected["wave-superposition-r4-q1"] = math.sqrt(
        0.030 ** 2 + 0.040 ** 2 + 2 * 0.030 * 0.040 * 0.5
    )

    # Neighboring nodes are half a wavelength apart.
    expected["standing-waves-r1-q2"] = 1.20 / 2
    # Wavelength is v/f, then the node spacing is half of that.
    expected["standing-waves-r2-q1"] = (20 / 50) / 2
    # A node and the nearest antinode are a quarter wavelength apart.
    expected["standing-waves-r3-q1"] = 0.72 / 4
    # The antinode amplitude is twice one traveling amplitude.
    expected["standing-waves-r4-q1"] = 2 * 0.012

    # Fundamental of a string fixed at both ends: f1 = v / (2 L).
    expected["string-harmonics-r1-q2"] = 30 / (2 * 0.75)
    # The third harmonic is three times the fundamental.
    expected["string-harmonics-r2-q1"] = 3 * 36 / (2 * 0.60)
    # Speed from the tension, then the fundamental frequency.
    expected["string-harmonics-r3-q1"] = math.sqrt(20 / 0.005) / (2 * 0.80)
    # Harmonic number is the frequency divided by the fundamental.
    expected["string-harmonics-r4-q1"] = 200 / 40

    # lambda = v / f.
    expected["sound-waves-r1-q2"] = 343 / 512
    # f = v / lambda.
    expected["sound-waves-r2-q1"] = 345 / 0.75
    # Echo time is the round trip over the sound speed.
    expected["sound-waves-r3-q1"] = 2 * 510 / 340
    # v = sqrt(B / rho).
    expected["sound-waves-r4-q1"] = math.sqrt(1.50e5 / 1.25)

    # Intensity is power over the sphere 4 pi r^2.
    expected["sound-intensity-r1-q2"] = 1.2 / (4 * math.pi * 3.0 ** 2)
    # beta = 10 log10(I / I0).
    expected["sound-intensity-r2-q1"] = 10 * math.log10(2.0e-5 / I0)
    # Inverse square: tripling the distance divides the intensity by 9.
    expected["sound-intensity-r3-q1"] = 4.8e-6 * (2.0 / 6.0) ** 2
    # I = I0 * 10^(beta / 10).
    expected["sound-intensity-r4-q1"] = I0 * 10 ** (64 / 10)

    # Observer moves toward a source at rest: add the observer speed in the numerator.
    expected["doppler-effect-r1-q2"] = 480 * (340 + 25) / 340
    # Source moves toward an observer at rest: subtract the source speed in the denominator.
    expected["doppler-effect-r2-q1"] = 600 * 340 / (340 - 20)
    # Both move away: subtract the observer speed and add the source speed.
    expected["doppler-effect-r3-q1"] = 550 * (343 - 15) / (343 + 28)
    # Observer toward, source away.
    expected["doppler-effect-r4-q1"] = 720 * (340 + 12) / (340 + 30)

    worked = {
        "angular-momentum": 0.86 * 3.7,
        "angular-momentum-conservation": 1.75 * 2.4 / 0.64,
        "static-equilibrium": 6.5 * 0.28 / 8.0,
        "fluid-pressure": RHO * G * 1.85,
        "buoyant-force": RHO * 0.017 * G,
        "volume-flow-rate": 0.028 * 1.75 / 0.008,
        "bernoulli-principle": 1.65e5 + 0.5 * RHO * (1.2 ** 2 - 3.8 ** 2),
        "simple-harmonic-motion": math.sqrt(45 / 0.18),
        "oscillator-energy": 0.5 * 64 * (0.12 ** 2),
        "simple-pendulum": 2 * math.pi * math.sqrt(0.62 / G),
        "traveling-waves": 0.28 * 17,
        "wave-speed-string": math.sqrt(27.5 / 0.0125),
        "wave-superposition": 0.023 + 0.014,
        "standing-waves": 0.86 / 2,
        "string-harmonics": 23.5 / (2 * 0.74),
        "sound-waves": 343 / 287,
        "sound-intensity": 0.36 / (4 * math.pi * 4.5 ** 2),
        "doppler-effect": 415 * (343 - 18) / 343,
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
            if q.get("type") == "numeric" and q.get("unit") == "1":
                mismatches.append(f"{q['id']}: unit 1 should be (unitless)")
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
