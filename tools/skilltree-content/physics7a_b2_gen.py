#!/usr/bin/env python3
"""Generate Physics 7A batch physics7a-b2 banks and explainers.

Skills: gravitation, momentum, and rigid-body rotation (15).

Closed-form answers live here. skilltree/verify_physics7a_b2.py recomputes
them and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value the previous step just produced, so swapping an adjacent pair leaves the
procedure incorrect.

Diagrams are attached where the stem names the drawn marks. Formula-only
stems have no figure. Alt text does not state the graded number. Worked-example
numbers are disjoint from that skill's stems.

g = 9.80 m/s^2 when a problem uses the near-surface value. The gravitational
constant, when a problem needs a number, is G = 6.67e-11 N m^2/kg^2.
Gravitational potential uses U = -G M m / r, zero at infinite separation.
Counterclockwise torque is positive only when the problem says so.
The parallel-axis shift is I = I_cm + M d^2 for a parallel axis.
"""
import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "skilltree"))

import xml.etree.ElementTree as ET

from banklib import Bank, save_explainer, words
from figlib import (
    b2b_arrow, b2b_circle, b2b_dot, b2b_line, b2b_rect, b2b_svg, b2b_text,
)
from figure_bounds import geometry_message

G = 9.80
GG = 6.67e-11

