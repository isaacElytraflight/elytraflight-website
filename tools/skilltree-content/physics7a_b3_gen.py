#!/usr/bin/env python3
"""Generate Physics 7A batch physics7a-b3 banks and explainers.

Skills: angular momentum, statics, fluids, oscillations, waves, and sound (18).

Closed-form answers live here. skilltree/verify_physics7a_b3.py recomputes
them and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value or a decision the previous step just produced, so swapping an adjacent
pair leaves the procedure incorrect.

Diagrams are attached where the stem names the drawn marks. Formula-only
stems have no figure. Alt text does not state the graded number. Worked-example
numbers are disjoint from that skill's stems.

g = 9.80 m/s^2 when a problem uses the near-surface value.
Water density is 1000 kg/m^3 when a problem states that value.
Counterclockwise angular momentum is positive only when the problem says so.
Gauge pressure is rho g h. Absolute pressure is P0 + rho g h.
Buoyant force uses the fluid density and the displaced volume.
A traveling wave f(x - v t) moves toward +x.
String tension is the T in v = sqrt(T/mu). A period is a different T.
Doppler: observer speed is positive in the numerator when the observer moves
toward the source. Source speed is subtracted in the denominator when the
source moves toward the observer.
Sound intensity level uses I0 = 1.00e-12 W/m^2 and a factor of 10, not 20.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "skilltree"))

import xml.etree.ElementTree as ET

from banklib import Bank, save_explainer, words
from figlib import (
    b2b_arrow, b2b_circle, b2b_dot, b2b_line, b2b_poly, b2b_rect, b2b_svg, b2b_text,
)
from figure_bounds import geometry_message

G = 9.80
RHO = 1000.0
I0 = 1.00e-12

IDS = [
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

VIDEOS = {
    "angular-momentum": (
        "noZr4jX8HIw",
        "Angular momentum of a rigid body as its moment of inertia times its angular velocity",
    ),
    "angular-momentum-conservation": (
        "vfmLI150g4w",
        "Angular momentum staying constant when the net external torque is zero",
    ),
    "static-equilibrium": (
        "qGvFAl5CK_c",
        "A rigid body at rest with zero net force and zero net torque",
    ),
    "fluid-pressure": (
        "p_WLHzF1SdI",
        "Pressure in a liquid at rest increasing in proportion to depth",
    ),
    "buoyant-force": (
        "NYWG5eXRBFQ",
        "The upward force on a body equal to the weight of the fluid it displaces",
    ),
    "volume-flow-rate": (
        "iGOGtjgSnJQ",
        "Volume flow staying the same along a pipe, so a narrower section runs faster",
    ),
    "bernoulli-principle": (
        "DW4rItB20h4",
        "Pressure, flow speed, and height combined along one streamline",
    ),
    "simple-harmonic-motion": (
        "eRZSzGKDfwU",
        "Sinusoidal motion of a mass on a spring, with the frequency set by stiffness and mass",
    ),
    "oscillator-energy": (
        "QvnmfBqdVIQ",
        "Kinetic energy and spring energy trading off while their sum stays constant",
    ),
    "simple-pendulum": (
        "Dv5R543h3XM",
        "A small-angle pendulum whose period depends on length and on gravity",
    ),
    "traveling-waves": (
        "TfYCnOvNnFU",
        "A fixed wave shape moving at constant speed, equal to frequency times wavelength",
    ),
    "wave-speed-string": (
        "ihH9w0JqNVU",
        "Wave speed on a string as the square root of tension over mass per length",
    ),
    "wave-superposition": (
        "JUCLoczzwPo",
        "Two disturbances on one medium adding, including reinforcement and cancellation",
    ),
    "standing-waves": (
        "gT0IqL1dyyk",
        "Nodes that stay put and antinodes that oscillate when opposite waves have equal size",
    ),
    "string-harmonics": (
        "0Rfushlee0U",
        "Frequencies of a string fixed at both ends, one for each whole number of half-wavelengths",
    ),
    "sound-waves": (
        "TsQL-sXZOLc",
        "A longitudinal sound wave whose speed is set by the medium",
    ),
    "sound-intensity": (
        "6ZQYALZqZNQ",
        "Sound intensity as power per area, falling as the inverse square of distance",
    ),
    "doppler-effect": (
        "WiTQxNaKAYA",
        "A shift in the heard frequency when the source or the observer moves through still air",
    ),
}

PREV = {
    "angular-momentum": ["angular-momentum-conservation"],
    "angular-momentum-conservation": ["static-equilibrium"],
    "static-equilibrium": ["fluid-pressure"],
    "fluid-pressure": ["buoyant-force"],
    "buoyant-force": ["volume-flow-rate"],
    "volume-flow-rate": ["bernoulli-principle"],
    "bernoulli-principle": ["simple-harmonic-motion"],
    "simple-harmonic-motion": ["oscillator-energy"],
    "oscillator-energy": ["simple-pendulum"],
    "simple-pendulum": ["traveling-waves"],
    "traveling-waves": ["wave-speed-string"],
    "wave-speed-string": ["string-harmonics"],
    "wave-superposition": ["standing-waves"],
    "standing-waves": ["string-harmonics"],
    "string-harmonics": ["sound-waves"],
    "sound-waves": ["sound-intensity"],
    "sound-intensity": ["doppler-effect"],
    "doppler-effect": ["relativistic-doppler"],
}

TITLES = {
    "angular-momentum": "Angular momentum of a rigid body",
    "angular-momentum-conservation": "Conservation of angular momentum",
    "static-equilibrium": "Equilibrium of a rigid body",
    "fluid-pressure": "Pressure in a liquid at rest",
    "buoyant-force": "Buoyant force",
    "volume-flow-rate": "Steady flow through a pipe",
    "bernoulli-principle": "Bernoulli's principle",
    "simple-harmonic-motion": "Simple harmonic motion",
    "oscillator-energy": "Energy of a harmonic oscillator",
    "simple-pendulum": "The simple pendulum",
    "traveling-waves": "Traveling waves",
    "wave-speed-string": "Wave speed on a string",
    "wave-superposition": "Superposition of waves",
    "standing-waves": "Standing waves",
    "string-harmonics": "Harmonics of a string",
    "sound-waves": "Sound waves",
    "sound-intensity": "Sound intensity",
    "doppler-effect": "The Doppler effect",
}


def guard(svg):
    msg = geometry_message(ET.fromstring(svg))
    if msg:
        raise ValueError(msg)
    return svg


def show(x):
    return format(float(f"{float(x):.6g}"), ".6g")


def sec(heading, body, fig=None, alt=None):
    item = {"heading": heading, "body_md": body}
    if fig is not None:
        item["figure"] = fig
        item["figure_alt"] = alt
    return item


def disk_spin(center, rim, title, clockwise=False):
    w, h = 320, 230
    cx, cy, radius = 148, 100, 52
    body = b2b_circle(cx, cy, radius)
    body += b2b_dot(cx, cy)
    body += b2b_text(cx, cy + radius + 22, center, size=12)
    # On the right side of the disk, upward is counterclockwise and downward is clockwise.
    if clockwise:
        body += b2b_arrow(cx + radius, cy, cx + radius, cy + 46)
        body += b2b_text(cx + radius + 8, cy + 62, rim, anchor="start", size=12)
    else:
        body += b2b_arrow(cx + radius, cy, cx + radius, cy - 46)
        body += b2b_text(cx + radius + 8, cy - 50, rim, anchor="start", size=12)
    return guard(b2b_svg(w, h, body, title))


def force_at_pivot(title):
    w, h = 360, 160
    body = b2b_line(40, 80, 300, 80)
    body += b2b_dot(40, 80)
    body += b2b_text(40, 108, "pivot", size=12)
    body += b2b_arrow(220, 80, 70, 80)
    body += b2b_text(160, 60, "force", size=12)
    return guard(b2b_svg(w, h, body, title))


def gauge_zero(title):
    w, h = 220, 160
    body = b2b_circle(110, 78, 40)
    body += b2b_line(110, 78, 110, 48)
    body += b2b_text(110, 140, "reads 0", size=12)
    return guard(b2b_svg(w, h, body, title))


def velocity_inward(title):
    w, h = 340, 180
    body = b2b_dot(70, 100)
    body += b2b_text(70, 124, "axis", size=12)
    body += b2b_line(70, 100, 250, 100, dash=True)
    body += b2b_dot(250, 100)
    body += b2b_arrow(250, 100, 160, 100)
    body += b2b_text(200, 84, "toward the axis", size=12)
    return guard(b2b_svg(w, h, body, title))


def particle_arm(r_label, v_label, title):
    w, h = 340, 200
    body = b2b_dot(70, 120)
    body += b2b_text(70, 144, "axis", size=12)
    body += b2b_line(70, 120, 230, 120)
    body += b2b_text(150, 108, r_label, size=12)
    body += b2b_dot(230, 120)
    body += b2b_arrow(230, 120, 230, 52)
    body += b2b_text(246, 78, v_label, anchor="start", size=12)
    return guard(b2b_svg(w, h, body, title))


def two_disks(left, right, title):
    w, h = 420, 180
    body = b2b_circle(100, 78, 36)
    body += b2b_text(100, 140, left, size=12)
    body += b2b_circle(310, 78, 36)
    body += b2b_text(310, 140, right, size=12)
    body += b2b_text(100, 34, "before", size=11)
    body += b2b_text(310, 34, "after", size=11)
    return guard(b2b_svg(w, h, body, title))


def seesaw(left, right, title):
    w, h = 400, 180
    body = b2b_line(40, 90, 360, 90)
    body += b2b_poly([(190, 90), (176, 124), (204, 124)], closed=True)
    body += b2b_text(190, 148, "pivot", size=12)
    body += b2b_rect(52, 58, 56, 32, fill=True)
    body += b2b_text(80, 48, left, size=12)
    body += b2b_rect(292, 58, 56, 32, fill=True)
    body += b2b_text(320, 48, right, size=12)
    return guard(b2b_svg(w, h, body, title))


def beam_supports(weight, weight_frac, left_mark, right_mark, right_frac, title):
    """Horizontal beam. Fractions run from the left end to the right end."""
    w, h = 440, 210
    x0, span, yb = 48, 344, 72
    def xpos(frac):
        return x0 + span * frac
    body = b2b_rect(x0, yb, span, 14, fill=True)
    for frac, mark in ((0.0, left_mark), (right_frac, right_mark)):
        x = xpos(frac)
        body += b2b_poly([(x, yb + 14), (x - 12, yb + 46), (x + 12, yb + 46)], closed=True)
        body += b2b_text(x, yb + 66, mark, size=11)
    xw = xpos(weight_frac)
    body += b2b_arrow(xw, yb + 14, xw, yb + 58)
    body += b2b_text(xw, yb - 14, weight, size=12)
    return guard(b2b_svg(w, h, body, title))


def cable_beam(mass, angle, title):
    w, h = 400, 200
    body = b2b_line(36, 40, 36, 160)
    body += b2b_dot(36, 120)
    body += b2b_text(52, 140, "hinge", anchor="start", size=11)
    body += b2b_rect(36, 112, 250, 14, fill=True)
    body += b2b_arrow(160, 126, 160, 176)
    body += b2b_text(176, 168, mass, anchor="start", size=12)
    # Rise over run is tan 30 degrees, so the cable is 30 degrees above the horizontal.
    body += b2b_line(286, 112, 390, 52)
    body += b2b_text(250, 78, angle, size=12)
    return guard(b2b_svg(w, h, body, title))


def tank(depth, title):
    w, h = 280, 230
    body = b2b_line(50, 36, 50, 190)
    body += b2b_line(50, 190, 210, 190)
    body += b2b_line(210, 190, 210, 36)
    body += b2b_line(50, 56, 210, 56, dash=True)
    body += b2b_text(230, 60, "surface", anchor="start", size=11)
    body += b2b_arrow(130, 56, 130, 150)
    body += b2b_text(148, 110, depth, anchor="start", size=12)
    body += b2b_dot(130, 150)
    return guard(b2b_svg(w, h, body, title))


def block_fluid(label, title, floating=False, above=0.35):
    w, h = 280, 210
    body = b2b_rect(40, 36, 200, 140)
    if floating:
        top, tall = 70, 84
        surface = top + above * tall
        body += b2b_rect(100, top, 80, tall, fill=True)
    else:
        surface = 64
        body += b2b_rect(100, 108, 80, 48, fill=True)
    body += b2b_line(40, surface, 240, surface, dash=True)
    # Keep the caption left of the block so it does not sit on the part above the waterline.
    body += b2b_text(46, surface - 16, "fluid", anchor="start", size=12)
    body += b2b_text(140, 196, label, size=12)
    return guard(b2b_svg(w, h, body, title))


def pipe_rise(rise, title):
    w, h = 420, 200
    body = b2b_rect(24, 128, 150, 36)
    body += b2b_text(96, 118, "lower", size=12)
    body += b2b_rect(154, 64, 24, 100)
    body += b2b_rect(178, 44, 190, 36)
    body += b2b_text(270, 34, "upper", size=12)
    body += b2b_arrow(166, 150, 166, 78)
    body += b2b_text(196, 120, rise, anchor="start", size=12)
    return guard(b2b_svg(w, h, body, title))


def pipe(wide, narrow, title):
    w, h = 420, 180
    body = b2b_rect(30, 50, 150, 80)
    body += b2b_rect(180, 70, 200, 40)
    body += b2b_text(100, 42, wide, size=12)
    body += b2b_text(280, 62, narrow, size=12)
    body += b2b_arrow(70, 90, 130, 90)
    return guard(b2b_svg(w, h, body, title))


def spring_mass(k_label, m_label, title):
    w, h = 400, 160
    body = b2b_line(28, 40, 28, 130)
    zig = [(28, 84)]
    x = 28
    for i in range(8):
        x += 18
        y = 64 if i % 2 == 0 else 104
        zig.append((x, y))
    zig.append((x + 16, 84))
    body += b2b_poly(zig)
    body += b2b_rect(x + 16, 62, 70, 44, fill=True)
    body += b2b_text(x + 51, 88, m_label, size=12)
    body += b2b_text(120, 40, k_label, size=12)
    return guard(b2b_svg(w, h, body, title))


def pendulum_fig(length, title):
    w, h = 260, 230
    body = b2b_dot(130, 36)
    body += b2b_line(130, 36, 168, 150)
    body += b2b_circle(168, 158, 16, fill=True)
    body += b2b_line(130, 36, 130, 150, dash=True)
    body += b2b_text(156, 90, length, size=12)
    body += b2b_text(130, 210, "small angle", size=12)
    return guard(b2b_svg(w, h, body, title))


def wave_snap(label, title):
    w, h = 400, 170
    pts = []
    for i in range(61):
        x = 36 + i * 5.4
        y = 78 - 32 * math.sin(i * 0.32)
        pts.append((x, y))
    body = b2b_arrow(28, 78, 380, 78)
    body += b2b_poly(pts)
    body += b2b_text(360, 104, "x", size=12)
    body += b2b_text(200, 28, label, size=12)
    return guard(b2b_svg(w, h, body, title))


def string_fig(tension, mu, title):
    w, h = 400, 150
    body = b2b_line(40, 70, 300, 70)
    body += b2b_arrow(300, 70, 360, 70)
    body += b2b_text(330, 52, tension, size=12)
    body += b2b_text(160, 100, mu, size=12)
    return guard(b2b_svg(w, h, body, title))


def two_pulses(left, right, title):
    w, h = 400, 160
    body = b2b_line(30, 110, 370, 110)
    body += b2b_poly([(70, 110), (100, 50), (130, 110)])
    body += b2b_text(100, 38, left, size=12)
    body += b2b_poly([(230, 110), (270, 64), (310, 110)])
    body += b2b_text(270, 50, right, size=12)
    return guard(b2b_svg(w, h, body, title))


def standing_fig(spacing, title):
    w, h = 400, 170
    pts = []
    for i in range(81):
        x = 40 + i * 4
        y = 80 - 36 * math.sin(i * math.pi / 40)
        pts.append((x, y))
    body = b2b_line(40, 80, 360, 80)
    body += b2b_poly(pts)
    for x, name in ((40, "node"), (200, "node"), (360, "node")):
        body += b2b_dot(x, 80)
        body += b2b_text(x, 148, name, size=11)
    body += b2b_text(120, 28, spacing, size=12)
    return guard(b2b_svg(w, h, body, title))


def string_loops(loops, length, title):
    w, h = 400, 160
    body = b2b_line(40, 90, 360, 90)
    body += b2b_dot(40, 90)
    body += b2b_dot(360, 90)
    n = int(loops)
    pts = []
    steps = 40 * n
    for i in range(steps + 1):
        x = 40 + (320 * i) / steps
        y = 90 - 32 * math.sin(n * math.pi * i / steps)
        pts.append((x, y))
    body += b2b_poly(pts)
    body += b2b_text(200, 144, length, size=12)
    return guard(b2b_svg(w, h, body, title))


def speaker(label, title):
    w, h = 340, 180
    body = b2b_rect(36, 64, 48, 52, fill=True)
    body += b2b_text(60, 48, "source", size=12)
    body += b2b_line(84, 74, 250, 46)
    body += b2b_line(84, 90, 280, 90)
    body += b2b_line(84, 106, 250, 134)
    body += b2b_text(190, 28, label, size=12)
    return guard(b2b_svg(w, h, body, title))


def radii_fig(near, far, title):
    w, h = 340, 220
    body = b2b_dot(160, 110)
    body += b2b_circle(160, 110, 36)
    body += b2b_circle(160, 110, 78)
    body += b2b_text(160, 96, near, size=11)
    body += b2b_text(160, 28, far, size=12)
    return guard(b2b_svg(w, h, body, title))


def doppler_fig(source, observer, title):
    w, h = 420, 160
    body = b2b_circle(90, 80, 22, fill=True)
    body += b2b_text(90, 124, source, size=12)
    body += b2b_circle(300, 80, 22)
    body += b2b_text(300, 124, observer, size=12)
    body += b2b_arrow(120, 80, 200, 80)
    body += b2b_text(160, 64, "sound", size=11)
    return guard(b2b_svg(w, h, body, title))


def publish_graph():
    path = os.path.join(ROOT, "skilltree", "skills.json")
    with open(path, encoding="utf-8") as f:
        graph = json.load(f)
    by_id = {s["id"]: s for s in graph["skills"]}
    for sid, (vid, title) in VIDEOS.items():
        skill = by_id[sid]
        skill.pop("status", None)
        skill["video"] = {
            "url": f"https://www.youtube.com/watch?v={vid}",
            "title": title,
        }
        if "endorsed" in skill["video"]:
            raise SystemExit("endorsed must stay unset")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(graph, f, indent=2)
        f.write("\n")


def save_skill(sid, sections):
    save_explainer(sid, TITLES[sid], sections)


def worked_tokens():
    return {
        "angular-momentum": show(0.86 * 3.7),
        "angular-momentum-conservation": show(1.75 * 2.4 / 0.64),
        "static-equilibrium": show(6.5 * 0.28 / 8.0),
        "fluid-pressure": show(RHO * G * 1.85),
        "buoyant-force": show(RHO * 0.017 * G),
        "volume-flow-rate": show(0.028 * 1.75 / 0.008),
        "bernoulli-principle": show(1.65e5 + 0.5 * RHO * (1.2 ** 2 - 3.8 ** 2)),
        "simple-harmonic-motion": show(math.sqrt(45 / 0.18)),
        "oscillator-energy": show(0.5 * 64 * (0.12 ** 2)),
        "simple-pendulum": show(2 * math.pi * math.sqrt(0.62 / G)),
        "traveling-waves": show(0.28 * 17),
        "wave-speed-string": show(math.sqrt(27.5 / 0.0125)),
        "wave-superposition": show(0.023 + 0.014),
        "standing-waves": show(0.86 / 2),
        "string-harmonics": show(23.5 / (2 * 0.74)),
        "sound-waves": show(343 / 287),
        "sound-intensity": show(0.36 / (4 * math.pi * 4.5 ** 2)),
        "doppler-effect": show(415 * (343 - 18) / 343),
    }


DEEP_TYPES_LOCAL = {"symbolic", "order", "error", "multi"}


def finish_bank(b, sid, token):
    deep = 0
    figs = 0
    for q in b.qs:
        if q["type"] in DEEP_TYPES_LOCAL:
            deep += 1
        if q.get("figure"):
            figs += 1
        if token and token in (q.get("prompt") or ""):
            raise SystemExit(f"worked token in prompt {q['id']}")
        if len(q.get("explanation") or "") < 60:
            raise SystemExit(f"short explanation {q['id']}")
    if deep < 3:
        raise SystemExit(f"{sid} deep {deep}")
    if figs < 6:
        raise SystemExit(f"{sid} figures {figs}")
    b.save()
    return figs


def explainers(tok):
    out = {}

    fig = disk_spin("I = 0.86 kg m^2", "3.7 rad/s", "the rigid body of the worked angular momentum")
    out["angular-momentum"] = [
        sec(
            "The idea",
            "Angular momentum is the rotational partner of linear momentum. For one particle it is the cross product of the position, measured from the chosen point, with the linear momentum. For a rigid body spinning about a fixed axis, the pieces add up to the moment of inertia about that axis times the angular velocity. The figure shows the moment and the angular speed of the worked example. The angular momentum is not written.",
            fig,
            "A disk labeled 0.86 kilogram meter squared, with a tangent arrow labeled 3.7 radians per second. No angular momentum is written.",
        ),
        sec(
            "Key equations",
            "A particle has magnitude \\(L = r m v \\sin\\phi\\), where \\(\\phi\\) is the angle between the position and the velocity. That product is \\(m v\\) times the perpendicular distance from the point to the line of the velocity. A rigid body about a fixed axis has \\(L = I\\omega\\), with \\(I\\) and \\(\\omega\\) about the same axis. Counterclockwise is positive when a problem says so. A constant net torque changes this angular momentum at the rate \\(\\tau_{\\mathrm{net}} = dL/dt\\), so a steady torque over a time interval adds \\(\\tau\\Delta t\\).",
        ),
        sec(
            "Worked example",
            f"The body in the figure has \\(I = 0.86\\,\\mathrm{{kg\\,m^2}}\\) and \\(\\omega = 3.7\\,\\mathrm{{rad/s}}\\) about the axis. The angular momentum is \\(0.86\\times 3.7\\), which equals \\({tok['angular-momentum']}\\,\\mathrm{{kg\\,m^2/s}}\\). Using \\(I\\alpha\\) would be a torque, not an angular momentum.",
        ),
        sec(
            "Pitfalls",
            "The moment and the angular velocity must refer to the same axis. A particle whose velocity points straight at the chosen point has zero angular momentum, even though its speed is not zero. Doubling every distance from the axis at fixed mass and fixed \\(\\omega\\) multiplies \\(I\\), and therefore \\(L\\), by four, because the distance is squared inside \\(I\\). The units \\(\\mathrm{{kg\\,m^2/s}}\\) match \\(\\mathrm{{N\\,m\\,s}}\\).",
        ),
        sec(
            "Where this leads",
            "If the net external torque about the axis is zero, this angular momentum does not change. That conservation law is the next rotational statement, and it does not require the kinetic energy to stay constant.",
        ),
    ]

    fig = two_disks("I = 1.75", "I = 0.64", "the two moments of the worked conservation example")
    out["angular-momentum-conservation"] = [
        sec(
            "The idea",
            "The total angular momentum of a system about a point changes only because of external torque about that point. Internal torques come in third-law pairs and cancel in the total. When the net external torque is zero, the total angular momentum stays constant. The figure marks the initial and final moments of the worked example. The final angular speed is not written.",
            fig,
            "Two disks labeled with moments 1.75 and 0.64. No angular speed is written.",
        ),
        sec(
            "Key equations",
            "About the chosen axis, \\(I_1\\omega_1 = I_2\\omega_2\\) when the net external torque is zero and the body is rigid in each stage. If two objects couple and then turn together, add their moments about the shared axis and divide the total angular momentum by that sum. Kinetic energy is \\(L^2/(2I)\\). Pulling mass closer decreases \\(I\\), increases \\(\\omega\\), and increases kinetic energy. The extra energy comes from the work done by the internal forces that pull the mass in.",
        ),
        sec(
            "Worked example",
            f"A body has \\(I_1 = 1.75\\,\\mathrm{{kg\\,m^2}}\\) at \\(\\omega_1 = 2.4\\,\\mathrm{{rad/s}}\\), and the external torque about the axis is zero. The later moment in the figure is \\(0.64\\,\\mathrm{{kg\\,m^2}}\\). The later angular speed is \\(1.75\\times 2.4/0.64\\), which equals \\({tok['angular-momentum-conservation']}\\,\\mathrm{{rad/s}}\\). Conserving kinetic energy instead would give a different speed.",
        ),
        sec(
            "Pitfalls",
            "Conservation is about the total, not about each body. Friction from a bearing, or a push from the ground, is external if that object is outside the system. A collision that makes two rotors stick keeps angular momentum and loses kinetic energy. Do not add the angular speeds. Add the angular momenta, then divide by the final moment.",
        ),
        sec(
            "Where this leads",
            "A rigid body that is not rotating, and is not about to start, is the zero-torque case used in statics. There the net force is zero as well, and the angular momentum stays zero.",
        ),
    ]

    fig = seesaw("6.5 kg", "8.0 kg", "the masses of the worked balance")
    out["static-equilibrium"] = [
        sec(
            "The idea",
            "A rigid body in equilibrium has no acceleration of its center of mass and no angular acceleration about any axis. Both the net force and the net torque must be zero. Either condition alone is not enough: a pair of equal opposite forces with different lines of action has zero net force and a nonzero torque. The figure shows the two masses of the worked balance on a massless bar. The unknown distance is not written.",
            fig,
            "A horizontal bar on a central pivot, with 6.5 kilograms on the left and 8.0 kilograms on the right. No distance is written on the right side.",
        ),
        sec(
            "Key equations",
            "\\(\\sum F_x = 0\\), \\(\\sum F_y = 0\\), and \\(\\sum\\tau = 0\\). The torque of a force is the force times its lever arm about the chosen pivot. A force whose line passes through that pivot contributes nothing. The weight of a uniform beam acts at the beam's center. On a horizontal massless bar, \\(m_1 g d_1 = m_2 g d_2\\), so \\(g\\) cancels and \\(d_2 = m_1 d_1/m_2\\). Use \\(g = 9.80\\,\\mathrm{m/s^2}\\) when a weight in newtons is required. Counterclockwise is positive when the problem says so.",
        ),
        sec(
            "Worked example",
            f"The left mass in the figure is \\(6.5\\,\\mathrm{{kg}}\\) and sits \\(0.28\\,\\mathrm{{m}}\\) from the pivot. The right mass is \\(8.0\\,\\mathrm{{kg}}\\). Balance of torques gives \\(6.5\\times 0.28 = 8.0\\, x\\). The distance is \\({tok['static-equilibrium']}\\,\\mathrm{{m}}\\). Putting the heavier mass farther from the pivot would make its torque too large.",
        ),
        sec(
            "Pitfalls",
            "Choosing a different pivot changes which forces have a lever arm. It does not change whether the body is balanced. A support force at the pivot drops out of the torque sum about that pivot, which is why the pivot is a useful choice. Do not place a uniform beam's weight at an end. A body with zero net force can still have a nonzero net torque, and then it starts to rotate.",
        ),
        sec(
            "Where this leads",
            "A liquid at rest is a continuous case of the same balance. The pressure difference between two depths holds the weight of the liquid between them, which is how pressure grows with depth.",
        ),
    ]

    fig = tank("1.85 m", "the depth of the worked gauge pressure")
    out["fluid-pressure"] = [
        sec(
            "The idea",
            "In a liquid at rest, pressure depends on depth and not on the shape of the container. A thin column of liquid is held up by the pressure difference between its bottom and its top. That difference equals the weight of the column divided by its area, so it is the density times \\(g\\) times the height of the column. The figure marks the depth of the worked example below an open surface. The pressure is not written.",
            fig,
            "A tank with an open surface and a depth arrow labeled 1.85 meters down to a point. No pressure is written.",
        ),
        sec(
            "Key equations",
            "Gauge pressure at depth \\(h\\) is \\(\\rho g h\\). Absolute pressure is \\(P = P_0 + \\rho g h\\), where \\(P_0\\) is the pressure at the free surface. For an open surface, \\(P_0\\) is atmospheric pressure, and the gauge pressure there is zero. Use \\(\\rho = 1000\\,\\mathrm{kg/m^3}\\) for water and \\(g = 9.80\\,\\mathrm{m/s^2}\\) when the problem states those values. The force on a small horizontal patch of area \\(A\\) at that depth is the pressure times \\(A\\). Points at the same depth have the same pressure.",
        ),
        sec(
            "Worked example",
            f"The point in the figure is \\(1.85\\,\\mathrm{{m}}\\) below the open surface of water, with \\(\\rho = 1000\\,\\mathrm{{kg/m^3}}\\) and \\(g = 9.80\\,\\mathrm{{m/s^2}}\\). The gauge pressure is \\(1000\\times 9.80\\times 1.85\\), which equals \\({tok['fluid-pressure']}\\,\\mathrm{{Pa}}\\). Adding atmospheric pressure as well would turn this into the absolute pressure.",
        ),
        sec(
            "Pitfalls",
            "Gauge pressure is not absolute pressure. A gauge reads zero when the absolute pressure equals the atmosphere, not when the absolute pressure is zero. Doubling the depth doubles the gauge pressure. It does not double the absolute pressure, because the atmosphere is still there. The height of the container above the surface does not enter. Only the depth of the point below the surface does.",
        ),
        sec(
            "Where this leads",
            "The bottom of a submerged body sits deeper than the top, so the upward pressure force is larger than the downward one. That difference is the buoyant force.",
        ),
    ]

    fig = block_fluid("V = 0.017 m^3", "the displaced volume of the worked buoyant force")
    out["buoyant-force"] = [
        sec(
            "The idea",
            "Pressure in a liquid increases with depth, so the upward force on the bottom of a body is larger than the downward force on the top. The difference equals the weight of the fluid that used to occupy the body's submerged volume. That upward force is the buoyant force. It depends on the fluid, not on what the body is made of. The figure marks the displaced volume of the worked example. The force is not written.",
            fig,
            "A tank of fluid with a block whose displaced volume is labeled 0.017 cubic meters. No force is written.",
        ),
        sec(
            "Key equations",
            "\\(F_B = \\rho_{\\mathrm{fluid}} V g\\), directed upward. \\(V\\) is the volume of fluid displaced. A fully submerged body displaces its own volume. A floating body displaces a weight of fluid equal to its own weight, so the submerged fraction of a uniform block is the object's density divided by the fluid density. The apparent weight in the fluid is the true weight minus \\(F_B\\). Use \\(\\rho = 1000\\,\\mathrm{kg/m^3}\\) for water and \\(g = 9.80\\,\\mathrm{m/s^2}\\) when the problem states them.",
        ),
        sec(
            "Worked example",
            f"The block in the figure displaces \\(0.017\\,\\mathrm{{m^3}}\\) of water. The buoyant force is \\(1000\\times 0.017\\times 9.80\\), which equals \\({tok['buoyant-force']}\\,\\mathrm{{N}}\\). Using the block's own density in that product would describe the block's weight only if the block were uniform and fully submerged, not the buoyant force.",
        ),
        sec(
            "Pitfalls",
            "The density in the formula is the fluid's density. A denser fluid, at the same displaced volume, pushes harder. A floating boat does not displace its own volume of water. It displaces its own weight of water. If the fully submerged buoyant force is still less than the weight, the body sinks. Apparent weight is not a new force. It is the scale reading after buoyancy is included.",
        ),
        sec(
            "Where this leads",
            "Once the fluid moves instead of sitting still, the volume that passes a station each second becomes the next quantity. For an incompressible fluid in a full pipe, that volume flow is the same at every station.",
        ),
    ]

    fig = pipe("A = 0.028 m^2", "A = 0.008 m^2", "the two areas of the worked pipe")
    out["volume-flow-rate"] = [
        sec(
            "The idea",
            "For a liquid that does not compress, and a pipe that stays full, the volume that enters one station each second must leave the next station each second. Otherwise fluid would pile up. The volume flow rate is the cross-sectional area times the speed perpendicular to that area. A narrower station must run faster. The figure shows the two areas of the worked pipe. The downstream speed is not written.",
            fig,
            "A wide pipe labeled 0.028 square meters joined to a narrow pipe labeled 0.008 square meters. No speed is written on the narrow pipe.",
        ),
        sec(
            "Key equations",
            "\\(Q = A v\\), in \\(\\mathrm{m^3/s}\\). Continuity for steady incompressible flow says \\(A_1 v_1 = A_2 v_2\\). The speed in the second station is \\(v_2 = A_1 v_1 / A_2\\). Area scales with the square of the diameter, so halving the diameter divides the area by four and multiplies the speed by four. The volume that passes in time \\(t\\) is \\(Q t\\). This statement is about volume, not about pressure. Pressure comes in with energy along a streamline.",
        ),
        sec(
            "Worked example",
            f"The wide station in the figure has area \\(0.028\\,\\mathrm{{m^2}}\\) and speed \\(1.75\\,\\mathrm{{m/s}}\\). The narrow area is \\(0.008\\,\\mathrm{{m^2}}\\). The narrow speed is \\(0.028\\times 1.75/0.008\\), which equals \\({tok['volume-flow-rate']}\\,\\mathrm{{m/s}}\\). Scaling the speed with the diameter, rather than with the area, would be short by a factor of the diameter ratio.",
        ),
        sec(
            "Pitfalls",
            "Continuity does not say the speed is the same everywhere. It says the product \\(A v\\) is the same. A radius ratio has to be squared before it is a area ratio. The volume flow is not the speed. Dividing a volume by a time gives \\(Q\\). Dividing \\(Q\\) by an area gives the speed. A leak, or a pipe that is not full, breaks the two-station equality.",
        ),
        sec(
            "Where this leads",
            "The same streamline also carries a constant sum of pressure, kinetic energy per volume, and gravitational energy per volume. That is Bernoulli's relation, and continuity supplies the speeds that enter it.",
        ),
    ]

    fig = pipe("v = 1.2 m/s", "v = 3.8 m/s", "the two speeds of the worked Bernoulli pipe")
    out["bernoulli-principle"] = [
        sec(
            "The idea",
            "Along a steady streamline of an incompressible fluid with no viscosity, the work done by pressure and by gravity shows up as a change in kinetic energy. Per unit volume, pressure, kinetic energy, and gravitational energy have a constant sum. At one height, a faster station has a lower pressure. The figure marks the two speeds of the worked example, at the same height. The downstream pressure is not written.",
            fig,
            "A pipe with an upstream speed of 1.2 meters per second and a downstream speed of 3.8 meters per second. No pressure is written.",
        ),
        sec(
            "Key equations",
            "\\(P + \\frac12\\rho v^2 + \\rho g y\\) is constant. Take \\(y\\) upward and \\(g = 9.80\\,\\mathrm{m/s^2}\\) when the problem uses that value. At the same height, \\(P_2 = P_1 + \\frac12\\rho(v_1^2 - v_2^2)\\). A hole a depth \\(h\\) below the surface of an open tank, with the surface almost at rest and both pressures atmospheric, gives Torricelli's speed \\(v = \\sqrt{2 g h}\\). An open surface has gauge pressure zero. The assumptions are steady flow, constant density, and negligible viscosity.",
        ),
        sec(
            "Worked example",
            f"At one height, the upstream pressure is \\(1.65\\times 10^5\\,\\mathrm{{Pa}}\\), the speeds are the ones in the figure, and \\(\\rho = 1000\\,\\mathrm{{kg/m^3}}\\). Then \\(P_2 = 1.65\\times 10^5 + \\frac12(1000)(1.2^2 - 3.8^2)\\). The speed term is negative, and \\(P_2\\) equals \\({tok['bernoulli-principle']}\\,\\mathrm{{Pa}}\\). Dropping the one half would double the pressure change.",
        ),
        sec(
            "Pitfalls",
            "The kinetic term is \\(\\frac12\\rho v^2\\), not \\(\\rho v^2\\). A higher pipe, at the same speed, has a lower pressure, because \\(\\rho g y\\) grew. Bernoulli does not apply across a pump or through a sudden large loss to viscosity. Continuity still sets the speeds. Gauge and absolute pressures must not be mixed in one sum unless the atmospheric pieces cancel, which they do when both ends are written the same way.",
        ),
        sec(
            "Where this leads",
            "The next motion is not a fluid. A mass on a spring has a restoring force proportional to displacement, and that force produces sinusoidal motion.",
        ),
    ]

    fig = spring_mass("k = 45 N/m", "0.18 kg", "the spring and mass of the worked angular frequency")
    out["simple-harmonic-motion"] = [
        sec(
            "The idea",
            "A spring pulls back in proportion to the stretch. Newton's second law then says the acceleration is proportional to the displacement and opposite to it. The motion that satisfies that rule is a sinusoid. The frequency is set by the stiffness and the mass, not by how far the mass is pulled, as long as the spring stays linear. The figure shows the stiffness and the mass of the worked example. The angular frequency is not written.",
            fig,
            "A spring labeled 45 newtons per meter attached to a block labeled 0.18 kilograms. No frequency is written.",
        ),
        sec(
            "Key equations",
            "\\(F = -kx\\) gives \\(a = -(k/m) x\\). The angular frequency is \\(\\omega = \\sqrt{k/m}\\), in radians per second. The period is \\(T = 2\\pi/\\omega = 2\\pi\\sqrt{m/k}\\), and the frequency in hertz is \\(1/T\\). Released from rest at \\(x = A\\), the position is \\(x = A\\cos(\\omega t)\\). The speed is largest at \\(x = 0\\), with \\(v_{\\max} = \\omega A\\), and the acceleration is largest at the turning points, with magnitude \\(\\omega^2 A\\).",
        ),
        sec(
            "Worked example",
            f"The spring in the figure has \\(k = 45\\,\\mathrm{{N/m}}\\) and the mass is \\(0.18\\,\\mathrm{{kg}}\\). Then \\(\\omega = \\sqrt{{45/0.18}} = \\sqrt{{250}}\\), which equals \\({tok['simple-harmonic-motion']}\\,\\mathrm{{rad/s}}\\). Swapping \\(k\\) and \\(m\\) under the square root would produce a time, not a frequency.",
        ),
        sec(
            "Pitfalls",
            "\\(\\omega\\) is not the frequency in hertz. Divide by \\(2\\pi\\) to get hertz. The period uses \\(\\sqrt{m/k}\\), not \\(\\sqrt{k/m}\\). A larger amplitude stores more energy and reaches a higher top speed, but it does not change the period of an ideal spring. At the amplitude the velocity is zero. At the equilibrium position the acceleration is zero.",
        ),
        sec(
            "Where this leads",
            "The same motion stores energy in the spring and in the motion of the mass. Their sum stays constant, and it equals the spring energy at the greatest displacement. Changing the amplitude changes that energy and the top speed, and it leaves the period alone.",
        ),
    ]

    fig = spring_mass("k = 64 N/m", "A = 0.12 m", "the stiffness and amplitude of the worked oscillator energy")
    out["oscillator-energy"] = [
        sec(
            "The idea",
            "The spring force is conservative, so the mechanical energy of a mass on a frictionless spring stays constant. At the greatest displacement the mass is instantaneously at rest, and the whole energy sits in the spring. At the equilibrium position the spring energy is zero and the whole energy is kinetic. Anywhere between, the two shares add to the same total. The figure marks the stiffness and the amplitude of the worked example. The energy is not written.",
            fig,
            "A spring labeled 64 newtons per meter and an amplitude labeled 0.12 meters. No energy is written.",
        ),
        sec(
            "Key equations",
            "Spring energy is \\(U = \\frac12 k x^2\\), zero at the unstretched position. Kinetic energy is \\(\\frac12 m v^2\\). The total is \\(E = \\frac12 k A^2\\). At a displacement \\(x\\), the kinetic energy is \\(E - \\frac12 k x^2\\), and the speed is \\(v = \\omega\\sqrt{A^2 - x^2}\\) with \\(\\omega = \\sqrt{k/m}\\). Doubling the amplitude multiplies the energy by four. The turning points are the two places where the kinetic energy is zero, at \\(x = \\pm A\\).",
        ),
        sec(
            "Worked example",
            f"The oscillator in the figure has \\(k = 64\\,\\mathrm{{N/m}}\\) and amplitude \\(0.12\\,\\mathrm{{m}}\\). The total energy is \\(\\frac12(64)(0.12)^2\\). The square is \\(0.0144\\), and half of \\(64\\times 0.0144\\) equals \\({tok['oscillator-energy']}\\,\\mathrm{{J}}\\). Using \\(\\frac12 k A\\) without the square would leave the wrong units.",
        ),
        sec(
            "Pitfalls",
            "The square is on the displacement, not a single factor of \\(x\\). Energy is not \\(\\frac12 k A\\). At \\(x = A/2\\) the spring holds one quarter of the total, not one half, because of the square. The speed formula uses the angular frequency in radians per second. Mass does not appear in \\(E = \\frac12 k A^2\\), but it does appear once the speed is required.",
        ),
        sec(
            "Where this leads",
            "A simple pendulum trades the same two kinds of energy, kinetic and gravitational. For a small angle its motion is the harmonic motion just used, with a period set by the length.",
        ),
    ]

    fig = pendulum_fig("L = 0.62 m", "the length of the worked pendulum")
    out["simple-pendulum"] = [
        sec(
            "The idea",
            "A pendulum bob moves on a circular arc. Gravity pulls straight down, and the component along the arc is a restoring force. For a small angle, measured in radians, the sine of the angle is nearly the angle itself, and the motion matches a harmonic oscillator. The period depends on the length and on \\(g\\), not on the mass and not on the amplitude, while the angle stays small. The figure marks the length of the worked example. The period is not written.",
            fig,
            "A pendulum of length 0.62 meters, drawn at a small angle from the vertical. No period is written.",
        ),
        sec(
            "Key equations",
            "The tangential force is \\(-mg\\sin\\theta\\). With \\(s = L\\theta\\) and \\(\\sin\\theta \\approx \\theta\\) in radians, the acceleration along the arc is \\(-g\\theta\\), so \\(\\omega = \\sqrt{g/L}\\). The period is \\(T = 2\\pi\\sqrt{L/g}\\). Use \\(g = 9.80\\,\\mathrm{m/s^2}\\) unless the problem gives another value. Solving for the length, \\(L = g (T/(2\\pi))^2\\). A larger \\(g\\) shortens the period. A large angle makes the true period longer than this small-angle formula.",
        ),
        sec(
            "Worked example",
            f"The pendulum in the figure has length \\(0.62\\,\\mathrm{{m}}\\) and swings through a small angle near the Earth, with \\(g = 9.80\\,\\mathrm{{m/s^2}}\\). The period is \\(2\\pi\\sqrt{{0.62/9.80}}\\), which equals \\({tok['simple-pendulum']}\\,\\mathrm{{s}}\\). Using \\(\\sqrt{{g/L}}\\) as the period would report the angular frequency instead.",
        ),
        sec(
            "Pitfalls",
            "The angle in \\(\\sin\\theta \\approx \\theta\\) must be in radians. Degrees will not do. Mass cancels and does not belong in the period. Doubling the length multiplies the period by \\(\\sqrt{2}\\), not by 2. The formula is not \\(2\\pi\\sqrt{g/L}\\). That expression is \\(\\omega\\), and it has the reciprocal of the right length dependence.",
        ),
        sec(
            "Where this leads",
            "A disturbance that keeps its shape and travels at a constant speed is a traveling wave. The pendulum's timing is one way to think about the frequency that such a wave carries.",
        ),
    ]

    fig = wave_snap("0.28 m at 17 Hz", "the wavelength and frequency of the worked wave")
    out["traveling-waves"] = [
        sec(
            "The idea",
            "A traveling wave is a fixed shape moving at constant speed. A snapshot shows the wavelength, the distance from one crest to the next. A point of the medium oscillates as the shape passes, and the number of oscillations each second is the frequency. The speed is how fast a crest advances. The figure is labeled with the wavelength and the frequency of the worked example. The speed is not written.",
            fig,
            "One cycle of a wave on a horizontal axis, labeled 0.28 meters at 17 hertz. No speed is written.",
        ),
        sec(
            "Key equations",
            "\\(v = f\\lambda\\). The wave number is \\(k = 2\\pi/\\lambda\\) and the angular frequency is \\(\\omega = 2\\pi f\\), so \\(v = \\omega/k\\). A wave \\(f(x - vt)\\), or \\(\\cos(kx - \\omega t)\\), travels toward \\(+x\\). A wave \\(f(x + vt)\\) travels toward \\(-x\\). Each point of the medium oscillates. The medium itself does not travel with the crest. The time for a crest to move a distance \\(d\\) is \\(d/v\\).",
        ),
        sec(
            "Worked example",
            f"The wave in the figure has wavelength \\(0.28\\,\\mathrm{{m}}\\) and frequency \\(17\\,\\mathrm{{Hz}}\\). The speed is \\(0.28\\times 17\\), which equals \\({tok['traveling-waves']}\\,\\mathrm{{m/s}}\\). Dividing the frequency by the wavelength would not have the units of a speed.",
        ),
        sec(
            "Pitfalls",
            "Frequency times wavelength is the speed. Frequency divided by wavelength is not. Doubling the frequency at a fixed wavelength doubles the speed. On a given medium the speed is often fixed by the medium, and then a higher frequency means a shorter wavelength. The argument \\(kx - \\omega t\\) moves toward \\(+x\\). The opposite sign moves the other way. Do not read \\(k\\) as the wavelength. \\(k\\) is \\(2\\pi\\) over the wavelength.",
        ),
        sec(
            "Where this leads",
            "On a string, the speed is not a free choice. It is fixed by the tension and by the mass per length, which is the next relation. A crest's travel and one point's oscillation are two different motions.",
        ),
    ]

    fig = string_fig("27.5 N", "0.0125 kg/m", "the tension and mass per length of the worked string")
    out["wave-speed-string"] = [
        sec(
            "The idea",
            "A pulse on a string is pulled forward by the tension and held back by the inertia of the string. A tighter string carries the pulse faster. A heavier string, more mass on each meter, carries it more slowly. The speed depends on those two properties of the string, not on the height of the pulse. The figure marks the tension and the mass per length of the worked example. The speed is not written.",
            fig,
            "A horizontal string with an arrow labeled 27.5 newtons and a caption of 0.0125 kilograms per meter. No speed is written.",
        ),
        sec(
            "Key equations",
            "\\(v = \\sqrt{T/\\mu}\\), where \\(T\\) is the tension and \\(\\mu\\) is the mass per length. If the string has mass \\(m\\) and length \\(L\\), then \\(\\mu = m/L\\). The tension required for a chosen speed is \\(T = \\mu v^2\\). Doubling the tension multiplies the speed by \\(\\sqrt{2}\\). Doubling \\(\\mu\\) divides the speed by \\(\\sqrt{2}\\). The time for a pulse to cross a length \\(L\\) is \\(L/v\\). This \\(T\\) is a force, not the period of the wave.",
        ),
        sec(
            "Worked example",
            f"The string in the figure is under \\(27.5\\,\\mathrm{{N}}\\) and has \\(\\mu = 0.0125\\,\\mathrm{{kg/m}}\\). The speed is \\(\\sqrt{{27.5/0.0125}} = \\sqrt{{2200}}\\), which equals \\({tok['wave-speed-string']}\\,\\mathrm{{m/s}}\\). Using the ratio without the square root would leave a squared speed.",
        ),
        sec(
            "Pitfalls",
            "The square root is required. Tension over mass per length is not itself a speed. Mass per length is not the mass, unless the string is one meter long. A thicker amplitude does not change this speed. Neither does the frequency, in this model. Confusing the tension symbol with the period puts a time in the numerator and ruins the units.",
        ),
        sec(
            "Where this leads",
            "Once the speed is known, a string fixed at both ends can hold only those wavelengths that fit a whole number of half-wavelengths. Each fit has its own frequency.",
        ),
    ]

    fig = two_pulses("0.023 m", "0.014 m", "the two amplitudes of the worked superposition")
    out["wave-superposition"] = [
        sec(
            "The idea",
            "When two waves occupy the same medium, the displacement at a point is the sum of the displacements each wave would have caused alone. Crest on crest makes a larger crest. Crest on trough makes a smaller result, and equal crest and trough cancel. The waves then continue, each unchanged by the meeting. The figure shows the two amplitudes of the worked example, drawn in phase. The sum is not written.",
            fig,
            "Two pulses on one line, labeled 0.023 meters and 0.014 meters. No combined height is written.",
        ),
        sec(
            "Key equations",
            "\\(y = y_1 + y_2\\). If two waves of the same frequency meet in phase, the resulting amplitude is \\(A_1 + A_2\\). If they meet opposite in phase, it is \\(|A_1 - A_2|\\). When the sources themselves are in phase, a path difference of a whole number of wavelengths keeps the waves in phase, and a half-integer number of wavelengths puts them opposite. At a phase difference \\(\\phi\\), the resulting amplitude is \\(\\sqrt{A_1^2 + A_2^2 + 2 A_1 A_2 \\cos\\phi}\\).",
        ),
        sec(
            "Worked example",
            f"The pulses in the figure have amplitudes \\(0.023\\,\\mathrm{{m}}\\) and \\(0.014\\,\\mathrm{{m}}\\) and meet in phase. The resulting amplitude is the sum, \\({tok['wave-superposition']}\\,\\mathrm{{m}}\\). If the same pulses met opposite in phase, the result would be the difference, \\(0.009\\,\\mathrm{{m}}\\), not the sum.",
        ),
        sec(
            "Pitfalls",
            "Do not add the amplitudes when the waves are opposite in phase. Add the displacements, which then have opposite signs. Complete cancellation needs equal amplitudes and opposite phase. A path difference of one wavelength is constructive, not destructive. Superposition does not change the speed of either wave. After they pass, each keeps the shape it had.",
        ),
        sec(
            "Where this leads",
            "Two equal traveling waves in opposite directions are a special sum. Their interference stands still: nodes stay at zero, and antinodes oscillate in place. The meeting is temporary, and each wave leaves with the amplitude it brought.",
        ),
    ]

    fig = standing_fig("spacing from 0.86 m", "a standing pattern whose wavelength is 0.86 meters")
    out["standing-waves"] = [
        sec(
            "The idea",
            "Two traveling waves of equal amplitude and equal wavelength, moving in opposite directions, add to a pattern that does not travel. Some points, the nodes, stay at zero displacement for all time. Halfway between them, the antinodes oscillate with the largest amplitude. Neighboring antinodes move in opposite directions at the same moment. The figure is a standing pattern whose traveling wavelength is 0.86 m. The node spacing is not written as a number.",
            fig,
            "A standing wave with nodes marked along the axis and a caption that the traveling wavelength is 0.86 meters. The node spacing is not written as a number.",
        ),
        sec(
            "Key equations",
            "The sum of \\(A\\cos(kx-\\omega t)\\) and \\(A\\cos(kx+\\omega t)\\) is \\(2A\\cos(kx)\\cos(\\omega t)\\). The amplitude along the medium is \\(2A|\\cos(kx)|\\). Nodes are spaced by \\(\\lambda/2\\). The nearest antinode is \\(\\lambda/4\\) from a node, and the antinode amplitude is \\(2A\\), twice one traveling amplitude. The pattern oscillates in time at the frequency of the traveling waves. It does not carry a crest from one end to the other.",
        ),
        sec(
            "Worked example",
            f"Each traveling wave that builds the figure has wavelength \\(0.86\\,\\mathrm{{m}}\\). Neighboring nodes are half of that, which equals \\({tok['standing-waves']}\\,\\mathrm{{m}}\\). Using the full wavelength as the node spacing would place the next node on an antinode.",
        ),
        sec(
            "Pitfalls",
            "Node spacing is \\(\\lambda/2\\), not \\(\\lambda\\). A node is not a point that is at zero only at one instant. It stays at zero. The antinode amplitude is \\(2A\\), not \\(A\\), when each traveling wave has amplitude \\(A\\). Across a node, the two sides of the string move opposite each other. Between two nodes, the string moves together.",
        ),
        sec(
            "Where this leads",
            "A string fixed at both ends must put a node at each end. The patterns that do that are the harmonics, and each one has its own frequency once the wave speed is known.",
        ),
    ]

    fig = string_loops(1, "L = 0.74 m", "the fundamental fit on the worked string")
    out["string-harmonics"] = [
        sec(
            "The idea",
            "A string fixed at both ends cannot move at the ends, so a standing wave on it must have a node at each end. The longest pattern that fits is one half-wavelength in the length of the string. Shorter patterns fit two half-wavelengths, then three, and so on. Each count is a harmonic, and each has its own frequency. The figure shows the fundamental fit on a string of the worked length. The frequency is not written.",
            fig,
            "A string of length 0.74 meters with one half-wavelength between two fixed ends. No frequency is written.",
        ),
        sec(
            "Key equations",
            "The length holds \\(n\\) half-wavelengths: \\(L = n\\lambda_n/2\\), so \\(\\lambda_n = 2L/n\\), with \\(n = 1, 2, 3, \\ldots\\). The frequency is \\(f_n = v/\\lambda_n = n v/(2L)\\). The wave speed is still \\(v = \\sqrt{T/\\mu}\\). The fundamental is \\(n = 1\\), with wavelength \\(2L\\). Even values of \\(n\\) are allowed. The second harmonic has a node at the midpoint. Doubling the tension multiplies every frequency by \\(\\sqrt{2}\\) and does not change \\(n\\).",
        ),
        sec(
            "Worked example",
            f"The string in the figure has length \\(0.74\\,\\mathrm{{m}}\\) and the wave speed is \\(23.5\\,\\mathrm{{m/s}}\\). The fundamental frequency is \\(23.5/(2\\times 0.74)\\), which equals \\({tok['string-harmonics']}\\,\\mathrm{{Hz}}\\). Using \\(v/L\\) would be the second harmonic, not the fundamental.",
        ),
        sec(
            "Pitfalls",
            "The fundamental wavelength is twice the length, not the length. The factor of 2 in \\(f = v/(2L)\\) is that fact. All whole numbers \\(n\\) occur for a string fixed at both ends. Do not drop the even ones. The speed still comes from the tension and the mass per length. A frequency that is not an integer times the fundamental is not a mode of this string.",
        ),
        sec(
            "Where this leads",
            "Sound is a traveling wave in a medium, longitudinal rather than a sideways string wave. Its speed is set by the medium, and its wavelength is still the speed divided by the frequency.",
        ),
    ]

    fig = speaker("287 Hz", "the frequency of the worked sound wave")
    out["sound-waves"] = [
        sec(
            "The idea",
            "Sound in a fluid is a longitudinal wave. Each bit of the medium oscillates along the direction the wave travels, bunching into compressions and spreading into rarefactions. The pattern moves at a speed set by the medium. A higher frequency at that same speed means a shorter wavelength. The figure marks the frequency of the worked example in air. The wavelength is not written.",
            fig,
            "A source with wavefronts leaving it, labeled 287 hertz. No wavelength is written.",
        ),
        sec(
            "Key equations",
            "The traveling-wave link is still \\(v = f\\lambda\\), so \\(\\lambda = v/f\\). In a fluid the speed is \\(v = \\sqrt{B/\\rho}\\), with \\(B\\) the bulk modulus and \\(\\rho\\) the density. Problems that state a speed, such as \\(343\\,\\mathrm{m/s}\\) in air, are already using that medium. An echo travels to a wall and back, so the time for a wall at distance \\(d\\) is \\(2d/v\\). The particles of the medium do not travel to the listener. The compressions do.",
        ),
        sec(
            "Worked example",
            f"The source in the figure emits \\(287\\,\\mathrm{{Hz}}\\) into air where the speed is \\(343\\,\\mathrm{{m/s}}\\). The wavelength is \\(343/287\\), which equals \\({tok['sound-waves']}\\,\\mathrm{{m}}\\). The string formula \\(\\sqrt{{T/\\mu}}\\) does not set the speed of this wave. The air does.",
        ),
        sec(
            "Pitfalls",
            "Sound in air is not a transverse wave on a string, and it does not use the string speed. Changing the frequency does not change the speed in a given still medium. It changes the wavelength. An echo time uses the round trip, not the one-way distance. A louder sound at the same frequency has a larger amplitude, not a higher speed. Sound needs a medium. There is no sound in a vacuum.",
        ),
        sec(
            "Where this leads",
            "How strong the wave is at a listener is a power per area. From a small source that radiates equally in every direction, that intensity falls as the inverse square of the distance.",
        ),
    ]

    fig = radii_fig("r = 4.5 m", "same source", "the distance of the worked intensity")
    out["sound-intensity"] = [
        sec(
            "The idea",
            "Intensity is the power carried by the wave through a unit of area. A small source that sends sound equally in every direction spreads that power over a sphere. The sphere's area grows as the square of the radius, so the intensity falls as the inverse square of the distance. The figure marks the distance of the worked example from the source. The intensity is not written.",
            fig,
            "A point source and a circle of radius 4.5 meters. No intensity is written.",
        ),
        sec(
            "Key equations",
            "\\(I = P/(4\\pi r^2)\\) for that source, in watts per square meter. Doubling the distance divides the intensity by four. The level in decibels is \\(\\beta = 10\\log_{10}(I/I_0)\\) with \\(I_0 = 1.00\\times 10^{-12}\\,\\mathrm{W/m^2}\\). A rise of \\(10\\,\\mathrm{dB}\\) multiplies the intensity by 10. A rise of \\(20\\,\\mathrm{dB}\\) multiplies it by 100. Solving for the intensity, \\(I = I_0 \\times 10^{\\beta/10}\\). The factor in front of the logarithm is 10 for intensity, not 20.",
        ),
        sec(
            "Worked example",
            f"A source radiates \\(0.36\\,\\mathrm{{W}}\\) equally in every direction. At the \\(4.5\\,\\mathrm{{m}}\\) marked in the figure, the sphere's area is \\(4\\pi(4.5)^2\\). The intensity is \\(0.36\\) divided by that area, which equals \\({tok['sound-intensity']}\\,\\mathrm{{W/m^2}}\\). Using the area of a circle, \\(\\pi r^2\\), would be four times too large an intensity.",
        ),
        sec(
            "Pitfalls",
            "Intensity is not the same number as the decibel level. The level is a logarithm of the intensity ratio. Do not use \\(20\\log_{10}(I/I_0)\\) for the intensity level. That factor of 20 belongs to an amplitude ratio, because intensity scales as the square of the amplitude. Inverse square compares intensities. It does not say the decibel level itself falls as \\(1/r^2\\).",
        ),
        sec(
            "Where this leads",
            "If the source or the listener moves through the air, the frequency that is heard is not the frequency that was emitted. That shift is the Doppler effect.",
        ),
    ]

    fig = doppler_fig("415 Hz", "18 m/s away", "the source and the receding observer of the worked shift")
    out["doppler-effect"] = [
        sec(
            "The idea",
            "The speed of sound is set by the air. Motion of the source or of the observer changes how often the crests meet the observer, so the heard frequency changes. An observer moving toward the source meets crests faster. A source moving toward the observer shortens the wavelength in front of it. The two effects are not the same formula. The figure shows the source frequency and the observer motion of the worked example. The heard frequency is not written.",
            fig,
            "A filled source marked 415 hertz and an observer marked 18 meters per second away. No heard frequency is written.",
        ),
        sec(
            "Key equations",
            "With \\(v\\) the speed of sound in still air, \\(f' = f\\,(v \\pm v_o)/(v \\pm v_s)\\). The observer speed \\(v_o\\) is added in the numerator when the observer moves toward the source, and subtracted when the observer moves away. The source speed \\(v_s\\) is subtracted in the denominator when the source moves toward the observer, and added when the source moves away. Both at rest gives \\(f' = f\\). The wave speed in the air does not become the source speed. Source motion and observer motion at the same ground speed do not produce the same shift.",
        ),
        sec(
            "Worked example",
            f"The source in the figure is at rest and emits \\(415\\,\\mathrm{{Hz}}\\). The observer moves away at \\(18\\,\\mathrm{{m/s}}\\). The sound speed is \\(343\\,\\mathrm{{m/s}}\\). The heard frequency is \\(415\\,(343-18)/343\\), which equals \\({tok['doppler-effect']}\\,\\mathrm{{Hz}}\\). Adding the observer speed would describe motion toward the source, not away from it.",
        ),
        sec(
            "Pitfalls",
            "The source sign and the observer sign are not interchangeable. A source moving toward the observer puts a minus in the denominator. Putting a plus there lowers the frequency and describes a source moving away. If the denominator reaches zero, the source is moving at the speed of sound and this formula does not apply. Wind is a motion of the medium and is not the same as a source speed. These signs are for sound in a medium, not a vacuum wave.",
        ),
        sec(
            "Where this leads",
            "Light in a vacuum has a different shift, because there is no medium and the speed is the same in every inertial frame. A later treatment multiplies the moving-source factor by a time-dilation factor.",
        ),
    ]
    return out


def bank_ang(token):
    sid = "angular-momentum"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A rigid body rotates about a fixed axis. The figure shows the body and the sense of the rotation. Its angular momentum about that axis",
        [
            r"equals \(I\omega\), with \(I\) and \(\omega\) about the same axis.",
            r"equals \(I\alpha\), with \(\alpha\) the angular acceleration.",
            r"equals \(m v\), the linear momentum of the center of mass.",
            r"is zero whenever the net torque is zero, even if \(\omega\) is not.",
        ],
        0,
        r"For a rigid body the angular momentum about a fixed axis is the moment of inertia about that axis times the angular velocity. \(I\alpha\) is the net torque when the moment is constant. A nonzero \(\omega\) means a nonzero \(L\).",
        disk_spin("axis", "sense of rotation", "a rigid body about a fixed axis"),
        "A disk with a tangent arrow showing the sense of rotation. No angular momentum is written.",
    )
    ans = 0.5 * 1.6 * (0.25 ** 2) * 8.0
    b.num(
        1,
        r"A solid disk has mass \(1.6\,\mathrm{kg}\) and radius \(0.25\,\mathrm{m}\). It spins at \(8.0\,\mathrm{rad/s}\) about its central axis. The figure marks the radius and the angular speed. Enter the angular momentum about that axis.",
        ans,
        "kg m^2/s",
        f"A solid disk about its axis has \\(I = \\frac12 M R^2 = \\frac12(1.6)(0.25)^2 = 0.050\\,\\mathrm{{kg\\,m^2}}\\). Then \\(L = I\\omega = 0.050\\times 8.0\\), which equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2/s}}\\). Using \\(M R^2\\) without the one half is the hoop, not the disk.",
        disk_spin("R = 0.25 m", "8.0 rad/s", "the disk and its angular speed"),
        "A disk of radius 0.25 meters with a tangent arrow labeled 8.0 radians per second. No angular momentum is written.",
    )
    b.order(
        1,
        r"The angular momentum of this solid disk about its central axis is being computed. The figure shows the disk. Put the steps in order.",
        [
            "Square the radius.",
            "Multiply the squared radius by the mass.",
            "Multiply that product by one half.",
            "Multiply the moment by the angular speed.",
        ],
        r"The disk formula needs the squared radius before the mass is attached, and the one half turns that product into \(I\). Only then does multiplication by \(\omega\) produce \(L\).",
        disk_spin("solid disk", "about its axis", "a solid disk about its central axis"),
        "A disk labeled as solid, with a tangent arrow. No angular momentum is written.",
    )
    ans = 0.40 * 6.0 * 0.75
    b.num(
        2,
        r"A \(0.40\,\mathrm{kg}\) particle is \(0.75\,\mathrm{m}\) from an axis, and its velocity is perpendicular to the position from the axis. The speed is \(6.0\,\mathrm{m/s}\). The figure shows the position and the velocity. Enter the magnitude of the angular momentum about the axis.",
        ans,
        "kg m^2/s",
        f"The velocity is perpendicular to the position, so \\(\\sin\\phi = 1\\). The magnitude is \\(m v r = 0.40\\times 6.0\\times 0.75\\), which equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2/s}}\\). Leaving out the distance would leave a linear momentum.",
        particle_arm("0.75 m", "6.0 m/s", "a particle with a perpendicular velocity"),
        "An axis, a particle 0.75 meters away, and an arrow labeled 6.0 meters per second perpendicular to the position. No angular momentum is written.",
    )
    b.sym(
        2,
        r"A rigid body has moment of inertia Inertia about a fixed axis and angular speed omega about that same axis. Enter the angular momentum about the axis, using the names Inertia and omega.",
        "Inertia*omega",
        {"Inertia": (0.05, 4.0), "omega": (0.2, 20.0)},
        r"The rigid-body angular momentum about the axis is the product \(I\omega\). Dividing by the moment would produce an angular speed, not an angular momentum.",
        alternates=["omega*Inertia"],
    )
    b.mc(
        2,
        r"The figure shows a particle whose velocity points straight at the axis. The angular momentum of that particle about the axis",
        [
            "equals the mass times the speed.",
            "equals the mass times the speed times the distance.",
            "is zero, because the perpendicular distance from the axis to the velocity line is zero.",
            "points from the particle toward the axis.",
        ],
        2,
        r"Angular momentum uses the perpendicular distance from the axis to the line of the velocity. A velocity aimed at the axis has lever arm zero, so the angular momentum about that axis is zero. The speed itself need not be zero.",
        velocity_inward("a velocity aimed at the axis"),
        "A particle and a velocity arrow aimed along the line toward the axis. No angular momentum is written.",
    )
    ans = 1.10 + 0.64 * 2.5
    b.num(
        3,
        r"A rigid body has angular momentum \(1.10\,\mathrm{kg\,m^2/s}\) about a fixed axis. A constant net torque of \(0.64\,\mathrm{N\,m}\) about that axis then acts for \(2.5\,\mathrm{s}\), in the positive sense. Enter the angular momentum at the end of that interval.",
        ans,
        "kg m^2/s",
        f"A constant torque changes angular momentum by \\(\\tau\\Delta t = 0.64\\times 2.5 = 1.60\\,\\mathrm{{kg\\,m^2/s}}\\). Adding the initial value gives \\({show(ans)}\\,\\mathrm{{kg\\,m^2/s}}\\). Multiplying the torque by the moment would not be this change.",
    )
    b.find_error(
        3,
        r"Someone is describing angular momentum. Exactly one step is false.",
        [
            r"A particle's magnitude is mass times speed times the perpendicular distance from the axis to the velocity.",
            r"A rigid body about a fixed axis has angular momentum \(I\omega\).",
            "Doubling every distance from the axis, at fixed masses and fixed angular speed, doubles the angular momentum.",
            "A constant net torque changes the angular momentum at a rate equal to that torque.",
        ],
        2,
        r"Distance enters \(I\) as a square, so doubling every distance multiplies \(I\), and \(L = I\omega\), by four. The particle formula, the rigid-body formula, and \(\tau = dL/dt\) are the other steps.",
        reasons=[
            "Doubling every distance multiplies the moment, and the angular momentum, by four.",
            "A constant torque does not change angular momentum.",
            "A rigid body uses \(I\\alpha\), not \(I\\omega\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Which change doubles the angular momentum of a rigid body about a fixed axis, with the mass distribution held fixed?",
        [
            "Doubling the angular speed.",
            "Doubling the angular acceleration while the angular speed stays the same.",
            "Doubling the net torque while the angular speed stays the same.",
            "Replacing \(I\omega\) with \(I\omega^2\).",
        ],
        0,
        r"At fixed \(I\), \(L = I\omega\) is proportional to the angular speed. Angular acceleration and torque set how fast \(L\) changes. They do not set the value of \(L\) once \(\omega\) is known.",
    )
    ans = 0.38 * (-6.5)
    b.num(
        4,
        r"Take counterclockwise as positive. A body with \(I = 0.38\,\mathrm{kg\,m^2}\) spins clockwise at \(6.5\,\mathrm{rad/s}\) about the axis in the figure. Enter the signed angular momentum about that axis.",
        ans,
        "kg m^2/s",
        f"Clockwise is the negative sense. \\(L = -0.38\\times 6.5\\), which equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2/s}}\\). Reporting the positive product would drop the stated sign.",
        disk_spin("I = 0.38", "6.5 rad/s", "clockwise rotation about the axis", clockwise=True),
        "A disk labeled 0.38 kilogram meter squared. The tangent arrow on the right side points downward, the clockwise sense, and is labeled 6.5 radians per second. No signed angular momentum is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about angular momentum.",
        [
            r"A rigid body about a fixed axis has \(L = I\omega\).",
            "A velocity aimed straight at the chosen point gives that particle zero angular momentum about the point.",
            r"The net torque equals \(I\omega\) for a rigid body.",
            "Doubling every distance from the axis, at fixed mass and fixed angular speed, doubles \(L\).",
        ],
        [0, 1],
        r"The rigid-body formula is \(I\omega\), and a velocity through the chosen point has lever arm zero. The net torque equals \(dL/dt\), which is \(I\alpha\) when \(I\) is constant, not \(I\omega\). Doubling every distance multiplies \(L\) by four.",
        preview=p,
    )
    b.mc(
        4,
        r"Two particles have the same mass and the same speed. Particle A is twice as far from the axis as particle B, and both velocities are perpendicular to the position from the axis. The angular momentum of A about the axis is",
        [
            "half the angular momentum of B.",
            "equal to the angular momentum of B.",
            "twice the angular momentum of B.",
            "four times the angular momentum of B.",
        ],
        2,
        r"For a particle with a perpendicular velocity, \(L = m v r\). Twice the distance, at the same mass and speed, doubles \(L\). The factor of four appears when the same masses are parts of a rigid body and the angular speed, not the linear speed, is held fixed.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_cons(token):
    sid = "angular-momentum-conservation"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows a system before and after an internal rearrangement. The total angular momentum about an axis stays constant when",
        [
            "the net external torque about that axis is zero.",
            "the kinetic energy stays constant.",
            "every internal torque is zero.",
            "the moment of inertia stays constant.",
        ],
        0,
        r"External torque is what changes the total angular momentum. Internal torques cancel in pairs and need not each be zero. Kinetic energy can change while the angular momentum stays constant. The moment often changes, which is why the angular speed changes.",
        two_disks("before", "after", "a system before and after an internal change"),
        "Two disks labeled before and after. No angular momentum is written.",
    )
    ans = 3.2 * 1.5 / 0.80
    b.num(
        1,
        r"A body spins at \(1.5\,\mathrm{rad/s}\) with moment \(3.2\,\mathrm{kg\,m^2}\). The net external torque about the axis is zero. The moment later becomes \(0.80\,\mathrm{kg\,m^2}\), as the figure's second disk suggests. Enter the later angular speed.",
        ans,
        "rad/s",
        f"The angular momentum \(3.2\\times 1.5\) is unchanged. Dividing by the later moment \(0.80\) gives \\({show(ans)}\\,\\mathrm{{rad/s}}\\). Dividing by the initial moment would return the initial speed.",
        two_disks("3.2 kg m^2", "0.80 kg m^2", "the initial and later moments"),
        "A disk labeled 3.2 kilogram meter squared and a disk labeled 0.80 kilogram meter squared. No angular speed is written.",
    )
    b.order(
        1,
        r"The final angular speed is being found for a body whose external torque about the axis is zero. Put the steps in order.",
        [
            "Confirm that the net external torque about the axis is zero.",
            "Multiply the initial moment of inertia by the initial angular speed.",
            "Divide that angular momentum by the final moment of inertia.",
            "Read the quotient as the final angular speed.",
        ],
        r"The zero-torque check is what allows the initial product to be reused. That product has to exist before it is divided by the final moment, and the quotient is the final angular speed.",
    )
    ans = 5.4 * 0.80 / 1.8
    b.num(
        2,
        r"A skater has moment \(5.4\,\mathrm{kg\,m^2}\) with arms out and spins at \(0.80\,\mathrm{rad/s}\). Friction is negligible. Pulling the arms in lowers the moment to \(1.8\,\mathrm{kg\,m^2}\). The figure shows the two poses. Enter the angular speed with the arms in.",
        ans,
        "rad/s",
        f"Angular momentum is conserved, so \\(\\omega = 5.4\\times 0.80/1.8\\), which equals \\({show(ans)}\\,\\mathrm{{rad/s}}\\). The kinetic energy rises because the moment fell at fixed \(L\).",
        two_disks("arms out 5.4", "arms in 1.8", "the skater's two moments"),
        "Two poses labeled 5.4 and 1.8 kilogram meter squared. No angular speed is written.",
    )
    b.sym(
        2,
        r"The net external torque about an axis is zero. The moment about that axis changes from I1 to I2, and the initial angular speed is omega1. Enter the final angular speed using the names I1, omega1, and I2.",
        "I1*omega1/I2",
        {"I1": (0.2, 6.0), "omega1": (0.2, 12.0), "I2": (0.2, 6.0)},
        r"The product \(I_1\omega_1\) is the conserved angular momentum. Dividing by the final moment gives the final angular speed. Multiplying by the final moment would not have the units of an angular speed.",
        alternates=["(I1*omega1)/I2"],
    )
    b.mc(
        2,
        r"A spinning person pulls their arms in, and the external torque is zero. The figure shows the arms closer to the axis. The kinetic energy",
        [
            "stays constant, because angular momentum stays constant.",
            "decreases, because the moment decreases.",
            "increases, because the same angular momentum is carried by a smaller moment.",
            "becomes zero, because the arms stop moving relative to the body.",
        ],
        2,
        r"Kinetic energy is \(L^2/(2I)\). At fixed \(L\), a smaller moment means a larger kinetic energy. The person does positive work pulling the arms in. Angular momentum staying constant does not keep the kinetic energy constant.",
        two_disks("arms out", "arms in", "arms pulled closer to the axis"),
        "Two poses, arms out and arms in. No energy is written.",
    )
    ans = (0.25 * 10.0) / (0.25 + 0.75)
    b.num(
        3,
        r"A disk with moment \(0.25\,\mathrm{kg\,m^2}\) spins at \(10\,\mathrm{rad/s}\). A second disk with moment \(0.75\,\mathrm{kg\,m^2}\) is at rest on the same axis. The two then lock and turn together. External torque during the lock is negligible. Enter the common angular speed.",
        ans,
        "rad/s",
        f"The total angular momentum is \(0.25\\times 10\). The final moment is \(0.25+0.75 = 1.00\\,\\mathrm{{kg\\,m^2}}\). The common angular speed is \\({show(ans)}\\,\\mathrm{{rad/s}}\\). Averaging the two initial angular speeds would ignore the unequal moments.",
        two_disks("0.25 at 10 rad/s", "0.75 at rest", "two disks that lock on one axis"),
        "A spinning disk labeled 0.25 and a disk at rest labeled 0.75. No common speed is written.",
    )
    b.find_error(
        3,
        r"Someone is describing a zero-torque change. Exactly one step is false.",
        [
            "With zero net external torque, the total angular momentum is the same before and after.",
            "When two bodies lock and turn together, the final moment is the sum of the moments about the shared axis.",
            "The final angular speed is the total angular momentum divided by the final moment.",
            "Kinetic energy stays the same whenever the angular momentum stays the same.",
        ],
        3,
        r"Kinetic energy is \(L^2/(2I)\). The same \(L\) at a different \(I\) is a different kinetic energy. The conservation statement, the added moments, and the division that recovers \(\omega\) are the other steps.",
        reasons=[
            "The same angular momentum at a smaller moment is a larger kinetic energy.",
            "Locking two bodies does not add their moments.",
            "External torque is what kinetic energy responds to, so angular momentum is not conserved.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Why do the internal torques drop out of the total angular momentum?",
        [
            "Internal forces are always zero.",
            "They come in equal-and-opposite pairs and cancel in the total.",
            "Internal torques change the moment of inertia instead.",
            "Only external forces can be drawn on a free-body diagram.",
        ],
        1,
        r"The third law pairs the internal torques. Each pair sums to zero in the total about the chosen point, for forces along the line joining the bodies. The individuals still feel those torques. The total does not.",
    )
    ans = (2.4 + 4.6) * 1.2 / (2.4 + 1.1)
    b.num(
        4,
        r"A platform has moment \(2.4\,\mathrm{kg\,m^2}\). A person on it, holding weights out, adds \(4.6\,\mathrm{kg\,m^2}\). The platform and person spin together at \(1.2\,\mathrm{rad/s}\), and the axle friction is negligible. The person then pulls the weights in, leaving a personal moment of \(1.1\,\mathrm{kg\,m^2}\). The platform's moment does not change. Enter the new common angular speed.",
        ans,
        "rad/s",
        f"The initial moment is \(2.4+4.6 = 7.0\\,\\mathrm{{kg\\,m^2}}\), so the angular momentum is \(7.0\\times 1.2\). The final moment is \(2.4+1.1 = 3.5\\,\\mathrm{{kg\\,m^2}}\). Dividing gives \\({show(ans)}\\,\\mathrm{{rad/s}}\\). Leaving the platform out of the final moment would overstate the speed.",
        two_disks("moments 7.0", "moments 3.5", "the platform before and after the weights move in"),
        "Two disks labeled with total moments 7.0 and 3.5. No angular speed is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about a system with zero net external torque about an axis.",
        [
            "The total angular momentum about that axis stays constant.",
            "The kinetic energy must stay constant.",
            "Pulling mass closer to the axis increases the angular speed.",
            "Each body's angular momentum separately stays constant.",
        ],
        [0, 2],
        r"The total is what stays constant. Mass moving inward lowers \(I\) and raises \(\omega\) so that the product is unchanged. Kinetic energy rises in that case. One body can lose angular momentum to the other.",
        preview=p,
    )
    b.mc(
        4,
        r"A person stands on a platform that can turn. The axle is rusty and exerts a frictional torque. While the person pulls their arms in, the angular momentum of the person plus the platform",
        [
            "stays exactly constant, because the arms are internal.",
            "changes, because the axle torque is external.",
            "stays constant only if the kinetic energy stays constant.",
            "must fall to zero.",
        ],
        1,
        r"The rusty axle is outside the person-plus-platform system, so its torque is external and the total angular momentum of that system changes. Internal forces of the arms still cancel in the total. They do not cancel the axle.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_static(token):
    sid = "static-equilibrium"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A rigid body is in static equilibrium. The figure shows a bar at rest on a pivot. Which pair of conditions is required?",
        [
            "The net force is zero, and the net torque about every axis is zero.",
            "The net force is zero. The net torque may be nonzero.",
            "The net torque is zero. The net force may be nonzero.",
            "The weight is zero, and the normal force is zero.",
        ],
        0,
        r"Equilibrium means the center of mass does not accelerate and the body does not start rotating. Both the net force and the net torque have to vanish. A couple has zero net force and a nonzero torque, so the force condition alone is not enough.",
        seesaw("at rest", "at rest", "a bar at rest on a pivot"),
        "A horizontal bar on a pivot, at rest. No forces are written.",
    )
    ans = 30 * 1.60 / 48
    b.num(
        1,
        r"A massless horizontal bar is supported at a pivot. A \(30\,\mathrm{kg}\) mass sits \(1.60\,\mathrm{m}\) to the left of the pivot. A \(48\,\mathrm{kg}\) mass sits to the right. The figure shows the two masses. Enter the distance from the pivot to the \(48\,\mathrm{kg}\) mass that balances the bar.",
        ans,
        "m",
        f"The weights are \(m g\), and \(g\) cancels. Then \(30\\times 1.60 = 48\\, x\), so \(x\\) equals \\({show(ans)}\\,\\mathrm{{m}}\\). Using the heavier mass in the numerator would put the heavier mass farther out.",
        seesaw("30 kg", "48 kg", "the two masses on the bar"),
        "A pivot with 30 kilograms on the left and 48 kilograms on the right. The right-hand distance is not written.",
    )
    b.order(
        1,
        r"An unknown distance on a balanced horizontal bar is being found. Put the steps in order.",
        [
            "Choose a pivot and a positive sense of rotation.",
            "Write each force times its lever arm about that pivot, with a sign.",
            "Set the sum of those torques equal to zero.",
            "Solve that equation for the unknown distance.",
        ],
        r"The sign convention has to be chosen before the signed lever arms are written. The sum is what gets set to zero, and only that equation contains the unknown distance.",
    )
    ans = 180 * 2.0 / 3.0
    b.num(
        2,
        r"A uniform beam is \(4.0\,\mathrm{m}\) long and weighs \(180\,\mathrm{N}\). One support is at the left end. The other is \(3.0\,\mathrm{m}\) from the left end. The figure shows the beam, the weight, and the two support marks. Enter the upward force from the right-hand support.",
        ans,
        "N",
        f"The weight of a uniform beam acts at its center, \(2.0\\,\\mathrm{{m}}\\) from the left end. Torques about the left end: the left support contributes nothing, and \(N_R\\times 3.0 = 180\\times 2.0\). Then \(N_R\\) equals \\({show(ans)}\\,\\mathrm{{N}}\\).",
        beam_supports("180 N", 0.5, "left end", "3.0 m", 0.75, "a 4 meter beam, weight at midspan, right support at 3 meters"),
        "A beam with a downward arrow labeled 180 newtons, a support at the left end, and a support at 3.0 meters. The support forces are not written.",
    )
    b.sym(
        2,
        r"A massless horizontal bar balances on a pivot. Mass m1 is a distance d to the left of the pivot. Mass m2 is a distance x to the right. Enter x using the names m1, d, and m2.",
        "m1*d/m2",
        {"m1": (1.0, 20.0), "d": (0.2, 3.0), "m2": (1.0, 20.0)},
        r"The weights are \(m g\), so \(g\) cancels. Torque balance is \(m_1 d = m_2 x\), and \(x = m_1 d/m_2\). The heavier mass sits closer to the pivot.",
        alternates=["(m1*d)/m2", "m1*d*m2**(-1)"],
    )
    b.mc(
        2,
        r"A force acts on a body, and its line of action passes through the pivot chosen for the torque sum. The figure marks that force aimed at the pivot. The torque of this force about the pivot",
        [
            "equals the force times the distance from the center of mass.",
            "is zero.",
            "equals the weight of the body.",
            "is largest when the force is largest, with no other factor.",
        ],
        1,
        r"The lever arm is the perpendicular distance from the pivot to the line of action. A line through the pivot has lever arm zero, so the torque about that pivot is zero. The force can still matter in the force sum.",
        force_at_pivot("a force aimed at the pivot"),
        "A bar, a pivot at the left end, and a force arrow along the bar toward the pivot. No torque is written.",
    )
    ans = (6.0 * G * 1.0) / (2.0 * math.sin(math.radians(30)))
    b.num(
        3,
        r"A uniform horizontal beam of length \(2.0\,\mathrm{m}\) and mass \(6.0\,\mathrm{kg}\) is hinged to a wall at its left end. A cable attached at the right end runs \(30^\circ\) above the horizontal. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure shows the hinge, the beam, and the cable. Enter the tension in the cable.",
        ans,
        "N",
        f"The weight \(6.0\\times 9.80 = 58.8\\,\\mathrm{{N}}\\) acts at the center, \(1.0\\,\\mathrm{{m}}\\) from the hinge. Its torque is \(58.8\\,\\mathrm{{N\\,m}}\). The cable's vertical lever contribution is \\(\\sin 30^\\circ = 0.5\\) times \(2.0\\,\\mathrm{{m}}\), so the torque is \(T\\times 1.0\\). Thus \(T\\) equals \\({show(ans)}\\,\\mathrm{{N}}\\).",
        cable_beam("6.0 kg", "30 degrees", "a hinged beam held by a cable"),
        "A wall hinge, a horizontal beam with a 6.0 kilogram weight at its center, and a cable at 30 degrees. No tension is written.",
    )
    b.find_error(
        3,
        r"Someone is balancing a uniform horizontal beam. Exactly one step is false.",
        [
            "Both the net force and the net torque must be zero.",
            "A force whose line of action passes through the chosen pivot has zero torque about that pivot.",
            "The weight of a uniform beam acts at the beam's center.",
            "The weight of a uniform horizontal beam acts at the end farther from the pivot.",
        ],
        3,
        r"A uniform beam's weight acts at its center, not at an end. The two equilibrium conditions, the zero lever arm of a force through the pivot, and the center of mass of a uniform beam are the other steps.",
        reasons=[
            "A uniform beam's weight acts at its center.",
            "A force through the pivot still has a nonzero torque.",
            "Only the net force has to vanish.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A horizontal beam is balanced on two supports. You recompute the torques about the other support. The beam",
        [
            "can fail the new torque sum even though it passed the first one.",
            "still balances. A different pivot changes which forces have a lever arm, not the physical balance.",
            "must have equal support forces, whatever the pivot.",
            "has no weight once a support is used as the pivot.",
        ],
        1,
        r"If both the net force and the net torque about one point vanish, the torque about every other point vanishes too. Changing the pivot is a calculation choice. It does not move the supports or the weight.",
    )
    ans = 250.0 - (250.0 * 2.0 / 5.0)
    b.num(
        4,
        r"A nonuniform beam is \(5.0\,\mathrm{m}\) long and weighs \(250\,\mathrm{N}\). Its center of mass is \(2.0\,\mathrm{m}\) from the left end. Supports hold the two ends. The figure shows the weight's line of action and the two ends. Enter the upward force from the left-hand support.",
        ans,
        "N",
        f"Torques about the left end: \(N_R\\times 5.0 = 250\\times 2.0\), so \(N_R = 100\\,\\mathrm{{N}}\). Vertical balance then gives \(N_L = 250 - 100\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). The center of mass is closer to the left end, so the left support carries more.",
        beam_supports("250 N", 0.4, "left end", "5.0 m", 1.0, "a 5 meter beam with the weight 2 meters from the left end"),
        "A beam with the weight marked 2.0 meters from the left end, and supports at both ends. The support forces are not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about a rigid body in equilibrium.",
        [
            "The net force is zero.",
            "The net torque about any chosen point is zero.",
            "Every individual force is zero.",
            "The body must have zero mass.",
        ],
        [0, 1],
        r"Both the force sum and the torque sum vanish. The individual forces are not each zero. A support and a weight can cancel. The mass is not zero. Its weight is one of the forces in the sum.",
        preview=p,
    )
    b.mc(
        4,
        r"Two equal and opposite forces act on a body along different parallel lines. The net force is zero. The body",
        [
            "is in equilibrium.",
            "is not in equilibrium, because the net torque is not zero.",
            "has zero torque about every point.",
            "must be a point mass.",
        ],
        1,
        r"A couple has zero net force and a nonzero torque. The body starts to rotate, so it is not in equilibrium. Zero net force is only half of the requirement.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_pressure(token):
    sid = "fluid-pressure"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A liquid is at rest under an open surface. The figure marks a point below that surface. The gauge pressure at the point",
        [
            r"equals \(\rho g h\), with \(h\) the depth below the surface.",
            "depends on the shape of the container and not on the depth.",
            "equals the atmospheric pressure.",
            "is the same at every depth.",
        ],
        0,
        r"A column of liquid at rest is held by the pressure difference, which equals the weight of the column divided by its area. That is \(\rho g h\). The container's shape does not appear. Atmospheric pressure is the absolute pressure at the open surface, where the gauge pressure is zero.",
        tank("depth h", "a point below an open surface"),
        "A tank with an open surface and a depth arrow down to a point. No pressure is written.",
    )
    ans = RHO * G * 3.2
    b.num(
        1,
        r"Water with density \(1000\,\mathrm{kg/m^3}\) is at rest. A point is \(3.2\,\mathrm{m}\) below the open surface. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks that depth. Enter the gauge pressure.",
        ans,
        "Pa",
        f"Gauge pressure is \\(\\rho g h = 1000\\times 9.80\\times 3.2\\), which equals \\({show(ans)}\\,\\mathrm{{Pa}}\\). Adding atmospheric pressure would give the absolute pressure instead.",
        tank("3.2 m", "a depth of 3.2 meters"),
        "A tank and a depth arrow labeled 3.2 meters. No pressure is written.",
    )
    b.order(
        1,
        r"The gauge pressure at a point in a liquid at rest is being computed. Put the steps in order.",
        [
            "Read the depth of the point below the free surface.",
            "Multiply the density by g.",
            "Multiply that product by the depth.",
            "Read the result as the gauge pressure.",
        ],
        r"The depth has to be identified before it multiplies \(\rho g\). The density times \(g\) is the weight per volume, and only the next multiplication by depth produces a pressure.",
    )
    ans = 1.01e5 + RHO * G * 5.0
    b.num(
        2,
        r"The open surface of a lake is at atmospheric pressure \(1.01\times 10^5\,\mathrm{Pa}\). Water has density \(1000\,\mathrm{kg/m^3}\). Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks a depth of \(5.0\,\mathrm{m}\). Enter the absolute pressure at that depth.",
        ans,
        "Pa",
        f"The gauge pressure is \\(1000\\times 9.80\\times 5.0 = 4.90\\times 10^4\\,\\mathrm{{Pa}}\\). Adding the atmosphere gives \\({show(ans)}\\,\\mathrm{{Pa}}\\). Reporting only the gauge piece would drop \(P_0\).",
        tank("5.0 m", "a depth of 5.0 meters"),
        "A tank and a depth arrow labeled 5.0 meters. No absolute pressure is written.",
    )
    b.sym(
        2,
        r"The pressure at the free surface is P0. The liquid has density rho, the gravitational acceleration is g, and the depth below the surface is h. Enter the absolute pressure at that depth using the names P0, rho, g, and h.",
        "P0+rho*g*h",
        {"P0": (8.0e4, 1.2e5), "rho": (700.0, 1400.0), "g": (9.7, 9.9), "h": (0.2, 8.0)},
        r"Absolute pressure adds the surface pressure to the gauge pressure \(\rho g h\). Omitting \(P_0\) leaves the gauge pressure. Omitting the depth leaves a weight per volume.",
        alternates=["P0+rho*h*g", "rho*g*h+P0"],
    )
    b.mc(
        2,
        r"A pressure gauge reads zero. The figure is labeled as that reading, not as a depth. The absolute pressure in the vessel",
        [
            "is zero.",
            "equals the atmospheric pressure.",
            "is twice the atmospheric pressure.",
            r"equals \(\rho g h\) for the vessel's height.",
        ],
        1,
        r"A gauge reads the amount above the atmosphere. A reading of zero means the absolute pressure equals the atmosphere. It does not mean the absolute pressure is zero, and the vessel's height is not a liquid depth.",
        gauge_zero("a gauge reading of zero"),
        "A round gauge with the needle up and the caption reads 0. No absolute pressure is written.",
    )
    ans = 13600 * G * 0.40
    b.num(
        3,
        r"Mercury has density \(1.36\times 10^4\,\mathrm{kg/m^3}\). A point is \(0.40\,\mathrm{m}\) below the open surface. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks that depth. Enter the gauge pressure.",
        ans,
        "Pa",
        f"Gauge pressure is \\(1.36\\times 10^4\\times 9.80\\times 0.40\\), which equals \\({show(ans)}\\,\\mathrm{{Pa}}\\). Using the density of water instead of mercury would understate the pressure.",
        tank("0.40 m", "a mercury depth of 0.40 meters"),
        "A tank and a depth arrow labeled 0.40 meters. No pressure is written.",
    )
    b.find_error(
        3,
        r"Someone is describing pressure in a liquid at rest. Exactly one step is false.",
        [
            r"Gauge pressure at depth \(h\) is \(\rho g h\).",
            "Absolute pressure is the atmospheric pressure plus the gauge pressure, for an open surface.",
            "At a given depth, the pressure does not depend on the shape of the container.",
            "Gauge pressure equals the absolute pressure plus the atmospheric pressure.",
        ],
        3,
        r"Gauge pressure is absolute pressure minus the atmosphere, not the sum. Adding them double-counts the atmosphere. The depth formula, the open-surface absolute pressure, and the irrelevance of the container's shape are the other steps.",
        reasons=[
            "Gauge pressure is the absolute pressure minus the atmosphere.",
            "The container's shape changes the pressure at a given depth.",
            "Absolute pressure does not include the atmosphere.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Two points lie at the same depth in a connected liquid at rest, one in a narrow neck and one in a wide bowl. Their pressures",
        [
            "are larger in the wide bowl, because more liquid is nearby.",
            "are equal.",
            "are larger in the narrow neck, because the liquid is confined.",
            "depend on the volume of the container and not on the depth.",
        ],
        1,
        r"Pressure in a liquid at rest is \(\rho g h\) plus the surface pressure. The same depth means the same pressure. The width of the container does not enter.",
    )
    ans = RHO * G * 2.4 * 0.15
    b.num(
        4,
        r"A small horizontal hatch has area \(0.15\,\mathrm{m^2}\). Its center is \(2.4\,\mathrm{m}\) below the open surface of water, density \(1000\,\mathrm{kg/m^3}\). Use \(g = 9.80\,\mathrm{m/s^2}\). The hatch is small enough that the pressure on it is uniform. The figure marks the depth. Enter the gauge force on the hatch.",
        ans,
        "N",
        f"The gauge pressure is \\(1000\\times 9.80\\times 2.4 = 2.352\\times 10^4\\,\\mathrm{{Pa}}\\). Times the area \(0.15\\,\\mathrm{{m^2}}\) this equals \\({show(ans)}\\,\\mathrm{{N}}\\). Omitting the area would leave a pressure.",
        tank("2.4 m", "the depth of a horizontal hatch"),
        "A tank and a depth arrow labeled 2.4 meters. No force is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about a liquid at rest under an open surface.",
        [
            r"Gauge pressure is proportional to depth.",
            "Points at the same depth have the same pressure.",
            "Doubling the depth doubles the absolute pressure.",
            "A gauge reading of zero means the absolute pressure is zero.",
        ],
        [0, 1],
        r"Gauge pressure is \(\rho g h\), and the same depth means the same pressure. Absolute pressure is \(P_0 + \rho g h\), so doubling \(h\) does not double it. A gauge reading of zero means the absolute pressure equals the atmosphere.",
        preview=p,
    )
    b.mc(
        4,
        r"The depth of a point below the open surface is doubled. The liquid and \(g\) stay the same. The gauge pressure",
        [
            "stays the same.",
            "doubles.",
            "quadruples.",
            "is cut in half.",
        ],
        1,
        r"Gauge pressure is proportional to depth. Doubling \(h\) doubles \(\rho g h\). The absolute pressure does not double, because the atmosphere is unchanged, but the question asks for the gauge pressure.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_buoy(token):
    sid = "buoyant-force"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A body is held under a liquid. The figure shows the body and the surrounding fluid. The buoyant force",
        [
            "equals the weight of the fluid displaced by the body, and it is upward.",
            "equals the weight of the body, whether or not the body is floating.",
            "uses the body's density and the body's whole volume, even when the body is only partly under the fluid.",
            "points in the direction of increasing pressure.",
        ],
        0,
        r"The bottom of the body sits at a higher pressure than the top. The difference equals the weight of the displaced fluid and points upward, toward lower pressure. It equals the body's weight when the body floats, not in every case.",
        block_fluid("submerged", "a body under a liquid"),
        "A tank of fluid with a submerged block. No force is written.",
    )
    ans = RHO * 0.035 * G
    b.num(
        1,
        r"A body is fully submerged and displaces \(0.035\,\mathrm{m^3}\) of water. The water density is \(1000\,\mathrm{kg/m^3}\). Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the displaced volume. Enter the buoyant force.",
        ans,
        "N",
        f"\\(F_B = \\rho V g = 1000\\times 0.035\\times 9.80\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). The body's own mass is not in this product.",
        block_fluid("0.035 m^3", "a displaced volume of 0.035 cubic meters"),
        "A block in a fluid, labeled 0.035 cubic meters. No force is written.",
    )
    b.order(
        1,
        r"The buoyant force on a submerged body is being computed. Put the steps in order.",
        [
            "Read the volume of fluid displaced.",
            "Multiply that volume by the fluid density.",
            "Multiply that mass of fluid by g.",
            "Read the product as the upward buoyant force.",
        ],
        r"The displaced volume is what the density turns into a mass of fluid. Only the next factor of \(g\) turns that mass into a weight, which is the buoyant force.",
    )
    ans = 0.080 * 650 / 1000
    b.num(
        2,
        r"A uniform block of volume \(0.080\,\mathrm{m^3}\) and density \(650\,\mathrm{kg/m^3}\) floats in water of density \(1000\,\mathrm{kg/m^3}\). The figure shows the block at the surface. Enter the volume of water displaced.",
        ans,
        "m^3",
        f"A floating body displaces its own weight of fluid, so the submerged fraction is \(650/1000\). Times the block volume, the displaced volume equals \\({show(ans)}\\,\\mathrm{{m^3}}\\). The whole block volume would be the displacement only if the block were fully under water.",
        block_fluid("floats", "a block floating at the surface", floating=True, above=1 - 650 / 1000),
        "A block sitting in the surface of a fluid. No displaced volume is written.",
    )
    b.sym(
        2,
        r"A fluid has density rho. A body displaces volume V of that fluid. The gravitational acceleration is g. Enter the buoyant force using the names rho, V, and g.",
        "rho*V*g",
        {"rho": (700.0, 1400.0), "V": (0.001, 0.2), "g": (9.7, 9.9)},
        r"The buoyant force is the weight of the displaced fluid, \(\rho V g\). The object's density does not appear. Using the object's mass in place of \(\rho V\) would be the object's weight.",
        alternates=["rho*g*V", "V*rho*g"],
    )
    b.mc(
        2,
        r"A fully submerged object is denser than the fluid. The figure shows it under the surface. Compared with the object's weight, the buoyant force is",
        [
            "larger, so the object rises.",
            "equal, so the object hovers wherever it is placed.",
            "smaller, so the object sinks if it is released.",
            "zero, because the object is denser than the fluid.",
        ],
        2,
        r"Full submersion sets the displaced volume equal to the object's volume. The buoyant force is then the fluid density times that volume times \(g\), and the weight uses the larger object density. The object sinks. The buoyant force is not zero.",
        block_fluid("denser than the fluid", "a fully submerged denser object"),
        "A block fully under the fluid surface. No forces are written.",
    )
    ans = 3.5 * G - RHO * 4.0e-4 * G
    b.num(
        3,
        r"An object of mass \(3.5\,\mathrm{kg}\) and volume \(4.0\times 10^{-4}\,\mathrm{m^3}\) is fully submerged in water of density \(1000\,\mathrm{kg/m^3}\). Use \(g = 9.80\,\mathrm{m/s^2}\). A scale supports the object. Enter the apparent weight, the scale reading.",
        ans,
        "N",
        f"The true weight is \(3.5\\times 9.80 = 34.3\\,\\mathrm{{N}}\). The buoyant force is \(1000\\times 4.0\\times 10^{{-4}}\\times 9.80 = 3.92\\,\\mathrm{{N}}\). The difference equals \\({show(ans)}\\,\\mathrm{{N}}\\).",
        block_fluid("3.5 kg", "a submerged object on a scale"),
        "A block under the fluid surface, labeled 3.5 kilograms. No scale reading is written.",
    )
    b.find_error(
        3,
        r"Someone is describing buoyancy. Exactly one step is false.",
        [
            "The buoyant force equals the weight of the displaced fluid.",
            "A fully submerged object displaces a volume equal to its own volume.",
            "A floating object displaces a weight of fluid equal to its own weight.",
            "The buoyant force uses the object's density in place of the fluid density.",
        ],
        3,
        r"The density in the buoyant-force formula is the fluid's density. The object's density matters for the weight, and for whether the object floats. The displaced-weight statement, the full-submersion volume, and the floating condition are the other steps.",
        reasons=[
            "The buoyant force uses the fluid density, not the object's density.",
            "A floating object displaces its own volume no matter how light it is.",
            "A fully submerged object displaces no fluid.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The same object is fully submerged, first in water and then in a denser liquid, with the same displaced volume. The buoyant force in the denser liquid is",
        [
            "smaller.",
            "the same, because the volume is the same.",
            "larger.",
            "zero, because a denser liquid cannot be displaced.",
        ],
        2,
        r"The buoyant force is the fluid density times the displaced volume times \(g\). The same volume and a larger fluid density produce a larger force. The object's volume did not change.",
    )
    ans = 1.0 - 917.0 / 1024.0
    b.num(
        4,
        r"A block of ice has density \(917\,\mathrm{kg/m^3}\) and floats in seawater of density \(1024\,\mathrm{kg/m^3}\). Enter the fraction of the ice's volume that is above the water. The fraction is a number between 0 and 1.",
        ans,
        "(unitless)",
        f"The submerged fraction is \(917/1024\). The fraction above the water is \(1 - 917/1024\), which equals \\({show(ans)}\\). Reporting the submerged fraction would describe the part that is under water.",
        block_fluid("ice", "ice floating in seawater", floating=True, above=1 - 917 / 1024),
        "A block floating at a fluid surface. No fraction is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about buoyant force.",
        [
            "It is directed upward.",
            "It equals the weight of the displaced fluid.",
            "It uses the object's density in place of the fluid density.",
            "A floating object always displaces a volume equal to its own volume.",
        ],
        [0, 1],
        r"The force is the weight of the displaced fluid and it points upward. The density in the formula is the fluid's. A floating object lighter than the fluid displaces only a fraction of its volume.",
        preview=p,
    )
    b.mc(
        4,
        r"A boat floats in still water. The weight of the water displaced by the boat",
        [
            "is less than the boat's weight, which is why the boat sits high.",
            "equals the boat's weight.",
            "equals the weight of a volume of water matching the boat's whole geometric volume.",
            "is zero, because the boat is not fully submerged.",
        ],
        1,
        r"Floating means the buoyant force equals the weight. The buoyant force is the weight of the displaced water, so those two weights match. The boat does not displace a volume of water equal to its entire hull unless it is on the verge of sinking.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_flow(token):
    sid = "volume-flow-rate"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"An incompressible liquid flows steadily through a full pipe. The figure shows a wide station joined to a narrow station. Along the pipe,",
        [
            "the product of area and speed is the same at every station.",
            "the speed is the same at every station.",
            "the pressure is the same at every station.",
            "the volume flow is larger in the wide station.",
        ],
        0,
        r"Fluid does not pile up, so the volume per second is the same. That volume flow is area times speed. The speed itself is larger where the area is smaller. Pressure is a separate statement.",
        pipe("wide", "narrow", "a wide station joined to a narrow station"),
        "A wide pipe joined to a narrow pipe. No speeds are written.",
    )
    ans = 0.050 * 1.2 / 0.020
    b.num(
        1,
        r"At a wide station the area is \(0.050\,\mathrm{m^2}\) and the speed is \(1.2\,\mathrm{m/s}\). At a narrow station the area is \(0.020\,\mathrm{m^2}\). The liquid is incompressible and the pipe is full. The figure shows the two areas. Enter the speed in the narrow station.",
        ans,
        "m/s",
        f"Continuity gives \(v_2 = A_1 v_1/A_2 = 0.050\\times 1.2/0.020\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The narrow station is faster.",
        pipe("0.050 m^2", "0.020 m^2", "the two areas"),
        "A wide pipe labeled 0.050 square meters joined to a narrow pipe labeled 0.020 square meters. The narrow speed is not written.",
    )
    b.order(
        1,
        r"The downstream speed in a full pipe is being found from the upstream area, the upstream speed, and the downstream area. Put the steps in order.",
        [
            "Multiply the upstream area by the upstream speed.",
            "Divide that volume flow by the downstream area.",
            "Read the quotient as the downstream speed.",
        ],
        r"The upstream product is the volume flow, and it has to be computed before the downstream area can turn it into a speed. The quotient is that speed.",
    )
    ans = math.pi * (0.030 ** 2) * 2.5
    b.num(
        2,
        r"A full pipe has radius \(0.030\,\mathrm{m}\). The liquid in it moves at \(2.5\,\mathrm{m/s}\). The figure shows the pipe. Enter the volume flow rate.",
        ans,
        "m^3/s",
        f"The area is \\(\\pi(0.030)^2\\). Times \(2.5\\,\\mathrm{{m/s}}\) the volume flow equals \\({show(ans)}\\,\\mathrm{{m^3/s}}\\). Using the diameter in place of the radius would be four times too large.",
        pipe("radius 0.030 m", "2.5 m/s", "a pipe of radius 0.030 meters"),
        "A pipe labeled with radius 0.030 meters and speed 2.5 meters per second. No volume flow is written.",
    )
    b.sym(
        2,
        r"An incompressible liquid flows steadily through a full pipe. The upstream area is A1 and the upstream speed is v1. The downstream area is A2. Enter the downstream speed using the names A1, v1, and A2.",
        "A1*v1/A2",
        {"A1": (0.005, 0.08), "v1": (0.2, 4.0), "A2": (0.005, 0.08)},
        r"The volume flow \(A_1 v_1\) is the same downstream, so the downstream speed is that product divided by \(A_2\). Multiplying by \(A_2\) would not be a speed.",
        alternates=["(A1*v1)/A2", "v1*A1/A2"],
    )
    b.mc(
        2,
        r"The pipe in the figure narrows. The liquid is incompressible and the pipe stays full. The speed in the narrow station",
        [
            "is smaller than the speed in the wide station.",
            "equals the speed in the wide station.",
            "is larger than the speed in the wide station.",
            "is zero, because the area is smaller.",
        ],
        2,
        r"The product of area and speed is fixed. A smaller area requires a larger speed. The volume flow does not drop in the narrow station, and the fluid does not stop.",
        pipe("wide", "narrow", "a pipe that narrows"),
        "A wide pipe joined to a narrow pipe. No speeds are written.",
    )
    ans = (0.030 / 0.010) ** 2 * 0.50
    b.num(
        3,
        r"A full pipe narrows from radius \(0.030\,\mathrm{m}\) to radius \(0.010\,\mathrm{m}\). The speed in the wide station is \(0.50\,\mathrm{m/s}\). The liquid is incompressible. Enter the speed in the narrow station.",
        ans,
        "m/s",
        f"The radius ratio is 3, so the area ratio is 9. The narrow speed is \(0.50\\times 9\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Using the radius ratio without the square would give \(1.5\\,\\mathrm{{m/s}}\).",
        pipe("radius 0.030 m", "radius 0.010 m", "a pipe narrowing from 0.030 meters to 0.010 meters"),
        "A wide pipe labeled radius 0.030 meters joined to a narrow pipe labeled radius 0.010 meters. No narrow speed is written.",
    )
    b.find_error(
        3,
        r"Someone is describing steady flow of an incompressible liquid in a full pipe. Exactly one step is false.",
        [
            "Area times speed is the same at every station.",
            "The volume passing per second is that product.",
            "A smaller area requires a larger speed to keep the product fixed.",
            "Halving the diameter halves the speed.",
        ],
        3,
        r"Halving the diameter divides the area by four, so the speed is multiplied by four, not cut in half. The shared product, the meaning of that product, and the inverse link of area and speed are the other steps.",
        reasons=[
            "Halving the diameter multiplies the speed by four.",
            "A smaller area requires a smaller speed.",
            "The volume flow is larger in a wider station.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Along a full pipe carrying an incompressible liquid, which quantity is the same at every station?",
        [
            "The speed.",
            "The area.",
            "The volume flow rate.",
            "The radius.",
        ],
        2,
        r"Continuity keeps the product of area and speed, the volume per second. The area, the radius, and the speed can all change from station to station, as long as the product does not.",
    )
    ans = math.pi * (0.040 ** 2) * 1.5 * 40
    b.num(
        4,
        r"A full pipe has radius \(0.040\,\mathrm{m}\) and the liquid moves at \(1.5\,\mathrm{m/s}\). Enter the volume of liquid that passes a station in \(40\,\mathrm{s}\).",
        ans,
        "m^3",
        f"The volume flow is \\(\\pi(0.040)^2(1.5)\\). Times \(40\\,\\mathrm{{s}}\) the volume equals \\({show(ans)}\\,\\mathrm{{m^3}}\\). Reporting the volume flow alone would leave a rate, not a volume.",
        pipe("radius 0.040 m", "1.5 m/s", "a pipe of radius 0.040 meters"),
        "A pipe labeled radius 0.040 meters and speed 1.5 meters per second. No volume is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about steady flow of an incompressible liquid in a full pipe.",
        [
            "The volume flow rate is the same at every station.",
            "A narrower station has a higher speed.",
            "The speed is the same at every station.",
            "Halving the radius halves the area.",
        ],
        [0, 1],
        r"The volume flow is shared, and a smaller area means a larger speed. The speed is not shared. Halving the radius divides the area by four, because area scales with the square of the radius.",
        preview=p,
    )
    b.mc(
        4,
        r"The area of a full pipe doubles, and the liquid is incompressible. The speed",
        [
            "doubles.",
            "stays the same.",
            "is cut in half.",
            "is cut to one quarter.",
        ],
        2,
        r"The product of area and speed stays constant. Doubling the area cuts the speed in half. A factor of one quarter would be the change from doubling the radius, which quadruples the area.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_bern(token):
    sid = "bernoulli-principle"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Water flows steadily, without viscosity, along a level pipe that narrows. The figure shows the two stations at the same height. In the faster station the pressure is",
        [
            "lower than in the slower station.",
            "higher than in the slower station.",
            "equal to the pressure in the slower station.",
            "equal to the atmospheric pressure, whatever the speed.",
        ],
        0,
        r"At one height the Bernoulli sum says a larger speed goes with a smaller pressure. The pressures are not equal unless the speeds are equal. Nothing in the level narrowing forces either pressure to equal the atmosphere.",
        pipe("slower", "faster", "two stations at the same height"),
        "A wide station joined to a narrow station, both at one height. No pressures are written.",
    )
    ans = 1.40e5 + 0.5 * RHO * (2.0 ** 2 - 5.0 ** 2)
    b.num(
        1,
        r"Water of density \(1000\,\mathrm{kg/m^3}\) flows at one height. The upstream pressure is \(1.40\times 10^5\,\mathrm{Pa}\) and the upstream speed is \(2.0\,\mathrm{m/s}\). The downstream speed is \(5.0\,\mathrm{m/s}\). The figure marks the two speeds. Enter the downstream pressure.",
        ans,
        "Pa",
        f"At one height, \\(P_2 = P_1 + \\frac12\\rho(v_1^2 - v_2^2) = 1.40\\times 10^5 + 500(4 - 25)\\). That equals \\({show(ans)}\\,\\mathrm{{Pa}}\\). The faster station has the lower pressure.",
        pipe("2.0 m/s", "5.0 m/s", "two speeds at one height"),
        "A pipe with speeds 2.0 and 5.0 meters per second. No downstream pressure is written.",
    )
    b.order(
        1,
        r"The downstream pressure at the same height is being found. Put the steps in order.",
        [
            "Subtract the downstream speed squared from the upstream speed squared.",
            "Multiply that difference by one half of the density.",
            "Add the result to the upstream pressure.",
            "Read the sum as the downstream pressure.",
        ],
        r"The speed-squared difference has to exist before the density factor multiplies it. That product is what gets added to the upstream pressure, and the sum is the downstream pressure.",
    )
    ans = 1.80e5 - RHO * G * 2.5
    b.num(
        2,
        r"Water of density \(1000\,\mathrm{kg/m^3}\) flows at \(1.0\,\mathrm{m/s}\) at both stations. The lower station has pressure \(1.80\times 10^5\,\mathrm{Pa}\). The upper station is \(2.5\,\mathrm{m}\) higher. Use \(g = 9.80\,\mathrm{m/s^2}\). Enter the pressure at the upper station.",
        ans,
        "Pa",
        f"The speeds match, so the kinetic terms cancel. \\(P_2 = 1.80\\times 10^5 - 1000\\times 9.80\\times 2.5\\), which equals \\({show(ans)}\\,\\mathrm{{Pa}}\\). The higher station has the lower pressure.",
        pipe_rise("rise 2.5 m", "the upper station 2.5 meters higher"),
        "A lower pipe joined by a riser to an upper pipe, with an upward arrow labeled rise 2.5 meters. No pressure is written.",
    )
    b.sym(
        2,
        r"Two points on a streamline are at the same height. The upstream pressure is P1, the density is rho, and the speeds are v1 and v2. Enter the downstream pressure using the names P1, rho, v1, and v2.",
        "P1+0.5*rho*(v1**2-v2**2)",
        {"P1": (1.0e5, 3.0e5), "rho": (900.0, 1100.0), "v1": (0.5, 3.0), "v2": (0.5, 3.0)},
        r"At one height the gravitational terms cancel. The downstream pressure is the upstream pressure plus one half rho times the difference of the squared speeds. A larger downstream speed lowers the pressure.",
        alternates=["P1+0.5*rho*v1**2-0.5*rho*v2**2"],
    )
    b.mc(
        2,
        r"A small hole is a depth \(h\) below the surface of an open tank. The surface is nearly at rest, and both the surface and the hole are at atmospheric pressure. The speed of the escaping liquid is",
        [
            r"\(\sqrt{2gh}\).",
            r"\(\sqrt{gh}\).",
            r"\(2gh\).",
            "equal to the speed of the surface.",
        ],
        0,
        r"Bernoulli with equal pressures and a surface speed of zero leaves \(\frac12 v^2 = g h\), so \(v = \sqrt{2gh}\). Dropping the 2, or dropping the square root, does not satisfy that energy balance.",
        tank("depth h", "a hole below an open surface"),
        "A tank with a depth arrow labeled h. No exit speed is written.",
    )
    ans = math.sqrt(2 * G * 3.2)
    b.num(
        3,
        r"An open tank of water has a small hole \(3.2\,\mathrm{m}\) below the surface. The surface is nearly at rest. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the depth of the hole. Enter the speed of the water leaving the hole.",
        ans,
        "m/s",
        f"Equal pressures and a quiet surface give \\(v = \\sqrt{{2 g h}} = \\sqrt{{2\\times 9.80\\times 3.2}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Using \\(g h\\) without the 2 under the square root would be too small.",
        tank("3.2 m", "a hole 3.2 meters below the surface"),
        "A tank and a depth arrow labeled 3.2 meters. No exit speed is written.",
    )
    b.find_error(
        3,
        r"Someone is stating Bernoulli's relation for steady incompressible flow with negligible viscosity. Exactly one step is false.",
        [
            r"Along a streamline, \(P + \frac12\rho v^2 + \rho g y\) is constant.",
            "At the same height, a larger speed goes with a smaller pressure.",
            "The height term uses the fluid density times g times the height.",
            r"The kinetic term is \(\rho v^2\), with no factor of one half.",
        ],
        3,
        r"The kinetic term is one half rho v squared, the same one half that appears in kinetic energy. The constant sum, the same-height speed rule, and the height term are the other steps.",
        reasons=[
            "The kinetic term is one half rho times the speed squared.",
            "A larger speed raises the pressure at the same height.",
            "The height term does not use the density.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Bernoulli's relation, as used here, assumes",
        [
            "steady flow, constant density, and negligible viscosity.",
            "a vacuum along the streamline.",
            "that the speed is the same at every point.",
            "that the pipe is horizontal.",
        ],
        0,
        r"The constant sum is for steady flow of a constant-density fluid with negligible viscosity, along a streamline. The pipe need not be horizontal: the height term is there for that. The speed is allowed to change, and that change is why the pressure changes.",
    )
    ans = 2.20e5 + 0.5 * RHO * (1.5 ** 2 - 4.0 ** 2) + RHO * G * (3.0 - 1.0)
    b.num(
        4,
        r"Water of density \(1000\,\mathrm{kg/m^3}\) passes point 1 at pressure \(2.20\times 10^5\,\mathrm{Pa}\), speed \(1.5\,\mathrm{m/s}\), and height \(3.0\,\mathrm{m}\). Point 2 has speed \(4.0\,\mathrm{m/s}\) and height \(1.0\,\mathrm{m}\). Use \(g = 9.80\,\mathrm{m/s^2}\), with height upward. Enter the pressure at point 2.",
        ans,
        "Pa",
        f"\\(P_2 = P_1 + \\frac12\\rho(v_1^2 - v_2^2) + \\rho g(y_1 - y_2)\\). The kinetic piece is \(500(2.25 - 16) = -6875\\,\\mathrm{{Pa}}\). The height piece is \(1000\\times 9.80\\times 2.0 = 19600\\,\\mathrm{{Pa}}\). Adding these to \(2.20\\times 10^5\) equals \\({show(ans)}\\,\\mathrm{{Pa}}\\).",
        pipe("1.5 m/s", "4.0 m/s", "the two speeds"),
        "A wide pipe labeled 1.5 meters per second joined to a narrow pipe labeled 4.0 meters per second. No pressure is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about the Bernoulli sum for steady incompressible flow with negligible viscosity.",
        [
            r"\(P + \frac12\rho v^2 + \rho g y\) is constant along a streamline.",
            "At one height, a faster station has a lower pressure.",
            "The kinetic term is \(\\rho v^2\) with no one half.",
            "An open surface has a gauge pressure equal to the atmospheric pressure.",
        ],
        [0, 1],
        r"The sum is constant, and at one height a higher speed means a lower pressure. The kinetic term includes the one half. An open surface has gauge pressure zero. Its absolute pressure is the atmospheric pressure.",
        preview=p,
    )
    b.mc(
        4,
        r"An open surface of a liquid at rest has",
        [
            "gauge pressure equal to the atmospheric pressure.",
            "absolute pressure zero.",
            "gauge pressure zero.",
            "gauge pressure equal to \(\\rho g h\) for the depth of the tank.",
        ],
        2,
        r"A gauge reads the excess over the atmosphere. An open surface is at atmospheric pressure, so its gauge pressure is zero. The absolute pressure there is the atmospheric pressure, not zero.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_shm(token):
    sid = "simple-harmonic-motion"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A mass is attached to an ideal spring, as in the figure. The motion is",
        [
            r"sinusoidal, with angular frequency \(\sqrt{k/m}\).",
            r"sinusoidal, with a period that grows in proportion to the amplitude.",
            "uniform, with constant velocity.",
            r"sinusoidal, with angular frequency \(\sqrt{m/k}\).",
        ],
        0,
        r"Newton's second law with \(F = -kx\) gives an acceleration proportional to \(-x\). The angular frequency is the square root of \(k/m\). The period of an ideal spring does not depend on the amplitude. \(\sqrt{m/k}\) is the period divided by \(2\pi\), not the angular frequency.",
        spring_mass("k", "m", "a mass on a spring"),
        "A spring attached to a block. No frequency is written.",
    )
    ans = math.sqrt(180 / 0.45)
    b.num(
        1,
        r"A spring has stiffness \(180\,\mathrm{N/m}\) and the mass is \(0.45\,\mathrm{kg}\). The figure shows the spring and the mass. Enter the angular frequency.",
        ans,
        "rad/s",
        f"\\(\\omega = \\sqrt{{k/m}} = \\sqrt{{180/0.45}} = \\sqrt{{400}}\\), which equals \\({show(ans)}\\,\\mathrm{{rad/s}}\\). Swapping \(k\) and \(m\) would not be a frequency.",
        spring_mass("180 N/m", "0.45 kg", "the stiffness and the mass"),
        "A spring labeled 180 newtons per meter and a block labeled 0.45 kilograms. No frequency is written.",
    )
    b.order(
        1,
        r"The period of a mass on an ideal spring is being computed. Put the steps in order.",
        [
            "Divide the spring stiffness by the mass.",
            "Take the square root of that quotient.",
            "Divide \(2\\pi\) by that angular frequency.",
            "Read the result as the period.",
        ],
        r"The ratio \(k/m\) has to exist before its square root is the angular frequency. The period is \(2\pi\) divided by that frequency, so the division comes after the root.",
    )
    ans = 2 * math.pi * math.sqrt(0.50 / 80)
    b.num(
        2,
        r"A mass of \(0.50\,\mathrm{kg}\) is on a spring of stiffness \(80\,\mathrm{N/m}\). Enter the period.",
        ans,
        "s",
        f"\\(T = 2\\pi\\sqrt{{m/k}} = 2\\pi\\sqrt{{0.50/80}}\\), which equals \\({show(ans)}\\,\\mathrm{{s}}\\). Using \\(\\sqrt{{k/m}}\\) as the period would report the angular frequency.",
        spring_mass("80 N/m", "0.50 kg", "the mass and the spring"),
        "A spring labeled 80 newtons per meter and a block labeled 0.50 kilograms. No period is written.",
    )
    b.sym(
        2,
        r"A mass m is attached to a spring of stiffness k. Enter the angular frequency using the names k and m.",
        "sqrt(k/m)",
        {"k": (10.0, 400.0), "m": (0.1, 4.0)},
        r"The angular frequency is the square root of stiffness over mass. The reciprocal placement, mass over stiffness, is what sits under the square root in the period.",
        alternates=["(k/m)**(1/2)"],
    )
    b.mc(
        2,
        r"The mass in the figure is pulled farther from equilibrium and released, and the spring stays linear. The period",
        [
            "increases in proportion to the new amplitude.",
            "decreases, because the mass moves faster.",
            "does not change.",
            "becomes zero at a large enough amplitude.",
        ],
        2,
        r"For an ideal spring the period is \(2\pi\sqrt{m/k}\). The amplitude does not appear. A larger amplitude does raise the top speed, which is why the larger trip still takes the same time.",
        spring_mass("ideal", "released", "a mass released from rest"),
        "A spring and a block. No period is written.",
    )
    ans = math.sqrt(100 / 0.25) * 0.08
    b.num(
        3,
        r"A mass of \(0.25\,\mathrm{kg}\) is on a spring of stiffness \(100\,\mathrm{N/m}\). The amplitude is \(0.080\,\mathrm{m}\). Enter the greatest speed.",
        ans,
        "m/s",
        f"\\(\\omega = \\sqrt{{100/0.25}} = 20\\,\\mathrm{{rad/s}}\\). The greatest speed is \\(\\omega A = 20\\times 0.080\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). That speed occurs at the equilibrium position.",
        spring_mass("100 N/m", "0.080 m", "the amplitude"),
        "A spring labeled 100 newtons per meter and a block labeled 0.080 meters. No speed is written.",
    )
    b.find_error(
        3,
        r"Someone is describing an ideal mass on a spring. Exactly one step is false.",
        [
            r"The angular frequency is the square root of \(k/m\).",
            "The period is \(2\\pi\) divided by that angular frequency.",
            "The period does not depend on the amplitude.",
            r"The period is \(2\pi\) times the square root of \(k/m\).",
        ],
        3,
        r"The period is \(2\pi\) times the square root of \(m/k\), which is \(2\pi/\omega\), not \(2\pi\) times \(\omega\). The angular frequency, the link from \(\omega\) to the period, and the amplitude independence are the other steps.",
        reasons=[
            r"The period is \(2\pi\) times the square root of \(m/k\), not of \(k/m\).",
            "The period grows with the amplitude.",
            "The angular frequency is the square root of \(m/k\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A mass on a spring is at its greatest displacement. At that instant",
        [
            "the speed is greatest and the acceleration is zero.",
            "the speed is zero and the magnitude of the acceleration is greatest.",
            "both the speed and the acceleration are zero.",
            "the speed is greatest and the acceleration is greatest.",
        ],
        1,
        r"The turning point is where the velocity is zero. The restoring force, and so the acceleration, has its greatest magnitude there. At equilibrium the acceleration is zero and the speed is greatest.",
    )
    ans = 0.20 * math.cos(1.2)
    b.num(
        4,
        r"A mass is released from rest at \(x = 0.20\,\mathrm{m}\). The angular frequency is \(4.0\,\mathrm{rad/s}\), so \(x = 0.20\cos(4.0\, t)\) with \(t\) in seconds and \(x\) in meters. Enter the position at \(t = 0.30\,\mathrm{s}\).",
        ans,
        "m",
        f"The argument is \(4.0\\times 0.30 = 1.2\\) radians. Then \(x = 0.20\\cos(1.2)\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Using degrees for that argument would evaluate a different cosine.",
        spring_mass("4.0 rad/s", "0.20 m", "the release"),
        "A spring labeled 4.0 radians per second and a block labeled 0.20 meters. No position is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about an ideal mass on a spring.",
        [
            r"The angular frequency is \(\sqrt{k/m}\).",
            "The period is independent of the amplitude.",
            "The velocity is zero at the equilibrium position.",
            "Doubling the mass doubles the period.",
        ],
        [0, 1],
        r"The angular frequency is the square root of \(k/m\), and the amplitude does not enter the period. The velocity is greatest at equilibrium, not zero. Doubling the mass multiplies the period by \(\sqrt{2}\).",
        preview=p,
    )
    b.mc(
        4,
        r"The mass is doubled and the stiffness is unchanged. The period",
        [
            "doubles.",
            r"is multiplied by \(\sqrt{2}\).",
            "is unchanged.",
            "is cut in half.",
        ],
        1,
        r"The period is \(2\pi\sqrt{m/k}\). Doubling \(m\) multiplies the square root by \(\sqrt{2}\). It does not double the period, and it does not shorten it.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_energy(token):
    sid = "oscillator-energy"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A mass oscillates on a frictionless ideal spring. The figure shows the spring. The total mechanical energy",
        [
            r"stays constant and equals \(\frac12 k A^2\).",
            "is all kinetic at the greatest displacement.",
            r"equals \(\frac12 k x\) at displacement \(x\).",
            "falls to zero each time the mass passes equilibrium.",
        ],
        0,
        r"The spring force is conservative, so the total stays constant. At the amplitude the mass is at rest and the energy is the spring energy \(\frac12 k A^2\). At equilibrium the spring energy is zero and the energy is all kinetic.",
        spring_mass("ideal", "frictionless", "a mass on a frictionless spring"),
        "A spring and a block. No energy is written.",
    )
    ans = 0.5 * 250 * (0.06 ** 2)
    b.num(
        1,
        r"A spring has stiffness \(250\,\mathrm{N/m}\) and the amplitude is \(0.060\,\mathrm{m}\). The figure shows the spring. Enter the total energy.",
        ans,
        "J",
        f"\\(E = \\frac12 k A^2 = \\frac12(250)(0.060)^2\\). The square is \(0.0036\), and the energy equals \\({show(ans)}\\,\\mathrm{{J}}\\).",
        spring_mass("250 N/m", "A = 0.060 m", "the stiffness and the amplitude"),
        "A spring labeled 250 newtons per meter with amplitude 0.060 meters. No energy is written.",
    )
    b.order(
        1,
        r"The total energy of a mass on a spring is being computed from the stiffness and the amplitude. Put the steps in order.",
        [
            "Square the amplitude.",
            "Multiply the square by the stiffness.",
            "Multiply that product by one half.",
            "Read the result as the total energy.",
        ],
        r"The square has to exist before the stiffness multiplies it. The one half is applied to that product, and the result is the total energy.",
    )
    ans = 0.5 * 160 * (0.10 ** 2) - 0.5 * 160 * (0.06 ** 2)
    b.num(
        2,
        r"A spring has stiffness \(160\,\mathrm{N/m}\) and amplitude \(0.10\,\mathrm{m}\). Enter the kinetic energy when the displacement is \(0.060\,\mathrm{m}\).",
        ans,
        "J",
        f"The total is \\(\\frac12(160)(0.10)^2 = 0.80\\,\\mathrm{{J}}\\). The spring energy is \\(\\frac12(160)(0.060)^2 = 0.288\\,\\mathrm{{J}}\\). The kinetic energy is the difference, \\({show(ans)}\\,\\mathrm{{J}}\\).",
        spring_mass("160 N/m", "0.10 m", "the amplitude"),
        "A spring labeled 160 newtons per meter and a block labeled 0.10 meters. No kinetic energy is written.",
    )
    b.sym(
        2,
        r"An oscillator has stiffness k and amplitude A. Enter the total energy using the names k and A.",
        "0.5*k*A**2",
        {"k": (10.0, 400.0), "A": (0.01, 0.4)},
        r"The total energy equals the spring energy at the amplitude, one half k A squared. Leaving out the square, or the one half, does not match that energy.",
        alternates=["0.5*k*A*A", "(1/2)*k*A**2"],
    )
    b.mc(
        2,
        r"The mass in the figure passes through the equilibrium position. At that instant the energy is",
        [
            "all spring energy.",
            "all kinetic energy.",
            "shared equally, whatever the amplitude.",
            "zero.",
        ],
        1,
        r"The spring energy is one half k x squared, and x is zero at equilibrium. The total is unchanged, so it is all kinetic there. An equal split happens at a particular |x|, not at every passage through equilibrium.",
        spring_mass("x = 0", "passing", "the mass at equilibrium"),
        "A spring at its unstretched mark and a block. No energy is written.",
    )
    ans = math.sqrt(160 / 0.40) * math.sqrt(0.10 ** 2 - 0.06 ** 2)
    b.num(
        3,
        r"A mass of \(0.40\,\mathrm{kg}\) is on a spring of stiffness \(160\,\mathrm{N/m}\). The amplitude is \(0.10\,\mathrm{m}\). Enter the speed at displacement \(0.060\,\mathrm{m}\).",
        ans,
        "m/s",
        f"\\(\\omega = \\sqrt{{160/0.40}} = 20\\,\\mathrm{{rad/s}}\\). Then \\(v = \\omega\\sqrt{{A^2 - x^2}} = 20\\sqrt{{0.0100 - 0.0036}} = 20\\times 0.080\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\).",
        spring_mass("160 N/m", "0.40 kg", "the mass"),
        "A spring labeled 160 newtons per meter and a block labeled 0.40 kilograms. No speed is written.",
    )
    b.find_error(
        3,
        r"Someone is describing the energy of a mass on a spring. Exactly one step is false.",
        [
            r"The total energy is one half \(k A^2\).",
            r"The spring energy at displacement \(x\) is one half \(k x^2\).",
            "The kinetic energy is the total minus the spring energy.",
            r"The spring energy at displacement \(x\) is one half \(k x\).",
        ],
        3,
        r"The spring energy has the square of the displacement. One half k x is not an energy. The total, the squared spring energy, and the split into kinetic energy are the other steps.",
        reasons=[
            "The spring energy is one half k times x squared.",
            "The total energy depends on the mass.",
            "Kinetic energy is added to the total rather than subtracted from it.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The amplitude of an oscillator is doubled. The stiffness stays the same. The total energy",
        [
            "doubles.",
            "is unchanged.",
            "is multiplied by four.",
            "is cut in half.",
        ],
        2,
        r"The total energy is one half k A squared. Doubling A multiplies A squared by four, so the energy is multiplied by four. Doubling would be the rule for a factor of A to the first power.",
    )
    ans = math.sqrt(2 * 0.72 / 100)
    b.num(
        4,
        r"An oscillator stores \(0.72\,\mathrm{J}\) on a spring of stiffness \(100\,\mathrm{N/m}\). Enter the amplitude.",
        ans,
        "m",
        f"\\(A = \\sqrt{{2E/k}} = \\sqrt{{2\\times 0.72/100}} = \\sqrt{{0.0144}}\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Forgetting the square root would leave a squared length.",
        spring_mass("100 N/m", "0.72 J", "the stored energy"),
        "A spring labeled 100 newtons per meter and a block labeled 0.72 joules. No amplitude is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about a frictionless mass on an ideal spring.",
        [
            r"The total energy equals \(\frac12 k A^2\).",
            "The energy is all kinetic at the greatest displacement.",
            "The energy is all kinetic at equilibrium.",
            "Doubling the amplitude doubles the energy.",
        ],
        [0, 2],
        r"The total is one half k A squared, and it is all kinetic at equilibrium, where the spring is unstretched. At the greatest displacement the mass is at rest. Doubling the amplitude multiplies the energy by four.",
        preview=p,
    )
    b.mc(
        4,
        r"The turning points of the oscillator are the positions where",
        [
            "the kinetic energy is greatest.",
            "the kinetic energy is zero.",
            "the spring energy is zero.",
            "the total energy is zero.",
        ],
        1,
        r"A turning point is where the velocity, and so the kinetic energy, is zero. The spring energy there is the whole total, at \(x = \pm A\). The total itself is not zero.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_pend(token):
    sid = "simple-pendulum"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A simple pendulum swings through a small angle. The figure shows the string and the bob. The period",
        [
            r"is \(2\pi\sqrt{L/g}\), and it does not depend on the mass.",
            r"is \(2\pi\sqrt{g/L}\).",
            "is proportional to the mass of the bob.",
            "is proportional to the amplitude, for any amplitude.",
        ],
        0,
        r"For a small angle in radians, \(\sin\theta \approx \theta\), and the motion is harmonic with angular frequency \(\sqrt{g/L}\). The period is \(2\pi\) over that, which is \(2\pi\sqrt{L/g}\). The mass cancels. A large amplitude does change the period, but not inside this small-angle formula.",
        pendulum_fig("L", "a simple pendulum"),
        "A pendulum at a small angle from the vertical. No period is written.",
    )
    ans = 2 * math.pi * math.sqrt(1.2 / G)
    b.num(
        1,
        r"A simple pendulum has length \(1.20\,\mathrm{m}\) and swings through a small angle. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure shows the length. Enter the period.",
        ans,
        "s",
        f"\\(T = 2\\pi\\sqrt{{L/g}} = 2\\pi\\sqrt{{1.20/9.80}}\\), which equals \\({show(ans)}\\,\\mathrm{{s}}\\). Using \\(\\sqrt{{g/L}}\\) as the period would report the angular frequency.",
        pendulum_fig("1.20 m", "a pendulum of length 1.20 meters"),
        "A pendulum of length 1.20 meters. No period is written.",
    )
    b.order(
        1,
        r"The small-angle period is being computed from the length and from g. Put the steps in order.",
        [
            "Divide the length by g.",
            "Take the square root of that quotient.",
            "Multiply the root by \(2\\pi\).",
            "Read the product as the period.",
        ],
        r"The ratio \(L/g\) has to exist before its square root is taken. The factor \(2\pi\) multiplies that root, and the product is the period.",
    )
    ans = G * (2.00 / (2 * math.pi)) ** 2
    b.num(
        2,
        r"A small-angle pendulum has period \(2.00\,\mathrm{s}\). Use \(g = 9.80\,\mathrm{m/s^2}\). Enter the length.",
        ans,
        "m",
        f"\\(L = g (T/(2\\pi))^2 = 9.80\\,(2.00/(2\\pi))^2 = 9.80/\\pi^2\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Multiplying by \(\\pi^2\) instead of dividing would make the length far too long.",
        pendulum_fig("2.00 s", "period 2.00 seconds"),
        "A pendulum labeled 2.00 seconds. No length is written.",
    )
    b.sym(
        2,
        r"A simple pendulum of length L swings through a small angle where the gravitational acceleration is g. Enter the period using the names L and g.",
        "2*pi*sqrt(L/g)",
        {"L": (0.2, 3.0), "g": (1.5, 12.0)},
        r"The small-angle period is \(2\pi\) times the square root of length over g. Swapping L and g produces the angular frequency times \(2\pi\), which is not the period.",
        alternates=["2*pi*(L/g)**(1/2)"],
    )
    b.mc(
        2,
        r"The bob in the figure is replaced by a bob of twice the mass. The length and the small amplitude stay the same. The period",
        [
            "doubles.",
            "is multiplied by \(\\sqrt{2}\).",
            "does not change.",
            "is cut in half.",
        ],
        2,
        r"The mass cancels between the gravitational restoring force and the inertia. The period depends on the length and on g, not on the mass.",
        pendulum_fig("same length", "a heavier bob on the same length"),
        "A pendulum whose length is unchanged. No period is written.",
    )
    ans = 2 * math.pi * math.sqrt(0.90 / 1.60)
    b.num(
        3,
        r"A small-angle pendulum of length \(0.90\,\mathrm{m}\) swings where \(g = 1.60\,\mathrm{m/s^2}\). Enter the period.",
        ans,
        "s",
        f"\\(T = 2\\pi\\sqrt{{0.90/1.60}} = 2\\pi\\sqrt{{0.5625}} = 2\\pi\\times 0.75\\), which equals \\({show(ans)}\\,\\mathrm{{s}}\\). Using \(9.80\\,\\mathrm{{m/s^2}}\) would be the period near the Earth, not at this \(g\).",
        pendulum_fig("0.90 m", "length 0.90 meters"),
        "A pendulum labeled 0.90 meters. No period is written.",
    )
    b.find_error(
        3,
        r"Someone is describing a small-angle pendulum. Exactly one step is false.",
        [
            r"The period is \(2\pi\) times the square root of \(L/g\).",
            "The period does not depend on the bob's mass.",
            "A larger g makes the period shorter.",
            r"The period is \(2\pi\) times the square root of \(g/L\).",
        ],
        3,
        r"The square root of \(g/L\) is the angular frequency, not the period. The period has \(L/g\) under the square root. Mass independence and the effect of a larger \(g\) are the other steps.",
        reasons=[
            r"The period uses the square root of \(L/g\), not of \(g/L\).",
            "The period grows with the mass.",
            "A larger g makes the period longer.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The same small-angle pendulum is moved to a place where g is larger. The period",
        [
            "gets longer.",
            "gets shorter.",
            "stays the same, because the length did not change.",
            "becomes zero.",
        ],
        1,
        r"The period is \(2\pi\sqrt{L/g}\). A larger g shrinks the ratio inside the square root, so the period gets shorter. The length is not the only input.",
    )
    ans = 0.50 * (2 * math.pi / 1.50) ** 2
    b.num(
        4,
        r"A pendulum of length \(0.50\,\mathrm{m}\) has a measured small-angle period of \(1.50\,\mathrm{s}\). Enter the gravitational acceleration that this period implies.",
        ans,
        "m/s^2",
        f"\\(g = L (2\\pi/T)^2 = 0.50\\,(2\\pi/1.50)^2\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Using \(T/(2\\pi)\) in place of \(2\\pi/T\) would invert the result.",
        pendulum_fig("0.50 m", "length 0.50 meters"),
        "A pendulum labeled 0.50 meters. No gravitational acceleration is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about the small-angle pendulum.",
        [
            r"The period is \(2\pi\sqrt{L/g}\).",
            "The period depends on the mass of the bob.",
            r"The approximation uses \(\sin\theta \approx \theta\) with \(\theta\) in radians.",
            "A large angle has a shorter period than this formula.",
        ],
        [0, 2],
        r"The period is \(2\pi\sqrt{L/g}\), and the sine approximation needs radians. The mass cancels. A large angle makes the true period longer than the small-angle formula, not shorter.",
        preview=p,
    )
    b.mc(
        4,
        r"The length of a small-angle pendulum is doubled. The period",
        [
            "doubles.",
            r"is multiplied by \(\sqrt{2}\).",
            "is unchanged.",
            "is cut in half.",
        ],
        1,
        r"The period is proportional to the square root of the length. Doubling the length multiplies the period by \(\sqrt{2}\), not by 2.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_wave(token):
    sid = "traveling-waves"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A wave keeps its shape and moves at constant speed. The figure is one snapshot. A form that depends on \(x - vt\)",
        [
            "travels toward positive x.",
            "travels toward negative x.",
            "stands still.",
            "travels only if the frequency is zero.",
        ],
        0,
        r"A fixed value of \(x - vt\) moves toward larger \(x\) as \(t\) grows. The form \(x + vt\) moves toward negative \(x\). A snapshot shows the shape. It does not by itself say the speed.",
        wave_snap("shape moving", "one snapshot of a traveling wave"),
        "One cycle of a wave on a horizontal axis. No speed is written.",
    )
    ans = 0.50 * 24
    b.num(
        1,
        r"A traveling wave has wavelength \(0.50\,\mathrm{m}\) and frequency \(24\,\mathrm{Hz}\). The figure shows one wavelength. Enter the wave speed.",
        ans,
        "m/s",
        f"The speed is the frequency times the wavelength, \(24\\times 0.50\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Dividing the frequency by the wavelength would not be a speed.",
        wave_snap("0.50 m", "a wavelength of 0.50 meters"),
        "One cycle labeled 0.50 meters. No speed is written.",
    )
    b.order(
        1,
        r"The speed of a traveling wave is being computed from its wavelength and its frequency. Put the steps in order.",
        [
            "Read the wavelength.",
            "Read the frequency.",
            "Multiply the wavelength by the frequency.",
            "Read the product as the wave speed.",
        ],
        r"Both factors have to be identified before they are multiplied. The product of wavelength and frequency is the speed. Either factor alone is not.",
    )
    ans = 2 * math.pi / 0.40
    b.num(
        2,
        r"A traveling wave has wavelength \(0.40\,\mathrm{m}\). Enter the wave number \(k = 2\pi/\lambda\), in radians per meter.",
        ans,
        "rad/m",
        f"\\(k = 2\\pi/0.40\\), which equals \\({show(ans)}\\,\\mathrm{{rad/m}}\\). The wavelength itself is not the wave number.",
        wave_snap("0.40 m", "wavelength 0.40 meters"),
        "One cycle labeled 0.40 meters. No wave number is written.",
    )
    b.sym(
        2,
        r"A traveling wave has frequency f and wavelength lam. Enter the wave speed using the names f and lam.",
        "f*lam",
        {"f": (1.0, 80.0), "lam": (0.05, 4.0)},
        r"The speed is the frequency times the wavelength. Dividing them produces a quantity that is not a speed.",
        alternates=["lam*f"],
    )
    b.mc(
        2,
        r"The figure's wave depends on \(x + vt\), with \(v\) positive. The wave travels",
        [
            "toward positive x.",
            "toward negative x.",
            "up and down, with no horizontal travel of the pattern.",
            "toward positive x only when the amplitude is positive.",
        ],
        1,
        r"A fixed value of \(x + vt\) moves toward smaller \(x\) as time increases. The pattern travels toward negative \(x\). The sign of the amplitude does not choose the direction.",
        wave_snap("x + v t", "a wave whose argument is x plus v t"),
        "One cycle labeled as depending on x plus v t. No direction arrow is drawn.",
    )
    ans = 20 / 5.0
    b.num(
        3,
        r"A wave on a string is \(y = 0.030\cos(5.0 x - 20 t)\), with \(x\) in meters, \(t\) in seconds, and \(y\) in meters. Enter the wave speed.",
        ans,
        "m/s",
        f"The form \\(\\cos(kx - \\omega t)\\) has \\(k = 5.0\\,\\mathrm{{rad/m}}\\) and \\(\\omega = 20\\,\\mathrm{{rad/s}}\\). The speed is \\(\\omega/k = 20/5.0\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The wave travels toward positive \(x\).",
        wave_snap("5x - 20t", "the argument 5 x minus 20 t"),
        "One cycle labeled 5 x minus 20 t. No speed is written.",
    )
    b.find_error(
        3,
        r"Someone is describing a traveling wave. Exactly one step is false.",
        [
            "The wave speed is the frequency times the wavelength.",
            "A wave that depends on \(x - vt\) travels toward positive x.",
            "The wave number \(k\) is \(2\\pi\) divided by the wavelength.",
            "The wave speed is the frequency divided by the wavelength.",
        ],
        3,
        r"Frequency divided by wavelength is not a speed. Frequency times wavelength is. The direction of \(x - vt\) and the definition of \(k\) are the other steps.",
        reasons=[
            "The speed is the frequency times the wavelength, not the frequency divided by the wavelength.",
            "A wave \(x - vt\) travels toward negative x.",
            "The wave number equals the wavelength.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"As a transverse wave passes, a point of the medium",
        [
            "travels with the crest to the far end of the medium.",
            "oscillates, while the pattern travels.",
            "stays at rest, because the wave carries no motion.",
            "moves at the wave speed in the direction of travel.",
        ],
        1,
        r"The pattern travels at the wave speed. A point of the medium oscillates about its equilibrium position. It does not surf along with the crest.",
    )
    ans = 6.0 / 2.5
    b.num(
        4,
        r"A crest travels at \(2.5\,\mathrm{m/s}\). Enter the time for that crest to move \(6.0\,\mathrm{m}\).",
        ans,
        "s",
        f"Time is distance over speed, \(6.0/2.5\), which equals \\({show(ans)}\\,\\mathrm{{s}}\\). Multiplying the distance by the speed would not be a time.",
        wave_snap("6.0 m", "a crest moving 6.0 meters"),
        "One cycle labeled 6.0 meters. No travel time is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about a traveling wave.",
        [
            r"The speed equals frequency times wavelength.",
            r"The form \(\cos(kx - \omega t)\) travels toward positive \(x\).",
            "The medium travels with the crest.",
            r"The wave number \(k\) equals the wavelength.",
        ],
        [0, 1],
        r"Speed is frequency times wavelength, and \(kx - \omega t\) travels toward positive \(x\). The medium oscillates in place. The wave number is \(2\pi\) over the wavelength, not the wavelength.",
        preview=p,
    )
    b.mc(
        4,
        r"The frequency is doubled and the wavelength is held fixed. The wave speed",
        [
            "is unchanged.",
            "doubles.",
            "is cut in half.",
            "is multiplied by four.",
        ],
        1,
        r"The speed is the frequency times the wavelength. Doubling the frequency at fixed wavelength doubles the speed. On a string the speed is usually fixed by the string, and then the wavelength would change instead. This question holds the wavelength fixed.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_string(token):
    sid = "wave-speed-string"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A pulse travels on the string in the figure. The speed of the pulse",
        [
            r"is the square root of the tension divided by the mass per length.",
            "is the tension divided by the mass per length.",
            "grows with the height of the pulse.",
            "equals the frequency times the mass per length.",
        ],
        0,
        r"Tension pulls the pulse forward and the mass per length resists. The speed is the square root of their ratio. The height of the pulse does not enter. The ratio without the square root is a squared speed.",
        string_fig("tension", "mass per length", "a string under tension"),
        "A string with a tension arrow and a mass-per-length caption. No speed is written.",
    )
    ans = math.sqrt(64 / 0.040)
    b.num(
        1,
        r"A string is under tension \(64\,\mathrm{N}\) and has mass per length \(0.040\,\mathrm{kg/m}\). The figure shows the string. Enter the wave speed.",
        ans,
        "m/s",
        f"\\(v = \\sqrt{{T/\\mu}} = \\sqrt{{64/0.040}} = \\sqrt{{1600}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Omitting the square root would leave \(1600\\), which is a squared speed.",
        string_fig("64 N", "0.040 kg/m", "tension 64 newtons and mass per length 0.040"),
        "A string labeled 64 newtons and 0.040 kilograms per meter. No speed is written.",
    )
    b.order(
        1,
        r"The wave speed on a string is being computed from the tension and the mass per length. Put the steps in order.",
        [
            "Divide the tension by the mass per length.",
            "Take the square root of that quotient.",
            "Read the root as the wave speed.",
        ],
        r"The ratio has to exist before its square root is taken. The root, not the ratio, is the speed.",
    )
    ans = math.sqrt(45 / 0.020)
    b.num(
        2,
        r"A string has mass \(0.080\,\mathrm{kg}\) and length \(4.0\,\mathrm{m}\), and the tension is \(45\,\mathrm{N}\). Enter the wave speed.",
        ans,
        "m/s",
        f"The mass per length is \(0.080/4.0 = 0.020\\,\\mathrm{{kg/m}}\\). Then \\(v = \\sqrt{{45/0.020}} = \\sqrt{{2250}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\).",
        string_fig("45 N", "0.080 kg", "mass 0.080 kilograms and tension 45 newtons"),
        "A string labeled tension 45 newtons and mass 0.080 kilograms. No speed is written.",
    )
    b.sym(
        2,
        r"A string is under tension Tension and has mass per length mu. Enter the wave speed using the names Tension and mu.",
        "sqrt(Tension/mu)",
        {"Tension": (5.0, 80.0), "mu": (0.005, 0.08)},
        r"The speed is the square root of tension over mass per length. The ratio without the square root is not a speed.",
        alternates=["(Tension/mu)**(1/2)"],
    )
    b.mc(
        2,
        r"The tension in the figure is doubled. The mass per length stays the same. The wave speed",
        [
            "doubles.",
            r"is multiplied by \(\sqrt{2}\).",
            "is unchanged.",
            "is cut in half.",
        ],
        1,
        r"The speed is the square root of tension over mass per length. Doubling the tension multiplies the speed by the square root of 2, not by 2.",
        string_fig("tension doubled", "same string", "the same string with a larger tension"),
        "A string whose tension arrow is marked as doubled. No speed is written.",
    )
    ans = (25 ** 2) * 0.016
    b.num(
        3,
        r"A string has mass per length \(0.016\,\mathrm{kg/m}\). The wave speed should be \(25\,\mathrm{m/s}\). Enter the tension that produces that speed.",
        ans,
        "N",
        f"\\(T = \\mu v^2 = 0.016\\times 25^2 = 0.016\\times 625\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). Using \(v\) to the first power would not be a force.",
        string_fig("25 m/s", "0.016 kg/m", "the target speed"),
        "A string labeled 25 meters per second and 0.016 kilograms per meter. No tension is written.",
    )
    b.find_error(
        3,
        r"Someone is describing the speed of a wave on a string. Exactly one step is false.",
        [
            "The speed is the square root of the tension divided by the mass per length.",
            "Mass per length is the string's mass divided by its length.",
            "A larger tension at the same mass per length raises the speed.",
            "The speed equals the tension divided by the mass per length, with no square root.",
        ],
        3,
        r"The ratio of tension to mass per length is a squared speed. The speed is its square root. The definition of mass per length and the effect of a larger tension are the other steps.",
        reasons=[
            "The speed is the square root of that ratio, not the ratio itself.",
            "A larger tension lowers the speed.",
            "Mass per length is the mass times the length.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A heavier string, larger mass per length, is put under the same tension. The wave speed",
        [
            "increases.",
            "decreases.",
            "stays the same, because the tension did not change.",
            "becomes equal to the tension.",
        ],
        1,
        r"The mass per length is in the denominator under the square root. A larger value lowers the speed. Tension alone does not set the speed.",
    )
    ans = 12 / math.sqrt(36 / 0.009)
    b.num(
        4,
        r"A string of length \(12\,\mathrm{m}\) is under tension \(36\,\mathrm{N}\) and has mass per length \(0.0090\,\mathrm{kg/m}\). Enter the time for a pulse to travel the length of the string.",
        ans,
        "s",
        f"The speed is \\(\\sqrt{{36/0.0090}} = \\sqrt{{4000}}\\). The time is \(12\) divided by that speed, which equals \\({show(ans)}\\,\\mathrm{{s}}\\).",
        string_fig("36 N", "0.0090 kg/m", "the string"),
        "A string labeled tension 36 newtons and 0.0090 kilograms per meter. No travel time is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about the speed of a wave on a string.",
        [
            r"The speed is \(\sqrt{T/\mu}\).",
            "Doubling the tension doubles the speed.",
            "A larger mass per length, at the same tension, lowers the speed.",
            "The speed grows with the amplitude of the pulse.",
        ],
        [0, 2],
        r"The speed is the square root of tension over mass per length, so a heavier string is slower. Doubling the tension multiplies the speed by \(\sqrt{2}\). The amplitude does not enter.",
        preview=p,
    )
    b.mc(
        4,
        r"In this model, the wave speed on a string depends on",
        [
            "the frequency and the amplitude.",
            "the tension and the mass per length.",
            "the amplitude only.",
            "the color of the string.",
        ],
        1,
        r"The speed is fixed by the tension and the mass per length. Frequency and amplitude do not appear. A different frequency on the same string changes the wavelength, not this speed.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_super(token):
    sid = "wave-superposition"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Two waves occupy the same medium. The figure shows both pulses on one line. The displacement of the medium is",
        [
            "the sum of the two displacements.",
            "the larger of the two displacements.",
            "the product of the two displacements.",
            "the difference of the wavelengths.",
        ],
        0,
        r"Superposition adds the displacements. A crest plus a crest is a taller crest. A crest plus a trough is a smaller result. The waves do not multiply, and they do not discard the smaller one.",
        two_pulses("one", "two", "two pulses on one line"),
        "Two pulses on one line. No combined height is written.",
    )
    ans = 0.040 + 0.025
    b.num(
        1,
        r"Two waves of amplitudes \(0.040\,\mathrm{m}\) and \(0.025\,\mathrm{m}\) meet in phase. The figure shows the two pulses. Enter the resulting amplitude.",
        ans,
        "m",
        f"In phase, the amplitudes add: \(0.040 + 0.025\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Subtracting would be the opposite-phase result.",
        two_pulses("0.040 m", "0.025 m", "two in-phase amplitudes"),
        "Two pulses labeled 0.040 meters and 0.025 meters. No sum is written.",
    )
    b.order(
        1,
        r"The resulting amplitude of two in-phase waves is being computed. Put the steps in order.",
        [
            "Read the first amplitude.",
            "Add the second amplitude to it.",
            "Read the sum as the resulting amplitude.",
        ],
        r"The first amplitude has to be in hand before the second is added. The sum, not either amplitude alone, is the in-phase result.",
    )
    ans = 0.090 - 0.035
    b.num(
        2,
        r"Two waves of amplitudes \(0.090\,\mathrm{m}\) and \(0.035\,\mathrm{m}\) meet opposite in phase. Enter the resulting amplitude.",
        ans,
        "m",
        f"Opposite phase subtracts the amplitudes: \(0.090 - 0.035\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Adding them would describe the in-phase meeting.",
        two_pulses("0.090 m", "0.035 m", "opposite phase"),
        "Two pulses labeled 0.090 meters and 0.035 meters. No resulting amplitude is written.",
    )
    b.sym(
        2,
        r"Two waves meet in phase. Their amplitudes are A1 and A2. Enter the resulting amplitude using the names A1 and A2.",
        "A1+A2",
        {"A1": (0.01, 0.2), "A2": (0.01, 0.2)},
        r"In phase, the displacements have the same sign, so the amplitudes add. The difference would be the opposite-phase result.",
        alternates=["A2+A1"],
    )
    b.mc(
        2,
        r"The two pulses in the figure have equal amplitudes and meet opposite in phase. The resulting displacement",
        [
            "is twice one amplitude.",
            "equals one of the amplitudes.",
            "is zero.",
            "equals the wavelength.",
        ],
        2,
        r"Equal amplitudes with opposite signs cancel. The result is zero at that meeting. Each wave continues afterward with its own amplitude.",
        two_pulses("equal", "opposite", "equal pulses opposite in phase"),
        "Two pulses of equal height, marked as opposite in phase. No result is written.",
    )
    ans = 0.050 - 0.020
    b.num(
        3,
        r"Two coherent sources of the same frequency are in phase with each other. They emit waves of amplitudes \(0.050\,\mathrm{m}\) and \(0.020\,\mathrm{m}\). The path difference at a point is \(1.5\) wavelengths. Enter the resulting amplitude at that point.",
        ans,
        "m",
        f"The sources are in phase, and a path difference of \(1.5\) wavelengths is a half-integer, so the waves meet opposite in phase. The resulting amplitude is \(0.050 - 0.020\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\).",
        two_pulses("0.050 m", "0.020 m", "path difference 1.5 wavelengths"),
        "Two pulses labeled 0.050 meters and 0.020 meters. No resulting amplitude is written.",
    )
    b.find_error(
        3,
        r"Someone is combining two waves. Exactly one step is false.",
        [
            "The displacements of two waves on the same medium add.",
            "In phase, the resulting amplitude is the sum of the amplitudes.",
            "The sources are in phase. A path difference of one half wavelength then puts equal-frequency waves opposite in phase.",
            "Opposite in phase, the resulting amplitude is the sum of the amplitudes.",
        ],
        3,
        r"Opposite phase subtracts the amplitudes. It does not add them. Adding displacements, the in-phase sum, and the half-wavelength path for sources that start in phase are the other steps.",
        reasons=[
            "Opposite phase uses the difference of the amplitudes, not the sum.",
            "A half-wavelength path difference is constructive.",
            "Displacements do not add.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Two coherent sources of equal frequency are in phase with each other. A path difference of two wavelengths gives",
        [
            "complete cancellation, whatever the amplitudes.",
            "a meeting in phase.",
            "a meeting opposite in phase.",
            "a phase difference of one quarter cycle.",
        ],
        1,
        r"The sources start in phase, so a whole number of wavelengths of path difference brings the waves back into phase. Cancellation wants a half-integer number of wavelengths, and equal amplitudes.",
    )
    ans = math.sqrt(0.030 ** 2 + 0.040 ** 2 + 2 * 0.030 * 0.040 * 0.5)
    b.num(
        4,
        r"Two waves of the same frequency have amplitudes \(0.030\,\mathrm{m}\) and \(0.040\,\mathrm{m}\), and they differ in phase by \(60^\circ\). Enter the resulting amplitude.",
        ans,
        "m",
        f"\\(A = \\sqrt{{A_1^2 + A_2^2 + 2 A_1 A_2\\cos 60^\\circ}}\\). Cosine of \(60^\\circ\) is \(1/2\), so the sum inside the root is \(0.000900 + 0.001600 + 0.001200 = 0.003700\). The amplitude equals \\({show(ans)}\\,\\mathrm{{m}}\\).",
        two_pulses("0.030 m", "0.040 m", "phase difference 60 degrees"),
        "Two pulses labeled 0.030 meters and 0.040 meters. No resulting amplitude is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about superposition.",
        [
            "The displacement is the sum of the individual displacements.",
            "In phase, amplitudes add.",
            "Opposite in phase, amplitudes add.",
            "When the sources are in phase, a path difference of one wavelength puts equal-frequency waves opposite in phase.",
        ],
        [0, 1],
        r"Displacements add, and in-phase amplitudes add. Opposite phase subtracts. When the sources start in phase, one wavelength of path difference is a whole cycle, so the waves meet in phase, not opposite.",
        preview=p,
    )
    b.mc(
        4,
        r"After two pulses pass through each other on a string, each pulse",
        [
            "has been destroyed by the meeting.",
            "keeps the shape and speed it had.",
            "stops at the meeting point.",
            "doubles its amplitude permanently.",
        ],
        1,
        r"Superposition is linear. The pulses add while they overlap and then continue, each with the shape and speed it had. The meeting does not destroy them.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_stand(token):
    sid = "standing-waves"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Two equal traveling waves move in opposite directions. The figure shows the resulting pattern. A node",
        [
            "stays at zero displacement.",
            "oscillates with the largest amplitude.",
            "travels at the wave speed.",
            "is spaced one wavelength from the next node.",
        ],
        0,
        r"A node is a point that the two waves always cancel, so it stays at zero. An antinode oscillates with the largest amplitude. Neighboring nodes are half a wavelength apart, and the pattern does not travel.",
        standing_fig("nodes marked", "a standing pattern with nodes marked"),
        "A standing wave with nodes marked. No spacing is written as a number.",
    )
    ans = 1.20 / 2
    b.num(
        1,
        r"The traveling waves that form a standing wave each have wavelength \(1.20\,\mathrm{m}\). The figure shows the pattern. Enter the distance between neighboring nodes.",
        ans,
        "m",
        f"Neighboring nodes are half a wavelength apart: \(1.20/2\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). The full wavelength would land on the next node but one.",
        standing_fig("wavelength 1.20 m", "a standing wave from wavelength 1.20 meters"),
        "A standing wave captioned with wavelength 1.20 meters. The node spacing is not written as a number.",
    )
    b.order(
        1,
        r"The distance between neighboring nodes is being computed. Put the steps in order.",
        [
            "Read the wavelength of the traveling waves.",
            "Divide that wavelength by 2.",
            "Read the quotient as the distance between neighboring nodes.",
        ],
        r"The wavelength has to be identified before it is halved. The half, not the wavelength, is the node spacing.",
    )
    ans = (20 / 50) / 2
    b.num(
        2,
        r"A standing wave is built from traveling waves of frequency \(50\,\mathrm{Hz}\) and speed \(20\,\mathrm{m/s}\). Enter the distance between neighboring nodes.",
        ans,
        "m",
        f"The wavelength is \(v/f = 20/50 = 0.40\\,\\mathrm{{m}}\\). Neighboring nodes are half of that, \\({show(ans)}\\,\\mathrm{{m}}\\).",
        standing_fig("20 m/s", "speed 20 meters per second"),
        "A standing wave labeled 20 meters per second. No node spacing is written.",
    )
    b.sym(
        2,
        r"The traveling waves in a standing pattern have wavelength lam. Enter the distance between neighboring nodes using the name lam.",
        "lam/2",
        {"lam": (0.1, 4.0)},
        r"Nodes are half a wavelength apart. The full wavelength is the distance across two of those gaps.",
        alternates=["0.5*lam"],
    )
    b.mc(
        2,
        r"In the standing pattern of the figure, an antinode",
        [
            "stays at zero displacement.",
            "oscillates with a larger amplitude than a neighboring ordinary point.",
            "travels from one end of the string to the other.",
            "is a node that has been renamed.",
        ],
        1,
        r"An antinode is a point of maximum amplitude. It oscillates in place. A node is the point that stays at zero. The pattern itself does not travel.",
        standing_fig("antinodes between nodes", "nodes and the crests between them"),
        "A standing wave with nodes marked and crests between them. No amplitude is written.",
    )
    ans = 0.72 / 4
    b.num(
        3,
        r"A standing wave is made from traveling waves of wavelength \(0.72\,\mathrm{m}\). Enter the distance from a node to the nearest antinode.",
        ans,
        "m",
        f"The antinode sits halfway between nodes, and the nodes are \(\\lambda/2\) apart, so the distance is \\(\\lambda/4 = 0.72/4\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\).",
        standing_fig("0.72 m", "wavelength 0.72 meters"),
        "A standing wave labeled 0.72 meters. No node-to-antinode distance is written.",
    )
    b.find_error(
        3,
        r"Someone is describing a standing wave. Exactly one step is false.",
        [
            "Equal opposite traveling waves leave a pattern that does not travel.",
            "A node stays at zero displacement.",
            "Neighboring nodes are half a wavelength apart.",
            "Neighboring nodes are one wavelength apart.",
        ],
        3,
        r"Neighboring nodes are half a wavelength apart, not one wavelength. The standing sum, the node that stays at zero, and the half-wavelength spacing are the other steps. The false step contradicts that spacing.",
        reasons=[
            "Neighboring nodes are half a wavelength apart, not one wavelength.",
            "A node oscillates with the largest amplitude.",
            "The pattern travels at the wave speed.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Between two neighboring nodes, at one moment, the string",
        [
            "moves in opposite directions on the two sides of the segment.",
            "moves together, all of that segment in the same direction.",
            "is permanently at rest.",
            "has a node in the middle of every such segment.",
        ],
        1,
        r"The factor \(\cos(kx)\) does not change sign between neighboring nodes, so that whole segment moves together. The sign flips across a node. The midpoint of the segment is an antinode, not a node.",
    )
    ans = 2 * 0.012
    b.num(
        4,
        r"Each of the two traveling waves that form a standing wave has amplitude \(0.012\,\mathrm{m}\). Enter the amplitude at an antinode.",
        ans,
        "m",
        f"The antinode amplitude is twice one traveling amplitude, \(2\\times 0.012\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Reporting \(0.012\\,\\mathrm{{m}}\\) would be one traveling wave alone.",
        standing_fig("0.012 m", "one traveling amplitude"),
        "A standing wave labeled 0.012 meters. No antinode amplitude is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about a standing wave made from two equal opposite traveling waves.",
        [
            "A node stays at zero displacement.",
            r"Neighboring nodes are \(\lambda/2\) apart.",
            "The pattern travels at the wave speed.",
            "An antinode amplitude equals one traveling amplitude.",
        ],
        [0, 1],
        r"Nodes stay at zero and are half a wavelength apart. The pattern does not travel. An antinode amplitude is twice one traveling amplitude.",
        preview=p,
    )
    b.mc(
        4,
        r"Across a node, the two sides of the string",
        [
            "move in the same direction at the same moment.",
            "move in opposite directions at the same moment.",
            "are both permanently at rest.",
            "are both antinodes.",
        ],
        1,
        r"The standing-wave factor changes sign at a node, so the two sides move opposite each other. Only the node itself stays at zero. The antinodes are a quarter wavelength away.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_harm(token):
    sid = "string-harmonics"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A string is fixed at both ends. The figure shows the longest standing wave that fits. That fundamental has",
        [
            "one half-wavelength in the length of the string.",
            "one full wavelength in the length of the string.",
            "a node at the midpoint and nowhere else.",
            "an antinode at each end.",
        ],
        0,
        r"Each end is a node. The longest pattern puts one antinode in the middle and half a wavelength along the string. A full wavelength would be the second harmonic. The ends cannot be antinodes.",
        string_loops(1, "fixed ends", "the fundamental on a string fixed at both ends"),
        "A string fixed at both ends with one half-wavelength between them. No frequency is written.",
    )
    ans = 30 / (2 * 0.75)
    b.num(
        1,
        r"A string of length \(0.75\,\mathrm{m}\) carries waves at \(30\,\mathrm{m/s}\). The figure shows the fundamental. Enter the fundamental frequency.",
        ans,
        "Hz",
        f"The fundamental wavelength is \(2L = 1.50\\,\\mathrm{{m}}\). The frequency is \(v/(2L) = 30/1.50\), which equals \\({show(ans)}\\,\\mathrm{{Hz}}\\).",
        string_loops(1, "L = 0.75 m", "a fundamental fit on a 0.75 meter string"),
        "A string of length 0.75 meters with one half-wavelength between the ends. No frequency is written.",
    )
    b.order(
        1,
        r"The frequency of harmonic number n on a string fixed at both ends is being computed. Put the steps in order.",
        [
            "Multiply the length by 2.",
            "Divide the wave speed by that product.",
            "Multiply the quotient by the harmonic number.",
            "Read the result as the frequency of that harmonic.",
        ],
        r"Twice the length is the fundamental wavelength, and the speed divided by it is the fundamental frequency. The harmonic number multiplies that frequency, so it comes after the division.",
    )
    ans = 3 * 36 / (2 * 0.60)
    b.num(
        2,
        r"A string of length \(0.60\,\mathrm{m}\) carries waves at \(36\,\mathrm{m/s}\). Enter the frequency of the third harmonic.",
        ans,
        "Hz",
        f"The fundamental is \(36/(2\\times 0.60) = 30\\,\\mathrm{{Hz}}\). The third harmonic is three times that, \\({show(ans)}\\,\\mathrm{{Hz}}\\).",
        string_loops(3, "0.60 m", "three loops on 0.60 meters"),
        "A string with three loops, labeled 0.60 meters. No frequency is written.",
    )
    b.sym(
        2,
        r"A string of length L is fixed at both ends and carries waves at speed v. The harmonic number is n. Enter the frequency using the names n, v, and L.",
        "n*v/(2*L)",
        {"n": (1.0, 8.0), "v": (5.0, 80.0), "L": (0.2, 3.0)},
        r"The string holds n half-wavelengths, so the frequency is n times v over 2L. Dropping the 2 would give the frequency of a pattern whose wavelength equals the length.",
        alternates=["0.5*n*v/L"],
    )
    b.mc(
        2,
        r"Which harmonic numbers can a string fixed at both ends support?",
        [
            "Only the odd numbers.",
            "Only the even numbers.",
            "Every positive integer.",
            "Only n = 1.",
        ],
        2,
        r"Every whole number of half-wavelengths fits between two nodes. Both odd and even n occur. A pipe closed at one end is the case that keeps only the odds. This string is fixed at both ends.",
        string_loops(2, "second harmonic", "two half-wavelengths on a string"),
        "A string with two half-wavelengths between fixed ends. No frequency is written.",
    )
    ans = math.sqrt(20 / 0.005) / (2 * 0.80)
    b.num(
        3,
        r"A string of length \(0.80\,\mathrm{m}\) has mass per length \(0.0050\,\mathrm{kg/m}\) and tension \(20\,\mathrm{N}\). Enter the fundamental frequency.",
        ans,
        "Hz",
        f"The speed is \\(\\sqrt{{20/0.0050}} = \\sqrt{{4000}}\\). The fundamental frequency is that speed divided by \(2\\times 0.80\), which equals \\({show(ans)}\\,\\mathrm{{Hz}}\\).",
        string_fig("20 N", "0.0050 kg/m", "tension 20 newtons"),
        "A string labeled tension 20 newtons and 0.0050 kilograms per meter. No frequency is written.",
    )
    b.find_error(
        3,
        r"Someone is describing a string fixed at both ends. Exactly one step is false.",
        [
            "The string fits a whole number of half-wavelengths.",
            "The fundamental wavelength is twice the length.",
            "The nth frequency is n times the fundamental frequency.",
            "The fundamental wavelength equals the length of the string.",
        ],
        3,
        r"The fundamental fits one half-wavelength into the length, so the wavelength is twice the length. Setting it equal to the length is the second harmonic's wavelength. The half-wavelength count, the doubled length, and the factor of n are the other steps.",
        reasons=[
            "The fundamental wavelength is twice the length, not the length.",
            "Even harmonic numbers are forbidden.",
            "The nth frequency is not n times the fundamental.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The second harmonic on a string fixed at both ends has",
        [
            "no node except the two ends.",
            "a node at the midpoint, as the figure shows.",
            "antinodes at both ends.",
            "a wavelength equal to the length of the string times 2.",
        ],
        1,
        r"Two half-wavelengths fill the string, so there is a node at the midpoint as well as at the ends. The wavelength equals the length, not twice the length. The ends are nodes.",
        string_loops(2, "node at the middle", "the second harmonic"),
        "A string with a node at each end and a node at the midpoint. No frequency is written.",
    )
    ans = 200 / 40
    b.num(
        4,
        r"The fundamental frequency of a string is \(40\,\mathrm{Hz}\), and a higher mode of the same string is heard at \(200\,\mathrm{Hz}\). Enter the harmonic number of that higher mode.",
        ans,
        "(unitless)",
        f"The harmonic number is the frequency divided by the fundamental, \(200/40\), which equals \\({show(ans)}\\). That is the fifth harmonic.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about a string fixed at both ends.",
        [
            r"The fundamental frequency is \(v/(2L)\).",
            "Every positive integer is an allowed harmonic number.",
            "The fundamental wavelength equals the length.",
            "The ends are antinodes.",
        ],
        [0, 1],
        r"The fundamental is \(v/(2L)\), and every positive integer n fits. The fundamental wavelength is \(2L\), not \(L\). The ends are nodes.",
        preview=p,
    )
    b.mc(
        4,
        r"The tension is doubled and the length and the mass per length stay the same. Every harmonic frequency",
        [
            "doubles.",
            r"is multiplied by \(\sqrt{2}\).",
            "is unchanged.",
            "is cut in half.",
        ],
        1,
        r"The wave speed is the square root of tension over mass per length, and every frequency is proportional to that speed. Doubling the tension multiplies the speed, and every frequency, by \(\sqrt{2}\).",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_sound(token):
    sid = "sound-waves"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Sound in air, as the figure suggests with wavefronts leaving a source, is",
        [
            "a longitudinal pressure wave, with compressions and rarefactions.",
            "a transverse wave on a string.",
            "a wave that travels in a vacuum at the speed set by the tension.",
            "a standing wave only.",
        ],
        0,
        r"Air oscillates along the direction the sound travels, bunching into compressions and spreading into rarefactions. It is not a sideways string wave, and it needs a medium. A traveling sound wave is not required to be standing.",
        speaker("in air", "wavefronts leaving a source"),
        "A source with wavefronts leaving it. No wavelength is written.",
    )
    ans = 343 / 512
    b.num(
        1,
        r"A tuning source emits \(512\,\mathrm{Hz}\) into air where the sound speed is \(343\,\mathrm{m/s}\). The figure marks the frequency. Enter the wavelength.",
        ans,
        "m",
        f"The wavelength is the speed divided by the frequency, \(343/512\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Multiplying the speed by the frequency would not be a length.",
        speaker("512 Hz", "a source at 512 hertz"),
        "A source labeled 512 hertz. No wavelength is written.",
    )
    b.order(
        1,
        r"The wavelength of a sound is being computed from the speed in the medium and the frequency. Put the steps in order.",
        [
            "Read the speed in the medium.",
            "Divide that speed by the frequency.",
            "Read the quotient as the wavelength.",
        ],
        r"The speed has to be identified before the frequency divides it. The quotient is the wavelength.",
    )
    ans = 345 / 0.75
    b.num(
        2,
        r"Sound of wavelength \(0.75\,\mathrm{m}\) travels at \(345\,\mathrm{m/s}\) in a gas. Enter the frequency.",
        ans,
        "Hz",
        f"The frequency is the speed divided by the wavelength, \(345/0.75\), which equals \\({show(ans)}\\,\\mathrm{{Hz}}\\).",
        speaker("0.75 m", "wavelength 0.75 meters"),
        "A source and sound rays labeled 0.75 meters. No frequency is written.",
    )
    b.sym(
        2,
        r"Sound travels at speed vsnd in a medium and has frequency f. Enter the wavelength using the names vsnd and f.",
        "vsnd/f",
        {"vsnd": (200.0, 400.0), "f": (50.0, 2000.0)},
        r"The wavelength is the speed divided by the frequency. The product of speed and frequency is not a length.",
        alternates=["vsnd*f**(-1)"],
    )
    b.mc(
        2,
        r"In a given still medium, raising the frequency of a sound, as the source in the figure does,",
        [
            "raises the wave speed.",
            "shortens the wavelength and leaves the speed unchanged.",
            "lengthens the wavelength and raises the speed.",
            "stops the wave, because the medium cannot respond.",
        ],
        1,
        r"The speed is set by the medium. A higher frequency at that same speed means a shorter wavelength, because \(v = f\lambda\).",
        speaker("higher frequency", "the same medium"),
        "A source marked as a higher frequency in the same medium. No wavelength is written.",
    )
    ans = 2 * 510 / 340
    b.num(
        3,
        r"A wall is \(510\,\mathrm{m}\) away. Sound travels at \(340\,\mathrm{m/s}\) in the air. Enter the time for a sound to go to the wall and back.",
        ans,
        "s",
        f"The round trip is \(2\\times 510 = 1020\\,\\mathrm{{m}}\). Divided by \(340\\,\\mathrm{{m/s}}\) the time equals \\({show(ans)}\\,\\mathrm{{s}}\\). The one-way time would be half of that.",
        speaker("510 m", "a wall 510 meters away"),
        "A source labeled 510 meters. No echo time is written.",
    )
    b.find_error(
        3,
        r"Someone is describing sound in air. Exactly one step is false.",
        [
            "Sound in a fluid is a longitudinal pressure wave.",
            "The speed is set by the medium.",
            "The wavelength is the speed divided by the frequency.",
            "The speed in air is the square root of a string tension divided by a mass per length.",
        ],
        3,
        r"The string formula does not set the speed of sound in air. The air's own properties do. The longitudinal character, the medium setting the speed, and the wavelength relation are the other steps.",
        reasons=[
            "The string formula does not set the speed of sound in air.",
            "Sound in air is transverse.",
            "The wavelength is the frequency divided by the speed.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The particles of the air in a sound wave",
        [
            "travel with the wave all the way to the listener.",
            "oscillate along the direction the wave travels.",
            "oscillate perpendicular to the direction the wave travels.",
            "remain at rest, because pressure does not move matter.",
        ],
        1,
        r"Sound in a fluid is longitudinal. Each bit of air oscillates along the direction of travel, forming compressions and rarefactions. The air itself is not carried to the listener.",
    )
    ans = math.sqrt(1.50e5 / 1.25)
    b.num(
        4,
        r"A gas has bulk modulus \(1.50\times 10^5\,\mathrm{Pa}\) and density \(1.25\,\mathrm{kg/m^3}\). Enter the speed of sound given by the square root of bulk modulus over density.",
        ans,
        "m/s",
        f"\\(v = \\sqrt{{B/\\rho}} = \\sqrt{{1.50\\times 10^5/1.25}} = \\sqrt{{1.20\\times 10^5}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\).",
        speaker("1.25 kg/m3", "density 1.25 kilograms per cubic meter"),
        "A source labeled density 1.25. No sound speed is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about sound in a fluid.",
        [
            "It is a longitudinal wave.",
            "Its speed is set by the medium.",
            r"Its wavelength is \(v/f\).",
            "It travels in a vacuum.",
        ],
        [0, 1, 2],
        r"Sound in a fluid is longitudinal, the medium sets the speed, and the wavelength is still the speed divided by the frequency. There is no sound in a vacuum, because there is no medium.",
        preview=p,
    )
    b.mc(
        4,
        r"A louder sound of the same frequency, in the same still air, has",
        [
            "a higher speed.",
            "a longer wavelength.",
            "a larger amplitude, and the same speed.",
            "a higher frequency.",
        ],
        2,
        r"Loudness at a fixed frequency is a larger amplitude. The speed stays the speed of the medium, and the wavelength stays \(v/f\). The frequency was stated to be the same.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_intens(token):
    sid = "sound-intensity"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A small source radiates sound equally in every direction. The figure shows two distances from the source. The intensity",
        [
            "is power per area, and it falls as the inverse square of the distance.",
            "is the power, and it does not depend on distance.",
            "falls as the inverse of the distance.",
            "is the decibel level itself.",
        ],
        0,
        r"Intensity is power divided by area. The area of a sphere grows as the square of the radius, so the intensity falls as \(1/r^2\). The decibel level is a logarithm of an intensity ratio, not the intensity.",
        radii_fig("near", "far", "two distances from a source"),
        "A point source and two circles around it. No intensity is written.",
    )
    ans = 1.2 / (4 * math.pi * 3.0 ** 2)
    b.num(
        1,
        r"A source radiates \(1.2\,\mathrm{W}\) equally in every direction. The figure marks a distance of \(3.0\,\mathrm{m}\). Enter the intensity there.",
        ans,
        "W/m^2",
        f"The sphere's area is \\(4\\pi(3.0)^2\\). The intensity is \(1.2\) divided by that area, which equals \\({show(ans)}\\,\\mathrm{{W/m^2}}\\).",
        radii_fig("3.0 m", "source", "a distance of 3.0 meters"),
        "A source and a circle labeled 3.0 meters. No intensity is written.",
    )
    b.order(
        1,
        r"The intensity at a distance from a small source that radiates equally in every direction is being computed. Put the steps in order.",
        [
            "Square the distance from the source.",
            "Multiply that square by \(4\\pi\).",
            "Divide the power by that product.",
            "Read the quotient as the intensity.",
        ],
        r"The squared distance has to exist before \(4\pi\) turns it into the sphere's area. The power is divided by that area, and the quotient is the intensity.",
    )
    ans = 10 * math.log10(2.0e-5 / I0)
    b.num(
        2,
        r"An intensity is \(2.0\times 10^{-5}\,\mathrm{W/m^2}\). Use \(I_0 = 1.00\times 10^{-12}\,\mathrm{W/m^2}\). Enter the intensity level in decibels.",
        ans,
        "dB",
        f"The ratio \(I/I_0\) is \(2.0\\times 10^{{7}}\). Then \\(\\beta = 10\\log_{{10}}(2.0\\times 10^{{7}})\\), which equals \\({show(ans)}\\,\\mathrm{{dB}}\\). A factor of 20 in front of the logarithm would describe an amplitude ratio, not this intensity level.",
        speaker("2.0e-5", "the given intensity"),
        "A source labeled with the given intensity. No decibel level is written.",
    )
    b.sym(
        2,
        r"A source radiates power Power equally in every direction. Enter the intensity at distance r using the names Power and r.",
        "Power/(4*pi*r**2)",
        {"Power": (0.01, 5.0), "r": (0.5, 20.0)},
        r"The power is spread over the sphere \(4\pi r^2\). The intensity is the power divided by that area. Using the area of a circle would drop a factor of 4.",
        alternates=["Power/(4*pi*r*r)"],
    )
    b.mc(
        2,
        r"An intensity level rises by \(10\,\mathrm{dB}\). The intensity",
        [
            "doubles.",
            "is multiplied by 10.",
            "is multiplied by 100.",
            "is unchanged, because decibels are not intensities.",
        ],
        1,
        r"The level is \(10\log_{10}(I/I_0)\). A rise of 10 means the logarithm rose by 1, so the intensity ratio is multiplied by 10. A rise of 20 would multiply the intensity by 100. Doubling the intensity is a rise of about 3 decibels.",
        radii_fig("same place", "+10 dB", "a level change at one place"),
        "A source and a circle, captioned as a 10 decibel rise. No new intensity is written.",
    )
    ans = 4.8e-6 * (2.0 / 6.0) ** 2
    b.num(
        3,
        r"The intensity is \(4.8\times 10^{-6}\,\mathrm{W/m^2}\) at \(2.0\,\mathrm{m}\) from a small source that radiates equally in every direction. Enter the intensity at \(6.0\,\mathrm{m}\).",
        ans,
        "W/m^2",
        f"The distance is tripled, so the intensity is divided by \(3^2 = 9\). Then \(4.8\\times 10^{{-6}}/9\) equals \\({show(ans)}\\,\\mathrm{{W/m^2}}\\).",
        radii_fig("2.0 m", "6.0 m", "two distances from the source"),
        "Two circles labeled 2.0 meters and 6.0 meters. No intensity is written.",
    )
    b.find_error(
        3,
        r"Someone is describing sound intensity. Exactly one step is false.",
        [
            "Intensity is power divided by area.",
            r"For a small source that radiates equally in every direction, the area is the sphere \(4\pi r^2\).",
            r"The intensity level in decibels is 10 times the base-10 logarithm of \(I/I_0\).",
            r"The intensity level in decibels is 20 times the base-10 logarithm of \(I/I_0\).",
        ],
        3,
        r"The intensity level uses a factor of 10, because it is built on intensity. A factor of 20 belongs to an amplitude ratio, since intensity scales as the square of amplitude. The definition of intensity, the sphere, and the factor of 10 are the other steps.",
        reasons=[
            "The intensity level uses a factor of 10, not 20.",
            "Intensity is the power, with no area.",
            "The sphere's area is \(2\\pi r\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The distance from a small source doubles. The intensity",
        [
            "doubles.",
            "is cut in half.",
            "is cut to one quarter.",
            "is unchanged.",
        ],
        2,
        r"Intensity falls as \(1/r^2\). Doubling the distance multiplies \(r^2\) by 4, so the intensity is cut to one quarter. A factor of one half would be the rule for a \(1/r\) falloff.",
    )
    ans = I0 * 10 ** (64 / 10)
    b.num(
        4,
        r"An intensity level is \(64\,\mathrm{dB}\). Use \(I_0 = 1.00\times 10^{-12}\,\mathrm{W/m^2}\). Enter the intensity.",
        ans,
        "W/m^2",
        f"\\(I = I_0\\times 10^{{\\beta/10}} = 1.00\\times 10^{{-12}}\\times 10^{{6.4}}\\), which equals \\({show(ans)}\\,\\mathrm{{W/m^2}}\\).",
        speaker("64 dB", "a level of 64 decibels"),
        "A source labeled 64 decibels. No intensity is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about sound intensity.",
        [
            r"From a small isotropic source, \(I = P/(4\pi r^2)\).",
            r"A rise of \(10\,\mathrm{dB}\) multiplies the intensity by 10.",
            "The decibel level itself falls as \(1/r^2\).",
            r"The intensity level uses \(20\log_{10}(I/I_0)\).",
        ],
        [0, 1],
        r"The inverse-square formula and the factor-of-10 decibel step are the intensity rules. The decibel level is a logarithm, so it does not itself fall as \(1/r^2\). The factor in front of the intensity logarithm is 10, not 20.",
        preview=p,
    )
    b.mc(
        4,
        r"Two incoherent sources produce intensities at one point. The combined intensity is",
        [
            "the sum of the two intensities.",
            "the sum of the two amplitudes, then squared.",
            "the larger intensity only.",
            "the difference of the decibel levels.",
        ],
        0,
        r"Incoherent sources do not hold a fixed phase, so their intensities add. Adding amplitudes is the rule for coherent waves of a locked phase. Decibel levels do not subtract to give an intensity.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_dopp(token):
    sid = "doppler-effect"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows a sound source and an observer in still air. Motion of the source or of the observer",
        [
            "changes the heard frequency. The speed of sound in the air stays the speed set by the air.",
            "changes the speed of sound in the air to the source speed.",
            "cannot change the heard frequency.",
            "changes the frequency only if both move.",
        ],
        0,
        r"The air sets the wave speed. Motion changes how often crests meet the observer, so the heard frequency changes. Either the source or the observer can cause a shift. The wave speed does not become the source speed.",
        doppler_fig("source", "observer", "a source and an observer in still air"),
        "A source and an observer with sound traveling between them. No frequency is written.",
    )
    ans = 480 * (340 + 25) / 340
    b.num(
        1,
        r"A source at rest emits \(480\,\mathrm{Hz}\). An observer moves toward the source at \(25\,\mathrm{m/s}\). The sound speed in still air is \(340\,\mathrm{m/s}\). A listener moving toward the source adds the listener speed in the numerator. The figure shows the observer moving toward the source. Enter the heard frequency.",
        ans,
        "Hz",
        f"\\(f' = 480\\,(340+25)/340\\), which equals \\({show(ans)}\\,\\mathrm{{Hz}}\\). Subtracting the observer speed would describe motion away from the source.",
        doppler_fig("at rest", "25 m/s toward", "an observer moving toward a source at rest"),
        "A source at rest and an observer marked 25 meters per second toward the source. No heard frequency is written.",
    )
    b.order(
        1,
        r"The heard frequency is being computed for a source at rest and an observer moving toward the source. Put the steps in order.",
        [
            "Add the observer's speed to the sound speed.",
            "Divide that sum by the sound speed.",
            "Multiply the ratio by the source frequency.",
            "Read the product as the heard frequency.",
        ],
        r"The toward-speed is added before the sound speed divides the sum. That ratio multiplies the source frequency, and the product is what is heard.",
    )
    ans = 600 * 340 / (340 - 20)
    b.num(
        2,
        r"An observer is at rest. A source emitting \(600\,\mathrm{Hz}\) moves toward the observer at \(20\,\mathrm{m/s}\). The sound speed is \(340\,\mathrm{m/s}\). A source moving toward the observer subtracts the source speed in the denominator. Enter the heard frequency.",
        ans,
        "Hz",
        f"\\(f' = 600\\times 340/(340-20)\\), which equals \\({show(ans)}\\,\\mathrm{{Hz}}\\). Adding the source speed in the denominator would describe a source moving away.",
        doppler_fig("600 Hz", "at rest", "source moving toward a listener at rest"),
        "A source labeled 600 hertz and a listener labeled at rest. No heard frequency is written.",
    )
    b.sym(
        2,
        r"The source frequency is f and the sound speed is v. The observer moves toward the source at speed vo, and the source moves toward the observer at speed vs. All four names are positive. Enter the heard frequency using the names f, v, vo, and vs.",
        "f*(v+vo)/(v-vs)",
        {"f": (100.0, 2000.0), "v": (300.0, 360.0), "vo": (0.0, 40.0), "vs": (0.0, 40.0)},
        r"Toward the source, the observer speed is added in the numerator. Toward the observer, the source speed is subtracted in the denominator. Both signs follow those directions.",
        alternates=["(f*(v+vo))/(v-vs)"],
    )
    b.mc(
        2,
        r"A source moves toward a stationary observer at speed u. Separately, an observer moves toward a stationary source at the same speed u. The sound speed is v. The higher heard frequency is",
        [
            "the case of the moving source.",
            "the case of the moving observer.",
            "the same in both cases.",
            "neither. Both leave the frequency unchanged.",
        ],
        0,
        r"The moving source gives \(f v/(v-u)\). The moving observer gives \(f(v+u)/v\). Because \(v^2 > (v-u)(v+u)\), the moving-source factor is larger. The two shifts are not equal.",
        doppler_fig("moving", "or the observer", "source motion compared with observer motion"),
        "A source and an observer. No frequencies are written.",
    )
    ans = 550 * (343 - 15) / (343 + 28)
    b.num(
        3,
        r"A source emits \(550\,\mathrm{Hz}\) and moves away from the observer at \(28\,\mathrm{m/s}\). The observer moves away from the source at \(15\,\mathrm{m/s}\). The sound speed is \(343\,\mathrm{m/s}\). Away from the source, the observer speed is subtracted in the numerator. Away from the observer, the source speed is added in the denominator. Enter the heard frequency.",
        ans,
        "Hz",
        f"\\(f' = 550\\,(343-15)/(343+28)\\), which equals \\({show(ans)}\\,\\mathrm{{Hz}}\\). Both motions lower the frequency.",
        doppler_fig("550 Hz", "away", "source and listener moving apart"),
        "A source labeled 550 hertz and a listener labeled away. No heard frequency is written.",
    )
    b.find_error(
        3,
        r"Someone is stating the sign convention for sound in still air. Exactly one step is false.",
        [
            "A listener moving toward the source adds the listener speed in the numerator.",
            "A source moving toward the listener subtracts the source speed in the denominator.",
            "The wave speed in the formula is the speed of sound in the air.",
            "A source moving toward the listener adds the source speed in the denominator.",
        ],
        3,
        r"A source moving toward the listener shortens the wavelength in front of it, which is a minus in the denominator, not a plus. The listener sign, the correct source sign, and the wave speed are the other steps.",
        reasons=[
            "A source moving toward the listener subtracts the source speed in the denominator.",
            "A listener moving toward the source subtracts the listener speed.",
            "The wave speed becomes the source speed.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The source and the observer are both at rest in still air. The heard frequency",
        [
            "is higher than the source frequency.",
            "is lower than the source frequency.",
            "equals the source frequency.",
            "is zero.",
        ],
        2,
        r"With both speeds zero the ratio is \(v/v\), so the heard frequency equals the emitted frequency. A shift needs motion relative to the air.",
    )
    ans = 720 * (340 + 12) / (340 + 30)
    b.num(
        4,
        r"A source emits \(720\,\mathrm{Hz}\) and moves away from the observer at \(30\,\mathrm{m/s}\). The observer moves toward the source at \(12\,\mathrm{m/s}\). The sound speed is \(340\,\mathrm{m/s}\). Toward the source, the observer speed is added in the numerator. Away from the observer, the source speed is added in the denominator. Enter the heard frequency.",
        ans,
        "Hz",
        f"\\(f' = 720\\,(340+12)/(340+30)\\), which equals \\({show(ans)}\\,\\mathrm{{Hz}}\\). The observer's motion raises the frequency and the source's motion lowers it.",
        doppler_fig("720 Hz", "toward", "listener moving toward a receding source"),
        "A source labeled 720 hertz and a listener labeled toward. No heard frequency is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every motion that raises the frequency heard from a sound source in still air.",
        [
            "The observer moves toward the source.",
            "The source moves toward the observer.",
            "The observer moves away from the source.",
            "The source moves away from the observer.",
        ],
        [0, 1],
        r"Motion toward, of either the observer or the source, raises the heard frequency. Motion away, of either one, lowers it. The formulas are not the same, but the direction of the shift agrees.",
        preview=p,
    )
    b.mc(
        4,
        r"The source and the observer move in the same direction at the same speed, with the source behind the observer. The heard frequency",
        [
            "is higher than the source frequency.",
            "is lower than the source frequency.",
            "equals the source frequency.",
            "is zero, because both are moving.",
        ],
        2,
        r"The observer is moving away from the source, which subtracts in the numerator. The source is moving toward the observer, which subtracts in the denominator. The same speed in both places cancels, and the heard frequency equals the source frequency.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def main():
    tok = worked_tokens()
    sections = explainers(tok)
    for sid in IDS:
        secs = sections[sid]
        n = words(secs)
        print(f"explainer {sid} {n}")
        if not 250 <= n <= 500:
            raise SystemExit(f"{sid} words {n}")
        if secs[2]["heading"] != "Worked example":
            raise SystemExit(sid)
        if tok[sid] not in secs[2]["body_md"]:
            raise SystemExit(f"{sid} token missing")
        save_skill(sid, secs)
    builders = [
        ("angular-momentum", bank_ang),
        ("angular-momentum-conservation", bank_cons),
        ("static-equilibrium", bank_static),
        ("fluid-pressure", bank_pressure),
        ("buoyant-force", bank_buoy),
        ("volume-flow-rate", bank_flow),
        ("bernoulli-principle", bank_bern),
        ("simple-harmonic-motion", bank_shm),
        ("oscillator-energy", bank_energy),
        ("simple-pendulum", bank_pend),
        ("traveling-waves", bank_wave),
        ("wave-speed-string", bank_string),
        ("wave-superposition", bank_super),
        ("standing-waves", bank_stand),
        ("string-harmonics", bank_harm),
        ("sound-waves", bank_sound),
        ("sound-intensity", bank_intens),
        ("doppler-effect", bank_dopp),
    ]
    if [sid for sid, _fn in builders] != IDS:
        raise SystemExit("builder order")
    for sid, fn in builders:
        figs = fn(tok[sid])
        print(f"bank {sid} figures {figs}")
    publish_graph()
    print("published", len(builders), "skills")


if __name__ == "__main__":
    main()