IDS = [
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

VIDEOS = {
    "newton-gravitation": (
        "PIpnGilqefE",
        "Attractive force proportional to both masses and to the inverse square of the separation",
    ),
    "gravitational-potential": (
        "NV978__YP2E",
        "Interaction energy that falls as the inverse of the separation and is negative when zero is at infinity",
    ),
    "near-earth-gravity": (
        "WKdfiNHSgqc",
        "Weight near a planet as mass times a nearly constant acceleration",
    ),
    "circular-orbits": (
        "x7z8TbDMHN4",
        "Circular-orbit speed and period from the inverse-square force",
    ),
    "impulse-momentum": (
        "E13h1E_Pc00",
        "Impulse equal to the change in linear momentum",
    ),
    "momentum-conservation": (
        "Kf0bBxmNeec",
        "Total momentum stays constant when the net external force is zero",
    ),
    "inelastic-collisions": (
        "C1XuwHLacao",
        "Collisions that keep momentum and lose kinetic energy",
    ),
    "elastic-collisions": (
        "CFbo_nBdBco",
        "Collisions on a line that keep both momentum and kinetic energy",
    ),
    "center-of-mass-motion": (
        "inAOV2d4P10",
        "The center of mass accelerates under the net external force alone",
    ),
    "rotational-kinematics": (
        "0El-DqrCTZM",
        "Angle, angular velocity, and angular acceleration at constant angular acceleration",
    ),
    "tangential-velocity": (
        "q-7RxCsCzZc",
        "Tangential speed as angular speed times distance from the axis",
    ),
    "torque": (
        "D116V8rYR1s",
        "Torque as force times the perpendicular lever arm",
    ),
    "moment-of-inertia": (
        "CHQOctEvtTY",
        "Moment of inertia as mass weighted by the square of the distance from the axis",
    ),
    "rotational-second-law": (
        "dbvr-L5rxdg",
        "Net torque equals moment of inertia times angular acceleration",
    ),
    "parallel-axis-theorem": (
        "JrkimXqnCLw",
        "Shifting a moment of inertia to a parallel axis by adding mass times distance squared",
    ),
}

PREV = {
    "newton-gravitation": ["gravitational-potential"],
    "gravitational-potential": ["near-earth-gravity"],
    "near-earth-gravity": ["simple-pendulum"],
    "circular-orbits": ["bohr-postulates"],
    "impulse-momentum": ["momentum-conservation"],
    "momentum-conservation": ["inelastic-collisions"],
    "inelastic-collisions": ["elastic-collisions"],
    "elastic-collisions": ["center-of-mass-motion"],
    "center-of-mass-motion": ["rotational-kinematics"],
    "rotational-kinematics": ["tangential-velocity"],
    "tangential-velocity": ["moment-of-inertia"],
    "torque": ["rotational-second-law"],
    "moment-of-inertia": ["rotational-second-law"],
    "rotational-second-law": ["angular-momentum"],
    "parallel-axis-theorem": ["rotational-second-law"],
}

TITLES = {
    "newton-gravitation": "Newton's law of gravitation",
    "gravitational-potential": "Interaction energy of two masses",
    "near-earth-gravity": "Weight near the Earth",
    "circular-orbits": "Circular orbits",
    "impulse-momentum": "Impulse and momentum",
    "momentum-conservation": "Conservation of momentum",
    "inelastic-collisions": "Inelastic collisions",
    "elastic-collisions": "Elastic collisions",
    "center-of-mass-motion": "Motion of the center of mass",
    "rotational-kinematics": "Rotational kinematics",
    "tangential-velocity": "Speed and distance from the axis",
    "torque": "Torque",
    "moment-of-inertia": "Moment of inertia of a rigid body",
    "rotational-second-law": "Newton's second law for rotation",
    "parallel-axis-theorem": "The parallel-axis theorem",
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


def two_masses(left, right, sep, title):
    w, h = 420, 168
    body = b2b_circle(96, 62, 26)
    body += b2b_text(96, 108, left, size=12)
    body += b2b_circle(324, 62, 26)
    body += b2b_text(324, 108, right, size=12)
    body += b2b_line(122, 62, 298, 62, dash=True)
    body += b2b_text(210, 46, sep, size=12)
    return guard(b2b_svg(w, h, body, title))


def orbit_fig(r_label, speed_label, title):
    w, h = 340, 250
    cx, cy, radius = 150, 128, 72
    body = b2b_circle(cx, cy, radius)
    body += b2b_dot(cx, cy)
    body += b2b_text(cx, cy - 14, "center", size=11)
    body += b2b_line(cx, cy, cx + radius, cy)
    body += b2b_text(cx + 28, cy + 16, r_label, size=12)
    body += b2b_arrow(cx + radius, cy, cx + radius, cy - 48)
    body += b2b_text(cx + radius - 8, cy - 56, speed_label, anchor="end", size=12)
    return guard(b2b_svg(w, h, body, title))


def height_fig(top, bottom, title):
    w, h = 340, 220
    body = b2b_arrow(48, 190, 48, 28)
    body += b2b_text(36, 24, "y", size=12)
    body += b2b_line(48, 168, 120, 168)
    body += b2b_text(128, 172, bottom, anchor="start", size=12)
    body += b2b_dot(100, 64)
    body += b2b_text(128, 60, top, anchor="start", size=12)
    body += b2b_line(48, 64, 96, 64, dash=True)
    return guard(b2b_svg(w, h, body, title))


def blocks(left, right, title, arrow=""):
    w, h = 400, 168
    body = b2b_line(24, 118, 376, 118)
    body += b2b_rect(36, 74, 96, 44, fill=True)
    body += b2b_text(84, 64, left, size=12)
    body += b2b_rect(268, 74, 96, 44, fill=True)
    body += b2b_text(316, 64, right, size=12)
    if arrow:
        body += b2b_arrow(140, 96, 250, 96)
        body += b2b_text(195, 84, arrow, size=11)
    return guard(b2b_svg(w, h, body, title))


def pulse(height_label, width_label, title):
    w, h = 320, 190
    body = b2b_arrow(44, 150, 290, 150)
    body += b2b_arrow(44, 150, 44, 28)
    body += b2b_text(276, 168, "t", size=12)
    body += b2b_text(28, 40, "F", size=12)
    body += b2b_rect(78, 58, 130, 92, fill=True)
    body += b2b_text(143, 48, height_label, size=12)
    body += b2b_text(143, 178, width_label, size=12)
    return guard(b2b_svg(w, h, body, title))


def coord_line(marks, title, xlabel="x (m)"):
    w, h = 380, 140
    xs = [m[0] for m in marks]
    lo, hi = min(xs), max(xs)
    span = hi - lo or 1.0
    lo -= 0.45 * span
    hi += 0.45 * span
    left, right, y = 36, w - 28, 64

    def X(x):
        return left + (x - lo) / (hi - lo) * (right - left)

    body = b2b_arrow(left, y, right, y)
    body += b2b_text(right, y + 22, xlabel, anchor="end", size=11)
    for i, (x, lab) in enumerate(marks):
        px = X(x)
        body += b2b_line(px, y - 8, px, y + 8)
        ytxt = y - 18 if i % 2 == 0 else y + 40
        body += b2b_text(px, ytxt, lab, size=12)
    return guard(b2b_svg(w, h, body, title))


def disk_fig(r_label, mark, title):
    w, h = 300, 230
    cx, cy, radius = 150, 108, 64
    body = b2b_circle(cx, cy, radius)
    body += b2b_dot(cx, cy)
    body += b2b_line(cx, cy, cx + radius, cy)
    body += b2b_text(cx + 24, cy - 12, r_label, size=12)
    body += b2b_text(cx, cy + radius + 22, mark, size=12)
    return guard(b2b_svg(w, h, body, title))


def lever_angle(r_label, f_label, title):
    w, h = 380, 200
    ybar = 124
    body = b2b_line(36, ybar, 300, ybar)
    body += b2b_dot(36, ybar)
    body += b2b_text(36, ybar + 22, "pivot", size=12)
    body += b2b_arrow(190, ybar, 236, ybar - 40)
    body += b2b_text(244, ybar - 28, f_label, anchor="start", size=12)
    body += b2b_text(112, ybar + 28, r_label, size=12)
    return guard(b2b_svg(w, h, body, title))


def lever_fig(r_label, f_label, title, downward=False):
    w, h = 360, 200
    ybar = 108
    body = b2b_line(40, ybar, 320, ybar)
    body += b2b_dot(40, ybar)
    body += b2b_text(40, ybar + 22, "pivot", size=12)
    x = 210
    if downward:
        body += b2b_arrow(x, ybar, x, ybar + 48)
        body += b2b_text(x + 12, ybar + 36, f_label, anchor="start", size=12)
    else:
        body += b2b_arrow(x, ybar, x, ybar - 56)
        body += b2b_text(x + 12, ybar - 36, f_label, anchor="start", size=12)
    body += b2b_text(120, ybar + 36, r_label, size=12)
    return guard(b2b_svg(w, h, body, title))


def bar_two(near, far, title):
    """near and far are (force caption, sense) with sense 'up' or 'down'."""
    w, h = 400, 210
    ybar = 110
    body = b2b_line(36, ybar, 360, ybar)
    body += b2b_dot(36, ybar)
    body += b2b_text(36, ybar + 20, "pivot", size=11)
    for x, cap, sense in ((140, near[0], near[1]), (280, far[0], far[1])):
        if sense == "up":
            body += b2b_arrow(x, ybar, x, 42)
            body += b2b_text(x, 32, cap, size=11)
        else:
            body += b2b_arrow(x, ybar, x, 176)
            body += b2b_text(x, 194, cap, size=11)
    body += b2b_text(88, ybar + 36, near[2], size=11)
    body += b2b_text(200, ybar + 36, far[2], size=11)
    return guard(b2b_svg(w, h, body, title))


def axis_masses(labels, title):
    """Place each label by the distance written in it, when every label has one.

    The distance is the number of meters, not a speed. Labels without a
    distance stay in the order given, nearest first.
    """
    w, h = 440, 176
    body = b2b_line(28, 28, 28, 148)
    body += b2b_text(28, 18, "axis", size=11)
    dists = []
    for lab in labels:
        match = re.search(r"([0-9]+(?:\.[0-9]+)?)\s*m(?!/)", lab)
        dists.append(float(match.group(1)) if match else None)
    if dists and all(d is not None for d in dists):
        scale = 330.0 / max(dists)
        xs = [40 + scale * d for d in dists]
    else:
        xs = {1: [210], 2: [150, 330], 3: [120, 240, 370]}[len(labels)]
    for i, (x, lab) in enumerate(zip(xs, labels)):
        body += b2b_line(28, 86, x, 86, dash=True)
        body += b2b_dot(x, 86)
        body += b2b_text(x, 58 if i % 2 == 0 else 118, lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def parallel_fig(d_label, title):
    w, h = 360, 210
    body = b2b_rect(100, 48, 150, 88, fill=True)
    body += b2b_line(150, 28, 150, 168, dash=True)
    body += b2b_line(270, 28, 270, 168, dash=True)
    body += b2b_text(150, 186, "cm", size=12)
    body += b2b_text(270, 186, "axis", size=12)
    body += b2b_arrow(150, 92, 270, 92)
    body += b2b_text(210, 80, d_label, size=12)
    return guard(b2b_svg(w, h, body, title))


def pulley_fig(mass_label, radius_label, title):
    w, h = 280, 240
    body = b2b_circle(120, 64, 36)
    body += b2b_dot(120, 64)
    body += b2b_text(120, 52, radius_label, size=11)
    body += b2b_line(156, 64, 156, 140)
    body += b2b_rect(132, 140, 48, 40, fill=True)
    body += b2b_text(156, 164, mass_label, size=12)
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
        "newton-gravitation": show(GG * 12 * 12 / 0.25),
        "gravitational-potential": show(-GG * 3.0e4 * 2.0 / 5.0),
        "near-earth-gravity": show(GG * 6.2e24 / (6.3e6) ** 2),
        "circular-orbits": show(math.sqrt(GG * 1.5e23 / 2.0e6)),
        "impulse-momentum": show(0.37 * (8.4 - 1.5)),
        "momentum-conservation": show(0.35 * 5.4 / 2.8),
        "inelastic-collisions": show(1.7 * 2.4 / 4.3),
        "elastic-collisions": show(2 * 1.7 * 2.4 / 2.5),
        "center-of-mass-motion": show((1.1 * 0.40 + 2.7 * 3.80) / 3.8),
        "rotational-kinematics": show(2.3 * 1.6 + 0.5 * 0.85 * (1.6 ** 2)),
        "tangential-velocity": show(5.2 * 0.23),
        "torque": show(0.32 * 17),
        "moment-of-inertia": show(0.45 * (0.55 ** 2) + 0.28 * (0.36 ** 2)),
        "rotational-second-law": show(2.46 / 0.75),
        "parallel-axis-theorem": show(0.074 + 2.2 * (0.18 ** 2)),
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

    fig = two_masses("12 kg", "12 kg", "0.25 m", "two masses for the worked gravitational force")
    out["newton-gravitation"] = [
        sec(
            "The idea",
            "Two point masses attract each other. The force on each has the same magnitude, the directions are opposite, and each force is drawn on the other mass, which is Newton's third law for this pair. The magnitude grows with each mass and falls as the inverse square of the separation. Doubling the separation divides the force by four. Doubling both masses multiplies it by four. The figure shows the two masses and the separation of the worked example. The force is not written on it.",
            fig,
            "Two circles labeled 12 kilograms, joined by a dashed segment labeled 0.25 meters. No force is written.",
        ),
        sec(
            "Key equations",
            "The magnitude is \\(F = G M m / r^2\\). When a problem needs a numerical constant, use \\(G = 6.67\\times 10^{-11}\\,\\mathrm{N\\,m^2/kg^2}\\). The direction is along the line of centers, toward the other mass. With more than two masses, add the forces as vectors. A third-law pair still has equal magnitudes when the masses differ: the lighter mass then has the larger acceleration, because the same force is divided by a smaller mass.",
        ),
        sec(
            "Worked example",
            f"Each mass in the figure is \\(12\\,\\mathrm{{kg}}\\) and the separation is \\(0.25\\,\\mathrm{{m}}\\). The magnitude is \\(G(12)(12)/(0.25)^2\\). The denominator is \\(0.0625\\), and \\(144/0.0625 = 576\\), so the force is \\(576 G\\), which equals \\({tok['newton-gravitation']}\\,\\mathrm{{N}}\\). Using \\(1/r\\) instead of \\(1/r^2\\) would leave an extra factor of the separation.",
        ),
        sec(
            "Pitfalls",
            "The inverse square uses the distance between the points, not a sum of radii unless the problem says the surfaces are touching and gives those radii. Squaring a doubled separation multiplies the denominator by four, not by two. The two forces of the pair are not drawn on the same mass, so they do not cancel on one free-body diagram. A zero net force on one mass is a balance of several attractions, not a failure of the third law.",
        ),
        sec(
            "Where this leads",
            "The same force is the negative derivative of an interaction energy that depends only on the separation. Near a large sphere that energy becomes weight times height. In a circular orbit the same force is the inward force \\(m v^2/r\\).",
        ),
    ]

    fig = two_masses("3.0e4 kg", "2.0 kg", "5.0 m", "the pair used for the worked interaction energy")
    out["gravitational-potential"] = [
        sec(
            "The idea",
            "The gravitational force is conservative, so the work it does depends only on the endpoints. The interaction energy \\(U\\) is defined so that the force is the negative derivative of \\(U\\). The usual zero is infinite separation. With that zero, \\(U\\) is negative for every finite separation, and it becomes less negative as the masses move apart. The figure marks the masses and the separation of the worked example. The energy is not written.",
            fig,
            "Two circles labeled 3.0e4 kilograms and 2.0 kilograms, with a separation of 5.0 meters. No energy is written.",
        ),
        sec(
            "Key equations",
            "\\(U = -G M m / r\\), with \\(G = 6.67\\times 10^{-11}\\,\\mathrm{N\\,m^2/kg^2}\\) when a number is required. Outward is positive, so \\(F_r = -dU/dr = -G M m / r^2\\), the attractive force. A move from \\(r_i\\) to \\(r_f\\) changes the energy by \\(\\Delta U = G M m (1/r_i - 1/r_f)\\). The work done by gravity is \\(-\\Delta U\\). Escape speed from rest at distance \\(r\\), with zero kinetic energy at infinity, is \\(\\sqrt{2 G M / r}\\).",
        ),
        sec(
            "Worked example",
            f"The pair in the figure has \\(M = 3.0\\times 10^4\\,\\mathrm{{kg}}\\), \\(m = 2.0\\,\\mathrm{{kg}}\\), and \\(r = 5.0\\,\\mathrm{{m}}\\). Then \\(U = -G(3.0\\times 10^4)(2.0)/5.0 = -1.2\\times 10^4\\, G\\), which equals \\({tok['gravitational-potential']}\\,\\mathrm{{J}}\\). The negative sign is the zero-at-infinity choice. Dropping it would describe a repulsive interaction.",
        ),
        sec(
            "Pitfalls",
            "\\(U\\) falls as \\(1/r\\), while the force falls as \\(1/r^2\\). Moving the masses farther apart increases \\(U\\) (it rises toward zero) even though the force gets weaker. A constant added to \\(U\\) does not change the force, but the formulas here keep the zero at infinity. Escape speed is \\(\\sqrt{2}\\) times the circular-orbit speed at the same radius, not the circular-orbit speed itself.",
        ),
        sec(
            "Where this leads",
            "Close to the surface of a large sphere, \\(r\\) hardly changes over ordinary heights, and \\(\\Delta U\\) reduces to \\(m g h\\). That reduction is the near-surface weight.",
        ),
    ]

    fig = height_fig("R = 6.3e6 m", "center", "the radius used for the worked surface acceleration")
    out["near-earth-gravity"] = [
        sec(
            "The idea",
            "Outside a spherical planet the gravitational force matches the force of a point mass at the center. At the surface, \\(g = G M / R^2\\), and the weight of a small mass \\(m\\) is \\(m g\\) toward the center. Over a height \\(h\\) much smaller than \\(R\\), the inverse-distance energy changes by about \\(m g h\\). The figure marks the planetary radius of the worked example, measured from the center. The acceleration is not written.",
            fig,
            "A vertical axis from the center to a surface mark at 6.3 million meters. No acceleration is written.",
        ),
        sec(
            "Key equations",
            "\\(g(r) = G M / r^2\\) at distance \\(r\\) from the center, with \\(G = 6.67\\times 10^{-11}\\,\\mathrm{N\\,m^2/kg^2}\\) when needed. At the surface, \\(r = R\\). The interaction energy is \\(U = -G M m / r\\). The difference between \\(r = R + h\\) and \\(r = R\\) is \\(G M m h / (R(R+h))\\). When \\(h \\ll R\\) this is \\(m g h\\) with \\(g = G M / R^2\\). Problems that state \\(g = 9.80\\,\\mathrm{m/s^2}\\) are already using that surface value, with upward positive so \\(a_y = -g\\).",
        ),
        sec(
            "Worked example",
            f"A planet has mass \\(6.2\\times 10^{{24}}\\,\\mathrm{{kg}}\\) and radius \\(6.3\\times 10^6\\,\\mathrm{{m}}\\), the radius in the figure. Then \\(g = G(6.2\\times 10^{{24}}) / (6.3\\times 10^6)^2\\), which equals \\({tok['near-earth-gravity']}\\,\\mathrm{{m/s^2}}\\). Dividing by the radius only once would leave an extra factor of length and would not be an acceleration.",
        ),
        sec(
            "Pitfalls",
            "Mass does not change with height. Weight does, because \\(g\\) depends on distance from the center. The constant-\\(g\\) energy \\(m g h\\) is a small-height approximation, not the interaction energy of a satellite at height comparable to \\(R\\). Moving the zero of \\(m g h\\) adds a constant and does not change weight or differences of energy. Using \\(g = 9.80\\,\\mathrm{m/s^2}\\) on a different planet is a different problem from computing \\(G M / R^2\\).",
        ),
        sec(
            "Where this leads",
            "A simple pendulum uses this near-surface \\(g\\) as the acceleration that restores the bob. Far from the surface the inverse-square law, not \\(m g h\\), is the energy to use.",
        ),
    ]

    fig = orbit_fig("r = 2.0e6 m", "circular", "the worked circular orbit")
    out["circular-orbits"] = [
        sec(
            "The idea",
            "A circular orbit is uniform circular motion in which the only inward force is gravity. The gravitational acceleration \\(G M / r^2\\) equals \\(v^2 / r\\). The orbiting mass cancels, so the speed depends on the central mass and the radius, not on the satellite's mass. A higher orbit is slower. The figure marks the radius of the worked orbit. The speed is not written.",
            fig,
            "A circle with a radius labeled 2.0 million meters and a tangent arrow. No speed is written.",
        ),
        sec(
            "Key equations",
            "Set \\(G M m / r^2 = m v^2 / r\\). Cancel \\(m\\) and one power of \\(r\\): \\(v = \\sqrt{G M / r}\\). The period is the circumference divided by that speed, \\(T = 2\\pi \\sqrt{r^3 / (G M)}\\), so \\(T^2\\) is proportional to \\(r^3\\). Use \\(G = 6.67\\times 10^{-11}\\,\\mathrm{N\\,m^2/kg^2}\\) when a number is required. The escape speed at the same radius is \\(\\sqrt{2}\\) times this circular speed, because escape needs twice the kinetic energy per mass.",
        ),
        sec(
            "Worked example",
            f"The orbit in the figure has radius \\(2.0\\times 10^6\\,\\mathrm{{m}}\\) about a body of mass \\(1.5\\times 10^{{23}}\\,\\mathrm{{kg}}\\). The speed is \\(\\sqrt{{G(1.5\\times 10^{{23}}) / (2.0\\times 10^6)}}\\), which equals \\({tok['circular-orbits']}\\,\\mathrm{{m/s}}\\). Leaving off the square root produces \\(G M / r\\), which is a squared speed.",
        ),
        sec(
            "Pitfalls",
            "The inward force is gravity itself. There is no extra outward force to draw. A passenger in orbit is falling with the craft, which is why a scale reads zero, not because \\(G M / r^2\\) is zero. Doubling the radius divides the speed by \\(\\sqrt{2}\\), not by 2. The period grows faster than the radius: multiplying \\(r\\) by 4 multiplies \\(T\\) by 8.",
        ),
        sec(
            "Where this leads",
            "A later model of the hydrogen atom puts an electron on a circular orbit and balances an electrical attraction with the same \\(m v^2 / r\\) requirement. The gravitational version here is the pattern that balance copies.",
        ),
    ]

    fig = pulse("rising", "short interval", "a force acting for a short time")
    out["impulse-momentum"] = [
        sec(
            "The idea",
            "Momentum of a particle is mass times velocity, \\(p = m v\\). A force changes momentum. The impulse is the time integral of the force, and that integral equals the change in momentum. A large force acting briefly can produce the same impulse as a smaller force acting longer. The figure is a force that is on for a short interval, the shape used in the worked example's reasoning. No impulse value is written.",
            fig,
            "A force-time rectangle with the axes labeled F and t. No area is written.",
        ),
        sec(
            "Key equations",
            "\\(J = \\int_{t_1}^{t_2} F\\, dt = \\Delta p = m v_f - m v_i\\). The integral is the area under the force-time graph. For a constant force, \\(J = F \\Delta t\\). The average force over an interval is the impulse divided by the duration. Momentum and impulse are vectors. In one dimension, a rebound that reverses the velocity has \\(\\Delta v\\) equal to the sum of the speed in and the speed out, not the difference.",
        ),
        sec(
            "Worked example",
            f"A \\(0.37\\,\\mathrm{{kg}}\\) cart speeds up from \\(1.5\\,\\mathrm{{m/s}}\\) to \\(8.4\\,\\mathrm{{m/s}}\\), both in the positive direction. The change in velocity is \\(6.9\\,\\mathrm{{m/s}}\\). The impulse is \\(0.37\\times 6.9\\), which equals \\({tok['impulse-momentum']}\\,\\mathrm{{N\\,s}}\\). Reporting the change in speed without the mass leaves a velocity, not an impulse.",
        ),
        sec(
            "Pitfalls",
            "Impulse is not the same as force, and it is not the change in velocity. Dividing impulse by time gives average force. Dividing impulse by mass gives the change in velocity. A force perpendicular to the velocity changes the direction of the momentum even when the speed stays constant, so the impulse is not zero. Units \\(\\mathrm{N\\,s}\\) and \\(\\mathrm{kg\\,m/s}\\) name the same quantity.",
        ),
        sec(
            "Where this leads",
            "For a system of several bodies, the impulses of internal pairs cancel by the third law, and only the net external impulse changes the total momentum. That is conservation of momentum when the net external force is zero.",
        ),
    ]

    fig = blocks("0.35 kg", "2.8 kg", "a package thrown from a person on a frictionless surface", "5.4 m/s")
    out["momentum-conservation"] = [
        sec(
            "The idea",
            "The total momentum of a system changes only because of external impulse. Internal forces come in third-law pairs. Those pairs are equal, opposite, and act for the same time, so their impulses cancel in the total. If the net external force is zero, the total momentum stays constant. The figure shows the package and the person of the worked example on a frictionless surface. The person's recoil speed is not written.",
            fig,
            "Two blocks labeled 0.35 kilograms and 2.8 kilograms, with an arrow labeled 5.4 meters per second. No recoil speed is written.",
        ),
        sec(
            "Key equations",
            "\\(\\vec P = \\sum m_i \\vec v_i\\), and \\(d\\vec P / dt = \\vec F_{\\mathrm{ext}}\\). When \\(\\vec F_{\\mathrm{ext}} = 0\\), \\(\\vec P\\) is constant. In one dimension, \\(m_1 v_1 + m_2 v_2\\) has the same value before and after. From rest, a two-body split satisfies \\(m_1 v_1 = - m_2 v_2\\): the momenta are opposite and the lighter body is faster. Kinetic energy is a separate question. An explosion can increase kinetic energy while the total momentum stays zero.",
        ),
        sec(
            "Worked example",
            f"The person in the figure has mass \\(2.8\\,\\mathrm{{kg}}\\) and throws the \\(0.35\\,\\mathrm{{kg}}\\) package at \\(5.4\\,\\mathrm{{m/s}}\\) relative to the ground. Both started at rest, and the surface is frictionless. Then \\(0 = 2.8 v + 0.35\\times 5.4\\), so the person's speed is \\({tok['momentum-conservation']}\\,\\mathrm{{m/s}}\\), opposite the package. Using the person's mass in the numerator would reverse the mass ratio.",
        ),
        sec(
            "Pitfalls",
            "Conservation is about the total, not about each body. Gravity or friction from the ground is external if the system does not include the planet or the ground. During a brief collision those external impulses are often negligible next to the contact impulse, which is why collision problems still use conservation. A constant total momentum does not require a constant kinetic energy.",
        ),
        sec(
            "Where this leads",
            "An inelastic collision uses this conservation law and does not keep the kinetic energy. If the bodies stick, one common velocity is fixed by the total momentum and the total mass.",
        ),
    ]

    fig = blocks("1.7 kg", "2.6 kg", "the masses that stick in the worked collision", "2.4 m/s")
    out["inelastic-collisions"] = [
        sec(
            "The idea",
            "An inelastic collision conserves momentum when the net external impulse is negligible, and it does not conserve kinetic energy. A perfectly inelastic collision is the case in which the bodies stick and move with one common velocity afterward. That common velocity is the total momentum divided by the total mass. The figure shows the incoming masses of the worked example. The common speed is not written.",
            fig,
            "Two blocks labeled 1.7 kilograms and 2.6 kilograms, with an incoming arrow labeled 2.4 meters per second. The common speed is not written.",
        ),
        sec(
            "Key equations",
            "If they stick, \\(v = (m_1 v_1 + m_2 v_2) / (m_1 + m_2)\\). The lost kinetic energy is \\(K_i - K_f\\), with \\(K = \\frac12 m v^2\\) for each body before, and \\(\\frac12 (m_1+m_2) v^2\\) after. Among one-dimensional collisions with the same incoming momenta, sticking loses the most kinetic energy. If the bodies do not stick but one outgoing velocity is known, momentum still fixes the other outgoing velocity, and the kinetic energies then give the loss.",
        ),
        sec(
            "Worked example",
            f"A \\(1.7\\,\\mathrm{{kg}}\\) block at \\(2.4\\,\\mathrm{{m/s}}\\) hits a \\(2.6\\,\\mathrm{{kg}}\\) block at rest and they stick. The total mass is \\(4.3\\,\\mathrm{{kg}}\\) and the total momentum is \\(1.7\\times 2.4\\). The common speed is that momentum divided by \\(4.3\\), which equals \\({tok['inelastic-collisions']}\\,\\mathrm{{m/s}}\\). Averaging the two incoming speeds without the masses would ignore which body is heavier.",
        ),
        sec(
            "Pitfalls",
            "Sticking does not conserve kinetic energy. The lost kinetic energy becomes deformation and thermal energy, so the total energy accounting is not broken. Do not set the common velocity equal to the incoming velocity of the heavier body. If an external impulse during the contact is not negligible, the total momentum of the two bodies changes and the sticking formula does not apply to those two bodies alone.",
        ),
        sec(
            "Where this leads",
            "An elastic collision adds conservation of kinetic energy to conservation of momentum. On a line, the two outgoing velocities are then fixed.",
        ),
    ]

    fig = blocks("1.7 kg", "0.80 kg", "the masses in the worked elastic collision", "2.4 m/s")
    out["elastic-collisions"] = [
        sec(
            "The idea",
            "An elastic collision conserves momentum and conserves kinetic energy. On a line, those two laws fix both outgoing velocities. Equal masses exchange velocities. A target at rest is struck and the incoming body rebounds only when it is the lighter one. The figure shows the masses and the incoming speed of the worked example. The target's outgoing speed is not written.",
            fig,
            "Two blocks labeled 1.7 kilograms and 0.80 kilograms, with an incoming arrow labeled 2.4 meters per second. No outgoing speed is written.",
        ),
        sec(
            "Key equations",
            "With \\(v_2\\) the target velocity, \\(v_{1f} = \\frac{m_1-m_2}{m_1+m_2} v_1 + \\frac{2 m_2}{m_1+m_2} v_2\\) and \\(v_{2f} = \\frac{2 m_1}{m_1+m_2} v_1 + \\frac{m_2-m_1}{m_1+m_2} v_2\\). If the target is at rest, \\(v_{2f} = 2 m_1 v_1 / (m_1+m_2)\\). Equal masses exchange: each leaves with the other's incoming velocity. The relative speed of separation equals the relative speed of approach. Kinetic energy conservation alone does not fix both velocities.",
        ),
        sec(
            "Worked example",
            f"A \\(1.7\\,\\mathrm{{kg}}\\) body at \\(2.4\\,\\mathrm{{m/s}}\\) hits a \\(0.80\\,\\mathrm{{kg}}\\) body at rest elastically. The target's outgoing speed is \\(2(1.7)(2.4)/(1.7+0.80)\\). The denominator is \\(2.5\\), and the numerator is \\(8.16\\), so the speed equals \\({tok['elastic-collisions']}\\,\\mathrm{{m/s}}\\). The incoming body does not stop, because the masses are not equal.",
        ),
        sec(
            "Pitfalls",
            "Do not use the sticking formula on an elastic collision. Equal-mass exchange is not the rule for unequal masses. A very heavy target at rest sends the projectile back at nearly its incoming speed. A very light target leaves at nearly twice the incoming speed and the projectile barely slows down. One-dimensional formulas do not apply unchanged to a glancing blow in a plane.",
        ),
        sec(
            "Where this leads",
            "The center-of-mass velocity is the one velocity an elastic collision does not change. Reading the collision in that frame makes each body reverse its velocity relative to the center of mass.",
        ),
    ]

    fig = coord_line([(0.40, "1.1 kg"), (3.80, "2.7 kg")], "the positions in the worked center of mass", "x (m)")
    out["center-of-mass-motion"] = [
        sec(
            "The idea",
            "The center of mass is the mass-weighted average of the positions. It moves as if the total mass sat there and every external force acted there. Internal forces cancel in pairs, so they do not accelerate the center of mass. A collision with no external force leaves the center-of-mass velocity unchanged even when the bodies bounce or stick. The figure marks the two positions of the worked example. The center of mass is not marked.",
            fig,
            "A line with a mark at 0.40 meters labeled 1.1 kilograms and a mark at 3.80 meters labeled 2.7 kilograms. The center of mass is not marked.",
        ),
        sec(
            "Key equations",
            "\\(x_{\\mathrm{cm}} = (\\sum m_i x_i) / M\\) with \\(M = \\sum m_i\\). Differentiating, \\(v_{\\mathrm{cm}} = (\\sum m_i v_i) / M = P / M\\), and \\(a_{\\mathrm{cm}} = F_{\\mathrm{ext}} / M\\). For a uniform rigid body the center of mass is at the geometric center. It can lie outside the material, as it does for a ring. Splitting a body that is at rest can send pieces both ways while the center of mass stays put.",
        ),
        sec(
            "Worked example",
            f"The marks in the figure are \\(1.1\\,\\mathrm{{kg}}\\) at \\(0.40\\,\\mathrm{{m}}\\) and \\(2.7\\,\\mathrm{{kg}}\\) at \\(3.80\\,\\mathrm{{m}}\\). The mass total is \\(3.8\\,\\mathrm{{kg}}\\). The moment sum is \\(1.1\\times 0.40 + 2.7\\times 3.80 = 10.70\\). Dividing by \\(3.8\\) gives \\({tok['center-of-mass-motion']}\\,\\mathrm{{m}}\\). The midpoint of the two positions would ignore the heavier mass.",
        ),
        sec(
            "Pitfalls",
            "The center of mass is not the average of the coordinates unless the masses are equal. Its velocity is the total momentum divided by the total mass, not the average of the speeds. An internal explosion does not move the center of mass. Weight acts at the center of mass for a uniform gravitational field, which is why a later balance of a rigid body draws the weight there.",
        ),
        sec(
            "Where this leads",
            "Once the center-of-mass translation is separated off, the remaining motion of a rigid body is rotation. Angle, angular velocity, and angular acceleration describe that rotation.",
        ),
    ]

    fig = disk_fig("mark", "t = 1.6 s", "a disk at the worked instant")
    out["rotational-kinematics"] = [
        sec(
            "The idea",
            "Rotation about a fixed axis uses one coordinate, the angle \\(\\theta\\). Angular velocity is how fast the angle changes, and angular acceleration is how fast the angular velocity changes. The derivative rules match motion on a line, with \\(\\theta\\), \\(\\omega\\), and \\(\\alpha\\) in place of \\(x\\), \\(v\\), and \\(a\\). Angles in the constant-acceleration formulas are in radians. The figure marks the instant used in the worked example. The angular displacement is not written.",
            fig,
            "A disk with a radial mark and a caption of 1.6 seconds. No angular displacement is written.",
        ),
        sec(
            "Key equations",
            "\\(\\omega = d\\theta/dt\\) and \\(\\alpha = d\\omega/dt\\). When \\(\\alpha\\) is constant, \\(\\omega = \\omega_0 + \\alpha t\\), \\(\\theta = \\theta_0 + \\omega_0 t + \\frac12 \\alpha t^2\\), and \\(\\omega^2 = \\omega_0^2 + 2 \\alpha (\\theta - \\theta_0)\\). One revolution is \\(2\\pi\\) radians. A negative \\(\\alpha\\) opposite the angular velocity means the rotation is slowing down. The average angular velocity equals \\((\\omega_0 + \\omega)/2\\) only while \\(\\alpha\\) is constant.",
        ),
        sec(
            "Worked example",
            f"A wheel starts at \\(\\omega_0 = 2.3\\,\\mathrm{{rad/s}}\\) with \\(\\alpha = 0.85\\,\\mathrm{{rad/s^2}}\\) for the \\(1.6\\,\\mathrm{{s}}\\) marked in the figure, from \\(\\theta_0 = 0\\). The angular displacement is \\(2.3\\times 1.6 + \\frac12(0.85)(1.6)^2\\). The first term is \\(3.68\\) and the second is \\(1.088\\), so the displacement equals \\({tok['rotational-kinematics']}\\,\\mathrm{{rad}}\\). Using \\(\\alpha t\\) alone would drop the initial angular velocity.",
        ),
        sec(
            "Pitfalls",
            "These three formulas need constant \\(\\alpha\\). Stopping means the final angular velocity is zero, not that \\(\\alpha\\) is zero. A negative angular velocity is rotation in the negative sense, not a negative speed of a point. Degrees must be converted before they enter \\(\\frac12 \\alpha t^2\\), because that formula is the radian form of the line formula.",
        ),
        sec(
            "Where this leads",
            "A point at distance \\(r\\) from the axis has tangential speed \\(\\omega r\\). That link turns angular kinematics into the speed and the distance traveled along the arc.",
        ),
    ]

    fig = disk_fig("r = 0.23 m", "5.2 rad/s", "the radius and angular speed of the worked point")
    out["tangential-velocity"] = [
        sec(
            "The idea",
            "Every point of a rigid body shares the same angular velocity about the axis. The tangential speed is that angular velocity times the distance from the axis, so a point farther out moves faster along its arc. The tangential acceleration is \\(\\alpha r\\). The centripetal acceleration \\(\\omega^2 r\\) still points toward the axis. The figure marks the radius and the angular speed of the worked example. The tangential speed is not written.",
            fig,
            "A disk with radius 0.23 meters and a mark of 5.2 radians per second. No tangential speed is written.",
        ),
        sec(
            "Key equations",
            "\\(v = \\omega r\\) and \\(a_t = \\alpha r\\), with \\(\\omega\\) and \\(\\alpha\\) in radians per second and radians per second squared. The arc length is \\(s = r \\theta\\) with \\(\\theta\\) in radians. The inward acceleration is \\(a_c = v^2 / r = \\omega^2 r\\). Because \\(a_t\\) and \\(a_c\\) are perpendicular, the magnitude of the linear acceleration is \\(\\sqrt{a_t^2 + a_c^2}\\). Rolling without slip means the rim's speed relative to the center equals the center's speed relative to the ground, so \\(\\omega = v_{\\mathrm{center}} / R\\).",
        ),
        sec(
            "Worked example",
            f"The point in the figure is \\(0.23\\,\\mathrm{{m}}\\) from the axis and the body turns at \\(5.2\\,\\mathrm{{rad/s}}\\). The tangential speed is \\(5.2\\times 0.23\\), which equals \\({tok['tangential-velocity']}\\,\\mathrm{{m/s}}\\). Using degrees per second as if they were radians would shrink the speed by a factor of \\(\\pi/180\\).",
        ),
        sec(
            "Pitfalls",
            "Points on a rigid body share \\(\\omega\\), not \\(v\\). Doubling \\(r\\) at fixed \\(\\omega\\) doubles \\(v\\) and doubles \\(a_c\\) as well, because \\(a_c = \\omega^2 r\\). Doubling \\(\\omega\\) at fixed \\(r\\) doubles \\(v\\) and multiplies \\(a_c\\) by four. Arc length in degrees is not \\(r\\) times the degree measure. The tangential direction is perpendicular to the radius, not along it.",
        ),
        sec(
            "Where this leads",
            "The kinetic energy of a rigid body is the sum of \\(\\frac12 m v^2 = \\frac12 m \\omega^2 r^2\\) over its pieces. That sum is \\(\\frac12 I \\omega^2\\) once \\(I = \\sum m r^2\\) is defined, which is the moment of inertia.",
        ),
    ]

    fig = lever_fig("0.32 m", "17 N", "the lever arm of the worked torque")
    out["torque"] = [
        sec(
            "The idea",
            "Torque measures how a force turns a body about an axis. It is the cross product of the position of the point of application, measured from the axis, with the force. The magnitude is the force times the perpendicular distance from the axis to the line of action, called the lever arm. A force whose line passes through the axis has zero torque. The figure shows the distance and the perpendicular force of the worked example. The torque is not written.",
            fig,
            "A bar with a pivot at the left, a span labeled 0.32 meters, and an upward arrow labeled 17 newtons. No torque is written.",
        ),
        sec(
            "Key equations",
            "\\(\\vec\\tau = \\vec r \\times \\vec F\\), so the magnitude is \\(\\tau = r F \\sin\\phi\\), where \\(\\phi\\) is the angle between \\(\\vec r\\) and \\(\\vec F\\). The lever arm is \\(r \\sin\\phi\\). The torque is largest when the force is perpendicular to \\(\\vec r\\) and zero when the force is parallel to \\(\\vec r\\). The sign follows a right-hand rule. Problems here take counterclockwise as positive when they say so. The units are \\(\\mathrm{N\\,m}\\), the same units as energy, but torque is not energy.",
        ),
        sec(
            "Worked example",
            f"The force in the figure is \\(17\\,\\mathrm{{N}}\\), perpendicular to a position of \\(0.32\\,\\mathrm{{m}}\\), so \\(\\sin\\phi = 1\\). The torque magnitude is \\(0.32\\times 17\\), which equals \\({tok['torque']}\\,\\mathrm{{N\\,m}}\\). If the same force pointed along the bar, the lever arm would be zero and the torque would vanish.",
        ),
        sec(
            "Pitfalls",
            "The position vector starts at the axis, not at the center of the body, unless the axis is there. Using \\(r F \\cos\\phi\\) swaps the lever arm with the parallel component. Two forces of equal magnitude at different distances do not have equal torques. A sign convention has to be stated before a net torque is added. Pushing directly toward the hinge of a door does not open it.",
        ),
        sec(
            "Where this leads",
            "The net torque about a fixed axis equals the moment of inertia about that axis times the angular acceleration. The lever arm is how a force enters that law.",
        ),
    ]

    fig = axis_masses(["0.28 kg at 0.36 m", "0.45 kg at 0.55 m"], "the two particles of the worked moment of inertia")
    out["moment-of-inertia"] = [
        sec(
            "The idea",
            "The moment of inertia about an axis adds each piece's mass times the square of its distance from that axis. Mass far from the axis counts more than the same mass near the axis, because the distance is squared. The same body has different moments about different axes. The figure places the two particles of the worked example at their distances from a vertical axis. The moment is not written.",
            fig,
            "A vertical axis and two particles labeled 0.45 kilograms at 0.55 meters and 0.28 kilograms at 0.36 meters. No moment is written.",
        ),
        sec(
            "Key equations",
            "\\(I = \\sum m r^2\\). For a continuous body the sum is an integral over the mass. Four results of that sum are used below. A thin hoop or thin hollow cylinder about its central axis has \\(I = M R^2\\). A solid disk or solid cylinder about its axis has \\(I = \\frac12 M R^2\\). A thin rod of length \\(L\\) about a perpendicular axis through its center has \\(I = \\frac{1}{12} M L^2\\). A solid sphere about a diameter has \\(I = \\frac{2}{5} M R^2\\). The units are \\(\\mathrm{kg\\,m^2}\\).",
        ),
        sec(
            "Worked example",
            f"The particles in the figure are \\(0.45\\,\\mathrm{{kg}}\\) at \\(0.55\\,\\mathrm{{m}}\\) and \\(0.28\\,\\mathrm{{kg}}\\) at \\(0.36\\,\\mathrm{{m}}\\). The first contribution is \\(0.45\\times 0.55^2 = 0.136125\\). The second is \\(0.28\\times 0.36^2 = 0.036288\\). The sum equals \\({tok['moment-of-inertia']}\\,\\mathrm{{kg\\,m^2}}\\). Adding the distances before squaring would not be this sum.",
        ),
        sec(
            "Pitfalls",
            "Do not use \\(m r\\) in place of \\(m r^2\\). A hoop has a larger moment than a disk of the same mass and radius, because the hoop's mass is all at \\(R\\). The disk formula \\(\\frac12 M R^2\\) is not the hoop formula. The axis has to be named: a rod about its end is not \\(\\frac{1}{12} M L^2\\). Mass on the axis contributes nothing, because its \\(r\\) is zero.",
        ),
        sec(
            "Where this leads",
            "The rotational second law uses this \\(I\\) in \\(\\tau_{\\mathrm{net}} = I \\alpha\\). A parallel axis, displaced from the center of mass, needs an extra \\(M d^2\\) before that law is applied.",
        ),
    ]

    fig = pulley_fig("worked", "fixed axis", "a pulley on a fixed axis")
    out["rotational-second-law"] = [
        sec(
            "The idea",
            "Newton's second law for a fixed axis says the net torque about that axis equals the moment of inertia about the same axis times the angular acceleration. It is the rotational partner of \\(F_{\\mathrm{net}} = m a\\). A zero net torque means the angular velocity is constant, including the case of spinning with no angular acceleration. The figure is a pulley on a fixed axis, the kind of object the worked numbers describe. The angular acceleration is not written.",
            fig,
            "A pulley on a fixed axis with a string and a hanging block. No angular acceleration is written.",
        ),
        sec(
            "Key equations",
            "\\(\\tau_{\\mathrm{net}} = I \\alpha\\), with \\(\\tau\\) and \\(I\\) about the same fixed axis. A larger \\(I\\) at the same torque means a smaller \\(\\alpha\\). For a string that does not slip on a pulley of radius \\(R\\), \\(a = \\alpha R\\) and the torque of the string is the tension times \\(R\\). A single hanging mass then has \\(m g - T = m a\\) and \\(T R = I a / R\\), so \\(a = m g / (m + I / R^2)\\). Use \\(g = 9.80\\,\\mathrm{m/s^2}\\) when the problem states that value.",
        ),
        sec(
            "Worked example",
            f"A net torque of \\(2.46\\,\\mathrm{{N\\,m}}\\) acts on a body whose moment about the axis is \\(0.75\\,\\mathrm{{kg\\,m^2}}\\). The angular acceleration is \\(2.46/0.75\\), which equals \\({tok['rotational-second-law']}\\,\\mathrm{{rad/s^2}}\\). Multiplying the torque by the moment would not have the units of an angular acceleration.",
        ),
        sec(
            "Pitfalls",
            "The moment and the torque must refer to the same axis. A torque about a different hinge does not go with \\(I\\) about the center. Zero net torque does not require the body to be at rest. Leaving the pulley's \\(I / R^2\\) out of the denominator pretends the string tension does no rotational work and makes the hanging mass fall at \\(g\\). Signs of torques have to be chosen before they are added.",
        ),
        sec(
            "Where this leads",
            "Angular momentum about the axis is \\(I \\omega\\) for a rigid body, and the net torque equals its rate of change. That is the next rotational law.",
        ),
    ]

    fig = parallel_fig("d = 0.18 m", "the shift used in the worked example")
    out["parallel-axis-theorem"] = [
        sec(
            "The idea",
            "The moment about an axis parallel to one through the center of mass is the center-of-mass moment plus the total mass times the square of the distance between the axes. The center-of-mass axis has the smallest moment among parallel axes, because the added term cannot be negative. The figure marks that distance for the worked example. The shifted moment is not written.",
            fig,
            "A body with a dashed axis through the center of mass, a parallel dashed axis, and a distance labeled 0.18 meters. No moment is written.",
        ),
        sec(
            "Key equations",
            "\\(I = I_{\\mathrm{cm}} + M d^2\\). The axes must be parallel. \\(d\\) is the distance between them, not a radius of the body unless the parallel axis happens to lie at the rim. A thin rod of length \\(L\\) has \\(I_{\\mathrm{cm}} = \\frac{1}{12} M L^2\\). About one end, \\(d = L/2\\), so \\(I = \\frac{1}{12} M L^2 + M (L/2)^2 = \\frac{1}{3} M L^2\\). A solid sphere about a diameter has \\(I_{\\mathrm{cm}} = \\frac{2}{5} M R^2\\). About a tangent axis parallel to that diameter, \\(d = R\\) and \\(I = \\frac{7}{5} M R^2\\).",
        ),
        sec(
            "Worked example",
            f"A body has \\(I_{{\\mathrm{{cm}}}} = 0.074\\,\\mathrm{{kg\\,m^2}}\\) and mass \\(2.2\\,\\mathrm{{kg}}\\). The parallel axis in the figure is \\(0.18\\,\\mathrm{{m}}\\) away. The shift is \\(2.2\\times 0.18^2 = 0.07128\\). Adding the center-of-mass moment gives \\({tok['parallel-axis-theorem']}\\,\\mathrm{{kg\\,m^2}}\\). Using \\(d\\) to the first power would not match the squared distance in the theorem.",
        ),
        sec(
            "Pitfalls",
            "The theorem does not move a moment onto a perpendicular axis. Applying \\(M d^2\\) on top of a moment that is already about the end, rather than about the center of mass, double-counts the shift. The distance is between the axes, not the distance from a single particle unless the body is a point mass, in which case \\(I_{\\mathrm{cm}} = 0\\) and the theorem reduces to \\(m d^2\\).",
        ),
        sec(
            "Where this leads",
            "The shifted moment is the \\(I\\) that belongs in \\(\\tau = I \\alpha\\) when the rotation axis is not through the center of mass. A door, a rod hinged at one end, and a disk turning about a point on its rim all use that shift.",
        ),
    ]
    return out


# BANKS_BELOW


def bank_newton(token):
    sid = "newton-gravitation"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Two point masses attract each other. The figure shows the pair and the separation. The gravitational force",
        [
            r"has magnitude \(GMm/r^2\), is attractive, and lies along the line of centers.",
            r"has magnitude \(GMm/r\), and is attractive.",
            r"has magnitude \(G(M+m)/r^2\), and is attractive.",
            r"has magnitude \(GMm/r^2\), and is repulsive.",
        ],
        0,
        r"The force magnitude is the product of the masses times \(G\), divided by the square of the separation. The direction is toward the other mass, along the line that joins them. Using \(1/r\), or the sum of the masses, or a repulsive direction, is a different force.",
        two_masses("M", "m", "r", "two point masses"),
        "Two circles labeled M and m, with a separation labeled r. No force magnitude is written.",
    )
    ans = GG * 4.0e3 * 3.0e3 / (2.0 ** 2)
    b.num(
        1,
        r"Point masses of \(4.0\times 10^3\,\mathrm{kg}\) and \(3.0\times 10^3\,\mathrm{kg}\) are \(2.0\,\mathrm{m}\) apart. Use \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\). The figure marks the masses and the separation. Enter the magnitude of the gravitational force.",
        ans,
        "N",
        f"\\(F = G(4.0\\times 10^3)(3.0\\times 10^3)/(2.0)^2\\). The mass product is \\(1.2\\times 10^7\\) and the squared separation is 4, so \\(F = 3.0\\times 10^6\\, G\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). Using \\(1/r\\) instead of \\(1/r^2\\) leaves an extra factor of \\(2.0\\,\\mathrm{{m}}\\).",
        two_masses("4.0e3 kg", "3.0e3 kg", "2.0 m", "the two masses and their separation"),
        "Two circles labeled 4.0e3 kilograms and 3.0e3 kilograms, with a separation of 2.0 meters. No force is written.",
    )
    b.order(
        1,
        r"The magnitude \(GMm/r^2\) is being computed. The figure shows the two masses and the separation, with no force written. Put the steps in order.",
        [
            "Square the separation.",
            "Divide G by that square.",
            "Multiply the quotient by the first mass.",
            "Multiply the result by the second mass.",
        ],
        r"The denominator has to exist before G is divided by it. Each later multiplication uses the quotient just obtained, so the masses cannot be attached before that division.",
        two_masses("M", "m", "r", "masses whose force magnitude is being built"),
        "Two circles labeled M and m, separated by r. No force is written.",
    )
    ans = 2.40e-6 / 4
    b.num(
        2,
        r"At a separation of \(3.0\,\mathrm{m}\), the gravitational force between two point masses has magnitude \(2.40\times 10^{-6}\,\mathrm{N}\). The masses stay the same. The figure marks the new separation, \(6.0\,\mathrm{m}\). Enter the force magnitude at that separation.",
        ans,
        "N",
        f"Doubling the separation multiplies the squared denominator by 4, so the force is divided by 4. \\(2.40\\times 10^{{-6}}/4\\) equals \\({show(ans)}\\,\\mathrm{{N}}\\). Dividing by 2 would be the rule for a \\(1/r\\) force.",
        two_masses("same", "same", "6.0 m", "the doubled separation"),
        "Two circles with a separation labeled 6.0 meters. No force is written.",
    )
    b.sym(
        2,
        r"Two point masses are \(M\) and \(m\), and their separation is \(r\). The gravitational constant is \(G\). Enter the magnitude of the attractive force using the names G, M, m, and r.",
        "G*M*m/r**2",
        {"G": (6.0e-11, 7.0e-11), "M": (1.0e3, 1.0e6), "m": (1.0, 40.0), "r": (1.0, 12.0)},
        r"The magnitude is \(GMm/r^2\). The square is on the separation alone. Omitting a mass, or squaring a mass, does not match the inverse-square law.",
        alternates=["G*M*m*r**(-2)", "(G*M*m)/(r**2)"],
    )
    b.mc(
        2,
        r"The masses in the figure are unequal. The gravitational forces they exert on each other",
        [
            "have different magnitudes, with the larger force on the larger mass.",
            "have equal magnitudes and opposite directions, one on each mass.",
            "cancel on the heavier mass, so that mass has no acceleration.",
            "point in the same direction.",
        ],
        1,
        r"The third law gives this pair equal magnitudes and opposite directions, whether or not the masses match. Only one of the two forces is drawn on each mass, so they do not cancel on the heavier mass. The lighter mass has the larger acceleration.",
        two_masses("large", "small", "r", "unequal masses"),
        "A larger circle and a smaller circle separated by r. No force magnitudes are written.",
    )
    ans = GG * (8.0 / 9.0 - 2.0)
    b.num(
        3,
        r"A \(2.0\,\mathrm{kg}\) mass sits at \(x = 0\), a \(1.0\,\mathrm{kg}\) test mass sits at \(x = 1.0\,\mathrm{m}\), and an \(8.0\,\mathrm{kg}\) mass sits at \(x = 4.0\,\mathrm{m}\). Use \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\), and take the positive direction to the right. The figure marks the three positions. Enter the signed net gravitational force on the test mass.",
        ans,
        "N",
        f"The left mass pulls the test mass left: \\(-G(2.0)(1.0)/(1.0)^2\\). The right mass pulls it right: \\(+G(8.0)(1.0)/(3.0)^2\\). The net coefficient of \\(G\\) is \\(8/9 - 2\\), so the force equals \\({show(ans)}\\,\\mathrm{{N}}\\). Adding the magnitudes without directions drops the cancellation.",
        coord_line([(0, "2.0 kg"), (1, "1.0 kg"), (4, "8.0 kg")], "three masses on a line"),
        "A line marked with 2.0 kilograms at 0, 1.0 kilogram at 1 meter, and 8.0 kilograms at 4 meters. No net force is written.",
    )
    b.find_error(
        3,
        r"Someone is describing how the gravitational force changes. Exactly one step is false.",
        [
            r"The magnitude is \(GMm/r^2\).",
            "Doubling both masses multiplies the numerator by 4 if the separation is fixed.",
            "Doubling the separation multiplies the force by 2 if the masses are fixed.",
            "The force on each mass of the pair has the same magnitude.",
        ],
        2,
        r"Doubling the separation multiplies \(r^2\) by 4, so the force is divided by 4, not multiplied by 2. The other steps match the inverse-square law and the third law.",
        reasons=[
            "Doubling the separation divides the force by 4, because the separation is squared.",
            "Doubling both masses does not change the force.",
            "The two forces of the pair have different magnitudes.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Which change multiplies the gravitational force by 4, with everything else held fixed?",
        [
            "Doubling one of the two masses.",
            "Doubling both masses.",
            "Doubling the separation.",
            "Doubling one mass and doubling the separation.",
        ],
        1,
        r"The force is proportional to the product of the masses. Doubling both multiplies that product by 4. Doubling one mass multiplies the force by 2. Doubling the separation divides the force by 4. Doing both a mass doubling and a separation doubling multiplies the force by \(2/4\).",
    )
    ans = GG * 5.00e24 * 250 / (7.00e6 ** 2)
    b.num(
        4,
        r"A \(250\,\mathrm{kg}\) craft is \(7.00\times 10^6\,\mathrm{m}\) from the center of a planet of mass \(5.00\times 10^{24}\,\mathrm{kg}\). Use \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\). The figure marks the planet, the craft, and the separation. Enter the magnitude of the gravitational force on the craft.",
        ans,
        "N",
        f"\\(F = G(5.00\\times 10^{{24}})(250)/(7.00\\times 10^6)^2\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). The same magnitude acts on the planet, in the opposite direction. Using the craft's mass in place of the planet's mass understates the force.",
        two_masses("5.00e24 kg", "250 kg", "7.00e6 m", "a craft and a planet"),
        "A large mass labeled 5.00e24 kilograms and a 250 kilogram craft, 7.00e6 meters apart. No force is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about the gravitational force between two point masses.",
        [
            "The force is attractive.",
            "The magnitudes of the two forces in the pair are equal.",
            r"The magnitude falls as \(1/r\).",
            "The magnitude is proportional to the sum of the masses.",
        ],
        [0, 1],
        r"The force is attractive, and the third law makes the magnitudes equal. The magnitude falls as \(1/r^2\), not \(1/r\), and it is proportional to the product of the masses, not the sum.",
        preview=p,
    )
    b.mc(
        4,
        r"If the separation of two point masses is tripled and the masses stay the same, the gravitational force becomes",
        [
            "9 times as large.",
            "3 times as large.",
            "1/3 as large.",
            "1/9 as large.",
        ],
        3,
        r"The force depends on \(1/r^2\). Tripling \(r\) multiplies \(r^2\) by 9, so the force is multiplied by \(1/9\). A factor of \(1/3\) would be the rule for a \(1/r\) force.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_potential(token):
    sid = "gravitational-potential"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The interaction energy of two point masses uses a zero at infinite separation. The figure shows a pair at a finite separation. That energy is",
        [
            "negative.",
            "positive, because the force is attractive.",
            r"proportional to \(1/r^2\).",
            "zero at every finite separation.",
        ],
        0,
        r"With the zero at infinity, \(U = -GMm/r\) is negative at every finite \(r\). The force falls as \(1/r^2\), but the energy falls as \(1/r\). Attraction is why the energy is below the zero at infinity, not why it would be positive.",
        two_masses("M", "m", "finite r", "a pair at finite separation"),
        "Two circles at a finite separation. No energy is written.",
    )
    ans = -GG * 2.0e5 * 4.0 / 3.0
    b.num(
        1,
        r"Masses \(2.0\times 10^5\,\mathrm{kg}\) and \(4.0\,\mathrm{kg}\) are \(3.0\,\mathrm{m}\) apart. Use \(U = -GMm/r\) with the zero at infinity, and \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\). The figure marks the masses and the separation. Enter the interaction energy.",
        ans,
        "J",
        f"\\(U = -G(2.0\\times 10^5)(4.0)/3.0 = -2.666\\ldots\\times 10^5\\, G\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). The negative sign is required by the zero at infinity. The force magnitude would divide by \\(r^2\\) instead of \\(r\\).",
        two_masses("2.0e5 kg", "4.0 kg", "3.0 m", "the pair for the interaction energy"),
        "Masses 2.0e5 kilograms and 4.0 kilograms, 3.0 meters apart. No energy is written.",
    )
    b.order(
        1,
        r"The change in interaction energy from separation \(r_i\) to a larger separation \(r_f\) is wanted, with the zero at infinity. The figure shows a near separation and a far separation. Put the steps in order.",
        [
            "Subtract the reciprocal of the final separation from the reciprocal of the initial separation.",
            "Multiply that difference by G.",
            "Multiply the result by the product of the two masses.",
        ],
        r"The difference of reciprocals is \(1/r_i - 1/r_f\). Multiplying by \(G\) and then by \(Mm\) builds \(\Delta U = GMm(1/r_i - 1/r_f)\). The product of the masses is not known as an energy until that difference exists.",
        height_fig("far", "near", "two separations"),
        "A vertical axis with a near mark and a far mark. No energy change is written.",
    )
    ans = math.sqrt(2 * GG * 6.0e24 / 7.0e6)
    b.num(
        2,
        r"A body is launched from a distance \(7.0\times 10^6\,\mathrm{m}\) from the center of a planet of mass \(6.0\times 10^{24}\,\mathrm{kg}\). Use \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\), and take \(U = 0\) at infinity. The figure marks the starting distance. Enter the escape speed.",
        ans,
        "m/s",
        f"Escape to infinity with no speed left requires \\(\\frac12 v^2 = GM/r\\), so \\(v = \\sqrt{{2GM/r}}\\). That equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The circular-orbit speed at the same distance is smaller by \\(\\sqrt{{2}}\\).",
        orbit_fig("r = 7.0e6 m", "launch", "the starting distance for escape"),
        "A circle with radius 7.0 million meters and a launch arrow. No escape speed is written.",
    )
    b.sym(
        2,
        r"The zero of interaction energy is at infinite separation. The masses are \(M\) and \(m\), the separation is \(r\), and the gravitational constant is \(G\). Enter the interaction energy using the names G, M, m, and r.",
        "-G*M*m/r",
        {"G": (6.0e-11, 7.0e-11), "M": (1.0e3, 1.0e6), "m": (1.0, 40.0), "r": (1.0, 12.0)},
        r"With the zero at infinity, \(U = -GMm/r\). The minus sign is part of the answer. Using \(r^2\) in the denominator would be the force magnitude, not the energy.",
        alternates=["(-G*M*m)/r", "-G*M*m*r**(-1)"],
    )
    b.mc(
        2,
        r"Two masses move farther apart, and the zero of \(U\) stays at infinity. The figure shows the larger separation. The interaction energy",
        [
            "decreases, because the force is weaker.",
            "increases toward zero.",
            "stays the same, because no spring is involved.",
            r"becomes proportional to \(r^2\).",
        ],
        1,
        r"\(U = -GMm/r\) is negative and rises toward zero as \(r\) grows. A weaker force does not mean a lower energy. The energy still depends on \(1/r\), not on \(r^2\).",
        two_masses("M", "m", "larger r", "a larger separation"),
        "Two masses at a larger separation. No energy is written.",
    )
    ans = GG * 5.0e24 * 800 * (1 / 2.0e7 - 1 / 4.0e7)
    b.num(
        3,
        r"An \(800\,\mathrm{kg}\) craft moves from \(2.0\times 10^7\,\mathrm{m}\) to \(4.0\times 10^7\,\mathrm{m}\) from the center of a body of mass \(5.0\times 10^{24}\,\mathrm{kg}\). Use \(U = -GMm/r\) and \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\). The figure marks the two distances. Enter the change in interaction energy, final minus initial.",
        ans,
        "J",
        f"\\(\\Delta U = GMm(1/r_i - 1/r_f)\\). The reciprocal difference is \\(2.5\\times 10^{{-8}}\\,\\mathrm{{m^{{-1}}}}\\). Multiplying by \\(G(5.0\\times 10^{{24}})(800)\\) equals \\({show(ans)}\\,\\mathrm{{J}}\\). The positive sign means the energy rose toward zero. Reversing the reciprocals would make the craft's energy fall while it moved outward.",
        height_fig("r = 4.0e7 m", "r = 2.0e7 m", "two distances from the center"),
        "A vertical axis marked at 2.0e7 meters and at 4.0e7 meters. No energy change is written.",
    )
    b.find_error(
        3,
        r"A mass moves from separation \(r\) to separation \(2r\). Exactly one step is false.",
        [
            "The zero of the interaction energy is at infinite separation.",
            r"With that zero, \(U = -GMm/r\).",
            r"The change in \(U\) from \(r\) to \(2r\) equals \(-GMm/(2r)\).",
            r"The outward force component is \(-dU/dr\).",
        ],
        2,
        r"The new value is \(-GMm/(2r)\), and the old value is \(-GMm/r\). Their difference is \(+GMm/(2r)\), not the new value alone. The other steps match the zero-at-infinity choice and \(F_r = -dU/dr\).",
        reasons=[
            r"The change is the new value minus the old value, which equals \(+GMm/(2r)\).",
            "The interaction energy is positive when the zero is at infinity.",
            "The force is the derivative of U with no minus sign.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Gravity alone moves a mass inward, from a larger separation to a smaller one. The work done by gravity",
        [
            r"equals \(+\Delta U\) and is positive.",
            r"equals \(-\Delta U\). Here \(\Delta U\) is negative, so the work is positive.",
            "is zero, because gravity is conservative.",
            r"equals \(GMm/r^2\).",
        ],
        1,
        r"The work done by a conservative force is \(-\Delta U\). Moving inward lowers \(U\), so \(\Delta U\) is negative and the work by gravity is positive. Being conservative does not make the work zero. \(GMm/r^2\) is a force, not this work.",
    )
    ans = math.sqrt(6000 ** 2 + 2 * GG * 4.0e24 * (1 / 5.0e7 - 1 / 2.0e7))
    b.num(
        4,
        r"A craft has speed \(6000\,\mathrm{m/s}\) at a distance \(2.0\times 10^7\,\mathrm{m}\) from the center of a body of mass \(4.0\times 10^{24}\,\mathrm{kg}\). Only gravity does work. Use \(U = -GMm/r\), \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\), and the zero at infinity. The figure marks the two distances. Enter the speed at \(5.0\times 10^7\,\mathrm{m}\).",
        ans,
        "m/s",
        f"Mechanical energy per mass is \\(\\frac12 v^2 - GM/r\\). So \\(v_2^2 = 6000^2 + 2GM(1/r_2 - 1/r_1)\\). The speed equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Dropping the initial kinetic energy would ask whether the craft can reach that distance from rest, which is a different problem.",
        height_fig("r = 5.0e7 m", "r = 2.0e7 m", "the inner and outer distances"),
        "A vertical axis marked at 2.0e7 meters and at 5.0e7 meters. No later speed is written.",
        preview=p,
    )
    b.multi(
        4,
        r"The zero of interaction energy is at infinity. Select every true statement.",
        [
            "The energy depends only on the separation.",
            "The energy is more negative at a smaller separation.",
            r"The energy falls as \(1/r^2\).",
            "The energy is positive for an attracting pair.",
        ],
        [0, 1],
        r"\(U = -GMm/r\) depends only on the separation and is more negative when \(r\) is smaller. The \(1/r^2\) fall is the force, not the energy. Attraction makes \(U\) negative with this zero, not positive.",
        preview=p,
    )
    b.mc(
        4,
        r"At a distance \(r\) from the center of a body of mass \(M\), the escape speed is",
        [
            r"\(\sqrt{GM/r}\).",
            r"\(\sqrt{2GM/r}\).",
            r"\(GM/r\).",
            r"\(2GM/r\).",
        ],
        1,
        r"Setting \(\frac12 v^2 - GM/r = 0\) gives \(v = \sqrt{2GM/r}\). The circular-orbit speed is the version without the 2. \(GM/r\) is an energy per mass, not a speed.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_near(token):
    sid = "near-earth-gravity"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"At the surface of a spherical planet of mass \(M\) and radius \(R\), the figure's radial mark is \(R\). The gravitational acceleration and the weight of a small mass \(m\) are",
        [
            r"\(g = GM/R^2\), and the weight is \(mg\) toward the center.",
            r"\(g = GM/R\), and the weight is \(mg\) toward the center.",
            r"\(g = GM/R^2\), and the weight is \(GMm/R\).",
            r"\(g = GM/R^2\), and the weight points away from the center.",
        ],
        0,
        r"Outside a sphere the force matches a point mass at the center, so at the surface \(g = GM/R^2\). Weight is \(mg\) toward the center. \(GM/R\) is not an acceleration, and \(GMm/R\) is an energy magnitude, not the weight.",
        height_fig("surface R", "center", "a radius out to the surface"),
        "A vertical axis from the center to a surface mark. No acceleration is written.",
    )
    ans = GG * 5.4e24 / (6.1e6 ** 2)
    b.num(
        1,
        r"A spherical planet has mass \(5.4\times 10^{24}\,\mathrm{kg}\) and radius \(6.1\times 10^6\,\mathrm{m}\). Use \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\). The figure marks the radius from the center. Enter the gravitational acceleration at the surface.",
        ans,
        "m/s^2",
        f"\\(g = GM/R^2 = G(5.4\\times 10^{{24}})/(6.1\\times 10^6)^2\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Dividing by \\(R\\) only once does not produce an acceleration.",
        height_fig("R = 6.1e6 m", "center", "the planetary radius"),
        "A vertical axis from the center to a radius of 6.1 million meters. No acceleration is written.",
    )
    b.order(
        1,
        r"The weight of a small object at the surface is wanted from the planet's mass and radius. The figure marks the surface radius. Put the steps in order.",
        [
            "Square the planet's radius.",
            "Divide G times the planet's mass by that square. Call the quotient g.",
            "Multiply g by the object's mass. That product is the weight.",
        ],
        r"The surface acceleration is \(GM/R^2\), so the squared radius has to exist before the division. The weight is that acceleration times the object's mass, and it is not available before \(g\) is.",
        height_fig("R", "center", "the radius used for the weight"),
        "A vertical axis from the center to the surface. No weight is written.",
    )
    ans = 3.5 * G * 12
    b.num(
        2,
        r"A \(3.5\,\mathrm{kg}\) object is raised \(12\,\mathrm{m}\) near the surface. Use the near-surface energy \(mgy\), with \(g = 9.80\,\mathrm{m/s^2}\), \(y\) upward, and \(U = 0\) at the start. The figure marks the rise. Enter the change in gravitational potential energy.",
        ans,
        "J",
        f"\\(\\Delta U = m g h = 3.5\\times 9.80\\times 12\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). This is the small-height form of the inverse-distance energy. The weight \\(mg\\) alone is not the energy change.",
        height_fig("h = 12 m", "y = 0", "a rise of 12 meters"),
        "A vertical axis with a rise of 12 meters above the zero. No energy is written.",
    )
    b.sym(
        2,
        r"A spherical planet has mass \(M\) and radius \(R\). The gravitational constant is \(G\). Enter the gravitational acceleration at the surface using the names G, M, and R.",
        "G*M/R**2",
        {"G": (6.0e-11, 7.0e-11), "M": (1.0e23, 1.0e25), "R": (1.0e6, 1.0e7)},
        r"At the surface, \(g = GM/R^2\). One power of \(R\) would leave the wrong units. The object's mass does not appear, because it cancels between weight and \(ma\).",
        alternates=["(G*M)/(R**2)", "G*M*R**(-2)"],
    )
    b.mc(
        2,
        r"Near the surface, \(U = mgy\) with the zero on the floor. The figure shows a height and twice that height. Doubling the height",
        [
            r"doubles \(U\) relative to the floor and leaves \(g\) unchanged.",
            "doubles \\(g\\).",
            "halves the weight.",
            "doubles the mass.",
        ],
        0,
        r"In the near-surface formula, \(U\) is proportional to height and \(g\) is the surface value, which a doubling of an ordinary height does not change. Mass and weight stay the same.",
        height_fig("2h", "h", "a height and twice that height"),
        "A vertical axis with marks at h and at 2h. No energy is written.",
    )
    ans = 9.80 / (1.1 ** 2)
    b.num(
        3,
        r"At the surface, \(g = 9.80\,\mathrm{m/s^2}\). Use the inverse-square law, not the constant-\(g\) approximation. The figure marks a height \(h = 0.10 R\) above the surface. Enter the gravitational acceleration there.",
        ans,
        "m/s^2",
        f"The distance from the center is \\(1.10 R\\), so \\(g(h) = g (R/(1.10 R))^2 = 9.80/1.21\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Keeping \\(9.80\\) would be the constant-\\(g\\) approximation the problem said not to use.",
        height_fig("h = 0.10 R", "surface", "a height of one tenth of the radius"),
        "A vertical axis with the surface and a height of 0.10 R. No acceleration is written.",
    )
    b.find_error(
        3,
        r"Someone is comparing the surface formula with a high satellite. Exactly one step is false.",
        [
            r"At the surface, \(g = GM/R^2\).",
            "A height much smaller than \\(R\\) changes the distance from the center only a little.",
            r"Over that small range, \(mgh\) matches the change in the inverse-distance energy.",
            r"The same \(mgh\) formula, using the surface \(g\), is exact at a height \(R\) above the surface.",
        ],
        3,
        r"At height \(R\) the distance from the center has doubled, so \(g\) is not the surface value and \(mgh\) is not exact. The first three steps are the small-height reduction.",
        reasons=[
            r"At height \(R\) the distance from the center has doubled, so surface \(mgh\) is not exact.",
            r"The surface acceleration is \(GM/R\), not \(GM/R^2\).",
            r"A small height does not let \(mgh\) stand in for the inverse-distance change.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"An object is raised a few meters near the surface. Over that rise,",
        [
            "its mass increases.",
            "its weight changes by a large fraction of \\(mg\\), because \\(g\\) falls as \\(1/r^2\\) even over a few meters.",
            "its mass stays the same, and \\(g\\) is nearly the surface value, so the weight is nearly \\(mg\\).",
            "its weight becomes zero.",
        ],
        2,
        r"Mass does not depend on height. A few meters is tiny next to the planetary radius, so the inverse-square change in \(g\) is a tiny fraction and the weight stays nearly \(mg\). The weight is not zero.",
    )
    ans = 9.80 * (6.40e6 / (6.40e6 + 2.00e5)) ** 2
    b.num(
        4,
        r"At the surface of a planet, \(g = 9.80\,\mathrm{m/s^2}\) and the radius is \(6.40\times 10^6\,\mathrm{m}\). Use the inverse-square law. The figure marks a height of \(2.00\times 10^5\,\mathrm{m}\) above the surface. Enter the gravitational acceleration at that height.",
        ans,
        "m/s^2",
        f"The distance from the center is \\(6.60\\times 10^6\\,\\mathrm{{m}}\\). Then \\(g(h) = 9.80\\,(6.40/6.60)^2\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Reporting \\(9.80\\) ignores the change in distance from the center.",
        height_fig("h = 2.00e5 m", "surface", "a height above the surface"),
        "A vertical axis with the surface below a mark at h = 2.00e5 meters. No acceleration is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            r"At the surface, \(g = GM/R^2\).",
            r"For \(h \ll R\), the change in interaction energy is about \(mgh\).",
            "Inverse-square gravity is stronger at a larger distance from the planet.",
            "The mass of an object increases as it is raised.",
        ],
        [0, 1],
        r"The surface acceleration is \(GM/R^2\), and \(mgh\) is the small-height energy change. Inverse-square gravity gets weaker, not stronger, as the distance grows. Mass does not change with height.",
        preview=p,
    )
    b.mc(
        4,
        r"Moving the zero of the near-surface energy \(mgy\)",
        [
            "changes the weight.",
            "adds the same constant at every height, so differences of energy stay the same.",
            r"changes \(g\).",
            "makes the force equal to the value of the energy.",
        ],
        1,
        r"A new zero adds a constant. Differences, and the derivative that gives the force, stay the same. The weight and \(g\) are not reset by the choice of zero.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_orbit(token):
    sid = "circular-orbits"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A satellite is in a circular orbit. The figure shows the orbit and a tangent velocity. The inward force is",
        [
            r"gravity, and it equals \(mv^2/r\).",
            "an extra outward force that cancels gravity.",
            "zero, because the speed is constant.",
            "proportional to the satellite's mass times the radius.",
        ],
        0,
        r"Gravity supplies the inward force \(mv^2/r\). Constant speed does not mean zero acceleration on a curve. There is no extra outward force on the free-body diagram. The speed itself does not grow with radius.",
        orbit_fig("r", "v", "a circular orbit"),
        "A circle, a radius, and a tangent arrow. No force magnitude is written.",
    )
    ans = math.sqrt(GG * 5.0e24 / 8.0e6)
    b.num(
        1,
        r"A satellite orbits a body of mass \(5.0\times 10^{24}\,\mathrm{kg}\) in a circle of radius \(8.0\times 10^6\,\mathrm{m}\). Use \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\). The figure marks the radius. Enter the orbital speed.",
        ans,
        "m/s",
        f"\\(v = \\sqrt{{GM/r}} = \\sqrt{{G(5.0\\times 10^{{24}})/(8.0\\times 10^6)}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The satellite's mass cancels. Leaving off the square root leaves a squared speed.",
        orbit_fig("r = 8.0e6 m", "orbit", "the orbit whose speed is requested"),
        "A circle with radius 8.0 million meters and a tangent arrow. No speed is written.",
    )
    b.order(
        1,
        r"The circular-orbit speed is being found from the central mass and the radius. The figure shows the orbit. Put the steps in order.",
        [
            "Multiply G by the central mass.",
            "Divide that product by the orbit radius.",
            "Take the positive square root. That root is the orbital speed.",
        ],
        r"\(GM\) has to exist before it is divided by \(r\). The square root is the last step, because \(v^2 = GM/r\). Taking the root before the division does not produce the speed.",
        orbit_fig("r", "v", "an orbit with the speed not yet found"),
        "A circle and a tangent arrow. No speed is written.",
    )
    ans = 2 * math.pi * math.sqrt((9.0e6) ** 3 / (GG * 6.0e24))
    b.num(
        2,
        r"A circular orbit has radius \(9.0\times 10^6\,\mathrm{m}\) about a body of mass \(6.0\times 10^{24}\,\mathrm{kg}\). Use \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\). The figure marks the radius. Enter the period.",
        ans,
        "s",
        f"\\(T = 2\\pi\\sqrt{{r^3/(GM)}}\\). With these values the period equals \\({show(ans)}\\,\\mathrm{{s}}\\). Dividing the circumference by a speed that still has the square root missing would not be this period.",
        orbit_fig("r = 9.0e6 m", "one lap", "the orbit whose period is requested"),
        "A circle with radius 9.0 million meters. No period is written.",
    )
    b.sym(
        2,
        r"A circular orbit of radius \(r\) is centered on a body of mass \(M\). The gravitational constant is \(G\). Enter the orbital speed using the names G, M, and r.",
        "sqrt(G*M/r)",
        {"G": (6.0e-11, 7.0e-11), "M": (1.0e23, 1.0e25), "r": (1.0e6, 2.0e7)},
        r"Equating \(GM/r^2\) with \(v^2/r\) gives \(v = \sqrt{GM/r}\). The orbiting mass cancels. The expression \(GM/r\) is the square of the speed.",
        alternates=["sqrt(G*M*r**(-1))", "sqrt((G*M)/r)"],
    )
    b.mc(
        2,
        r"The figure shows a larger circular orbit about the same central mass. Compared with a lower orbit, the higher orbit has",
        [
            "a higher speed.",
            "a lower speed.",
            "the same speed, because the central mass is the same.",
            "a speed that increases in proportion to the radius.",
        ],
        1,
        r"\(v = \sqrt{GM/r}\) decreases as \(r\) increases. The same central mass does not freeze the speed. The speed is not proportional to \(r\).",
        orbit_fig("larger r", "v", "a higher circular orbit"),
        "A circle labeled as a larger radius, with a tangent arrow. No speed is written.",
    )
    ans = GG * 4.0e24 / (5000 ** 2)
    b.num(
        3,
        r"A circular orbit around a body of mass \(4.0\times 10^{24}\,\mathrm{kg}\) has speed \(5000\,\mathrm{m/s}\). Use \(G = 6.67\times 10^{-11}\,\mathrm{N\,m^2/kg^2}\). The figure marks the speed. Enter the orbit radius.",
        ans,
        "m",
        f"From \\(v^2 = GM/r\\), the radius is \\(GM/v^2 = G(4.0\\times 10^{{24}})/5000^2\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Multiplying \\(GM\\) by \\(v^2\\) instead of dividing would not be a length that matches this speed.",
        orbit_fig("r", "5000 m/s", "an orbit with a known speed"),
        "A circle and a tangent arrow labeled 5000 meters per second. The radius is not labeled with a number.",
    )
    b.find_error(
        3,
        r"Someone is solving for the speed of a circular orbit. Exactly one step is false.",
        [
            "Gravity is the inward force.",
            r"Its magnitude is \(GMm/r^2\).",
            r"For a circular orbit that magnitude equals \(mv^2/r\).",
            r"Therefore \(v = GM/r\).",
        ],
        3,
        r"Canceling \(m\) and one power of \(r\) leaves \(v^2 = GM/r\), so the speed is the square root. The first three steps are the force balance. The last step skips the root.",
        reasons=[
            r"The speed is the square root of \(GM/r\), not \(GM/r\) itself.",
            "Gravity points outward on a circular orbit.",
            r"The centripetal acceleration is \(v/r\), not \(v^2/r\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A scale under an astronaut in a circular orbit reads zero. That reading means",
        [
            "the gravitational force on the astronaut is zero.",
            "the astronaut and the craft accelerate together, so the normal force from the scale is zero.",
            "the orbital speed is zero.",
            "the period is infinite.",
        ],
        1,
        r"Both the astronaut and the craft have acceleration \(GM/r^2\) toward the planet, so the scale does not have to push. The gravitational force is not zero. The speed and the period are finite.",
    )
    ans = 7200 * (4 ** 1.5)
    b.num(
        4,
        r"A circular orbit has period \(7200\,\mathrm{s}\). A second circular orbit about the same body has four times the radius. The figure marks the larger orbit. Enter the period of the larger orbit.",
        ans,
        "s",
        f"\\(T^2\\) is proportional to \\(r^3\\), so multiplying the radius by 4 multiplies the period by \\(4^{{3/2}} = 8\\). The new period is \\(7200\\times 8\\), which equals \\({show(ans)}\\,\\mathrm{{s}}\\). Multiplying the period by 4 would be the rule if \\(T\\) were proportional to \\(r\\).",
        orbit_fig("4r", "outer", "the larger orbit"),
        "A circle labeled 4r. No period is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about circular orbits.",
        [
            r"The speed is \(\sqrt{GM/r}\).",
            r"The square of the period is proportional to the cube of the radius.",
            "The speed increases when the radius increases.",
            "The gravitational force is zero at every point on the orbit.",
        ],
        [0, 1],
        r"The speed is \(\sqrt{GM/r}\), and \(T^2 \propto r^3\). A larger radius means a smaller speed. Gravity is the inward force, not zero.",
        preview=p,
    )
    b.mc(
        4,
        r"At the same distance from the center, the escape speed and the circular-orbit speed compare as",
        [
            "the escape speed equals the circular-orbit speed.",
            r"the escape speed is \(\sqrt{2}\) times the circular-orbit speed.",
            "the escape speed is twice the circular-orbit speed.",
            "the escape speed is half the circular-orbit speed.",
        ],
        1,
        r"Escape needs \(\frac12 v^2 = GM/r\), while a circular orbit needs \(v^2 = GM/r\). The escape speed is larger by \(\sqrt{2}\), not by 2.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_impulse(token):
    sid = "impulse-momentum"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure is a force that acts for a short time. The impulse of the net force on a particle",
        [
            "equals the change in momentum.",
            "equals the change in velocity.",
            "equals the force, with the duration left out.",
            "is zero whenever the speed is constant, even if the direction of the velocity changes.",
        ],
        0,
        r"Impulse is the time integral of force, and that integral equals \(\Delta p\). It is not \(\Delta v\), and it is not the force alone. A change of direction at constant speed is still a change of the momentum vector, so the impulse is not zero.",
        pulse("F", "short time", "a brief force"),
        "A force-time rectangle. No impulse is written.",
    )
    ans = 0.50 * (9.0 - 4.0)
    b.num(
        1,
        r"A \(0.50\,\mathrm{kg}\) cart speeds up from \(4.0\,\mathrm{m/s}\) to \(9.0\,\mathrm{m/s}\), both in the positive direction. The figure marks the mass. Enter the impulse of the net force.",
        ans,
        "N s",
        f"\\(\\Delta p = m\\Delta v = 0.50\\times(9.0-4.0)\\), which equals \\({show(ans)}\\,\\mathrm{{N\\,s}}\\). The change in velocity alone is not the impulse.",
        blocks("0.50 kg", "track", "the cart whose momentum changes"),
        "A 0.50 kilogram block on a track. No impulse is written.",
    )
    b.order(
        1,
        r"The impulse on one body is wanted from its mass and its initial and final velocities. The figure marks the body. Put the steps in order.",
        [
            "Subtract the initial velocity from the final velocity.",
            "Multiply that change by the mass.",
            "Assign that product to the impulse of the net force.",
        ],
        r"The velocity change has to exist before it is multiplied by the mass. The impulse is that product, so it cannot be named before the product exists.",
        blocks("m", "track", "one body"),
        "A block on a track. No impulse is written.",
    )
    ans = 1.2 * (6 - (-2)) / 0.08
    b.num(
        2,
        r"A \(1.2\,\mathrm{kg}\) puck goes from \(-2.0\,\mathrm{m/s}\) to \(+6.0\,\mathrm{m/s}\) in \(0.08\,\mathrm{s}\). The figure marks the duration. Enter the average force during that interval.",
        ans,
        "N",
        f"The momentum change is \\(1.2\\times 8.0 = 9.6\\,\\mathrm{{kg\\,m/s}}\\). The average force is that change divided by \\(0.08\\,\\mathrm{{s}}\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). The momentum change itself is not a force.",
        pulse("average", "0.08 s", "the duration of the average force"),
        "A force-time rectangle labeled with a duration of 0.08 seconds. No force magnitude is written.",
    )
    b.sym(
        2,
        r"A particle of mass \(m\) changes velocity from \(vi\) to \(vf\) along a line. Enter the impulse of the net force using the names m, vf, and vi.",
        "m*(vf-vi)",
        {"m": (0.2, 5.0), "vf": (-5.0, 12.0), "vi": (-8.0, 8.0)},
        r"Impulse equals \(\Delta p = m(v_f - v_i)\). The names in the answer are \(m\), \(vf\), and \(vi\). Dividing by the mass would leave the change in velocity.",
        alternates=["m*vf-m*vi", "(vf-vi)*m"],
    )
    b.mc(
        2,
        r"The same change in momentum is spread over a longer time. The average force",
        [
            "is larger.",
            "is smaller.",
            "is zero, because the impulse is the same.",
            "changes the mass.",
        ],
        1,
        r"Average force is impulse divided by time. The impulse is fixed by the momentum change, so a longer time means a smaller average force. The mass is not changed by the duration.",
    )
    ans = 30 * 0.20 + 10 * 0.50
    b.num(
        3,
        r"A force of \(30\,\mathrm{N}\) acts for \(0.20\,\mathrm{s}\), then a force of \(10\,\mathrm{N}\) acts for \(0.50\,\mathrm{s}\), both in the positive direction. The figure marks the two pieces. Enter the total impulse.",
        ans,
        "N s",
        f"The impulse is the sum of the areas: \\(30\\times 0.20 + 10\\times 0.50 = 6 + 5\\), which equals \\({show(ans)}\\,\\mathrm{{N\\,s}}\\). Adding the forces without the times does not give an impulse.",
        pulse("30 N then 10 N", "0.20 s then 0.50 s", "two successive forces"),
        "A force-time sketch labeled 30 newtons then 10 newtons, and 0.20 seconds then 0.50 seconds. No total impulse is written.",
    )
    b.find_error(
        3,
        r"A constant force acts for a known time. Exactly one step is false.",
        [
            "Momentum is mass times velocity.",
            "Impulse equals the change in momentum.",
            "For a constant force, the impulse is the force times the time.",
            "The change in velocity equals the force times the time, with no division by the mass.",
        ],
        3,
        r"The impulse is \(F\Delta t\), and the change in velocity is that impulse divided by the mass. The first three steps match the definitions. The last step leaves the mass out.",
        reasons=[
            "The change in velocity is the impulse divided by the mass.",
            "A constant force times the time is not the impulse.",
            "Momentum is mass divided by velocity.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The unit \(\mathrm{N\,s}\)",
        [
            r"names the same quantity as \(\mathrm{kg\,m/s}\).",
            "names a force.",
            "names an energy.",
            r"is the same unit as \(\mathrm{N/s}\).",
        ],
        0,
        r"A newton is a \(\mathrm{kg\,m/s^2}\), so a newton-second is a \(\mathrm{kg\,m/s}\), the unit of momentum and of impulse. It is not a force, not an energy, and not a newton per second.",
    )
    ans = 0.20 * (6 + 8)
    b.num(
        4,
        r"A \(0.20\,\mathrm{kg}\) ball hits a wall at \(8.0\,\mathrm{m/s}\) and rebounds at \(6.0\,\mathrm{m/s}\). Take the incoming direction as positive for the description, and enter the magnitude of the impulse delivered to the ball. The figure marks the ball and the wall.",
        ans,
        "N s",
        f"The velocity changes from \\(+8.0\\) to \\(-6.0\\), a change of \\(-14\\,\\mathrm{{m/s}}\\). The impulse magnitude is \\(0.20\\times 14\\), which equals \\({show(ans)}\\,\\mathrm{{N\\,s}}\\). Using the difference of the speeds, \\(2\\,\\mathrm{{m/s}}\\), would be the change if the ball had not reversed.",
        blocks("0.20 kg", "wall", "a ball hitting a wall", "8 m/s"),
        "A 0.20 kilogram block approaching a wall, with an arrow labeled 8 meters per second. No impulse is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            "Impulse equals the change in momentum.",
            "Impulse equals the change in velocity.",
            "A net impulse of zero leaves the momentum unchanged.",
            "The average force is the impulse divided by the duration.",
        ],
        [0, 2, 3],
        r"Impulse is \(\Delta p\), so a zero impulse leaves \(p\) unchanged, and the average force is that impulse over the duration. Impulse is not \(\Delta v\).",
        preview=p,
    )
    b.mc(
        4,
        r"A ball hits a wall and the velocity reverses. The magnitude of the impulse on the ball is",
        [
            "the mass times the difference of the incoming and outgoing speeds.",
            "the mass times the sum of the incoming and outgoing speeds.",
            "zero, because the wall does not move.",
            "equal to the incoming momentum, because the mass does not change.",
        ],
        1,
        r"Reversal makes \(\Delta v\) the sum of the two speeds, with a sign. The mass times that sum is the impulse magnitude. The wall can deliver an impulse without moving. The incoming momentum alone misses the rebound.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_momentum(token):
    sid = "momentum-conservation"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows two bodies and no third object pushing on them. Their total momentum is constant when",
        [
            "the net external force on the pair is zero.",
            "each body's momentum is separately constant.",
            "the kinetic energy is constant.",
            "the internal forces are small.",
        ],
        0,
        r"Only the net external force changes the total momentum. Internal forces can be large and still cancel in pairs. Kinetic energy is a separate ledger. Each body can change its own momentum.",
        blocks("A", "B", "an isolated pair"),
        "Two blocks with no outside arrow. No velocities are written.",
    )
    ans = 70 * 0.40 / 50
    b.num(
        1,
        r"Two skaters stand at rest on frictionless ice. After they push off, the \(70\,\mathrm{kg}\) skater moves at \(0.40\,\mathrm{m/s}\). The figure marks the two masses. Enter the speed of the \(50\,\mathrm{kg}\) skater.",
        ans,
        "m/s",
        f"The total momentum stays zero, so \\(70\\times 0.40 = 50 v\\). The speed is \\({show(ans)}\\,\\mathrm{{m/s}}\\), opposite the heavier skater. The lighter skater is faster, not slower.",
        blocks("70 kg", "50 kg", "two skaters pushing apart", "0.40 m/s"),
        "Blocks of 70 kilograms and 50 kilograms, with an arrow labeled 0.40 meters per second on the heavier skater. The lighter skater's speed is not written.",
    )
    b.order(
        1,
        r"Two bodies start at rest and then push apart on a frictionless surface. One velocity is known, and the other is wanted. The figure shows the pair. Put the steps in order.",
        [
            "Multiply the known mass by its velocity. Call the product that body's momentum.",
            "Reverse the sign of that momentum.",
            "Divide the reversed momentum by the other mass. The quotient is the other body's velocity.",
        ],
        r"The known momentum has to exist before it is reversed. The other velocity is that reversed momentum divided by the other mass, so the division cannot come first.",
        blocks("known", "other", "two bodies that started at rest"),
        "Two blocks, one marked known and one marked other. No second velocity is written.",
    )
    ans = (4.0 * 15 - 1.5 * 28) / 2.5
    b.num(
        2,
        r"A \(4.0\,\mathrm{kg}\) shell moving at \(15\,\mathrm{m/s}\) splits into a \(1.5\,\mathrm{kg}\) piece that continues at \(28\,\mathrm{m/s}\) in the same direction and a \(2.5\,\mathrm{kg}\) piece. External forces during the split are negligible. The figure marks the two pieces. Enter the velocity of the \(2.5\,\mathrm{kg}\) piece, with the original direction positive.",
        ans,
        "m/s",
        f"Momentum: \\(4.0\\times 15 = 1.5\\times 28 + 2.5 v\\). Then \\(60 - 42 = 2.5 v\\), so \\(v\\) equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Giving the second piece the same \\(28\\,\\mathrm{{m/s}}\\) would not conserve momentum.",
        blocks("1.5 kg", "2.5 kg", "the two pieces of the shell"),
        "A 1.5 kilogram piece and a 2.5 kilogram piece. The second velocity is not written.",
    )
    b.sym(
        2,
        r"Two bodies start at rest. After they push apart, body 1 has mass \(m1\) and velocity \(v1\). Body 2 has mass \(m2\). No external force acts. Enter the velocity of body 2 using the names m1, v1, and m2.",
        "-m1*v1/m2",
        {"m1": (0.4, 8.0), "v1": (0.2, 6.0), "m2": (0.4, 8.0)},
        r"The total momentum stays zero, so \(m_2 v_2 = -m_1 v_1\) and \(v_2 = -m_1 v_1/m_2\). The lighter body has the larger speed. The opposite mass ratio would give body 1's velocity instead.",
        alternates=["-m1*v1*m2**(-1)", "(-m1/m2)*v1"],
    )
    b.mc(
        2,
        r"The system is a falling ball, and the ball alone is the system. During the fall,",
        [
            "the ball's momentum is conserved, because gravity is internal.",
            "the ball's momentum is not conserved, because gravity is an external force.",
            "the ball's momentum is conserved, because the speed is increasing.",
            "the ball's mass changes.",
        ],
        1,
        r"Gravity is external to the ball alone, so the ball's momentum changes. An increasing speed is the evidence of that change, not a reason the momentum is conserved. The mass stays the same.",
    )
    ans = -(1.0 * 4 + 2.0 * (-3)) / 3.0
    b.num(
        3,
        r"A \(6.0\,\mathrm{kg}\) object at rest breaks into three pieces. A \(1.0\,\mathrm{kg}\) piece moves at \(+4.0\,\mathrm{m/s}\), and a \(2.0\,\mathrm{kg}\) piece moves at \(-3.0\,\mathrm{m/s}\). The third piece has mass \(3.0\,\mathrm{kg}\). External forces are negligible. The figure marks the three pieces. Enter the velocity of the \(3.0\,\mathrm{kg}\) piece.",
        ans,
        "m/s",
        f"The total momentum stays zero: \\(0 = 1.0\\times 4.0 + 2.0\\times(-3.0) + 3.0 v\\). Then \\(3.0 v = 2.0\\), so \\(v\\) equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The signed sum of the known momenta has to be canceled, not averaged.",
        axis_masses(["1.0 kg, +4 m/s", "2.0 kg, -3 m/s", "3.0 kg"], "three pieces from rest"),
        "Three labels: 1.0 kilogram at +4 meters per second, 2.0 kilograms at -3 meters per second, and 3.0 kilograms with no velocity.",
    )
    b.find_error(
        3,
        r"Two skaters push off on frictionless ice from rest. Exactly one step is false.",
        [
            "The skaters push on each other.",
            "Those pushes are equal and opposite.",
            "The total momentum stays zero.",
            "The lighter skater therefore has the smaller speed.",
        ],
        3,
        r"Equal-magnitude momenta and a smaller mass mean a larger speed. The first three steps are the third law and conservation from rest. The last step reverses the mass comparison.",
        reasons=[
            "The lighter skater has the larger speed, because the momenta have equal magnitude.",
            "The pushes are not equal and opposite.",
            "The total momentum does not stay zero on frictionless ice.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"An object at rest explodes into two pieces. External forces are negligible. The kinetic energy",
        [
            "must stay zero.",
            "can increase while the total momentum stays zero.",
            "must decrease.",
            "equals the total momentum.",
        ],
        1,
        r"Internal energy can become kinetic energy in the explosion, so the kinetic energy rises. The momenta are opposite and still sum to zero. Kinetic energy is not equal to momentum.",
    )
    ans = 2.0 * 5.0 / 40
    b.num(
        4,
        r"A \(40\,\mathrm{kg}\) person on frictionless ice throws a \(2.0\,\mathrm{kg}\) package at \(5.0\,\mathrm{m/s}\) relative to the ground. Both were at rest. The figure marks the person and the package. Enter the speed of the person after the throw.",
        ans,
        "m/s",
        f"\\(0 = 40 v + 2.0\\times 5.0\\), so the person's speed is \\({show(ans)}\\,\\mathrm{{m/s}}\\), opposite the package. The \\(5.0\\,\\mathrm{{m/s}}\\) is already relative to the ground, so it is not added again to a recoil.",
        blocks("40 kg", "2.0 kg", "a person throwing a package", "5.0 m/s"),
        "A 40 kilogram block and a 2.0 kilogram block, with an arrow labeled 5.0 meters per second. The person's speed is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            "A zero net external force implies a constant total momentum.",
            "Internal third-law pairs cancel in the total momentum.",
            "Kinetic energy must stay constant whenever the total momentum does.",
            "An external impulse changes the total momentum.",
        ],
        [0, 1, 3],
        r"External impulse is the change in total momentum, and internal pairs cancel. Kinetic energy can still change, as it does in an explosion or an inelastic collision.",
        preview=p,
    )
    b.mc(
        4,
        r"Friction from the ice on two skaters, with the system defined as the two skaters,",
        [
            "is an internal force.",
            "is an external force.",
            "cancels on each skater separately, so each momentum is constant.",
            "makes the total momentum stay constant even while it acts.",
        ],
        1,
        r"The ice is outside the two-skater system, so its friction is external and can change the total momentum. It does not cancel on each skater by itself.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_inelastic(token):
    sid = "inelastic-collisions"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows two bodies that stick together in a collision with negligible external impulse. After the collision,",
        [
            "they share one velocity, and the kinetic energy is lower unless the relative velocity was already zero.",
            "they share one velocity, and the kinetic energy is unchanged.",
            "momentum is not conserved, because they stick.",
            "each keeps its own incoming velocity.",
        ],
        0,
        r"Sticking means one common velocity, fixed by momentum conservation. Kinetic energy drops when the incoming velocities differed. Sticking does not cancel momentum conservation, and the bodies do not keep separate incoming velocities.",
        blocks("m1", "m2", "a sticking collision"),
        "Two blocks approaching each other. No common velocity is written.",
    )
    ans = (2.0 * 6.0) / (2.0 + 4.0)
    b.num(
        1,
        r"A \(2.0\,\mathrm{kg}\) block at \(6.0\,\mathrm{m/s}\) hits a \(4.0\,\mathrm{kg}\) block at rest, and they stick. External impulse is negligible. The figure marks the masses and the incoming speed. Enter the common speed.",
        ans,
        "m/s",
        f"\\(v = (2.0\\times 6.0)/(2.0+4.0) = 12/6\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The incoming \\(6.0\\,\\mathrm{{m/s}}\\) is not the common speed, because the target has mass too.",
        blocks("2.0 kg", "4.0 kg", "a block hitting a resting block", "6.0 m/s"),
        "Blocks of 2.0 kilograms and 4.0 kilograms, with an arrow labeled 6.0 meters per second. No common speed is written.",
    )
    b.order(
        1,
        r"Two bodies stick, external impulse is negligible, and the common velocity is wanted. The figure shows the pair. Put the steps in order.",
        [
            "Add the masses. Call the sum the total mass.",
            "Multiply the first mass by its velocity and divide by that total mass. Call this the first contribution.",
            "Multiply the second mass by its velocity, divide by the total mass, and add the first contribution.",
        ],
        r"The total mass has to exist before either momentum is divided by it. The second contribution is added to the first, so it cannot be formed before the first contribution exists.",
        blocks("first", "second", "two bodies that will stick"),
        "Two blocks labeled first and second. No common velocity is written.",
    )
    v_stick = (3.0 * 4.0 + 1.0 * (-2.0)) / 4.0
    ki = 0.5 * 3.0 * 16 + 0.5 * 1.0 * 4
    kf = 0.5 * 4.0 * v_stick ** 2
    ans = ki - kf
    b.num(
        2,
        r"A \(3.0\,\mathrm{kg}\) block at \(4.0\,\mathrm{m/s}\) hits a \(1.0\,\mathrm{kg}\) block at \(-2.0\,\mathrm{m/s}\), and they stick. External impulse is negligible. The figure marks the two blocks. Enter the kinetic energy lost.",
        ans,
        "J",
        f"The common velocity is \\((12 - 2)/4 = 2.5\\,\\mathrm{{m/s}}\\). The initial kinetic energy is \\(24 + 2 = 26\\,\\mathrm{{J}}\\), and the final kinetic energy is \\(\\frac12(4)(2.5)^2 = 12.5\\,\\mathrm{{J}}\\). The loss equals \\({show(ans)}\\,\\mathrm{{J}}\\). Momentum conservation does not keep this kinetic energy.",
        blocks("3.0 kg", "1.0 kg", "two blocks that stick"),
        "Blocks of 3.0 kilograms and 1.0 kilograms. No energy loss is written.",
    )
    b.sym(
        2,
        r"Masses \(m1\) and \(m2\) have velocities \(v1\) and \(v2\) along a line. They stick, and the external impulse is negligible. Enter the common velocity using the names m1, v1, m2, and v2.",
        "(m1*v1+m2*v2)/(m1+m2)",
        {"m1": (0.3, 6.0), "v1": (0.2, 10.0), "m2": (0.3, 6.0), "v2": (-6.0, 6.0)},
        r"The common velocity is the total momentum divided by the total mass. Leaving a mass out of the denominator treats the collision as if one body had no inertia.",
        alternates=["(m1*v1+m2*v2)*(m1+m2)**(-1)"],
    )
    b.mc(
        2,
        r"Among one-dimensional collisions with the same incoming momenta and negligible external impulse, a perfectly inelastic collision",
        [
            "loses the least kinetic energy.",
            "loses the most kinetic energy.",
            "gains kinetic energy.",
            "keeps the kinetic energy.",
        ],
        1,
        r"Sticking is the outcome with the largest kinetic-energy loss for those incoming momenta. It does not gain kinetic energy, and it does not keep it, unless the bodies were already moving together.",
    )
    ans = 0.5 * 2.0 * 64 - (0.5 * 2.0 * 25 + 0.5 * 2.0 * 9)
    b.num(
        3,
        r"A \(2.0\,\mathrm{kg}\) block at \(8.0\,\mathrm{m/s}\) hits a \(2.0\,\mathrm{kg}\) block at rest. They do not stick. The target leaves at \(3.0\,\mathrm{m/s}\) in the original direction. External impulse is negligible. The figure marks the incoming speed. Enter the kinetic energy lost.",
        ans,
        "J",
        f"Momentum gives \\(16 = 2.0 v_1 + 2.0\\times 3.0\\), so the projectile's final speed is \\(5.0\\,\\mathrm{{m/s}}\\). The initial kinetic energy is \\(64\\,\\mathrm{{J}}\\) and the final kinetic energy is \\(25 + 9 = 34\\,\\mathrm{{J}}\\). The loss equals \\({show(ans)}\\,\\mathrm{{J}}\\). Equal masses would exchange speeds only in an elastic collision, which this is not.",
        blocks("2.0 kg", "2.0 kg", "a collision that does not stick", "8.0 m/s"),
        "Two 2.0 kilogram blocks and an incoming arrow of 8.0 meters per second. No energy loss is written.",
    )
    b.find_error(
        3,
        r"Two bodies stick in a collision with negligible external impulse. Exactly one step is false.",
        [
            "Momentum is conserved.",
            "The bodies share one final velocity.",
            "That velocity is the total momentum divided by the total mass.",
            "The kinetic energy is the same before and after.",
        ],
        3,
        r"Sticking removes kinetic energy whenever the bodies were not already moving as one. The first three steps are momentum conservation for a perfectly inelastic collision.",
        reasons=[
            "Sticking removes kinetic energy when the incoming velocities differ.",
            "Momentum is not conserved when the bodies stick.",
            "The common velocity is not the total momentum divided by the total mass.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The kinetic energy lost in an inelastic collision",
        [
            "violates conservation of energy.",
            "becomes deformation and thermal energy.",
            "becomes extra momentum.",
            "means the external impulse was not negligible.",
        ],
        1,
        r"The lost kinetic energy is still energy: it is stored in deformation and in thermal energy. Momentum is not a place to store that loss. A negligible external impulse can still accompany a kinetic-energy loss.",
    )
    ans = 0.020 * 80 / (0.020 + 0.980)
    b.num(
        4,
        r"A \(0.020\,\mathrm{kg}\) dart moving at \(80\,\mathrm{m/s}\) sticks in a \(0.980\,\mathrm{kg}\) block that was at rest. External impulse during the hit is negligible. The figure marks the dart and the block. Enter the speed of the block just after the dart sticks.",
        ans,
        "m/s",
        f"The common speed is \\((0.020\\times 80)/1.000\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The dart's \\(80\\,\\mathrm{{m/s}}\\) is not the block's speed, because almost all of the mass was at rest.",
        blocks("0.020 kg", "0.980 kg", "a dart hitting a block", "80 m/s"),
        "A 0.020 kilogram dart and a 0.980 kilogram block, with an arrow labeled 80 meters per second. The later speed is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            "A perfectly inelastic collision leaves the bodies with one common velocity.",
            "Momentum can be conserved while kinetic energy drops.",
            "Sticking increases the kinetic energy.",
            "An external impulse during the collision changes the total momentum of the two bodies.",
        ],
        [0, 1, 3],
        r"Perfectly inelastic means one common velocity. Momentum conservation and a kinetic-energy loss can happen together. An outside impulse changes the total. Sticking does not increase kinetic energy.",
        preview=p,
    )
    b.mc(
        4,
        r"A light projectile sticks in a much heavier target that was at rest. The common speed is",
        [
            "about equal to the projectile's incoming speed.",
            "much smaller than the projectile's incoming speed.",
            "larger than the projectile's incoming speed.",
            "independent of the target's mass.",
        ],
        1,
        r"The common speed is the incoming momentum divided by the total mass. A heavy target makes that quotient much smaller than the incoming speed. The target's mass is in the denominator, so it is not irrelevant.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_elastic(token):
    sid = "elastic-collisions"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows a one-dimensional collision. It is elastic when",
        [
            "both momentum and kinetic energy are conserved.",
            "only kinetic energy is conserved.",
            "the bodies stick.",
            "each outgoing speed equals the incoming speed of that same body, for any masses.",
        ],
        0,
        r"Elastic means both conservation laws. Sticking is the perfectly inelastic case. Equal masses exchange velocities, but unequal masses do not each keep their own incoming speed.",
        blocks("m1", "m2", "a one-dimensional collision"),
        "Two blocks on a line. No outgoing speeds are written.",
    )
    ans = 2 * 2.0 * 3.0 / (2.0 + 1.0)
    b.num(
        1,
        r"A \(2.0\,\mathrm{kg}\) body at \(3.0\,\mathrm{m/s}\) hits a \(1.0\,\mathrm{kg}\) body at rest. The collision is elastic and one-dimensional. The figure marks the masses and the incoming speed. Enter the final speed of the \(1.0\,\mathrm{kg}\) body.",
        ans,
        "m/s",
        f"With the target at rest, \\(v_{{2f}} = 2 m_1 v_1/(m_1+m_2) = 2(2.0)(3.0)/3.0\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The masses are not equal, so the target does not simply take \\(3.0\\,\\mathrm{{m/s}}\\) while the projectile stops.",
        blocks("2.0 kg", "1.0 kg", "an elastic hit on a resting target", "3.0 m/s"),
        "Blocks of 2.0 kilograms and 1.0 kilograms, with an arrow labeled 3.0 meters per second. No outgoing speed is written.",
    )
    b.order(
        1,
        r"A target is at rest. The collision is elastic and one-dimensional, and the projectile's final velocity is wanted. The figure shows the pair. Put the steps in order.",
        [
            "Add the two masses. Call the sum the total mass.",
            "Subtract the target mass from the projectile mass, then divide by that total mass.",
            "Multiply the quotient by the incoming speed. That product is the projectile's final velocity.",
        ],
        r"The total mass has to exist before the mass difference is divided by it. The incoming speed multiplies that quotient, so the speed is applied last.",
        blocks("projectile", "target", "a target at rest"),
        "A projectile and a target at rest. No final velocity is written.",
    )
    ans = (2 * 2.0 / 5.0) * 5.0 + ((3.0 - 2.0) / 5.0) * (-1.0)
    b.num(
        2,
        r"A \(2.0\,\mathrm{kg}\) body at \(5.0\,\mathrm{m/s}\) hits a \(3.0\,\mathrm{kg}\) body at \(-1.0\,\mathrm{m/s}\). The collision is elastic and one-dimensional. Take the positive direction as the incoming direction of the \(2.0\,\mathrm{kg}\) body. The figure marks both bodies. Enter the final velocity of the \(3.0\,\mathrm{kg}\) body.",
        ans,
        "m/s",
        f"\\(v_{{2f}} = [2(2.0)(5.0) + (3.0-2.0)(-1.0)]/5.0 = 19/5\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Momentum alone, without kinetic energy, would leave this velocity free.",
        blocks("2.0 kg", "3.0 kg", "both bodies moving before an elastic collision"),
        "Blocks of 2.0 kilograms and 3.0 kilograms. No final velocity is written.",
    )
    b.sym(
        2,
        r"An elastic one-dimensional collision has a target of mass \(m2\) at rest. The projectile has mass \(m1\) and incoming speed \(v1\). Enter the target's final velocity using the names m1, m2, and v1.",
        "2*m1*v1/(m1+m2)",
        {"m1": (0.3, 8.0), "m2": (0.3, 8.0), "v1": (0.4, 12.0)},
        r"With \(v_2 = 0\), the target's outgoing velocity is \(2 m_1 v_1/(m_1+m_2)\). Equal masses make this equal to \(v_1\). A very heavy target makes it small.",
        alternates=["(2*m1*v1)/(m1+m2)", "2*m1*v1*(m1+m2)**(-1)"],
    )
    b.mc(
        2,
        r"A light projectile hits a heavy target that is at rest. The collision is elastic and one-dimensional. Afterward,",
        [
            "the projectile rebounds and the target moves slowly forward.",
            "both bodies stop.",
            "the projectile continues forward faster than it came in.",
            "the bodies stick.",
        ],
        0,
        r"The mass difference \(m_1 - m_2\) is negative, so the projectile's final velocity is backward. The target, which was at rest, moves forward slowly. Sticking would be inelastic. The projectile does not speed up.",
    )
    ans = ((0.2 - 5.0) / 5.2) * 6.0
    b.num(
        3,
        r"A \(0.20\,\mathrm{kg}\) body at \(6.0\,\mathrm{m/s}\) hits a \(5.0\,\mathrm{kg}\) body at rest. The collision is elastic and one-dimensional. Take the incoming direction as positive. The figure marks the masses and the incoming speed. Enter the final velocity of the \(0.20\,\mathrm{kg}\) body.",
        ans,
        "m/s",
        f"\\(v_{{1f}} = (0.20-5.0)/(5.2)\\times 6.0\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The negative sign is the rebound. Reporting \\(+6.0\\) would mean the heavy target was not there.",
        blocks("0.20 kg", "5.0 kg", "a light body hitting a heavy body", "6.0 m/s"),
        "A 0.20 kilogram block and a 5.0 kilogram block, with an arrow labeled 6.0 meters per second. No rebound velocity is written.",
    )
    b.find_error(
        3,
        r"An elastic collision on a line has a target at rest, and the masses are equal. Exactly one step is false.",
        [
            "Momentum is conserved along the line.",
            "Kinetic energy is conserved.",
            "The two velocities are exchanged.",
            "The target stops, and the projectile keeps its incoming speed.",
        ],
        3,
        r"Exchange means the projectile stops and the target leaves with the incoming speed. The last step swaps those two outcomes. The first three steps are the elastic equal-mass case.",
        reasons=[
            "The projectile stops and the target takes the incoming speed.",
            "Kinetic energy is not conserved in this elastic collision.",
            "Equal masses do not exchange velocities.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"In a one-dimensional elastic collision, the relative velocity after the collision",
        [
            "has the same magnitude as the relative velocity before, and the opposite sign.",
            "is zero.",
            "is fixed by kinetic energy alone, with no use of momentum.",
            "is always equal to the velocity of the heavier body.",
        ],
        0,
        r"The separation speed equals the approach speed, which is the statement that the relative velocity reverses. It is not zero, that would be sticking. Both conservation laws are required.",
    )
    ans = ((4.0 - 2.0) / 6.0) * 3.0 + (2 * 2.0 / 6.0) * 1.0
    b.num(
        4,
        r"A \(4.0\,\mathrm{kg}\) body at \(3.0\,\mathrm{m/s}\) hits a \(2.0\,\mathrm{kg}\) body at \(1.0\,\mathrm{m/s}\). Both velocities are in the same direction. The collision is elastic and one-dimensional. The figure marks the two bodies. Enter the final velocity of the \(4.0\,\mathrm{kg}\) body.",
        ans,
        "m/s",
        f"\\(v_{{1f}} = [(4.0-2.0)(3.0) + 2(2.0)(1.0)]/6.0 = 10/6\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The heavier body slows down but does not reverse, because it was not the lighter one and the target was already moving forward.",
        blocks("4.0 kg", "2.0 kg", "two bodies moving the same way"),
        "Blocks of 4.0 kilograms and 2.0 kilograms. No final velocity is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about one-dimensional elastic collisions.",
        [
            "Both momentum and kinetic energy are conserved.",
            "Equal masses exchange velocities.",
            "A lighter projectile rebounds from a heavier target that was at rest.",
            "Kinetic energy conservation alone fixes both final velocities.",
        ],
        [0, 1, 2],
        r"Both quantities are conserved. Equal masses exchange, and a lighter projectile rebounds from a resting heavier target. Kinetic energy alone leaves one free variable; momentum supplies the other equation.",
        preview=p,
    )
    b.mc(
        4,
        r"A heavy projectile hits a very light target that is at rest. The collision is elastic and one-dimensional. The target leaves at",
        [
            "nearly twice the incoming speed.",
            "zero speed.",
            "the incoming speed, while the projectile stops.",
            "a speed larger than twice the incoming speed.",
        ],
        0,
        r"With \(m_2 \ll m_1\) and \(v_2 = 0\), \(v_{2f} = 2 m_1 v_1/(m_1+m_2)\) is nearly \(2 v_1\). The projectile does not stop. The target does not exceed twice the incoming speed.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_cm(token):
    sid = "center-of-mass-motion"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure marks two masses on a line. The center of mass of a system",
        [
            r"accelerates as the net external force divided by the total mass.",
            "accelerates under internal forces even when the net external force is zero.",
            "is always a point inside the material of the body.",
            "is the unweighted midpoint of the positions.",
        ],
        0,
        r"Internal forces cancel in the total, so \(a_{\mathrm{cm}} = F_{\mathrm{ext}}/M\). The center of mass of a ring lies in the empty middle. Unequal masses do not sit at the unweighted midpoint.",
        coord_line([(0, "m1"), (1, "m2")], "two positions"),
        "A line with two mass labels. The center of mass is not marked.",
    )
    ans = (3.0 * 4.0) / 5.0
    b.num(
        1,
        r"A \(2.0\,\mathrm{kg}\) mass is at \(x = 0\), and a \(3.0\,\mathrm{kg}\) mass is at \(x = 4.0\,\mathrm{m}\). The figure marks both positions. Enter the center-of-mass coordinate.",
        ans,
        "m",
        f"\\(x_{{\\mathrm{{cm}}}} = (3.0\\times 4.0)/(2.0+3.0) = 12/5\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). The midpoint, \\(2.0\\,\\mathrm{{m}}\\), would be right only if the masses were equal.",
        coord_line([(0, "2.0 kg"), (4, "3.0 kg")], "two masses on a line"),
        "A line with 2.0 kilograms at 0 and 3.0 kilograms at 4.0 meters. The center of mass is not marked.",
    )
    b.order(
        1,
        r"The center-of-mass coordinate of two masses is wanted. The figure shows the two positions without coordinates. Put the steps in order.",
        [
            "Add the masses. Call the sum the total mass.",
            "Multiply the first mass by its coordinate and divide by the total mass.",
            "Multiply the second mass by its coordinate, divide by the total mass, and add the first contribution.",
        ],
        r"Each contribution is a mass times a coordinate divided by the total mass, so the total mass comes first. The second contribution is added to the first, so it uses the result of the previous step.",
        coord_line([(0, "first"), (1, "second")], "two unlabeled positions"),
        "A line with two marks labeled first and second. No center of mass is marked.",
    )
    ans = (2.0 * 4.0 + 6.0 * (-1.0)) / 8.0
    b.num(
        2,
        r"A \(2.0\,\mathrm{kg}\) body moves at \(4.0\,\mathrm{m/s}\), and a \(6.0\,\mathrm{kg}\) body moves at \(-1.0\,\mathrm{m/s}\). The positive direction is to the right. The figure marks the two bodies. Enter the center-of-mass velocity.",
        ans,
        "m/s",
        f"\\(v_{{\\mathrm{{cm}}}} = (2.0\\times 4.0 + 6.0\\times(-1.0))/8.0 = 2/8\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). An unweighted average of the velocities would ignore the heavier body.",
        blocks("2.0 kg", "6.0 kg", "two velocities", "4 and -1 m/s"),
        "Blocks of 2.0 kilograms and 6.0 kilograms, with a caption of 4 and -1 meters per second. The center-of-mass velocity is not written.",
    )
    b.sym(
        2,
        r"Mass \(m1\) is at coordinate \(x1\), and mass \(m2\) is at coordinate \(x2\). Enter the center-of-mass coordinate using the names m1, x1, m2, and x2.",
        "(m1*x1+m2*x2)/(m1+m2)",
        {"m1": (0.3, 6.0), "x1": (0.0, 5.0), "m2": (0.3, 6.0), "x2": (0.0, 8.0)},
        r"The center of mass is the mass-weighted average. Dividing by only one mass drops the other body's share of the total.",
        alternates=["(m1*x1+m2*x2)*(m1+m2)**(-1)"],
    )
    b.mc(
        2,
        r"Two bodies collide, and the net external force on the pair is zero. During the collision the center-of-mass velocity",
        [
            "changes to follow the heavier body.",
            "stays constant.",
            "must be zero.",
            "equals the kinetic energy divided by the total mass.",
        ],
        1,
        r"No external force means the total momentum, and therefore the center-of-mass velocity, stays constant. It does not have to be zero unless it started at zero. Kinetic energy over mass is not a velocity of the center of mass.",
    )
    ans = (8.0 / (1.5 + 2.5)) * 3.0
    b.num(
        3,
        r"Bodies of \(1.5\,\mathrm{kg}\) and \(2.5\,\mathrm{kg}\) feel a net external force of \(8.0\,\mathrm{N}\). They start at rest. The figure marks the two bodies and the external force. Enter the center-of-mass speed after \(3.0\,\mathrm{s}\).",
        ans,
        "m/s",
        f"The total mass is \\(4.0\\,\\mathrm{{kg}}\\), so \\(a_{{\\mathrm{{cm}}}} = 8.0/4.0 = 2.0\\,\\mathrm{{m/s^2}}\\). From rest, the speed after \\(3.0\\,\\mathrm{{s}}\\) is \\(6.0\\,\\mathrm{{m/s}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Internal forces between the bodies do not add to this acceleration.",
        blocks("1.5 kg", "2.5 kg", "an external force on two bodies", "8.0 N"),
        "Blocks of 1.5 kilograms and 2.5 kilograms, with an arrow labeled 8.0 newtons. No center-of-mass speed is written.",
    )
    b.find_error(
        3,
        r"A system has no net external force. Exactly one step is false.",
        [
            "The center-of-mass coordinate is the mass-weighted average of the positions.",
            "Internal forces come in third-law pairs.",
            "Those pairs cancel in the total momentum.",
            "The center of mass therefore accelerates.",
        ],
        3,
        r"Canceling internal pairs leaves only the external force, which is zero, so the center of mass does not accelerate. The first three steps are the definition and the third law.",
        reasons=[
            "With zero net external force the center of mass does not accelerate.",
            "Internal forces do not come in third-law pairs.",
            "The center of mass is an unweighted average of the positions.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The center of mass of a uniform rod is",
        [
            "at one end.",
            "at the geometric center.",
            "closer to the end that is moving faster.",
            "outside the rod, beyond one end.",
        ],
        1,
        r"A uniform rod has its mass spread evenly, so the mass-weighted average is the geometric center. Spin does not move that point. A ring, not a filled rod, has its center of mass off the material.",
        coord_line([(0, "end"), (1, "end")], "a uniform rod"),
        "A line with both ends marked. The center is not labeled.",
    )
    ans = (2.0 * 3.0 + 4.0 * 6.0) / 7.0
    b.num(
        4,
        r"Three particles lie on a line: \(1.0\,\mathrm{kg}\) at \(x = 0\), \(2.0\,\mathrm{kg}\) at \(x = 3.0\,\mathrm{m}\), and \(4.0\,\mathrm{kg}\) at \(x = 6.0\,\mathrm{m}\). The figure marks all three. Enter the center-of-mass coordinate.",
        ans,
        "m",
        f"The moment sum is \\(0 + 6.0 + 24 = 30\\). The mass total is \\(7.0\\,\\mathrm{{kg}}\\). The coordinate is \\(30/7\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Leaving out the \\(4.0\\,\\mathrm{{kg}}\\) particle would move the average toward the origin.",
        coord_line([(0, "1.0 kg"), (3, "2.0 kg"), (6, "4.0 kg")], "three particles"),
        "A line with 1.0 kilogram at 0, 2.0 kilograms at 3.0 meters, and 4.0 kilograms at 6.0 meters. The center of mass is not marked.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            "The center-of-mass velocity is the total momentum divided by the total mass.",
            "The center-of-mass acceleration is the net external force divided by the total mass.",
            "A collision with no external force changes the center-of-mass velocity.",
            "A body at rest can split into pieces moving in opposite directions while the center of mass stays put.",
        ],
        [0, 1, 3],
        r"\(v_{\mathrm{cm}} = P/M\) and \(a_{\mathrm{cm}} = F_{\mathrm{ext}}/M\). No external force means the center-of-mass velocity does not change. An object at rest can still break into canceling momenta.",
        preview=p,
    )
    b.mc(
        4,
        r"The center of mass of a thin ring",
        [
            "is on the rim, at the heaviest point.",
            "lies in the empty center, not on the material.",
            "is undefined, because the ring is curved.",
            "moves to the rim when the ring rotates.",
        ],
        1,
        r"Every mass element has an opposite element, so the mass-weighted average is the geometric center, which is empty. Rotation does not shift that average, and a curve does not make the average undefined.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_rotk(token):
    sid = "rotational-kinematics"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows a disk and a radial mark. Angular acceleration is",
        [
            "the rate of change of angular velocity.",
            "the angle itself.",
            "zero whenever the angular speed is constant only if the direction of rotation is changing.",
            r"measured so that one revolution is \(\pi\) radians.",
        ],
        0,
        r"\(\alpha = d\omega/dt\). The angle is \(\theta\), not the acceleration. Constant angular speed means \(\alpha = 0\). One revolution is \(2\pi\) radians.",
        disk_fig("mark", "ω", "a disk with a radial mark"),
        "A disk with a radial mark. No angular acceleration is written.",
    )
    ans = 1.4 + 0.75 * 6
    b.num(
        1,
        r"A wheel has initial angular velocity \(1.4\,\mathrm{rad/s}\) and constant angular acceleration \(0.75\,\mathrm{rad/s^2}\). The figure marks the duration, \(6.0\,\mathrm{s}\). Enter the angular velocity at the end of that time.",
        ans,
        "rad/s",
        f"\\(\\omega = 1.4 + 0.75\\times 6.0\\), which equals \\({show(ans)}\\,\\mathrm{{rad/s}}\\). The product \\(\\alpha t\\) alone would drop the initial angular velocity.",
        disk_fig("α = 0.75", "t = 6.0 s", "a wheel for 6.0 seconds"),
        "A disk captioned with 0.75 radians per second squared and 6.0 seconds. No final angular velocity is written.",
    )
    b.order(
        1,
        r"The final angular velocity is wanted, and the angular acceleration is constant. The figure shows the wheel. Put the steps in order.",
        [
            "Multiply the angular acceleration by the elapsed time.",
            "Add the initial angular velocity to that product.",
            "Assign that sum to the final angular velocity.",
        ],
        r"The change \(\alpha t\) has to exist before it is added to the initial angular velocity. The final angular velocity is that sum, so it is named last.",
        disk_fig("ω0", "α", "a wheel at constant angular acceleration"),
        "A disk with symbols for the initial angular velocity and the angular acceleration. No final value is written.",
    )
    ans = 3 * 4 + 0.5 * (-0.5) * 16
    b.num(
        2,
        r"A turntable starts at \(3.0\,\mathrm{rad/s}\) with constant angular acceleration \(-0.50\,\mathrm{rad/s^2}\). It turns for \(4.0\,\mathrm{s}\) from \(\theta_0 = 0\). The figure marks the duration. Enter the angular displacement.",
        ans,
        "rad",
        f"\\(\\theta = 3.0\\times 4.0 + \\frac12(-0.50)(4.0)^2 = 12 - 4\\), which equals \\({show(ans)}\\,\\mathrm{{rad}}\\). The negative acceleration reduces the displacement but does not reverse it: the final angular velocity is still \\(+1.0\\,\\mathrm{{rad/s}}\\).",
        disk_fig("ω0 = 3.0", "t = 4.0 s", "a slowing turntable"),
        "A disk captioned with initial angular velocity 3.0 radians per second and a duration of 4.0 seconds. No displacement is written.",
    )
    b.sym(
        2,
        r"The angular acceleration \(\alpha\) is constant. The initial angular velocity is omega0, the elapsed time is \(t\), and the initial angle is zero. The symbol alpha is the angular acceleration. Enter the angular displacement using the names omega0, alpha, and t.",
        "omega0*t+0.5*alpha*t**2",
        {"omega0": (0.2, 6.0), "alpha": (-1.5, 2.5), "t": (0.4, 5.0)},
        r"The constant-\(\alpha\) displacement is \(\omega_0 t + \frac12 \alpha t^2\). The names in the answer are omega0, alpha, and t. Dropping the one-half doubles the second term.",
        alternates=["omega0*t+(alpha*t**2)/2"],
    )
    b.mc(
        2,
        r"The angular acceleration and the angular velocity have opposite signs. The rotation is",
        [
            "speeding up.",
            "slowing down.",
            "at a zero angle.",
            "impossible, because the signs must match.",
        ],
        1,
        r"Opposite signs mean the angular velocity is changing toward zero, so the spin is slowing. The angle need not be zero. Opposite signs are the ordinary braking case.",
    )
    ans = (12 ** 2) / (2 * 2)
    b.num(
        3,
        r"A wheel spinning at \(12\,\mathrm{rad/s}\) has constant angular acceleration \(-2.0\,\mathrm{rad/s^2}\). The figure marks the initial spin. Enter the angular displacement until the wheel stops.",
        ans,
        "rad",
        f"\\(0 = 12^2 + 2(-2.0)\\theta\\), so \\(\\theta = 144/4\\), which equals \\({show(ans)}\\,\\mathrm{{rad}}\\). Stopping means the final angular velocity is zero, not that the angular acceleration is zero.",
        disk_fig("12 rad/s", "slowing", "a wheel that will stop"),
        "A disk marked 12 radians per second and slowing. No displacement is written.",
    )
    b.find_error(
        3,
        r"Someone is using the constant-angular-acceleration formulas. Exactly one step is false.",
        [
            r"Constant \(\alpha\) gives \(\omega = \omega_0 + \alpha t\).",
            r"The angle is \(\theta = \theta_0 + \omega_0 t + \frac12\alpha t^2\).",
            r"These match the line formulas with \(x\), \(v\), and \(a\) replaced by \(\theta\), \(\omega\), and \(\alpha\).",
            r"The same three formulas remain valid when \(\alpha\) changes with time.",
        ],
        3,
        r"The three formulas were derived for constant \(\alpha\). A changing \(\alpha\) needs the derivatives or an integral. The first three steps are the constant-\(\alpha\) analogy with motion on a line.",
        reasons=[
            r"The constant-\(\alpha\) formulas do not hold when \(\alpha\) changes with time.",
            r"\(\omega = \omega_0 + \alpha t\) is false when \(\alpha\) is constant.",
            r"The angle formula does not contain \(\frac12\alpha t^2\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"One full revolution is",
        [
            r"\(\pi\) radians.",
            r"\(2\pi\) radians.",
            "180 radians.",
            "1 radian.",
        ],
        1,
        r"The radian measure of a full circle is the circumference divided by the radius, which is \(2\pi\). Half a turn is \(\pi\) radians. One radian is the angle whose arc equals the radius.",
    )
    ans = 1.2 * 3.5 + 0.5 * (-0.20) * (3.5 ** 2)
    b.num(
        4,
        r"A rotor starts at \(1.2\,\mathrm{rad/s}\) with constant angular acceleration \(-0.20\,\mathrm{rad/s^2}\), from \(\theta_0 = 0\). The figure marks the duration, \(3.5\,\mathrm{s}\). Enter the angular displacement.",
        ans,
        "rad",
        f"\\(\\theta = 1.2\\times 3.5 + \\frac12(-0.20)(3.5)^2 = 4.2 - 1.225\\), which equals \\({show(ans)}\\,\\mathrm{{rad}}\\). The angular velocity at that instant is still positive, so the rotor has not stopped and reversed.",
        disk_fig("ω0 = 1.2", "t = 3.5 s", "a rotor for 3.5 seconds"),
        "A disk captioned with 1.2 radians per second and 3.5 seconds. No displacement is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement. Angles in the constant-acceleration formulas are in radians.",
        [
            r"\(\omega = d\theta/dt\).",
            r"\(\alpha = d\omega/dt\).",
            r"The formulas \(\omega = \omega_0 + \alpha t\) and \(\theta = \theta_0 + \omega_0 t + \frac12\alpha t^2\) hold when \(\alpha\) changes with time.",
            r"One revolution is \(2\pi\) radians.",
        ],
        [0, 1, 3],
        r"The two derivatives define \(\omega\) and \(\alpha\), and one turn is \(2\pi\) radians. The integrated formulas need constant \(\alpha\).",
        preview=p,
    )
    b.mc(
        4,
        r"The average angular velocity on an interval equals \((\omega_0+\omega)/2\)",
        [
            "for every motion, including a changing angular acceleration.",
            "when the angular acceleration is constant.",
            "only when the initial angular velocity is zero.",
            "never, because angles are in radians.",
        ],
        1,
        r"A constant angular acceleration makes \(\omega\) linear in time, so the average is the average of the endpoints. A changing \(\alpha\) bends that graph. Radians are the unit, not a reason to reject the average.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_tangential(token):
    sid = "tangential-velocity"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows a point at distance \(r\) from the axis of a rigid body. The tangential speed of the point is",
        [
            r"\(\omega r\), perpendicular to the radius, with \(\omega\) in rad/s.",
            r"\(\omega/r\).",
            "the same for every point of the body.",
            "computed with \\(\\omega\\) in degrees per second and no conversion.",
        ],
        0,
        r"Arc length is \(r\theta\) only in radians, so \(v = \omega r\) needs \(\omega\) in rad/s. The direction is perpendicular to the radius. Points at different radii do not share that speed.",
        disk_fig("r", "ω", "a point on a rigid body"),
        "A disk with a radius and an angular-speed mark. No tangential speed is written.",
    )
    ans = 3.5 * 0.80
    b.num(
        1,
        r"A point is \(0.80\,\mathrm{m}\) from the axis, and the rigid body turns at \(3.5\,\mathrm{rad/s}\). The figure marks the radius and the angular speed. Enter the tangential speed.",
        ans,
        "m/s",
        f"\\(v = \\omega r = 3.5\\times 0.80\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Dividing the angular speed by the radius would be a different quantity.",
        disk_fig("r = 0.80 m", "3.5 rad/s", "radius and angular speed"),
        "A disk with radius 0.80 meters and a mark of 3.5 radians per second. No tangential speed is written.",
    )
    b.order(
        1,
        r"The tangential speed of a point is wanted. The figure shows the point and the axis. Put the steps in order.",
        [
            "Confirm the angular speed is in radians per second.",
            "Multiply that angular speed by the distance from the axis.",
            "Assign the product to the tangential speed.",
        ],
        r"The product \(\omega r\) is wrong if \(\omega\) is still in revolutions or degrees. The multiplication uses the converted angular speed, and the tangential speed is that product.",
        disk_fig("r", "ω", "a point whose tangential speed is wanted"),
        "A disk with a radius and an angular-speed mark. No tangential speed is written.",
    )
    ans = (6.0 ** 2) * 0.25
    b.num(
        2,
        r"A rigid body turns at \(6.0\,\mathrm{rad/s}\). A point is \(0.25\,\mathrm{m}\) from the axis. The figure marks the radius and the angular speed. Enter the magnitude of the centripetal acceleration of that point.",
        ans,
        "m/s^2",
        f"\\(a_c = \\omega^2 r = 36\\times 0.25\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\), toward the axis. The product \\(\\omega r\\) is the tangential speed, not this acceleration.",
        disk_fig("r = 0.25 m", "6.0 rad/s", "the point whose inward acceleration is requested"),
        "A disk with radius 0.25 meters and a mark of 6.0 radians per second. No acceleration is written.",
    )
    b.sym(
        2,
        r"A rigid body has angular speed omega in radians per second. A point is a distance \(r\) from the axis. Enter the tangential speed using the names omega and r.",
        "omega*r",
        {"omega": (0.4, 20.0), "r": (0.05, 2.0)},
        r"The tangential speed is \(\omega r\). Dividing by \(r\) produces a quantity that is not a speed. The angular speed must already be in rad/s.",
        alternates=["r*omega"],
    )
    b.mc(
        2,
        r"At a fixed angular speed, doubling the distance from the axis",
        [
            "doubles the tangential speed.",
            "doubles the angular speed.",
            "leaves the tangential speed unchanged.",
            "cuts the centripetal acceleration in half.",
        ],
        0,
        r"\(v = \omega r\) doubles when \(r\) doubles and \(\omega\) stays fixed. The angular speed is shared, so it does not double. The centripetal acceleration \(\omega^2 r\) also doubles, rather than being cut in half.",
    )
    ans = 0.32 * 2.5
    b.num(
        3,
        r"A point \(0.32\,\mathrm{m}\) from the axis moves through an angle of \(2.5\,\mathrm{rad}\). The figure marks the radius and the angle. Enter the arc length.",
        ans,
        "m",
        f"\\(s = r\\theta = 0.32\\times 2.5\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). The angle is already in radians. Treating \\(2.5\\) as degrees would shrink the arc by a factor of \\(\\pi/180\\).",
        disk_fig("r = 0.32 m", "θ = 2.5 rad", "an angle along the rim"),
        "A disk with radius 0.32 meters and an angle of 2.5 radians. No arc length is written.",
    )
    b.find_error(
        3,
        r"A rigid body rotates at angular speed \(\omega\). Exactly one step is false.",
        [
            "The angular speed in \\(v = \\omega r\\) is in rad/s.",
            r"The tangential speed is \(\omega r\).",
            "A point farther from the axis has a larger tangential speed.",
            r"That point's centripetal acceleration is \(\omega r\).",
        ],
        3,
        r"Centripetal acceleration is \(\omega^2 r\), or \(v^2/r\). The product \(\omega r\) is the tangential speed. The first three steps match a rigid rotation.",
        reasons=[
            r"Centripetal acceleration is \(\omega^2 r\), not \(\omega r\).",
            r"Tangential speed is \(\omega/r\).",
            "Points farther from the axis are slower at the same angular speed.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Points of a rigid body, at different distances from the axis,",
        [
            "share the same tangential speed.",
            "share the same angular speed.",
            "share the same centripetal acceleration.",
            "have zero tangential speed everywhere except the axis.",
        ],
        1,
        r"Rigidity means one angular speed. Tangential speed and centripetal acceleration both grow with distance from the axis. The axis itself is the place where the tangential speed is zero.",
    )
    ans = math.hypot(3 * 0.40, (5 ** 2) * 0.40)
    b.num(
        4,
        r"A point is \(0.40\,\mathrm{m}\) from the axis. The rigid body has \(\omega = 5.0\,\mathrm{rad/s}\) and \(\alpha = 3.0\,\mathrm{rad/s^2}\). The figure marks the radius and both rates. Enter the magnitude of the linear acceleration of the point.",
        ans,
        "m/s^2",
        f"The tangential acceleration is \\(\\alpha r = 1.2\\,\\mathrm{{m/s^2}}\\), and the centripetal acceleration is \\(\\omega^2 r = 10\\,\\mathrm{{m/s^2}}\\). They are perpendicular, so the magnitude is \\(\\sqrt{{1.2^2 + 10^2}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Adding them as ordinary numbers would ignore the right angle.",
        disk_fig("r = 0.40 m", "ω = 5, α = 3", "tangential and inward accelerations"),
        "A disk with radius 0.40 meters and marks of 5 radians per second and 3 radians per second squared. No acceleration magnitude is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            r"\(v = \omega r\) needs \(\omega\) in rad/s.",
            r"The tangential acceleration is \(\alpha r\).",
            "Every point of a rigid body has the same tangential speed.",
            r"The centripetal acceleration \(\omega^2 r\) points toward the axis.",
        ],
        [0, 1, 3],
        r"Both \(v = \omega r\) and \(a_t = \alpha r\) use radian measure, and \(\omega^2 r\) points inward. Tangential speed grows with distance from the axis, so points do not share it.",
        preview=p,
    )
    b.mc(
        4,
        r"The arc length \(s = r\theta\)",
        [
            r"uses \(\theta\) in radians.",
            r"uses \(\theta\) in degrees with no conversion.",
            r"equals \(r/\theta\).",
            "does not depend on the radius.",
        ],
        0,
        r"A radian is defined so that the arc is the radius times the angle. Degrees have to be converted before that product. The arc grows with the radius.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_torque(token):
    sid = "torque"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows a force applied at a distance from a pivot. The torque about the pivot",
        [
            r"has magnitude \(r F \sin\phi\), and it is zero when the line of the force passes through the pivot.",
            "is the force itself.",
            "is largest when the force points straight at the pivot.",
            "does not depend on where the force is applied.",
        ],
        0,
        r"Torque is the cross product of the position from the pivot with the force, so the magnitude is \(r F \sin\phi\). The sine is zero when the force is parallel to the position, which is the case of a line through the pivot. The location of the force matters.",
        lever_fig("r", "F", "a force at a distance from a pivot"),
        "A bar, a pivot, a distance r, and a force F. No torque is written.",
    )
    ans = 0.35 * 18
    b.num(
        1,
        r"A force of \(18\,\mathrm{N}\) is perpendicular to a position of \(0.35\,\mathrm{m}\) measured from the pivot. The figure marks the distance and the force. Enter the magnitude of the torque.",
        ans,
        "N m",
        f"The angle between the position and the force is \\(90^\\circ\\), so \\(\\tau = 0.35\\times 18\\), which equals \\({show(ans)}\\,\\mathrm{{N\\,m}}\\). A force along the bar would have given zero.",
        lever_fig("0.35 m", "18 N", "a perpendicular force"),
        "A bar with a span of 0.35 meters and an upward force of 18 newtons. No torque is written.",
    )
    b.order(
        1,
        r"The torque magnitude is being found from the lever arm. The figure shows a pivot and a force. Put the steps in order.",
        [
            "Draw the line of action of the force.",
            "Measure the perpendicular distance from the pivot to that line. Call it the lever arm.",
            "Multiply the lever arm by the force magnitude.",
        ],
        r"The lever arm is the perpendicular distance to the line of action, so the line has to be drawn first. The torque magnitude is that distance times the force, and it is not known before the lever arm exists.",
        lever_fig("lever", "F", "a force and its line of action"),
        "A bar, a pivot, and a force arrow. No torque is written.",
    )
    ans = 0.80 * 15 * math.sin(math.radians(40))
    b.num(
        2,
        r"A force of \(15\,\mathrm{N}\) is applied \(0.80\,\mathrm{m}\) from a pivot. The angle between the position vector and the force is \(40^\circ\). The figure marks the distance and the force. Enter the magnitude of the torque.",
        ans,
        "N m",
        f"\\(\\tau = r F \\sin\\phi = 0.80\\times 15\\times\\sin 40^\\circ\\), which equals \\({show(ans)}\\,\\mathrm{{N\\,m}}\\). Using the cosine would be the component along the bar, which does not produce this torque.",
        lever_angle("0.80 m", "15 N, 40°", "a force at 40 degrees to the position"),
        "A bar, a pivot, a span of 0.80 meters, and a slanted arrow labeled 15 newtons at 40 degrees. No torque is written.",
    )
    b.sym(
        2,
        r"The position from the pivot to the point of application has length \(r\). The force has magnitude \(F\). The angle between them is phi, in radians. Enter the torque magnitude using the names r, F, and phi.",
        "r*F*sin(phi)",
        {"r": (0.1, 2.0), "F": (1.0, 30.0), "phi": (0.2, 1.2)},
        r"The magnitude of the cross product is \(r F \sin\phi\). The sine of the angle between the vectors is required. A cosine would vanish at the angle where the torque is actually largest.",
        alternates=["F*r*sin(phi)"],
    )
    b.mc(
        2,
        r"The same perpendicular force is applied with a longer wrench. The figure shows the longer distance. The torque",
        [
            "is larger.",
            "is smaller.",
            "is unchanged, because the force is the same.",
            "changes the magnitude of the force.",
        ],
        0,
        r"The lever arm is longer, and the force is perpendicular, so the torque \(r F\) is larger. The force itself was stated to be the same.",
        lever_fig("longer", "F", "a longer wrench"),
        "A bar with a long span and a perpendicular force. No torque is written.",
    )
    ans = 12 * 0.30 - 8 * 0.70
    b.num(
        3,
        r"A horizontal bar is pivoted at its left end. Take counterclockwise as positive. An upward force of \(12\,\mathrm{N}\) acts \(0.30\,\mathrm{m}\) from the pivot, and a downward force of \(8.0\,\mathrm{N}\) acts \(0.70\,\mathrm{m}\) from the pivot. The figure marks both forces. Enter the net torque.",
        ans,
        "N m",
        f"The upward force is counterclockwise, \\(+12\\times 0.30 = +3.6\\). The downward force is clockwise, \\(-8.0\\times 0.70 = -5.6\\). The net torque equals \\({show(ans)}\\,\\mathrm{{N\\,m}}\\). Adding the magnitudes without signs would hide which way the bar tends to turn.",
        bar_two(("12 N", "up", "0.30 m"), ("8 N", "down", "0.70 m"), "two forces on a pivoted bar"),
        "A bar with an upward 12 newton force at 0.30 meters and a downward 8 newton force at 0.70 meters. No net torque is written.",
    )
    b.find_error(
        3,
        r"Someone is describing the torque of one force. Exactly one step is false.",
        [
            "The position vector runs from the pivot to the point of application.",
            r"The magnitude is \(r F \sin\phi\).",
            r"\(\phi\) is the angle between the position vector and the force.",
            "A force parallel to the position vector has the maximum torque.",
        ],
        3,
        r"A force parallel to the position has \(\sin\phi = 0\), so the torque is zero. The maximum is at \(90^\circ\). The first three steps match the cross product.",
        reasons=[
            "A force parallel to the position has zero torque. The maximum is at 90 degrees.",
            "The position vector starts at the point of application and ends at the pivot.",
            "The angle in the torque formula is the angle between the force and the velocity.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"When \(\phi\) is the angle between the position vector and the force, the lever arm is",
        [
            r"\(r\sin\phi\).",
            r"\(r\cos\phi\).",
            "the force magnitude.",
            "always equal to \\(r\\), whatever \\(\\phi\\) is.",
        ],
        0,
        r"The perpendicular distance from the pivot to the line of the force is \(r\sin\phi\). The cosine is the component along the position. The lever arm equals \(r\) only when the force is perpendicular.",
    )
    ans = 0.85 * 40 * math.sin(math.radians(65))
    b.num(
        4,
        r"A door handle is \(0.85\,\mathrm{m}\) from the hinge axis. A \(40\,\mathrm{N}\) force is applied there. The angle between the position vector and the force is \(65^\circ\), and the force turns the door counterclockwise. Take counterclockwise as positive. The figure marks the distance and the force. Enter the signed torque.",
        ans,
        "N m",
        f"\\(\\tau = + r F \\sin 65^\\circ = 0.85\\times 40\\times\\sin 65^\\circ\\), which equals \\({show(ans)}\\,\\mathrm{{N\\,m}}\\). The positive sign is the counterclockwise sense stated in the problem. Using \\(\\sin 25^\\circ\\) would be the complement of this angle.",
        lever_angle("0.85 m", "40 N, 65°", "a force opening a door"),
        "A bar, a hinge, a span of 0.85 meters, and a slanted 40 newton force labeled 65 degrees. No torque is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            "A force whose line passes through the pivot has zero torque.",
            "Counterclockwise can be chosen as the positive sense.",
            "Torque is a form of kinetic energy.",
            "The lever arm is the perpendicular distance from the axis to the line of the force.",
        ],
        [0, 1, 3],
        r"A line through the pivot has zero lever arm. The sign is a choice, often counterclockwise positive. The lever arm is the perpendicular distance. Torque uses newton-meters but it is not kinetic energy.",
        preview=p,
    )
    b.mc(
        4,
        r"Torque and energy",
        [
            "are the same quantity, because both can be written in newton-meters.",
            "can be written in the same units, and torque is not energy.",
            "are both forces.",
            "are both dimensionless.",
        ],
        1,
        r"A newton-meter of torque is \(r F \sin\phi\), a turning effect. A newton-meter of energy is work. Sharing a unit does not make them the same quantity. Neither one is dimensionless, and torque is not itself a force.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_inertia(token):
    sid = "moment-of-inertia"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows particles at different distances from an axis. The moment of inertia about that axis",
        [
            r"is the sum of \(m r^2\), so mass farther from the axis counts more.",
            "is the total mass.",
            "uses the distance to the first power.",
            "is the same about every axis of the same body.",
        ],
        0,
        r"Each contribution is mass times distance squared, so a larger distance weighs more than the same mass nearby. The total mass omits the distances. A different axis changes the distances.",
        axis_masses(["near", "far"], "particles near and far from an axis"),
        "An axis and two particles labeled near and far. No moment is written.",
    )
    ans = 0.20 * (0.40 ** 2) + 0.50 * (0.30 ** 2) + 0.10 * (0.80 ** 2)
    b.num(
        1,
        r"Three particles are \(0.20\,\mathrm{kg}\) at \(0.40\,\mathrm{m}\) from an axis, \(0.50\,\mathrm{kg}\) at \(0.30\,\mathrm{m}\), and \(0.10\,\mathrm{kg}\) at \(0.80\,\mathrm{m}\). The figure marks the three distances. Enter the moment of inertia about that axis.",
        ans,
        "kg m^2",
        f"\\(I = 0.20(0.40)^2 + 0.50(0.30)^2 + 0.10(0.80)^2 = 0.032 + 0.045 + 0.064\\), which equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2}}\\). Adding the distances before squaring is not this sum.",
        axis_masses(["0.50 kg, 0.30 m", "0.20 kg, 0.40 m", "0.10 kg, 0.80 m"], "three particles and an axis"),
        "An axis and three particles labeled with their masses and distances. No moment is written.",
    )
    b.order(
        1,
        r"The moment of inertia of several particles about one axis is being added. The figure shows the particles. Put the steps in order.",
        [
            "Square the first particle's distance from the axis and multiply by its mass.",
            "Square the next particle's distance, multiply by its mass, and add that product to the previous one.",
            "Repeat that addition for each remaining particle. The running total is the moment of inertia.",
        ],
        r"Each new product is added to the total already formed, so the first product has to exist before the second is added. The final total is named only after the remaining particles have been included.",
        axis_masses(["first", "next"], "particles being added into a moment"),
        "An axis and two particles labeled first and next. No moment is written.",
    )
    ans = 0.5 * 3.0 * (0.20 ** 2)
    b.num(
        2,
        r"A solid disk has mass \(3.0\,\mathrm{kg}\) and radius \(0.20\,\mathrm{m}\). The axis is the central axis of the disk. The figure marks the radius and the mass. Enter the moment of inertia.",
        ans,
        "kg m^2",
        f"A solid disk about its axis has \\(I = \\frac12 M R^2 = \\frac12(3.0)(0.20)^2\\), which equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2}}\\). The hoop formula \\(M R^2\\) would be twice this value.",
        disk_fig("R = 0.20 m", "3.0 kg disk", "a solid disk about its axis"),
        "A disk with radius 0.20 meters and a caption of 3.0 kilograms. No moment is written.",
    )
    b.sym(
        2,
        r"A solid disk or solid cylinder has mass \(M\) and radius \(R\). The axis is the central axis. Enter the moment of inertia using the names M and R.",
        "M*R**2/2",
        {"M": (0.2, 8.0), "R": (0.05, 1.2)},
        r"The disk about its own axis is \(\frac12 M R^2\). A hoop of the same mass and radius would be \(M R^2\), without the one-half.",
        alternates=["0.5*M*R**2", "(1/2)*M*R**2"],
    )
    b.mc(
        2,
        r"A thin hoop and a solid disk have the same mass and the same radius. About the central axis perpendicular to the plane of each,",
        [
            "the hoop has the larger moment of inertia.",
            "the disk has the larger moment of inertia.",
            "the moments are equal.",
            r"the hoop's moment is \(\frac12 M R^2\).",
        ],
        0,
        r"The hoop's mass is all at \(R\), so \(I = M R^2\). The disk's mass is on average closer in, so \(I = \frac12 M R^2\). The hoop is larger. The one-half formula is the disk, not the hoop.",
    )
    ans = (1.0 / 12.0) * 2.0 * (0.90 ** 2)
    b.num(
        3,
        r"A thin rod has mass \(2.0\,\mathrm{kg}\) and length \(0.90\,\mathrm{m}\). The axis is perpendicular to the rod and passes through its center. The figure marks the length. Enter the moment of inertia.",
        ans,
        "kg m^2",
        f"\\(I = \\frac{1}{12} M L^2 = \\frac{1}{12}(2.0)(0.90)^2\\), which equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2}}\\). The end-axis result \\(\\frac13 M L^2\\) is a different axis.",
        coord_line([(0, "end"), (0.45, "center"), (0.90, "0.90 m")], "a rod and a center axis", "along the rod"),
        "A rod from 0 to 0.90 meters with the center marked. No moment is written.",
    )
    b.find_error(
        3,
        r"Someone is quoting moments about a central axis. Exactly one step is false.",
        [
            r"Each particle contributes \(m r^2\).",
            "The distance \\(r\\) is measured to the chosen axis.",
            r"A solid disk about its central axis has \(I = \frac12 M R^2\).",
            r"A thin hoop about its central axis has \(I = \frac12 M R^2\).",
        ],
        3,
        r"A thin hoop about its central axis has \(I = M R^2\), because every bit of mass is at \(R\). The disk is the object with the one-half. The first three steps match the sum and the disk.",
        reasons=[
            r"A thin hoop about its central axis has \(I = M R^2\).",
            r"A solid disk about its axis has \(I = M R^2\).",
            "The distance in the sum is not the distance to the axis.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The moment of inertia of one rigid body",
        [
            "does not depend on which axis is used.",
            "depends on which axis is used.",
            "is the weight of the body.",
            "is zero for every axis.",
        ],
        1,
        r"Changing the axis changes the distances that are squared, so the moment changes. It is not the weight, and it is zero only for mass that lies on the axis.",
    )
    ans = 0.080 + 1.5 * (0.40 ** 2)
    b.num(
        4,
        r"A disk's moment about its central axis is \(0.080\,\mathrm{kg\,m^2}\), not including an extra point mass. A \(1.5\,\mathrm{kg}\) point mass is attached \(0.40\,\mathrm{m}\) from that same axis. The figure marks the point. Enter the moment of the disk plus the point mass about the axis.",
        ans,
        "kg m^2",
        f"The point adds \\(m r^2 = 1.5\\times(0.40)^2 = 0.24\\). The total is \\(0.080 + 0.24\\), which equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2}}\\). The disk's \\(0.080\\) already is a moment, so it is added, not multiplied by another radius.",
        disk_fig("0.40 m", "point 1.5 kg", "a point mass on the disk's axis"),
        "A disk with a point labeled 1.5 kilograms at 0.40 meters. No total moment is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            r"\(I = \sum m r^2\).",
            r"A thin hoop about its central axis has \(I = MR^2\).",
            r"A solid disk about its central axis has \(I = \frac12 MR^2\).",
            "Moving mass closer to the axis increases \\(I\\).",
        ],
        [0, 1, 2],
        r"The sum is \(m r^2\). The hoop is \(MR^2\) and the disk is half of that. Moving mass closer decreases \(r^2\), so it decreases \(I\).",
        preview=p,
    )
    b.mc(
        4,
        r"The units of a moment of inertia are",
        [
            r"\(\mathrm{kg\,m^2}\).",
            r"\(\mathrm{kg\,m}\).",
            r"\(\mathrm{N\,m}\).",
            r"\(\mathrm{kg/m^2}\).",
        ],
        0,
        r"Mass times distance squared is \(\mathrm{kg\,m^2}\). A newton-meter is a torque. Mass times distance, or mass over distance squared, is a different quantity.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_rot2(token):
    sid = "rotational-second-law"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows a body that can rotate about a fixed axis. Newton's second law for that axis says",
        [
            r"the net torque equals \(I\alpha\), with \(I\) about the same axis.",
            r"the net torque equals \(I/\alpha\).",
            "a larger moment of inertia produces a larger angular acceleration at the same torque.",
            "a zero net torque means the angular velocity is zero.",
        ],
        0,
        r"\(\tau_{\mathrm{net}} = I\alpha\) uses one axis for both quantities. A larger \(I\) makes \(\alpha\) smaller. Zero torque means zero angular acceleration, so the angular velocity is constant and may be nonzero.",
        disk_fig("I", "τ", "a body on a fixed axis"),
        "A disk marked with a moment and a torque. No angular acceleration is written.",
    )
    ans = 2.8 / 0.35
    b.num(
        1,
        r"A net torque of \(2.8\,\mathrm{N\,m}\) acts on a body whose moment about the same fixed axis is \(0.35\,\mathrm{kg\,m^2}\). The figure marks both. Enter the angular acceleration.",
        ans,
        "rad/s^2",
        f"\\(\\alpha = \\tau/I = 2.8/0.35\\), which equals \\({show(ans)}\\,\\mathrm{{rad/s^2}}\\). Multiplying the torque by the moment would not have the units of an angular acceleration.",
        disk_fig("I = 0.35", "τ = 2.8 N·m", "torque and moment on one axis"),
        "A disk marked 0.35 kilogram meter squared and 2.8 newton meters. No angular acceleration is written.",
    )
    b.order(
        1,
        r"The angular acceleration about a fixed axis is wanted. The figure shows the body. Put the steps in order.",
        [
            "Add the signed torques about the axis. Call the sum the net torque.",
            "Divide that net torque by the moment of inertia about the same axis.",
            "Assign the quotient to the angular acceleration.",
        ],
        r"The net torque has to exist before it is divided by \(I\). The angular acceleration is that quotient, so it is named last.",
        disk_fig("axis", "torques", "torques about one axis"),
        "A disk and an axis. No angular acceleration is written.",
    )
    ans = 0.50 * G / (0.50 + 0.020 / (0.10 ** 2))
    b.num(
        2,
        r"A string wrapped around a pulley of radius \(0.10\,\mathrm{m}\) holds a \(0.50\,\mathrm{kg}\) mass. The pulley's moment about its fixed axle is \(0.020\,\mathrm{kg\,m^2}\), and the string does not slip. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the mass and the radius. Enter the downward acceleration of the mass.",
        ans,
        "m/s^2",
        f"\\(a = mg / (m + I/R^2)\\). Here \\(I/R^2 = 0.020/0.010 = 2.0\\,\\mathrm{{kg}}\\), so \\(a = (0.50\\times 9.80)/(0.50+2.0)\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Leaving the pulley out would give \\(g\\).",
        pulley_fig("0.50 kg", "R = 0.10 m", "a mass hanging from a pulley"),
        "A pulley of radius 0.10 meters and a hanging block of 0.50 kilograms. No acceleration is written.",
    )
    b.sym(
        2,
        r"The net torque about a fixed axis is tau, and the moment of inertia about that same axis is Inertia. Enter the angular acceleration using the names tau and Inertia.",
        "tau/Inertia",
        {"tau": (0.2, 12.0), "Inertia": (0.05, 4.0)},
        r"The second law is \(\alpha = \tau / I\). The name Inertia is the moment about the same axis as tau. Multiplying them does not produce an angular acceleration.",
        alternates=["tau*Inertia**(-1)"],
    )
    b.mc(
        2,
        r"The net torque stays the same and the moment of inertia about the axis increases. The angular acceleration",
        [
            "increases.",
            "decreases.",
            "stays the same.",
            "becomes zero for any increase of the moment.",
        ],
        1,
        r"\(\alpha = \tau/I\), so a larger moment at fixed torque makes a smaller angular acceleration. It does not stay the same, and it reaches zero only in the limit of an infinite moment.",
    )
    ans = (6.0 - 1.5) / 0.45
    b.num(
        3,
        r"About a fixed axis, the moment is \(0.45\,\mathrm{kg\,m^2}\). Two torques about that axis are \(+6.0\,\mathrm{N\,m}\) and \(-1.5\,\mathrm{N\,m}\). The figure marks the moment. Enter the angular acceleration, with the same sign convention as the torques.",
        ans,
        "rad/s^2",
        f"The net torque is \\(6.0 - 1.5 = 4.5\\,\\mathrm{{N\\,m}}\\). Then \\(\\alpha = 4.5/0.45\\), which equals \\({show(ans)}\\,\\mathrm{{rad/s^2}}\\). Using only the larger torque would ignore the opposing one.",
        disk_fig("I = 0.45", "+6.0 and -1.5", "two torques on one axis"),
        "A disk marked 0.45 kilogram meter squared, with torques +6.0 and -1.5 newton meters. No angular acceleration is written.",
    )
    b.find_error(
        3,
        r"Someone is applying the rotational second law. Exactly one step is false.",
        [
            "The net torque is computed about the rotation axis.",
            "The moment of inertia is about that same axis.",
            r"The angular acceleration is the net torque divided by that moment.",
            "A larger moment at the same torque produces a larger angular acceleration.",
        ],
        3,
        r"\(\alpha = \tau/I\), so a larger moment makes a smaller angular acceleration. The first three steps name the shared axis and the quotient.",
        reasons=[
            "A larger moment at the same torque produces a smaller angular acceleration.",
            "The angular acceleration is the moment divided by the torque.",
            "The moment may be taken about a different axis from the torque.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The net torque on a body about its fixed axis is zero. Then",
        [
            "the angular velocity must be zero.",
            "the angular acceleration is zero, so the angular velocity is constant.",
            "the moment of inertia is zero.",
            "the body cannot be spinning.",
        ],
        1,
        r"Zero torque means zero angular acceleration. The angular velocity stays at whatever value it has, including a nonzero spin. The moment is not required to vanish.",
    )
    ans = ((5.0 - 0.8) / 0.20) * 1.6
    b.num(
        4,
        r"A wheel with moment \(0.20\,\mathrm{kg\,m^2}\) is at rest. An applied torque of \(5.0\,\mathrm{N\,m}\) and an opposing friction torque of \(0.8\,\mathrm{N\,m}\) act about the same fixed axis. The figure marks the duration, \(1.6\,\mathrm{s}\). Enter the angular speed at the end of that time.",
        ans,
        "rad/s",
        f"The net torque is \\(4.2\\,\\mathrm{{N\\,m}}\\), so \\(\\alpha = 4.2/0.20 = 21\\,\\mathrm{{rad/s^2}}\\). From rest, \\(\\omega = \\alpha t = 21\\times 1.6\\), which equals \\({show(ans)}\\,\\mathrm{{rad/s}}\\). Using the applied torque alone would ignore the friction.",
        disk_fig("I = 0.20", "t = 1.6 s", "a wheel starting from rest"),
        "A disk marked 0.20 kilogram meter squared and 1.6 seconds. No angular speed is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            r"The net torque equals \(I\alpha\).",
            "The torque and the moment must refer to the same axis.",
            "At a fixed net torque, the angular acceleration is inversely proportional to the moment.",
            "A zero net torque means the angular velocity is zero.",
        ],
        [0, 1, 2],
        r"The law is \(\tau = I\alpha\) on one axis, so \(\alpha\) falls as \(I\) rises. Zero torque means zero angular acceleration, not a body that has stopped.",
        preview=p,
    )
    b.mc(
        4,
        r"In the hanging-mass and pulley problem, leaving out the pulley's moment of inertia",
        [
            "predicts an acceleration larger than the acceleration with the pulley included.",
            "predicts an acceleration smaller than the acceleration with the pulley included.",
            "does not change the predicted acceleration.",
            "correctly sets the string tension equal to the weight whenever the pulley can rotate.",
        ],
        0,
        r"The denominator is \(m + I/R^2\). Dropping \(I\) leaves \(a = g\), which is larger than the true acceleration. A rotating pulley with inertia has tension below the weight, not equal to it.",
        preview=p,
    )
    return finish_bank(b, sid, token)


def bank_parallel(token):
    sid = "parallel-axis-theorem"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The figure shows a center-of-mass axis and a parallel axis a distance \(d\) away. The moment about the parallel axis is",
        [
            r"\(I_{\mathrm{cm}} + Md^2\).",
            r"\(I_{\mathrm{cm}} - Md^2\).",
            r"\(I_{\mathrm{cm}} + Md\), and the axes need not be parallel.",
            r"\(I_{\mathrm{cm}}\), because a shift of axis never changes the moment.",
        ],
        0,
        r"The shift to a parallel axis adds \(Md^2\). The added term is never negative, the axes must be parallel, and \(d\) is squared.",
        parallel_fig("d", "a center-of-mass axis and a parallel axis"),
        "A body, a center-of-mass axis, a parallel axis, and a distance d. No moment is written.",
    )
    ans = 0.20 + 4.0 * (0.30 ** 2)
    b.num(
        1,
        r"A body has mass \(4.0\,\mathrm{kg}\) and moment \(0.20\,\mathrm{kg\,m^2}\) about an axis through the center of mass. A parallel axis is \(0.30\,\mathrm{m}\) away. The figure marks that distance. Enter the moment about the parallel axis.",
        ans,
        "kg m^2",
        f"\\(I = 0.20 + 4.0\\times(0.30)^2 = 0.20 + 0.36\\), which equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2}}\\). Using \\(d\\) to the first power would add \\(1.2\\) instead of \\(0.36\\).",
        parallel_fig("d = 0.30 m", "a 0.30 meter shift"),
        "A body and two parallel axes 0.30 meters apart. No moment is written.",
    )
    b.order(
        1,
        r"A moment is being moved from the center of mass to a parallel axis. The figure shows the two axes. Put the steps in order.",
        [
            "Square the distance between the two parallel axes.",
            "Multiply that square by the total mass.",
            "Add the moment of inertia about the parallel axis through the center of mass.",
        ],
        r"The squared distance has to exist before the mass multiplies it. The center-of-mass moment is added to that product, so the product comes first.",
        parallel_fig("d", "two parallel axes"),
        "Two parallel axes a distance d apart. No moment is written.",
    )
    ans = (1.0 / 3.0) * 3.0 * (1.2 ** 2)
    b.num(
        2,
        r"A thin rod has mass \(3.0\,\mathrm{kg}\) and length \(1.2\,\mathrm{m}\). The axis is perpendicular to the rod and passes through one end. The figure marks the end and the length. Enter the moment of inertia.",
        ans,
        "kg m^2",
        f"About the center, \\(I_{{\\mathrm{{cm}}}} = \\frac{1}{12} M L^2\\). The end is \\(L/2\\) away, so \\(I = \\frac{1}{12}ML^2 + M(L/2)^2 = \\frac13 ML^2\\). With these numbers that equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2}}\\). The center-axis formula alone would be a quarter of this result.",
        coord_line([(0, "axis at end"), (1.2, "1.2 m")], "a rod hinged at one end", "along the rod"),
        "A rod with the axis at one end and the other end at 1.2 meters. No moment is written.",
    )
    b.sym(
        2,
        r"The moment about an axis through the center of mass is Icm. The total mass is \(M\). A parallel axis is a distance \(d\) away. Enter the moment about the parallel axis using the names Icm, M, and d.",
        "Icm+M*d**2",
        {"Icm": (0.01, 2.0), "M": (0.2, 8.0), "d": (0.05, 1.5)},
        r"The parallel-axis theorem adds \(M d^2\) to the center-of-mass moment. The distance is squared. Subtracting \(M d^2\) would make the center-of-mass axis the larger moment, which it is not.",
        alternates=["Icm+M*d*d", "M*d**2+Icm"],
    )
    b.mc(
        2,
        r"Among a family of parallel axes, the axis through the center of mass",
        [
            "has the smallest moment of inertia.",
            "has the largest moment of inertia.",
            "has the same moment as every other parallel axis.",
            r"can have a negative \(Md^2\) correction.",
        ],
        0,
        r"\(Md^2\) is nonnegative and is zero only when \(d = 0\), so the center-of-mass axis is the smallest in the family. Parallel axes do not share one moment unless \(d = 0\).",
    )
    ans = 1.5 * 2.0 * (0.25 ** 2)
    b.num(
        3,
        r"A solid disk has mass \(2.0\,\mathrm{kg}\) and radius \(0.25\,\mathrm{m}\). The axis is parallel to the central axis and passes through a point on the rim. The figure marks the radius. Enter the moment of inertia about that rim axis.",
        ans,
        "kg m^2",
        f"\\(I_{{\\mathrm{{cm}}}} = \\frac12 M R^2\\), and \\(d = R\\), so \\(I = \\frac12 MR^2 + MR^2 = \\frac32 MR^2\\). With these numbers that equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2}}\\). Stopping at the center-axis formula leaves out \\(MR^2\\).",
        disk_fig("R = 0.25 m", "axis at the rim", "a disk turning about a rim point"),
        "A disk of radius 0.25 meters with a caption that the axis is at the rim. No moment is written.",
    )
    b.find_error(
        3,
        r"Someone is shifting a moment of inertia. Exactly one step is false.",
        [
            "The starting moment is about an axis through the center of mass.",
            "The distance \\(d\\) is the distance between the two axes.",
            r"The shifted moment is \(I_{\mathrm{cm}} + Md^2\).",
            "The same formula moves the moment onto an axis perpendicular to the original one.",
        ],
        3,
        r"The theorem requires the new axis to be parallel to the center-of-mass axis. A perpendicular axis is a different calculation. The first three steps are the theorem.",
        reasons=[
            "The axes must be parallel. A perpendicular axis is not this shift.",
            r"The shift subtracts \(Md^2\).",
            "The distance \\(d\\) is the mass of the body.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A thin rod of length \(L\) and mass \(M\) has its moment taken about one end, perpendicular to the rod. That moment is",
        [
            r"\(ML^2/12\).",
            r"\(ML^2/3\).",
            r"\(ML^2/2\).",
            r"\(ML^2\).",
        ],
        1,
        r"The center-of-mass moment is \(ML^2/12\), and the end is \(L/2\) away, so the added term is \(M L^2/4\). The sum is \(ML^2/3\). The one-twelfth result is the center, and \(ML^2\) would be a hoop.",
    )
    ans = (7.0 / 5.0) * 1.5 * (0.20 ** 2)
    b.num(
        4,
        r"A solid sphere has mass \(1.5\,\mathrm{kg}\) and radius \(0.20\,\mathrm{m}\). The axis is tangent to the sphere and parallel to a diameter. The figure marks the radius. Enter the moment of inertia about the tangent axis.",
        ans,
        "kg m^2",
        f"About a diameter, \\(I_{{\\mathrm{{cm}}}} = \\frac25 M R^2\\). The tangent axis is a distance \\(R\\) away, so \\(I = \\frac25 MR^2 + MR^2 = \\frac75 MR^2\\). With these numbers that equals \\({show(ans)}\\,\\mathrm{{kg\\,m^2}}\\). The diameter result alone leaves out \\(MR^2\\).",
        disk_fig("R = 0.20 m", "tangent axis", "a sphere and a tangent axis"),
        "A circle of radius 0.20 meters with a caption that the axis is tangent. No moment is written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            r"\(I = I_{\mathrm{cm}} + Md^2\).",
            "The two axes must be parallel.",
            "The distance \\(d\\) is the distance between the axes.",
            r"Moving away from the center of mass subtracts \(Md^2\).",
        ],
        [0, 1, 2],
        r"The theorem adds \(Md^2\) for a parallel axis, and \(d\) is the distance between the axes. Moving away increases the moment. It does not subtract.",
        preview=p,
    )
    b.mc(
        4,
        r"A rod's moment is already known about one end. Adding \(M(L/2)^2\) again",
        [
            "gives the correct moment about that same end.",
            "double-counts the shift and is too large for the end.",
            "gives the center-of-mass moment.",
            "is what the theorem requires, starting from the end.",
        ],
        1,
        r"The theorem adds \(Md^2\) to the center-of-mass moment, not to a moment that already includes the shift out to the end. Adding it again is too large. It does not return the center-of-mass value.",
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
        ("newton-gravitation", bank_newton),
        ("gravitational-potential", bank_potential),
        ("near-earth-gravity", bank_near),
        ("circular-orbits", bank_orbit),
        ("impulse-momentum", bank_impulse),
        ("momentum-conservation", bank_momentum),
        ("inelastic-collisions", bank_inelastic),
        ("elastic-collisions", bank_elastic),
        ("center-of-mass-motion", bank_cm),
        ("rotational-kinematics", bank_rotk),
        ("tangential-velocity", bank_tangential),
        ("torque", bank_torque),
        ("moment-of-inertia", bank_inertia),
        ("rotational-second-law", bank_rot2),
        ("parallel-axis-theorem", bank_parallel),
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
