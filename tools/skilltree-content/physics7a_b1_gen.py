#!/usr/bin/env python3
"""Generate Physics 7A batch physics7a-b1 banks and explainers.

Skills: one-dimensional motion through mechanical energy (17).

Closed-form answers live here. skilltree/verify_physics7a_b1.py recomputes
the numeric ones and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value the previous step just produced, so swapping an adjacent pair leaves the
procedure incorrect.

Diagrams are attached only where the stem names the drawn marks. Formula-only
stems have no figure. Alt text does not state the graded number. Worked-example
numbers are disjoint from that skill's stems.

Incline polygons pass fill="currentColor" because b2b_poly treats fill as a
color. A launch at 0 degrees only falls. The constant-force component figure
draws the displacement separately from the force, so a downward force is not
drawn as an upward displacement.

g = 9.80 m/s^2 whenever a problem uses near-Earth gravity. Upward positive
means a_y = -g. Kinetic friction opposes velocity. Static friction opposes the
would-be slip and stops at mu_s N. Work is the dot product F · displacement.
Potential energy uses y upward for gravity and the unstretched position for a
spring. Mechanical energy is K + U.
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
    b2b_arrow, b2b_circle, b2b_dot, b2b_line, b2b_poly, b2b_rect, b2b_svg, b2b_text,
)
from figure_bounds import geometry_message

G = 9.80

IDS = [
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

VIDEOS = {
    "one-dimensional-motion": (
        "4dCrkp8qgLU",
        "Position, velocity, and acceleration along a line",
    ),
    "constant-acceleration": (
        "85w_6DI10vQ",
        "Equations for motion at a constant acceleration",
    ),
    "planar-components": (
        "w3BhzYI6zXU",
        "Splitting planar motion into perpendicular components",
    ),
    "projectile-motion": (
        "8NLzuURxFwY",
        "Horizontal motion with no acceleration and vertical motion under gravity",
    ),
    "centripetal-acceleration": (
        "ZbLirQuT9uU",
        "Acceleration of constant-speed circular motion, toward the center",
    ),
    "free-body-diagram": (
        "i447NWNpScM",
        "Isolating one body and drawing the forces on it",
    ),
    "newton-first-law": (
        "1XSyyjcEHo0",
        "Constant velocity when the net force is zero",
    ),
    "newton-second-law": (
        "xzA6IBWUEDE",
        "Net force equals mass times acceleration",
    ),
    "newton-third-law": (
        "y61_VPKH2B4",
        "Interaction forces are equal, opposite, and on different bodies",
    ),
    "static-friction": (
        "3EbUa5ZDybg",
        "Friction on a body at rest, up to a maximum",
    ),
    "kinetic-friction": (
        "eUpZ0yyFNyc",
        "Friction on a sliding body, opposite the velocity",
    ),
    "centripetal-force": (
        "SZj6DuB0vvo",
        "Net force toward the center in uniform circular motion",
    ),
    "constant-force-work": (
        "p9938IIEhXU",
        "Work of a constant force as a dot product with displacement",
    ),
    "variable-force-work": (
        "y2gItciXGk0",
        "Work along a line as an integral of the parallel component",
    ),
    "work-energy-theorem": (
        "nnMirzeTepQ",
        "Net work equals the change in kinetic energy",
    ),
    "potential-energy": (
        "wtwIEKZZBYA",
        "Potential energy for a uniform weight and for a spring",
    ),
    "mechanical-energy": (
        "OTK9JrKC6EY",
        "Kinetic plus potential energy when only conservative forces do work",
    ),
}

PREV = {
    "one-dimensional-motion": ["constant-acceleration"],
    "constant-acceleration": ["projectile-motion"],
    "planar-components": ["projectile-motion"],
    "projectile-motion": ["mechanical-energy"],
    "centripetal-acceleration": ["centripetal-force"],
    "free-body-diagram": ["newton-first-law"],
    "newton-first-law": ["newton-second-law"],
    "newton-second-law": ["newton-third-law"],
    "newton-third-law": ["newton-gravitation"],
    "static-friction": ["kinetic-friction"],
    "kinetic-friction": ["work-energy-theorem"],
    "centripetal-force": ["circular-orbits"],
    "constant-force-work": ["variable-force-work"],
    "variable-force-work": ["work-energy-theorem"],
    "work-energy-theorem": ["potential-energy"],
    "potential-energy": ["mechanical-energy"],
    "mechanical-energy": ["elastic-collisions"],
}

TITLES = {
    "one-dimensional-motion": "Motion on a line",
    "constant-acceleration": "Constant acceleration",
    "planar-components": "Independent components of motion",
    "projectile-motion": "Projectile motion",
    "centripetal-acceleration": "Centripetal acceleration",
    "free-body-diagram": "Free-body diagrams",
    "newton-first-law": "Newton's first law",
    "newton-second-law": "Newton's second law",
    "newton-third-law": "Newton's third law",
    "static-friction": "Static friction",
    "kinetic-friction": "Kinetic friction",
    "centripetal-force": "Force in uniform circular motion",
    "constant-force-work": "Work of a constant force",
    "variable-force-work": "Work of a varying force",
    "work-energy-theorem": "The work-energy theorem",
    "potential-energy": "Potential energy",
    "mechanical-energy": "Conservation of mechanical energy",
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


def coord_line(marks, title, xlabel="x (m)"):
    w, h = 360, 128
    xs = [m[0] for m in marks]
    lo, hi = min(xs), max(xs)
    span = hi - lo or 1.0
    lo -= 0.55 * span
    hi += 0.55 * span
    left, right, y = 40, w - 28, 58

    def X(x):
        return left + (x - lo) / (hi - lo) * (right - left)

    body = b2b_arrow(left, y, right, y)
    body += b2b_text(right, y + 20, xlabel, anchor="end", size=11)
    for i, (x, lab) in enumerate(marks):
        px = X(x)
        body += b2b_line(px, y - 8, px, y + 8)
        ytxt = y - 18 if i % 2 == 0 else y + 36
        body += b2b_text(px, ytxt, lab, size=12)
    return guard(b2b_svg(w, h, body, title))


def table_scene(title, rope=False, rough=False, mass_label="block"):
    w, h = 340, 168
    body = b2b_line(24, 118, 316, 118)
    if rough:
        x = 36
        while x < 300:
            body += b2b_line(x, 118, x - 8, 132)
            x += 16
    body += b2b_rect(130, 70, 76, 48, fill=True)
    body += b2b_text(168, 98, mass_label, size=13)
    if rope:
        body += b2b_line(206, 94, 270, 94)
        body += b2b_text(276, 98, "rope", anchor="start", size=12)
    return guard(b2b_svg(w, h, body, title))


def body_forces(labels, title):
    """labels maps N, S, E, or W to a given-force caption."""
    w, h = 320, 250
    cx, cy = 160, 124
    body = b2b_rect(cx - 34, cy - 28, 68, 56, fill=True)
    body += b2b_text(cx, cy + 5, "body", size=13)
    specs = {
        "N": (cx, cy - 28, cx, 42, cx, 32, "middle"),
        "S": (cx, cy + 28, cx, 206, cx, 222, "middle"),
        "E": (cx + 34, cy, 268, cy, 274, cy + 4, "start"),
        "W": (cx - 34, cy, 52, cy, 46, cy + 4, "end"),
    }
    for key, lab in labels.items():
        x1, y1, x2, y2, lx, ly, anchor = specs[key]
        body += b2b_arrow(x1, y1, x2, y2)
        body += b2b_text(lx, ly, lab, anchor=anchor, size=12)
    return guard(b2b_svg(w, h, body, title))


def incline_fig(angle_deg, title, mass_label="block"):
    w, h = 360, 230
    ang = math.radians(angle_deg)
    x0, y0 = 46, 196
    run = 250
    rise = run * math.tan(ang)
    if rise > 140:
        run = 140 / math.tan(ang)
        rise = 140
    xe, ye = x0 + run, y0 - rise
    body = b2b_poly([(x0, y0), (xe, y0), (xe, ye)], closed=True, fill="currentColor")
    body += b2b_text(x0 + 52, y0 - 14, f"{angle_deg:g}\u00b0", size=13)
    tx, ty = math.cos(ang), -math.sin(ang)
    nx, ny = ty, -tx
    s = 0.62
    px = x0 + s * run
    py = y0 - s * rise
    half, thick = 18, 14
    corners = []
    for dt, dn in ((-half, 0), (half, 0), (half, thick), (-half, thick)):
        corners.append((px + dt * tx + dn * nx, py + dt * ty + dn * ny))
    body += b2b_poly(corners, closed=True, fill="currentColor")
    body += b2b_text(px + 10 * nx, py + 10 * ny - 6, mass_label, size=12)
    return guard(b2b_svg(w, h, body, title))


def circle_fig(r_label, v_label, title, inward=True, inward_label=None):
    w, h = 320, 250
    cx, cy, radius = 140, 128, 70
    body = b2b_circle(cx, cy, radius)
    body += b2b_dot(cx, cy)
    body += b2b_line(cx, cy, cx + radius, cy)
    body += b2b_text(cx + radius / 2, cy + 16, r_label, size=12)
    if v_label:
        body += b2b_arrow(cx + radius, cy, cx + radius, cy - 56)
        body += b2b_text(cx + radius + 8, cy - 34, v_label, anchor="start", size=12)
    if inward:
        body += b2b_arrow(cx + radius - 4, cy, cx + 28, cy)
        if inward_label:
            body += b2b_text(cx + radius - 22, cy - 12, inward_label, size=11)
    return guard(b2b_svg(w, h, body, title))


def two_blocks(m1, m2, push, title):
    w, h = 380, 160
    body = b2b_line(24, 118, 356, 118)
    body += b2b_rect(108, 64, 70, 54, fill=True)
    body += b2b_text(143, 96, m1, size=13)
    body += b2b_rect(178, 64, 70, 54, fill=True)
    body += b2b_text(213, 96, m2, size=13)
    body += b2b_arrow(48, 91, 108, 91)
    body += b2b_text(48, 74, push, anchor="start", size=12)
    return guard(b2b_svg(w, h, body, title))


def spring_fig(stretch, title):
    w, h = 360, 160
    body = b2b_rect(20, 36, 14, 78, fill=True)
    pts = [(34, 74)]
    x = 34
    for i in range(7):
        x += 16
        pts.append((x, 56 if i % 2 == 0 else 92))
    x += 16
    pts.append((x, 74))
    body += b2b_poly(pts)
    body += b2b_rect(x, 48, 58, 52, fill=True)
    body += b2b_text(x + 29, 78, "m", size=14)
    body += b2b_line(x, 124, x, 136)
    body += b2b_text(x, 150, "0", size=11)
    body += b2b_arrow(x, 130, x + 58, 130)
    body += b2b_text(x + 29, 118, stretch, size=12)
    return guard(b2b_svg(w, h, body, title))


def launch_fig(speed, angle_deg, title, cliff_px=0, height_label=None):
    w, h = 360, 210
    ground = 168
    x0 = 56
    y0 = ground - cliff_px
    body = b2b_line(20, ground, 340, ground)
    body += b2b_text(292, ground + 18, "ground", size=11)
    if cliff_px:
        body += b2b_line(x0, ground, x0, y0)
        body += b2b_line(x0 - 18, y0, x0 + 8, y0)
        if height_label:
            body += b2b_text(x0 - 22, (ground + y0) / 2, height_label, anchor="end", size=11)
    ang = math.radians(angle_deg)
    length = 52
    ax = x0 + length * math.cos(ang)
    ay = y0 - length * math.sin(ang)
    body += b2b_arrow(x0, y0, ax, ay)
    body += b2b_text(min(ax + 8, 300), max(ay - 6, 20), speed, anchor="start", size=12)
    body += b2b_text(x0 + 22, min(y0 + 16, ground - 4), f"{angle_deg:g}\u00b0", size=12)
    pts = []
    for i in range(17):
        t = i / 16
        px = x0 + t * 230
        if angle_deg == 0:
            # No initial upward velocity, so the path only falls.
            py = y0 + (ground - y0) * (t * t)
        else:
            py = y0 - math.sin(math.pi * t) * 46 - t * cliff_px
        pts.append((px, py))
    pts[-1] = (x0 + 230, ground)
    body += b2b_poly(pts, dash=True)
    return guard(b2b_svg(w, h, body, title))


def force_disp_fig(title):
    """Fx = 5 N to the right, Fy = -2 N down, dx = 3 m right, dy = 4 m up."""
    w, h = 360, 230
    ox, oy = 110, 118
    body = b2b_arrow(40, oy, 332, oy)
    body += b2b_arrow(ox, 204, ox, 24)
    body += b2b_text(322, oy + 16, "x", anchor="end", size=11)
    body += b2b_text(ox + 12, 20, "y", anchor="start", size=11)
    body += b2b_arrow(ox, oy - 14, ox + 150, oy - 14)
    body += b2b_text(ox + 75, oy - 26, "3 m", size=12)
    body += b2b_arrow(ox + 18, oy, ox + 18, oy - 76)
    body += b2b_text(ox + 28, oy - 46, "4 m", anchor="start", size=12)
    body += b2b_arrow(ox, oy + 16, ox + 108, oy + 16)
    body += b2b_text(ox + 54, oy + 34, "5 N", size=12)
    body += b2b_arrow(ox - 26, oy, ox - 26, oy + 52)
    body += b2b_text(ox - 34, oy + 36, "-2 N", anchor="end", size=12)
    return guard(b2b_svg(w, h, body, title))


def heights_fig(hi, lo, title):
    w, h = 300, 210
    body = b2b_arrow(36, 184, 36, 28)
    body += b2b_text(48, 26, "y", anchor="start", size=12)
    body += b2b_line(36, 170, 270, 170)
    body += b2b_text(250, 186, "y = 0", size=11)
    body += b2b_line(70, 64, 140, 64)
    body += b2b_dot(105, 64)
    body += b2b_text(105, 52, hi, size=12)
    body += b2b_line(160, 118, 240, 118)
    body += b2b_dot(200, 118)
    body += b2b_text(200, 106, lo, size=12)
    return guard(b2b_svg(w, h, body, title))


def vec_components(vx, vy, lx, ly, title):
    w, h = 300, 230
    left, right, top, bot = 48, 270, 28, 190
    vals = [0, vx, vy]
    span = max(abs(vx), abs(vy), 1) * 1.35

    def X(x):
        return left + (x + span) / (2 * span) * (right - left)

    def Y(y):
        return bot - (y + span) / (2 * span) * (bot - top)

    body = b2b_arrow(left, Y(0), right, Y(0))
    body += b2b_arrow(X(0), bot, X(0), top)
    body += b2b_text(right - 4, Y(0) + 16, "x", anchor="end", size=11)
    body += b2b_text(X(0) + 8, top + 4, "y", anchor="start", size=11)
    body += b2b_arrow(X(0), Y(0), X(vx), Y(0))
    body += b2b_arrow(X(vx), Y(0), X(vx), Y(vy))
    body += b2b_arrow(X(0), Y(0), X(vx), Y(vy))
    body += b2b_text(X(vx / 2), Y(0) + 16, lx, size=12)
    body += b2b_text(X(vx) + 8, Y(vy / 2), ly, anchor="start", size=12)
    return guard(b2b_svg(w, h, body, title))


def publish_graph():
    path = os.path.join(ROOT, "skilltree", "skills.json")
    with open(path, encoding="utf-8") as f:
        graph = json.load(f)
    by_id = {skill["id"]: skill for skill in graph["skills"]}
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


# --- explainers -----------------------------------------------------------------

def explainers(tok):
    out = {}

    fig = coord_line([(0, "0"), (2.4, "t = 2.4 s")], "coordinate line for the worked motion", "t (s)")
    out["one-dimensional-motion"] = [
        sec(
            "The idea",
            "Position on a line is one coordinate \\(x\\), measured from an origin you choose. The positive direction is the direction of a unit vector of length 1. A positive component points with that unit vector, and a negative component points against it. Velocity tells how fast the coordinate is changing. Acceleration tells how fast the velocity is changing. Speed is the size of the velocity, so speed is never negative. The figure is the time axis used in the worked example, with the instant of interest marked and no velocity written on it.",
            fig,
            "A horizontal time axis with marks at 0 and at 2.4 seconds. No velocity is written.",
        ),
        sec(
            "Key equations",
            "A derivative is an instantaneous rate. On this line, \\(v = dx/dt\\) and \\(a = dv/dt\\). A definite integral adds a rate over an interval: it is the limit of sums of the rate times a small step. The change in position is \\(\\Delta x = \\int_{t_1}^{t_2} v\\,dt\\). For a polynomial that integral equals the antiderivative at the later time minus the antiderivative at the earlier time. Average velocity uses displacement, not distance traveled: \\((x_2 - x_1)/(t_2 - t_1)\\).",
        ),
        sec(
            "Worked example",
            f"Take \\(x = 0.35 t^3 - 1.1 t\\), with \\(x\\) in meters when \\(t\\) is in seconds. Differentiating term by term, the derivative of \\(t^3\\) is \\(3t^2\\), so \\(v = 1.05 t^2 - 1.1\\). At the marked instant \\(t = 2.4\\,\\mathrm{{s}}\\), the velocity is \\({tok['one-dimensional-motion']}\\,\\mathrm{{m/s}}\\). The positive sign means the body is moving in the positive direction then. Differentiating once more gives \\(a = 2.10 t\\), so the velocity is still changing at that instant.",
        ),
        sec(
            "Pitfalls",
            "A negative velocity is motion in the negative direction, not a negative speed. If velocity and acceleration have opposite signs, the speed is decreasing. If they have the same sign, the speed is increasing. Average velocity divides displacement by elapsed time. Dividing the distance traveled by time gives average speed, a different number whenever the body reverses.",
        ),
        sec(
            "Where this leads",
            "When the acceleration is the same at every time, the velocity is linear in time and the position is quadratic. That special case is constant acceleration. The same two rates, kept separate for each perpendicular direction, become planar components.",
        ),
    ]

    fig = coord_line([(0, "v0 = 2.3"), (3, "t = 3 s")], "time axis for a constant acceleration", "t (s)")
    out["constant-acceleration"] = [
        sec(
            "The idea",
            "Constant acceleration means \\(a\\) does not change with time. The velocity graph is then a straight line whose slope is \\(a\\), and the position graph is a parabola. This is the line motion from the derivative and the integral, specialized to one fixed rate of change of velocity. The figure marks the initial velocity and the duration used in the worked example. It does not mark the displacement.",
            fig,
            "A time axis marked with initial velocity 2.3 meters per second and a duration of 3 seconds. The displacement is not written.",
        ),
        sec(
            "Key equations",
            "Integrate \\(a\\) once: \\(v = v_0 + a t\\). Integrate again: \\(x = x_0 + v_0 t + \\frac12 a t^2\\). Eliminating \\(t\\) between those two relations gives \\(v^2 = v_0^2 + 2 a (x - x_0)\\). Each formula needs the acceleration to be constant. Average velocity on the interval is the average of the initial and final velocities only in this constant-\\(a\\) case, because the velocity graph is a straight line.",
        ),
        sec(
            "Worked example",
            f"A cart starts at \\(v_0 = 2.3\\,\\mathrm{{m/s}}\\) with \\(a = 1.7\\,\\mathrm{{m/s^2}}\\) for \\(3\\,\\mathrm{{s}}\\), from \\(x_0 = 0\\). The displacement is \\(v_0 t + \\frac12 a t^2 = 2.3\\cdot 3 + \\frac12\\cdot 1.7\\cdot 9\\), which equals \\({tok['constant-acceleration']}\\,\\mathrm{{m}}\\). The final velocity \\(2.3 + 1.7\\cdot 3\\) is a different question. Using \\(a t\\) alone would drop the initial-velocity term.",
        ),
        sec(
            "Pitfalls",
            "The squared-speed relation uses displacement from the initial position, and \\(a\\) keeps its sign. Stopping means the final velocity is zero, not that the acceleration is zero. From rest, \\(v_0 = 0\\), so the displacement is \\(\\frac12 a t^2\\), not \\(a t^2\\). These shortcuts are false as soon as \\(a\\) changes with time.",
        ),
        sec(
            "Where this leads",
            "A projectile near the ground has constant acceleration in each component: zero horizontally, and the gravitational acceleration vertically. The same three equations are applied once to each component.",
        ),
    ]

    fig = vec_components(1.25, 2.4, "1.25", "2.4", "perpendicular components of a velocity")
    out["planar-components"] = [
        sec(
            "The idea",
            "A planar vector is an ordered pair of perpendicular components. Measure the angle from the positive \\(x\\) axis toward the positive \\(y\\) axis. The \\(x\\) component is the magnitude times the cosine of that angle, and the \\(y\\) component is the magnitude times the sine. Each component then moves as its own line motion. The figure draws a velocity whose components are the worked-example values. The speed is not written.",
            fig,
            "Perpendicular axes and a velocity arrow whose horizontal component is labeled 1.25 and whose vertical component is labeled 2.4. The speed is not written.",
        ),
        sec(
            "Key equations",
            "If a vector of magnitude \\(A\\) makes an angle \\(\\theta\\) with the positive \\(x\\) axis, then \\(A_x = A\\cos\\theta\\) and \\(A_y = A\\sin\\theta\\). The magnitude is recovered by the Pythagorean sum \\(A = \\sqrt{A_x^2 + A_y^2}\\). Because the axes are perpendicular, the \\(x\\) motion does not appear in the \\(y\\) derivative: \\(v_x = dx/dt\\) and \\(v_y = dy/dt\\), and likewise for acceleration. Add components only after they refer to the same axis.",
        ),
        sec(
            "Worked example",
            f"A velocity has components \\(1.25\\,\\mathrm{{m/s}}\\) and \\(2.40\\,\\mathrm{{m/s}}\\). The speed is \\(\\sqrt{{1.25^2 + 2.40^2}}\\), which equals \\({tok['planar-components']}\\,\\mathrm{{m/s}}\\). Adding the components as ordinary numbers, \\(1.25 + 2.40\\), is not the speed. The direction is the angle whose tangent is the vertical component divided by the horizontal component.",
        ),
        sec(
            "Pitfalls",
            "Components add as a Pythagorean sum for the magnitude, and as ordinary sums only when they lie on the same axis. A constant speed does not mean every acceleration component is zero: direction changes live in the components. Keep degrees out of a calculator that is set to radians, or the cosine of the launch angle will be wrong.",
        ),
        sec(
            "Where this leads",
            "Projectile motion is the pair of line motions in which the horizontal acceleration is zero and the vertical acceleration is the gravitational acceleration. Circular motion at constant speed is the case in which the acceleration is perpendicular to the velocity.",
        ),
    ]

    fig = launch_fig("vy0 = 8.40 m/s", 40, "level-ground launch for the worked time of flight")
    out["projectile-motion"] = [
        sec(
            "The idea",
            "Near the ground, with air resistance left out, a projectile has constant acceleration. Take upward as positive. Then \\(a_x = 0\\) and \\(a_y = -g\\). Use \\(g = 9.80\\,\\mathrm{m/s^2}\\) when a problem states that value. The horizontal velocity never changes. The vertical velocity changes at \\(-g\\). The figure shows a level-ground launch whose initial upward component is \\(8.40\\,\\mathrm{m/s}\\), the worked example. The time of flight is not written.",
            fig,
            "A level-ground launch arrow labeled with an initial upward component of 8.40 meters per second, and a dashed path back to the ground. The time of flight is not written.",
        ),
        sec(
            "Key equations",
            "Apply the constant-acceleration formulas separately. \\(v_x = v_{0x}\\), \\(x = x_0 + v_{0x} t\\), \\(v_y = v_{0y} - g t\\), and \\(y = y_0 + v_{0y} t - \\frac12 g t^2\\). For a launch at angle \\(\\theta\\) above the horizontal, \\(v_{0x} = v\\cos\\theta\\) and \\(v_{0y} = v\\sin\\theta\\). On level ground the time of flight is \\(2 v\\sin\\theta / g\\). The range is \\(v^2 \\sin 2\\theta / g\\), so \\(\\theta\\) and \\(90^\\circ - \\theta\\) share a range while their times of flight differ.",
        ),
        sec(
            "Worked example",
            f"The launch in the figure leaves level ground with upward component \\(8.40\\,\\mathrm{{m/s}}\\). It returns to the same height when \\(v_y\\) has gone from \\(+8.40\\) to \\(-8.40\\), a change of \\(16.8\\,\\mathrm{{m/s}}\\) at \\(9.80\\,\\mathrm{{m/s^2}}\\). The time in the air is \\(16.8/9.80\\), which equals \\({tok['projectile-motion']}\\,\\mathrm{{s}}\\). Halfway through that time the vertical velocity is zero and the horizontal velocity is still whatever value it started with.",
        ),
        sec(
            "Pitfalls",
            "The speed is not zero at the top unless the launch was straight up. The acceleration is \\(-g\\) vertically the whole time, including at the top. Complementary angles share a range on level ground and do not share a hang time. A horizontal launch from a roof still has \\(v_x\\) constant. The vertical motion is the same as a drop only when the initial vertical velocity is zero.",
        ),
        sec(
            "Where this leads",
            "The speed at a new height can also be read from mechanical energy, once kinetic and potential energy are defined. The acceleration toward the center of a curved path is a different constant-speed question.",
        ),
    ]

    fig = circle_fig("r = 0.37 m", "v = 1.9 m/s", "circular motion for the worked acceleration")
    out["centripetal-acceleration"] = [
        sec(
            "The idea",
            "A body moving in a circle at constant speed still accelerates, because the velocity vector changes direction. That acceleration points toward the center. It is perpendicular to the velocity, so it changes direction and not speed. The figure marks the radius and the speed for the worked example and draws an inward arrow with no magnitude on it.",
            fig,
            "A circle with radius 0.37 meters and a tangent speed of 1.9 meters per second. An arrow points inward. No acceleration value is written.",
        ),
        sec(
            "Key equations",
            "The magnitude is \\(a_c = v^2 / r\\). Angular speed is the rate of change of the angle, \\(\\omega = v / r\\), in radians per second. Substituting \\(v = \\omega r\\) gives the same acceleration as \\(a_c = \\omega^2 r\\). One full turn takes a period \\(T\\), and \\(\\omega = 2\\pi / T\\), so \\(v = 2\\pi r / T\\). Doubling \\(v\\) at fixed \\(r\\) multiplies \\(a_c\\) by four. Doubling \\(r\\) at fixed \\(v\\) halves \\(a_c\\).",
        ),
        sec(
            "Worked example",
            f"Radius \\(0.37\\,\\mathrm{{m}}\\) and speed \\(1.9\\,\\mathrm{{m/s}}\\) give \\(a_c = (1.9)^2 / 0.37\\), which equals \\({tok['centripetal-acceleration']}\\,\\mathrm{{m/s^2}}\\), toward the center. Using \\(v / r\\) instead of \\(v^2 / r\\) is the angular speed, not the acceleration. An arrow along the tangent would describe the velocity, not this acceleration.",
        ),
        sec(
            "Pitfalls",
            "Constant speed does not mean zero acceleration when the path curves. The acceleration is inward, not outward. The outward feeling in a turning car is not an extra acceleration of the body in the ground frame. Mixing up \\(v^2 / r\\) and \\(\\omega^2 r\\) usually means \\(\\omega\\) was treated as \\(v\\).",
        ),
        sec(
            "Where this leads",
            "Newton's second law turns this acceleration into a net force toward the center, of magnitude \\(m v^2 / r\\). That net force is supplied by real forces such as tension, a normal force, or friction. It is not an extra force to draw beside them.",
        ),
    ]

    fig = incline_fig(17.5, "incline used to read the normal's direction", "block")
    out["free-body-diagram"] = [
        sec(
            "The idea",
            "A free-body diagram isolates one body and draws every force that acts on that body, as an arrow from the body. A force is a vector: it has a magnitude and a direction. Long-range forces such as gravity are included. Contact forces are included only for the chosen body. Forces that the body exerts on something else belong on the other object's diagram. The figure shows a block on an incline of \\(17.5^\\circ\\), the worked example, with no force arrows drawn yet.",
            fig,
            "A block on an incline marked 17.5 degrees. No force arrows are drawn.",
        ),
        sec(
            "Key equations",
            "There is no new equation. The drawing rules are the content. Weight has magnitude \\(mg\\) and points straight down, with \\(g = 9.80\\,\\mathrm{m/s^2}\\) when that value is stated. The normal force is perpendicular to the surface and points away from the surface. On an incline of angle \\(\\theta\\) to the horizontal, the normal is \\(\\theta\\) from the vertical and \\(90^\\circ - \\theta\\) from the horizontal. Tension points along the rope, away from the body. Friction points along the surface, against the slip or the would-be slip. Count one arrow per interaction on this body.",
        ),
        sec(
            "Worked example",
            f"The incline in the figure is \\(17.5^\\circ\\) above the horizontal. The normal is perpendicular to that surface, so the angle between the normal and the horizontal is \\(90^\\circ - 17.5^\\circ\\), which equals \\({tok['free-body-diagram']}\\) degrees. The weight is still straight down. Drawing the normal straight up would be the flat-floor case, not this incline.",
        ),
        sec(
            "Pitfalls",
            "Do not draw both members of an interaction on one body. The force a book exerts on a table is not a force on this book. Do not omit gravity because the body is at rest. Do not draw the acceleration as a force. A rope's tension on this body points along the rope, not along the motion, unless the rope happens to lie that way.",
        ),
        sec(
            "Where this leads",
            "Newton's first law reads the same diagram: if the arrows sum to zero, the velocity is constant. A nonzero sum is the later second-law question. The diagram has to be right before either law is applied.",
        ),
    ]

    fig = body_forces({"E": "8.4 N", "W": "8.4 N", "N": "13.7 N", "S": "mg"}, "balanced forces in the worked example")
    out["newton-first-law"] = [
        sec(
            "The idea",
            "Newton's first law: if the net force on a body is zero, its velocity is constant. That constant can be zero, which is rest, or a nonzero velocity in a straight line. A continuing force in the direction of motion is not required. The weight of a body has magnitude \\(mg\\), with \\(g = 9.80\\,\\mathrm{m/s^2}\\) when stated, and points down. The figure shows a balanced set used in the worked example: equal horizontal forces, weight down, and one upward force.",
            fig,
            "A body with 8.4 newtons east, 8.4 newtons west, weight down, and 13.7 newtons up. No extra unknown force is drawn.",
        ),
        sec(
            "Key equations",
            "Vector sum of the forces \\(= 0\\), which means each component sums to zero. In one dimension, the unknown force that keeps the velocity constant is the negative of the sum of the known forces. On a horizontal surface with no other vertical forces, the normal force balances the weight, so its magnitude is \\(mg\\). An elevator at constant velocity, upward or downward, has the same balance: the upward force equals the weight.",
        ),
        sec(
            "Worked example",
            f"Horizontally the figure already balances, \\(8.4\\,\\mathrm{{N}}\\) against \\(8.4\\,\\mathrm{{N}}\\). Vertically the worked case asks for the upward force when the weight is \\(13.7\\,\\mathrm{{N}}\\) and nothing else acts vertically, at constant velocity. That upward force is \\({tok['newton-first-law']}\\,\\mathrm{{N}}\\). A larger upward force would accelerate the body upward, which is the second law, not this constant-velocity case.",
        ),
        sec(
            "Pitfalls",
            "Zero net force does not mean every force is zero. It also does not mean the velocity is zero. Constant speed in a straight line is enough. If the body speeds up, slows down, or turns, the net force is not zero. The upward force in a constant-velocity elevator equals the weight. It is larger only when the elevator accelerates upward.",
        ),
        sec(
            "Where this leads",
            "Newton's second law replaces the zero with \\(ma\\). The first law is the special case \\(a = 0\\). The free-body diagram still supplies the forces that are summed.",
        ),
    ]

    fig = body_forces({"E": "9.36 N"}, "net force in the worked example")
    out["newton-second-law"] = [
        sec(
            "The idea",
            "Newton's second law: the net force on a body equals its mass times its acceleration, as vectors. The mass here is the inertial mass, the number that multiplies \\(a\\). It is not the weight. Weight is the gravitational force \\(mg\\). The first law is the case \\(\\vec F_{\\mathrm{net}} = 0\\). The figure shows the worked net force, \\(9.36\\,\\mathrm{N}\\), on a \\(2.4\\,\\mathrm{kg}\\) block. The acceleration is not written.",
            fig,
            "A body with one arrow labeled 9.36 newtons. The acceleration is not written.",
        ),
        sec(
            "Key equations",
            "\\(\\vec F_{\\mathrm{net}} = m \\vec a\\), so each component is \\(F_{\\mathrm{net},x} = m a_x\\). The acceleration is the net force divided by the mass. On a frictionless incline of angle \\(\\theta\\), choose the positive direction down the incline. The weight component along the incline is \\(mg\\sin\\theta\\), and the normal force cancels the perpendicular component \\(mg\\cos\\theta\\). Thus \\(a = g\\sin\\theta\\) down the incline. If \\(a\\) is constant and the body starts from rest, integrating \\(v = a t\\) gives the displacement \\(\\frac12 a t^2\\).",
        ),
        sec(
            "Worked example",
            f"The block has mass \\(2.4\\,\\mathrm{{kg}}\\) and the net force in the figure is \\(9.36\\,\\mathrm{{N}}\\). The acceleration has magnitude \\(9.36 / 2.4\\), which equals \\({tok['newton-second-law']}\\,\\mathrm{{m/s^2}}\\), in the direction of the net force. Dividing the force by \\(g\\) would give a mass, not an acceleration. On a frictionless \\(30^\\circ\\) incline the same law says the downhill acceleration is \\(g\\sin 30^\\circ\\), because the net force along the incline is \\(mg\\sin 30^\\circ\\).",
        ),
        sec(
            "Pitfalls",
            "Use the net force, not one force from the diagram, unless the others cancel. Doubling the net force doubles the acceleration only if the mass stays fixed. Zero velocity right now does not mean zero acceleration: a body dropped from rest has \\(a = g\\). Weight is \\(mg\\), in newtons. Mass is in kilograms.",
        ),
        sec(
            "Where this leads",
            "The third law says the two forces of one interaction are equal and opposite and act on different bodies. Friction, circular motion, and the work of a force all start from a correct net force.",
        ),
    ]

    fig = two_blocks("1.5 kg", "3.5 kg", "15 N", "two blocks in the worked interaction")
    out["newton-third-law"] = [
        sec(
            "The idea",
            "Forces come in interaction pairs. Newton's third law: the two forces of one interaction have equal magnitude and opposite direction, and they act on different bodies. They never appear as a canceling pair on one free-body diagram. The figure shows two blocks and an external \\(15\\,\\mathrm{{N}}\\) push, the worked example. The contact force between the blocks is not labeled.",
            fig,
            "Two blocks labeled 1.5 kilograms and 3.5 kilograms, with a 15 newton push on the rear block. The contact force is not labeled.",
        ),
        sec(
            "Key equations",
            "If body A exerts \\(\\vec F\\) on body B, then body B exerts \\(-\\vec F\\) on body A. The magnitudes match even when the masses differ, so the accelerations do not: \\(a_A / a_B = m_B / m_A\\) when this pair is the net force on each body. On a frictionless horizontal surface, two blocks pushed by an external force \\(F\\) have \\(a = F / (m_1 + m_2)\\). The contact force on the front block equals that block's mass times \\(a\\).",
        ),
        sec(
            "Worked example",
            f"The push is \\(15\\,\\mathrm{{N}}\\) and the masses are \\(1.5\\,\\mathrm{{kg}}\\) and \\(3.5\\,\\mathrm{{kg}}\\), so \\(a = 15 / 5.0 = 3.0\\,\\mathrm{{m/s^2}}\\). The contact force on the front \\(3.5\\,\\mathrm{{kg}}\\) block has magnitude \\(3.5 \\cdot 3.0\\), which equals \\({tok['newton-third-law']}\\,\\mathrm{{N}}\\). The front block pushes back on the rear block with the same magnitude. Using \\(15\\,\\mathrm{{N}}\\) as the contact force forgets that the rear block also accelerates.",
        ),
        sec(
            "Pitfalls",
            "The normal force and the weight are not a third-law pair. Weight is the Earth pulling the body. The partner is the body pulling the Earth. Equal magnitudes do not mean equal accelerations. The pair does not cancel in the motion of one body, because only one member of the pair acts on that body.",
        ),
        sec(
            "Where this leads",
            "Gravitation uses the same pair between two masses. Momentum conservation uses it when the pair is internal to a system. Both need the forces on different bodies to be equal and opposite.",
        ),
    ]

    fig = table_scene("worked crate at rest", rope=True, rough=True, mass_label="3.5 kg")
    out["static-friction"] = [
        sec(
            "The idea",
            "Static friction acts on a body that is not sliding. It points along the surface, against the would-be slip, and it adjusts. Its magnitude is whatever the first or second law needs, up to a maximum \\(\\mu_s N\\). Here \\(N\\) is the normal force. On a horizontal surface with no other vertical forces, \\(N = mg\\), with \\(g = 9.80\\,\\mathrm{m/s^2}\\) when stated. The figure shows the worked crate, still at rest, with a rope and a rough surface. The friction arrow is not drawn.",
            fig,
            "A 3.5 kilogram crate on a hatched horizontal surface with a rope to the right. No friction value is written.",
        ),
        sec(
            "Key equations",
            "\\(f_s \\le \\mu_s N\\), and \\(f_s = \\mu_s N\\) only on the verge of slipping. Below that maximum, a horizontal push \\(P\\) at rest is balanced by \\(f_s = P\\). On an incline of angle \\(\\theta\\), the downhill component is \\(mg\\sin\\theta\\) and \\(N = mg\\cos\\theta\\). The block can stay at rest when \\(\\tan\\theta \\le \\mu_s\\). The minimum coefficient that holds it is \\(\\mu_s = \\tan\\theta\\).",
        ),
        sec(
            "Worked example",
            f"The crate has mass \\(3.5\\,\\mathrm{{kg}}\\) and \\(\\mu_s = 0.28\\). The maximum is \\(0.28 \\cdot 3.5 \\cdot 9.80\\), which equals \\({tok['static-friction']}\\,\\mathrm{{N}}\\). A gentler push, still below that maximum, gets a smaller friction force, equal to the push, not the maximum. Reporting \\(\\mu_s mg\\) for a light push overstates the friction that is actually present.",
        ),
        sec(
            "Pitfalls",
            "Static friction is not always \\(\\mu_s N\\). That product is the ceiling. It is not \\(\\mu_k N\\) either. The direction is against the would-be slip, which on an incline at rest is up the incline. Raising \\(\\mu_s\\) does not raise the friction if the driving force was already below the old maximum. The body stays at rest and the friction stays equal to that driving force.",
        ),
        sec(
            "Where this leads",
            "Once the body slides, the friction stops adjusting and takes the kinetic value \\(\\mu_k N\\), opposite the velocity. The static maximum is what must be exceeded before that happens.",
        ),
    ]

    fig = table_scene("sliding block for the worked acceleration", rope=False, rough=True, mass_label="block")
    out["kinetic-friction"] = [
        sec(
            "The idea",
            "Kinetic friction acts when the surfaces are sliding. Its magnitude is \\(\\mu_k N\\), not a value that adjusts, and its direction is opposite the velocity of the body relative to the surface. \\(\\mu_k\\) is a measured coefficient, separate from \\(\\mu_s\\). The second law then uses this force as one contribution to the net force. The figure shows a block on a rough horizontal surface, the setting of the worked example, with no acceleration written.",
            fig,
            "A block on a hatched horizontal surface. No acceleration or friction coefficient is written.",
        ),
        sec(
            "Key equations",
            "On a horizontal surface with no other vertical forces, \\(N = mg\\) and the friction magnitude is \\(\\mu_k mg\\). If that is the only horizontal force, \\(a = \\mu_k g\\) opposite the velocity. Because \\(a\\) is constant, \\(v = v_0 + a t\\) and the stopping distance from speed \\(v\\) is \\(v^2 / (2 \\mu_k g)\\). On an incline, with positive direction down the incline and the block sliding down, \\(a = g(\\sin\\theta - \\mu_k \\cos\\theta)\\). If that expression is negative, the block is slowing.",
        ),
        sec(
            "Worked example",
            f"Take \\(\\mu_k = 0.18\\) on a horizontal surface, with friction as the only horizontal force. The acceleration magnitude is \\(0.18 \\cdot 9.80\\), which equals \\({tok['kinetic-friction']}\\,\\mathrm{{m/s^2}}\\), opposite the velocity. Using \\(\\mu_s\\) here would answer a different, at-rest question. Multiplying by the mass as well would produce a force, not an acceleration.",
        ),
        sec(
            "Pitfalls",
            "Direction follows the velocity, not the way the body is being pulled, when those differ: friction opposes the sliding. Do not cap kinetic friction with an inequality. It has magnitude \\(\\mu_k N\\) while sliding continues. On an incline the normal force is \\(mg\\cos\\theta\\), not \\(mg\\), so the friction magnitude is \\(\\mu_k mg\\cos\\theta\\).",
        ),
        sec(
            "Where this leads",
            "Kinetic friction has a component along the displacement, so it does work and changes the kinetic energy. Mechanical energy is not conserved while this force does work. The work-energy theorem is the direct way to use that change.",
        ),
    ]

    fig = circle_fig("r = 0.50 m", "v = 3.2 m/s", "worked circular motion and its center-directed force")
    out["centripetal-force"] = [
        sec(
            "The idea",
            "Uniform circular motion needs a net force toward the center. Newton's second law says that net force has magnitude \\(m a_c\\), and the centripetal acceleration is \\(v^2 / r\\). The name centripetal force means that net force. It is not an extra arrow beside tension, weight, the normal force, or friction. The figure marks \\(r\\) and \\(v\\) for the worked example. The force magnitude is not written.",
            fig,
            "A circle of radius 0.50 meters with tangent speed 3.2 meters per second and an inward arrow. No force value is written.",
        ),
        sec(
            "Key equations",
            "\\(F_{\\mathrm{net,\\,toward\\,center}} = m v^2 / r\\). At the bottom of a vertical circle, toward the center is upward, so \\(T - mg = m v^2 / r\\) and the tension is larger than the weight. At the top, toward the center is downward, so \\(T + mg = m v^2 / r\\), provided the speed is large enough that \\(T\\) is positive. A horizontal string with no other horizontal force has tension \\(m v^2 / r\\). The tangential net force is zero while the speed is constant.",
        ),
        sec(
            "Worked example",
            f"Mass \\(0.25\\,\\mathrm{{kg}}\\), speed \\(3.2\\,\\mathrm{{m/s}}\\), radius \\(0.50\\,\\mathrm{{m}}\\). The center-directed net force has magnitude \\(0.25 \\cdot (3.2)^2 / 0.50\\), which equals \\({tok['centripetal-force']}\\,\\mathrm{{N}}\\). Leaving out the square on the speed, or multiplying by \\(r\\) instead of dividing, answers a different expression. Adding an extra outward force on top of this net force double-counts.",
        ),
        sec(
            "Pitfalls",
            "Do not draw a separate outward force in the ground frame and also set the net force equal to \\(m v^2 / r\\) inward. Pick one description. At constant speed the tangential net force is zero, but the radial net force is not. At the bottom of a vertical circle the tension exceeds the weight. Setting them equal leaves no net force toward the center.",
        ),
        sec(
            "Where this leads",
            "A circular orbit is the same requirement, with gravity supplying the center-directed force. Banked curves and strings are other ways to supply it.",
        ),
    ]

    fig = body_forces({"E": "6.4 N"}, "a force along a displacement in the worked example")
    out["constant-force-work"] = [
        sec(
            "The idea",
            "The work of a constant force is the dot product of the force with the displacement of the point of application. The dot product of two vectors is the product of their magnitudes and the cosine of the angle between them. It is also the sum of the products of matching components. Work is a scalar. It is positive when the force has a component along the displacement, negative when the component is against the displacement, and zero when the force is perpendicular to the displacement. The figure shows the \\(6.4\\,\\mathrm{{N}}\\) force of the worked example, along the displacement.",
            fig,
            "A body with one force arrow of 6.4 newtons to the right. The displacement length is not written.",
        ),
        sec(
            "Key equations",
            "\\(W = F \\Delta r \\cos\\theta = F_x \\Delta x + F_y \\Delta y\\). Here \\(\\theta\\) is the angle between the force and the displacement. A normal force on a block that slides along a fixed surface is perpendicular to the displacement, so that normal force does no work. Gravity, with upward positive, does work \\(-mg\\,\\Delta y\\). Lifting a body straight up at constant velocity, the lifting force equals the weight, and its work is \\(+mgh\\) over a rise \\(h\\). That is the work of one force. The net work is a different sum.",
        ),
        sec(
            "Worked example",
            f"A constant \\(6.4\\,\\mathrm{{N}}\\) force points the same way as a \\(2.75\\,\\mathrm{{m}}\\) displacement. The angle is \\(0\\), so \\(\\cos 0 = 1\\) and the work is \\(6.4 \\cdot 2.75\\), which equals \\({tok['constant-force-work']}\\,\\mathrm{{J}}\\). At \\(90^\\circ\\) the same magnitudes would give zero work. At \\(180^\\circ\\) the cosine is \\(-1\\) and the work would be negative.",
        ),
        sec(
            "Pitfalls",
            "Work is not force times time. A large perpendicular force does no work. Constant velocity does not make every force's work zero: the net work is zero if the kinetic energy is not changing, while one force can do positive work and another negative work. Keep the sign of \\(\\cos\\theta\\). Component form uses only matching axes.",
        ),
        sec(
            "Where this leads",
            "When the force changes along the path, the same dot product is applied to each small step and the results are added. That sum is the integral of the parallel component.",
        ),
    ]

    fig = spring_fig("to 1.8", "spring stretch in the worked integral")
    out["variable-force-work"] = [
        sec(
            "The idea",
            "If the force changes along a straight path, break the path into small steps. On each step the force is nearly constant, and that step contributes \\(F_x \\Delta x\\) when \\(x\\) is the coordinate along the path. The work is the limit of those sums, which is the definite integral of \\(F_x\\). A definite integral equals the antiderivative at the end minus the antiderivative at the start. The figure marks a spring stretched from the unstretched mark, the worked path, without the work written.",
            fig,
            "A spring and a mass, with the unstretched mark labeled 0 and an arrow out to 1.8. The work is not written.",
        ),
        sec(
            "Key equations",
            "\\(W = \\int_{x_1}^{x_2} F_x\\,dx\\). For \\(F_x = cx\\), an antiderivative is \\(\\frac12 c x^2\\), so the work from \\(0\\) to \\(L\\) is \\(\\frac12 c L^2\\). An ideal spring pulls back with \\(F_x = -kx\\) when \\(x\\) is the stretch from the unstretched position. The work done by the spring from \\(x_i\\) to \\(x_f\\) is \\(\\frac12 k x_i^2 - \\frac12 k x_f^2\\). Stretching the spring farther makes that work negative: the spring's force is opposite the outward displacement.",
        ),
        sec(
            "Worked example",
            f"Take \\(F_x = 2.5 x\\), with \\(F_x\\) in newtons when \\(x\\) is in meters, from \\(x = 0\\) to \\(x = 1.8\\,\\mathrm{{m}}\\). An antiderivative is \\(1.25 x^2\\). Evaluated on that interval it equals \\({tok['variable-force-work']}\\,\\mathrm{{J}}\\). Using the force at the end, \\(2.5 \\cdot 1.8\\), times the whole length, treats a changing force as if it were constant at its largest value.",
        ),
        sec(
            "Pitfalls",
            "The integral uses the component along the path, not the perpendicular component. Reversing the limits changes the sign. For a spring, the work done by the spring and the work done by the agent who stretches it are opposites. Quoting \\(\\frac12 k x^2\\) without a sign answers the stored potential energy, which is the next idea, not automatically the work of the spring.",
        ),
        sec(
            "Where this leads",
            "The work-energy theorem says the net work, including the integral of every force, equals the change in kinetic energy. A potential energy is what you can define when that work depends only on the endpoints.",
        ),
    ]

    fig = coord_line([(1, "1 m/s"), (5, "5 m/s")], "speeds in the worked kinetic-energy change", "speed")
    out["work-energy-theorem"] = [
        sec(
            "The idea",
            "The work-energy theorem connects the net work to motion: the net work on a particle equals the change in its kinetic energy. Kinetic energy depends on the mass and the speed, \\(K = \\frac12 m v^2\\). It is never negative, and it does not depend on the direction of the velocity. The figure marks the two speeds of the worked example and does not mark the energy change.",
            fig,
            "A line marked with speeds 1 meter per second and 5 meters per second. The kinetic-energy change is not written.",
        ),
        sec(
            "Key equations",
            "\\(W_{\\mathrm{net}} = \\Delta K = \\frac12 m v_f^2 - \\frac12 m v_i^2\\). Solving for the final speed, \\(v_f = \\sqrt{v_i^2 + 2 W_{\\mathrm{net}} / m}\\), when the expression under the square root is positive. Doubling the speed multiplies \\(K\\) by four. Zero net work leaves \\(K\\) unchanged, so the speed ends where it started, even if the direction of the velocity changes. The net work is the sum of the works of the separate forces, each computed as a dot product or as an integral.",
        ),
        sec(
            "Worked example",
            f"Mass \\(1.1\\,\\mathrm{{kg}}\\), initial speed \\(1\\,\\mathrm{{m/s}}\\), final speed \\(5\\,\\mathrm{{m/s}}\\). Then \\(\\Delta K = \\frac12 \\cdot 1.1 \\cdot (5^2 - 1^2) = 0.55 \\cdot 24\\), which equals \\({tok['work-energy-theorem']}\\,\\mathrm{{J}}\\). That is the net work, not the work of one force unless the others do none. Using \\(\\frac12 m (v_f - v_i)^2\\) expands the wrong binomial.",
        ),
        sec(
            "Pitfalls",
            "Kinetic energy is a scalar. A negative velocity does not make \\(K\\) negative. The theorem uses net work. A lifting force can do positive work while gravity does negative work, and only the sum equals \\(\\Delta K\\). At constant speed that sum is zero. Do not replace \\(\\Delta(v^2)\\) with \\((\\Delta v)^2\\).",
        ),
        sec(
            "Where this leads",
            "When a force's work depends only on the endpoints, that work can be stored as a change in potential energy. The theorem then becomes a statement about kinetic energy plus potential energy.",
        ),
    ]

    fig = heights_fig("y = 2.2 m", "y = 0", "height used for the worked potential energy")
    out["potential-energy"] = [
        sec(
            "The idea",
            "A force is conservative when its work between two positions depends only on those positions, not on the path. The work can then be stored as a change in potential energy, with \\(\\Delta U = -W_{\\mathrm{cons}}\\). An antiderivative of \\(F_x\\) is any function whose derivative is \\(F_x\\). Choosing \\(U(x) = -\\int F_x\\,dx\\) makes \\(F_x = -dU/dx\\). Adding a constant to \\(U\\) does not change the force. The figure marks the height of the worked example above a zero at \\(y = 0\\).",
            fig,
            "A vertical axis with a mark at 2.2 meters and the zero of height on the ground. The potential energy is not written.",
        ),
        sec(
            "Key equations",
            "For uniform gravity, with \\(y\\) upward and \\(g = 9.80\\,\\mathrm{m/s^2}\\) when stated, \\(F_y = -mg\\) and \\(U = m g y\\) if the zero is at \\(y = 0\\). A rise \\(\\Delta y\\) increases \\(U\\) by \\(mg\\,\\Delta y\\). For an ideal spring, \\(F_x = -kx\\) with \\(x\\) the stretch from the unstretched position, and \\(U = \\frac12 k x^2\\) when the zero is at \\(x = 0\\). Kinetic friction is not conservative: the work depends on how far the body slides, not only on the endpoints.",
        ),
        sec(
            "Worked example",
            f"A mass of \\(1.3\\,\\mathrm{{kg}}\\) rises by \\(2.2\\,\\mathrm{{m}}\\), with the zero fixed. The change in gravitational potential energy is \\(1.3 \\cdot 9.80 \\cdot 2.2\\), which equals \\({tok['potential-energy']}\\,\\mathrm{{J}}\\). The mass and \\(g\\) both stay in the product. Using \\(\\frac12 m g y\\) copies the spring factor of one half, which does not belong to uniform gravity.",
        ),
        sec(
            "Pitfalls",
            "State the zero. Only differences of \\(U\\) enter the work. The spring formula \\(\\frac12 k x^2\\) is wrong if \\(x\\) is measured from a mark that is not the unstretched position, unless you recompute the antiderivative. The force is minus the slope of \\(U\\), not \\(U\\) itself. A positive slope means the force points toward decreasing \\(x\\).",
        ),
        sec(
            "Where this leads",
            "Add \\(K\\) and \\(U\\). When every force that does work is conservative, or does no work, that sum stays constant. That is mechanical energy.",
        ),
    ]

    fig = heights_fig("h = 1.35 m", "bottom", "height released from rest in the worked example")
    out["mechanical-energy"] = [
        sec(
            "The idea",
            "Mechanical energy is \\(E = K + U\\). It stays constant when every force that does work is conservative, or does no work. Gravity and an ideal spring are conservative. A normal force, or a string tension, that stays perpendicular to the velocity does no work, because the dot product with the displacement is zero. Kinetic friction does negative work along the slide, so \\(E\\) is not conserved while it acts. The figure marks the release height of the worked example. The speed at the bottom is not written.",
            fig,
            "A height labeled 1.35 meters above the bottom. The speed at the bottom is not written.",
        ),
        sec(
            "Key equations",
            "\\(K_i + U_i = K_f + U_f\\) under the conditions above. With \\(U = m g y\\) and a start from rest, \\(\\frac12 m v^2 = m g h\\) after a drop \\(h\\), so \\(v = \\sqrt{2 g h}\\). The mass cancels. A spring released from rest converts \\(\\frac12 k x^2\\) into \\(\\frac12 m v^2\\). If both height and speed are nonzero at each end, move every term to one side only after writing both \\(K\\) and \\(U\\) at each end. Use \\(g = 9.80\\,\\mathrm{m/s^2}\\) when the problem states it.",
        ),
        sec(
            "Worked example",
            f"A body is released from rest at \\(1.35\\,\\mathrm{{m}}\\) and only gravity does work. Then \\(v = \\sqrt{{2 \\cdot 9.80 \\cdot 1.35}} = \\sqrt{{26.46}}\\), which equals \\({tok['mechanical-energy']}\\,\\mathrm{{m/s}}\\) at the bottom. The mass is not needed. Multiplying by \\(g\\) without the square root gives an acceleration times a time, not a speed. A rough patch on the way down would remove mechanical energy and this speed would be too high.",
        ),
        sec(
            "Pitfalls",
            "Conservation is not \"kinetic energy is constant.\" A falling body trades potential energy for kinetic energy. The normal force on a fixed track does not automatically remove energy. Kinetic friction does. The zero of \\(U\\) must be the same at both ends. Forgetting the initial kinetic energy, when the body is already moving, drops a real term.",
        ),
        sec(
            "Where this leads",
            "Elastic collisions keep mechanical energy as well as momentum. A pendulum and a frictionless slide are the same conservation statement. Bernoulli's principle is the corresponding statement for a fluid.",
        ),
    ]
    return out


def worked_tokens():
    return {
        "one-dimensional-motion": show(1.05 * (2.4 ** 2) - 1.1),
        "constant-acceleration": show(2.3 * 3 + 0.5 * 1.7 * 9),
        "planar-components": show(math.hypot(1.25, 2.4)),
        "projectile-motion": show(2 * 8.40 / G),
        "centripetal-acceleration": show((1.9 ** 2) / 0.37),
        "free-body-diagram": show(90 - 17.5),
        "newton-first-law": show(13.7),
        "newton-second-law": show(9.36 / 2.4),
        "newton-third-law": show(3.5 * (15 / 5.0)),
        "static-friction": show(0.28 * 3.5 * G),
        "kinetic-friction": show(0.18 * G),
        "centripetal-force": show(0.25 * (3.2 ** 2) / 0.50),
        "constant-force-work": show(6.4 * 2.75),
        "variable-force-work": show(1.25 * (1.8 ** 2)),
        "work-energy-theorem": show(0.55 * (25 - 1)),
        "potential-energy": show(1.3 * G * 2.2),
        "mechanical-energy": show(math.sqrt(2 * G * 1.35)),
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


def bank_line(token):
    sid = "one-dimensional-motion"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A particle on a line has positive velocity and negative acceleration. The figure marks those signs and does not mark a speed. What is happening to the speed?",
        [
            "The speed is decreasing.",
            "The speed is increasing.",
            "The particle is at rest.",
            "The velocity is becoming more positive.",
        ],
        0,
        r"Velocity and acceleration have opposite signs, so the speed falls. The same signs would mean the speed is rising. Rest would require the velocity itself to be zero. A negative acceleration makes a positive velocity smaller, not larger.",
        body_forces({"E": "v > 0", "W": "a < 0"}, "opposite signs of velocity and acceleration"),
        "A body with v greater than 0 to the right and a less than 0 to the left. No speed is written.",
    )
    ans = 3 - 4
    b.num(
        1,
        r"The position on a line is \(x = 5 + 3t - \frac12 t^2\), with \(x\) in meters and \(t\) in seconds. The positive direction is the direction in which \(x\) increases. The figure marks \(t = 4\,\mathrm{s}\) and does not mark a velocity. Enter the velocity at that instant.",
        ans,
        "m/s",
        f"Velocity is the derivative of position. Differentiating gives \\(v = 3 - t\\). At \\(t = 4\\,\\mathrm{{s}}\\) the velocity is \\({show(ans)}\\,\\mathrm{{m/s}}\\). The position value at that instant is not the velocity, and the acceleration \\(-1\\,\\mathrm{{m/s^2}}\\) is not the velocity either.",
        coord_line([(0, "t = 0"), (4, "t = 4 s")], "instant at which the velocity is requested", "t (s)"),
        "A time axis marked at 0 and at 4 seconds. No velocity is written.",
    )
    b.order(
        1,
        r"Two earlier positions are known, and a later position is estimated with the average velocity between them. The figure marks the two earlier times only. Put the steps in the order they must be done.",
        [
            "Subtract the earlier clock reading from the later clock reading. Call that difference the elapsed time.",
            "Subtract the position at the start of that elapsed time from the position at its end. Call that difference the displacement.",
            "Divide that displacement by the elapsed time. Call the quotient the average velocity.",
            "Multiply that average velocity by the extra time after the later clock reading, and add the product to the later position.",
        ],
        r"The elapsed time has to exist before a displacement can be assigned to it, the average velocity is that displacement divided by that time, and the extra step uses the average velocity just obtained. Swapping an adjacent pair drops a quantity the next step names.",
        coord_line([(1, "earlier"), (4, "later")], "two earlier clock readings", "t (s)"),
        "A time axis with an earlier mark and a later mark. No velocity or later position is written.",
    )
    ans = (8 * 6 - 0.75 * 36) - (8 * 2 - 0.75 * 4)
    b.num(
        2,
        r"The velocity on a line is \(v = 8 - 1.5 t\), with \(v\) in meters per second and \(t\) in seconds. The positive direction is the direction of increasing position. The figure marks the interval from \(t = 2\,\mathrm{s}\) to \(t = 6\,\mathrm{s}\). Enter the displacement over that interval.",
        ans,
        "m",
        f"Displacement is the definite integral of velocity. An antiderivative of \\(8 - 1.5 t\\) is \\(8t - 0.75 t^2\\). From 2 to 6 that difference equals \\({show(ans)}\\,\\mathrm{{m}}\\). Multiplying the velocity at one endpoint by the whole duration treats a changing velocity as constant.",
        coord_line([(2, "2 s"), (6, "6 s")], "interval for a displacement", "t (s)"),
        "A time axis marked at 2 seconds and at 6 seconds. The displacement is not written.",
    )
    b.sym(
        2,
        r"Position \(x_1\) is recorded at time \(t_1\), and position \(x_2\) at a later time \(t_2\). Enter the average velocity using the names x1, x2, t1, and t2.",
        "(x2-x1)/(t2-t1)",
        {"x1": (0.0, 2.0), "x2": (3.0, 9.0), "t1": (0.2, 1.0), "t2": (2.0, 6.0)},
        r"Average velocity is the displacement divided by the elapsed time. The displacement is \(x_2 - x_1\), and the elapsed time is \(t_2 - t_1\). Dividing the positions in the other order reverses the sign. Using only one of the two positions drops the displacement.",
        alternates=["(x2-x1)*(t2-t1)^(-1)"],
    )
    b.mc(
        2,
        r"Which quantity on a line can be negative?",
        [
            "The speed of the particle.",
            "The velocity, when the motion is against the positive direction.",
            "The elapsed time from an earlier clock reading to a later one.",
            "The magnitude of the acceleration.",
        ],
        1,
        r"Velocity is a signed component, so motion against the positive direction makes it negative. Speed and the magnitude of acceleration are sizes, so they are not negative. Elapsed time from an earlier reading to a later one is a positive difference of clock readings.",
    )
    ans = 8 * 1.5
    b.num(
        3,
        r"The velocity on a line is \(v = 2 + 4t^2\), with \(v\) in meters per second and \(t\) in seconds. The figure marks \(t = 1.5\,\mathrm{s}\). Enter the acceleration at that instant.",
        ans,
        "m/s^2",
        f"Acceleration is the derivative of velocity. Differentiating \\(2 + 4t^2\\) gives \\(8t\\). At \\(t = 1.5\\,\\mathrm{{s}}\\) the acceleration is \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). The velocity itself, and the position that would be obtained by integrating, are different quantities.",
        coord_line([(0, "t = 0"), (1.5, "t = 1.5 s")], "instant at which the acceleration is requested", "t (s)"),
        "A time axis marked at 0 and at 1.5 seconds. No acceleration is written.",
    )
    b.find_error(
        3,
        r"A note differentiates \(x = 4t^3\). Exactly one step is false.",
        [
            "The velocity is the derivative of position.",
            r"The derivative of \(t^3\) is \(3t^2\), so the derivative of \(4t^3\) is \(12t^2\).",
            r"The acceleration equals \(4t^3\), the same formula as the position.",
            r"The acceleration is the derivative of the velocity, so a velocity \(12t^2\) has acceleration \(24t\).",
        ],
        2,
        r"The velocity really is \(12t^2\), and the derivative of that velocity really is \(24t\). Acceleration is not a copy of the position formula. Copying \(4t^3\) skips both differentiations.",
        reasons=[
            "Acceleration is the derivative of velocity, not a copy of the position.",
            r"The derivative of \(4t^3\) is \(4t^2\).",
            "Velocity is not the derivative of position.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"The average velocity over a time interval equals",
        [
            "the distance traveled divided by the elapsed time.",
            "half the sum of the initial and final speeds, for every kind of motion.",
            "the displacement divided by the elapsed time.",
            "the acceleration multiplied by the elapsed time.",
        ],
        2,
        r"Average velocity uses the signed displacement, not the distance traveled. Half the sum of the endpoint velocities is the average only when the acceleration is constant, and even then it uses velocities, not speeds. Acceleration times time is a change in velocity when the acceleration is constant, not the average velocity.",
    )
    ans = 2 + (5 + 0.2 * 25)
    b.num(
        4,
        r"A particle starts at \(x = 2\,\mathrm{m}\). Its velocity is \(v = 1 + 0.4t\), with \(v\) in meters per second and \(t\) in seconds, and the positive direction is the direction of increasing \(x\). The figure marks the start and \(t = 5\,\mathrm{s}\). Enter the position at \(t = 5\,\mathrm{s}\).",
        ans,
        "m",
        f"The change in position is the integral of \\(1 + 0.4t\\) from 0 to 5, which is \\(5 + 0.2\\cdot 25 = 10\\,\\mathrm{{m}}\\). Adding the initial position gives \\({show(ans)}\\,\\mathrm{{m}}\\). Reporting only the 10 meter change leaves the particle at the origin.",
        coord_line([(0, "x = 2 m"), (5, "t = 5 s")], "start and end of a motion on a line", "t (s)"),
        "A time axis marked with the initial position 2 meters and the instant 5 seconds. The final position is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"A particle on a line has negative velocity and negative acceleration. Select every true statement.",
        [
            "The particle is moving in the negative direction.",
            "The speed is increasing.",
            "The particle is slowing down.",
            "The acceleration is opposite the velocity.",
        ],
        [0, 1],
        r"A negative velocity means the motion is in the negative direction. The acceleration has the same sign, so the speed is increasing, not decreasing. Opposite signs would be required for the particle to be slowing down.",
        preview=p,
    )
    b.mc(
        4,
        r"What does the unit vector along the positive direction of the line do?",
        [
            "It has a length equal to the speed.",
            "It reverses when the velocity becomes negative.",
            "It is zero whenever the particle stops.",
            "It marks the direction in which the position coordinate increases.",
        ],
        3,
        r"A unit vector has length 1 and fixes the positive sense of the coordinate. A negative component means the vector points against it. The unit vector does not grow with the speed, reverse when the velocity reverses, or vanish when the particle stops.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_const(token):
    sid = "constant-acceleration"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"While the acceleration is constant, the graph of velocity against time is",
        [
            "a straight line whose slope is the acceleration.",
            "a parabola whose slope is the position.",
            "a horizontal line even when the acceleration is not zero.",
            "a vertical line at the final time.",
        ],
        0,
        r"Constant acceleration means the velocity changes by the same amount each second, so the velocity graph is a straight line and the slope is that acceleration. A horizontal line would mean zero acceleration. Position, not velocity, is the parabola. A vertical line is not a function of time.",
        coord_line([(0, "t = 0"), (4, "later")], "time axis for a constant acceleration", "t (s)"),
        "A time axis marked at the start and at a later instant. No velocity values are written.",
    )
    ans = 6 + 1.25 * 4
    b.num(
        1,
        r"A cart on a straight track has initial velocity \(6\,\mathrm{m/s}\) and constant acceleration \(1.25\,\mathrm{m/s^2}\) in that same direction. The figure marks the initial velocity and a duration of \(4\,\mathrm{s}\). Enter the velocity at the end of those \(4\,\mathrm{s}\).",
        ans,
        "m/s",
        f"With constant acceleration, \\(v = v_0 + at = 6 + 1.25\\cdot 4\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The displacement would use an extra factor of one half on the \\(at^2\\) term. The acceleration itself is not the final velocity.",
        coord_line([(0, "6 m/s"), (4, "4 s")], "initial velocity and duration", "t (s)"),
        "A time axis marked 6 meters per second at the start and 4 seconds at the end. The final velocity is not written.",
    )
    b.order(
        1,
        r"The acceleration is constant, and the displacement from the initial position is wanted. The figure marks a start and a later instant on the time axis. Put the steps in the order they must be done.",
        [
            "Multiply the constant acceleration by the elapsed time.",
            "Add that product to the initial velocity. Call the sum the final velocity.",
            "Add the initial velocity to that final velocity and divide by 2. Call the quotient the average velocity.",
            "Multiply that average velocity by the elapsed time and add the product to the initial position.",
        ],
        r"The final velocity uses the product of acceleration and time. The average velocity for constant acceleration is the average of the endpoint velocities, and it is not available until the final velocity exists. The displacement is that average times the elapsed time.",
        coord_line([(0, "start"), (1, "later")], "a start and a later instant", "t (s)"),
        "A time axis with a start and a later instant. No displacement is written.",
    )
    ans = (18 ** 2) / (2 * 2.5)
    b.num(
        2,
        r"A car on a straight road has initial speed \(18\,\mathrm{m/s}\) and constant acceleration \(-2.5\,\mathrm{m/s^2}\), with the positive direction along the initial velocity. It continues until it stops. The figure marks the initial speed. Enter the distance it travels before it stops.",
        ans,
        "m",
        f"The final velocity is 0, so \\(0 = 18^2 + 2(-2.5)\\Delta x\\). Thus \\(\\Delta x = 324/5\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Dividing the initial speed by the acceleration gives a time, not this distance.",
        coord_line([(0, "18 m/s"), (1, "stops")], "braking from a marked initial speed", "stage"),
        "A line marked with an initial speed of 18 meters per second and a stop. The distance is not written.",
    )
    b.sym(
        2,
        r"The acceleration \(a\) is constant. The initial velocity is \(v_0\) at position \(x_0\), and the position of interest is \(x\). Enter the squared speed at \(x\), using the names v0, a, x, and x0.",
        "v0^2+2*a*(x-x0)",
        {"v0": (1.0, 6.0), "a": (0.2, 3.0), "x0": (0.0, 1.0), "x": (2.0, 5.0)},
        r"Eliminating the time between \(v = v_0 + at\) and \(x = x_0 + v_0 t + \frac12 a t^2\) gives \(v^2 = v_0^2 + 2a(x - x_0)\). The position difference is \(x - x_0\), not \(x\) alone, and the factor on the acceleration term is 2, not 1.",
        alternates=["v0**2+2*a*(x-x0)", "v0^2+2*a*x-2*a*x0"],
    )
    b.mc(
        2,
        r"Which relation requires the acceleration to be constant?",
        [
            "Average velocity equals displacement divided by elapsed time.",
            "Instantaneous velocity is the derivative of position.",
            "The squared speed equals the initial squared speed plus twice the acceleration times the displacement.",
            "A constant velocity times time equals the displacement.",
        ],
        2,
        r"The squared-speed relation comes from eliminating time in the constant-acceleration formulas. Average velocity, the derivative definition, and displacement at constant velocity do not need a nonzero constant acceleration.",
    )
    ans = 3 + (-2) * 4 + 0.5 * 0.8 * 16
    b.num(
        3,
        r"A particle starts at \(x = 3\,\mathrm{m}\) with velocity \(-2\,\mathrm{m/s}\). Its acceleration is the constant \(0.8\,\mathrm{m/s^2}\), with the positive direction the direction of increasing \(x\). The figure marks the initial state and a duration of \(4\,\mathrm{s}\). Enter the position at the end of those \(4\,\mathrm{s}\).",
        ans,
        "m",
        f"\\(x = 3 + (-2)(4) + \\frac12(0.8)(16) = 3 - 8 + 6.4\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Dropping the one-half on the acceleration term, or ignoring the negative initial velocity, lands on a different position.",
        coord_line([(0, "x=3, v=-2"), (4, "4 s")], "initial state and duration", "t (s)"),
        "A time axis marked with initial position 3 meters, initial velocity -2 meters per second, and a duration of 4 seconds. The final position is not written.",
    )
    b.find_error(
        3,
        r"A cart starts from rest with constant acceleration \(a\). Exactly one step is false.",
        [
            "The initial velocity is zero.",
            r"The velocity at time \(t\) is \(at\).",
            r"The displacement at time \(t\) is \(at^2\).",
            "The velocity graph against time is a straight line through the origin.",
        ],
        2,
        r"From rest, \(v = at\) and the graph of that velocity is a straight line through the origin. Integrating \(v = at\) gives displacement \(\frac12 at^2\), not \(at^2\). The missing one-half is the false step.",
        reasons=[
            r"The integral of \(at\) from rest is \(\frac12 at^2\), not \(at^2\).",
            "The initial velocity is not zero.",
            r"The velocity at time \(t\) is not \(at\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A car slows at a constant rate and comes to a stop. During the braking, the acceleration is",
        [
            "zero, because the final velocity is zero.",
            "in the same direction as the initial velocity.",
            "opposite the initial velocity.",
            "undefined, because the motion ends.",
        ],
        2,
        r"Slowing means the acceleration is opposite the velocity. The final velocity is zero at one instant, which does not make the acceleration zero during the braking. The acceleration stays defined and constant through the stop.",
    )
    ans = (16 - 4) / 3
    b.num(
        4,
        r"Velocity changes at a constant acceleration of \(3\,\mathrm{m/s^2}\) from \(4\,\mathrm{m/s}\) to \(16\,\mathrm{m/s}\), in the same direction. The figure marks those two velocities. Enter the time required.",
        ans,
        "s",
        f"\\(t = (v - v_0)/a = (16 - 4)/3\\), which equals \\({show(ans)}\\,\\mathrm{{s}}\\). Dividing the final velocity by the acceleration forgets that the cart was already moving. The change in velocity is 12 meters per second, not the time.",
        coord_line([(4, "4 m/s"), (16, "16 m/s")], "two velocities joined by a constant acceleration", "v (m/s)"),
        "A velocity axis marked at 4 meters per second and at 16 meters per second. The time is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"The acceleration is the constant \(-2\,\mathrm{m/s^2}\). Select every true statement.",
        [
            r"The velocity changes by \(-2\,\mathrm{m/s}\) each second.",
            "A graph of velocity against time is a straight line.",
            "The position changes by the same amount each second.",
            "The acceleration depends on the position.",
        ],
        [0, 1],
        r"Constant acceleration means the velocity changes by the same amount each second, so its graph is a straight line. Position changes at the velocity, which is itself changing, so the position steps are not equal. A constant acceleration does not depend on position.",
        preview=p,
    )
    b.mc(
        4,
        r"Starting from rest with constant acceleration \(a\), the displacement after time \(t\) is",
        [
            r"\(at\).",
            r"\(at^2\).",
            r"\(\frac12 at\).",
            r"\(\frac12 at^2\).",
        ],
        3,
        r"From rest, \(v = at\). Integrating that velocity from time 0 to time \(t\) gives \(\frac12 at^2\). Leaving off the one-half, or stopping after a single factor of \(t\), integrates the wrong number of times.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_planar(token):
    sid = "planar-components"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Perpendicular components of a planar acceleration",
        [
            "can be integrated separately, each as its own line motion.",
            "must be equal to each other.",
            "add as ordinary numbers when the acceleration magnitude is wanted.",
            "are both zero whenever the speed is constant.",
        ],
        0,
        r"Perpendicular components do not mix in the derivatives, so each one is a line motion. The magnitude is the Pythagorean sum, not an ordinary sum. A constant speed can still have a nonzero acceleration when the direction changes, as in circular motion.",
        vec_components(3, 4, "ax", "ay", "two perpendicular acceleration components"),
        "Perpendicular axes and a vector split into a horizontal component and a vertical component. No magnitude is written.",
    )
    ans = math.hypot(9, 12)
    b.num(
        1,
        r"A velocity has perpendicular components \(9\,\mathrm{m/s}\) and \(12\,\mathrm{m/s}\). The figure draws those components and does not mark the speed. Enter the speed.",
        ans,
        "m/s",
        f"The speed is \\(\\sqrt{{9^2 + 12^2}} = \\sqrt{{81 + 144}} = \\sqrt{{225}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Adding 9 and 12 gives a sum of components, not the speed.",
        vec_components(9, 12, "9 m/s", "12 m/s", "perpendicular velocity components"),
        "Perpendicular components labeled 9 meters per second and 12 meters per second. The speed is not written.",
    )
    b.order(
        1,
        r"A speed and an angle from the positive \(x\) axis, toward the positive \(y\) axis, are given. The \(y\) coordinate at a later time is wanted, and the acceleration is zero. The figure marks the two perpendicular axes. Put the steps in order.",
        [
            "Multiply the speed by the sine of the angle. Call the product the y component of velocity.",
            "Multiply that y component by the elapsed time.",
            "Add that product to the initial y coordinate.",
            "Leave the x component out of this y calculation, because the axes are perpendicular.",
        ],
        r"The y velocity has to be formed before it can be multiplied by time, and that product is what gets added to the initial y coordinate. The last step records why the x component never enters. Doing the time multiplication before the sine uses the full speed as if it were already the y component.",
        vec_components(3, 2, "x", "y", "perpendicular axes"),
        "Perpendicular axes with component arrows. No coordinate value is written.",
    )
    ans = math.hypot(4, 6 + (-2) * 2)
    b.num(
        2,
        r"A particle has initial velocity components \(4\,\mathrm{m/s}\) and \(6\,\mathrm{m/s}\). The accelerations are \(0\) and \(-2\,\mathrm{m/s^2}\). The figure marks those initial components. Enter the speed at \(t = 2\,\mathrm{s}\).",
        ans,
        "m/s",
        f"The x velocity stays \\(4\\,\\mathrm{{m/s}}\\). The y velocity is \\(6 + (-2)(2) = 2\\,\\mathrm{{m/s}}\\). The speed is \\(\\sqrt{{4^2 + 2^2}} = \\sqrt{{20}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Adding the components, or using the initial speed again, skips the update of the y component.",
        vec_components(4, 6, "4 m/s", "6 m/s", "initial perpendicular velocity components"),
        "Initial components labeled 4 meters per second and 6 meters per second. The later speed is not written.",
    )
    b.sym(
        2,
        r"A planar velocity has perpendicular components \(v_x\) and \(v_y\). Enter the speed using the names vx and vy.",
        "sqrt(vx^2+vy^2)",
        {"vx": (0.4, 6.0), "vy": (0.4, 6.0)},
        r"The speed is the magnitude of the velocity vector, the square root of the sum of the squared components. An ordinary sum \(v_x + v_y\) is not that magnitude. Either component alone drops the other direction.",
        alternates=["sqrt(vy^2+vx^2)", "sqrt(vx**2+vy**2)"],
    )
    b.mc(
        2,
        r"The speed in the plane is",
        [
            "the sum of the perpendicular components.",
            "the larger of the two components.",
            "the square root of the sum of the squared components.",
            "the difference of the two components.",
        ],
        2,
        r"Perpendicular components combine by the Pythagorean relation. An ordinary sum, a difference, or the larger component alone is a different number, and it is the speed only in special cases such as one component being zero.",
    )
    ans = 4 - 2 * 3
    b.num(
        3,
        r"The coordinates of a particle are \(x = 1 + 2t\) and \(y = 4t - t^2\), in meters when \(t\) is in seconds. The figure marks \(t = 3\,\mathrm{s}\). Enter the y component of velocity at that instant.",
        ans,
        "m/s",
        f"The y velocity is the derivative of \\(y\\), which is \\(4 - 2t\\). At \\(t = 3\\,\\mathrm{{s}}\\) that is \\({show(ans)}\\,\\mathrm{{m/s}}\\). The x velocity is the constant \\(2\\,\\mathrm{{m/s}}\\), and the y coordinate itself is not a velocity.",
        coord_line([(0, "t = 0"), (3, "t = 3 s")], "instant for a y velocity", "t (s)"),
        "A time axis marked at 0 and at 3 seconds. The y velocity is not written.",
    )
    b.find_error(
        3,
        r"A velocity of magnitude \(10\,\mathrm{m/s}\) makes an angle of \(90^\circ\) with the positive \(x\) axis, toward the positive \(y\) axis. Exactly one step is false.",
        [
            "The angle is measured from the positive x axis toward the positive y axis.",
            r"The cosine of \(90^\circ\) is 0, so the x component is 0.",
            r"The sine of \(90^\circ\) is 1, so the y component is \(10\,\mathrm{m/s}\).",
            r"Both components equal \(10\,\mathrm{m/s}\), because the angle is a right angle.",
        ],
        3,
        r"At \(90^\circ\), cosine is 0 and sine is 1, so the velocity is entirely in the y direction. Both components are not \(10\,\mathrm{m/s}\). That would be a different angle, and the Pythagorean sum would then exceed 10.",
        reasons=[
            "A right angle puts the whole velocity on the y axis, so the x component is 0.",
            r"The cosine of \(90^\circ\) is 1.",
            r"The sine of \(90^\circ\) is 0.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A velocity of \(10\,\mathrm{m/s}\) at \(90^\circ\) from the positive \(x\) axis, toward the positive \(y\) axis, has",
        [
            r"x component \(10\,\mathrm{m/s}\) and y component 0.",
            r"both components equal to \(10\,\mathrm{m/s}\).",
            r"x component 0 and y component \(10\,\mathrm{m/s}\).",
            "a negative y component, because the angle is toward positive y.",
        ],
        2,
        r"At \(90^\circ\), the cosine is 0 and the sine is 1, so the vector lies on the positive y axis. Putting it on the x axis swaps sine and cosine. Equal components would be a \(45^\circ\) angle. Toward positive y does not flip the sign.",
    )
    ans = math.hypot(5.5, 2.0)
    b.num(
        4,
        r"A boat's velocity relative to the water is \(5.5\,\mathrm{m/s}\) east, and the water's velocity relative to the ground is \(2.0\,\mathrm{m/s}\) north. The figure draws those two perpendicular components. Enter the boat's speed relative to the ground.",
        ans,
        "m/s",
        f"The ground velocity has perpendicular components 5.5 and 2.0 meters per second. The speed is \\(\\sqrt{{5.5^2 + 2.0^2}} = \\sqrt{{34.25}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Adding 5.5 and 2.0 treats perpendicular vectors as if they lay on one axis.",
        vec_components(5.5, 2.0, "5.5 m/s", "2.0 m/s", "boat and current components"),
        "Perpendicular components labeled 5.5 meters per second and 2.0 meters per second. The ground speed is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about perpendicular components.",
        [
            "The x coordinate is found by integrating only the x velocity.",
            "The y velocity is the derivative of the y coordinate.",
            "The speed is the ordinary sum of the two components.",
            "The acceleration magnitude is the ordinary sum of the two acceleration components.",
        ],
        [0, 1],
        r"Each coordinate is tied only to its own velocity, by a derivative or an integral. The speed and the acceleration magnitude are Pythagorean sums. Ordinary sums count only when the pieces already lie on the same axis.",
        preview=p,
    )
    b.mc(
        4,
        r"Changing only the x component of velocity",
        [
            "forces the y component to change by the same amount.",
            "changes the y coordinate at that same instant.",
            "makes the two components no longer perpendicular.",
            "leaves the equation for the y acceleration unchanged.",
        ],
        3,
        r"Perpendicular components are independent. A change in the x velocity does not, by itself, change the y velocity, the y coordinate at that instant, or the right angle between the axes. The y acceleration equation still involves only y quantities.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_projectile(token):
    sid = "projectile-motion"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Air resistance is left out, and upward is positive. For a projectile near the ground,",
        [
            r"the horizontal acceleration is zero and the vertical acceleration is \(-g\).",
            r"both accelerations equal \(-g\).",
            r"the horizontal acceleration is \(-g\) and the vertical acceleration is zero.",
            "the vertical velocity is constant.",
        ],
        0,
        r"Gravity acts vertically. With upward positive, \(a_y = -g\) and \(a_x = 0\), so the horizontal velocity stays constant and the vertical velocity does not. Swapping the two accelerations, or setting both to \(-g\), gives a different path.",
        launch_fig("v", 35, "a projectile launch with upward positive"),
        "A launch arrow above level ground and a dashed path. No acceleration values are written.",
    )
    ans = 15.68 / G
    b.num(
        1,
        r"A projectile leaves level ground with initial upward velocity \(15.68\,\mathrm{m/s}\). Take upward as positive and use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks that initial upward component. Enter the time to reach the highest point.",
        ans,
        "s",
        f"At the top the vertical velocity is 0, so \\(0 = 15.68 - 9.80 t\\) and \\(t = 15.68/9.80\\), which equals \\({show(ans)}\\,\\mathrm{{s}}\\). The full time back to the ground is twice that, because the landing is not the highest point.",
        launch_fig("vy0 = 15.68 m/s", 50, "launch with a marked upward component"),
        "A launch arrow labeled with an initial upward component of 15.68 meters per second. The time to the top is not written.",
    )
    b.order(
        1,
        r"A projectile is launched from level ground and the horizontal range is wanted. Upward is positive. The figure marks a launch arrow above level ground. Put the steps in order.",
        [
            "Multiply the launch speed by the sine of the launch angle. Call the product the initial vertical velocity.",
            r"Divide twice that initial vertical velocity by \(g\). Call the quotient the time in the air.",
            "Multiply the launch speed by the cosine of the launch angle. Call the product the horizontal velocity.",
            "Multiply that horizontal velocity by the time in the air.",
        ],
        r"The time in the air is fixed by the vertical velocity, so that product has to exist before the division by \(g\). The range multiplies the horizontal velocity by the time just obtained. Using the cosine before the time exists, or multiplying the full speed by the time, skips a component.",
        launch_fig("v", 35, "a launch from level ground"),
        "A launch arrow above level ground and a dashed path. No range is written.",
    )
    ans = (24 ** 2) * math.sin(math.radians(60)) / G
    b.num(
        2,
        r"A projectile is launched from level ground at \(24\,\mathrm{m/s}\) and \(30^\circ\) above the horizontal. Air resistance is left out. Use \(g = 9.80\,\mathrm{m/s^2}\) with upward positive. The figure marks the speed and the angle. Enter the horizontal range.",
        ans,
        "m",
        f"The range on level ground is \\(v^2 \\sin 2\\theta / g\\). Here \\(2\\theta = 60^\\circ\\) and \\(\\sin 60^\\circ = \\sqrt{{3}}/2\\), so the range is \\(576 \\cdot \\sqrt{{3}}/2 / 9.80\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Using \\(\\sin\\theta\\) instead of \\(\\sin 2\\theta\\) answers a different combination of the components.",
        launch_fig("24 m/s", 30, "a 30 degree launch from level ground"),
        "A launch at 30 degrees labeled 24 meters per second, and a dashed path back to level ground. The range is not written.",
    )
    b.sym(
        2,
        r"A projectile is launched from level ground with speed \(v\) at an angle \(\theta\) above the horizontal. The angle \(\theta\) is in radians. The gravitational acceleration has magnitude \(g\), and upward is positive. Enter the time of flight using the names v, theta, and g.",
        "2*v*sin(theta)/g",
        {"v": (4.0, 30.0), "theta": (0.2, 1.2), "g": (9.7, 9.9)},
        r"The initial vertical velocity is \(v\sin\theta\). It must change from that value to its negative before the projectile is back at the same height, a change of \(2v\sin\theta\) at rate \(g\). The horizontal velocity does not appear in the time.",
        alternates=["(2*v*sin(theta))/g"],
    )
    b.mc(
        2,
        r"At the top of a symmetric trajectory over level ground, with air resistance left out,",
        [
            "the speed is zero.",
            "the acceleration is zero.",
            "the vertical velocity is zero and the horizontal velocity is not.",
            "the horizontal velocity reverses direction.",
        ],
        2,
        r"The vertical velocity passes through zero at the top. The horizontal velocity never changes, so the speed equals that horizontal component and is not zero unless the launch was straight up. The acceleration remains \(-g\) vertically, including at the top.",
    )
    ans = math.sqrt(2 * 20 / G)
    b.num(
        3,
        r"A ball is launched horizontally at \(8\,\mathrm{m/s}\) from a roof \(20\,\mathrm{m}\) above the ground. Air resistance is left out. Use \(g = 9.80\,\mathrm{m/s^2}\) with upward positive. The figure marks the height and the launch speed. Enter the time to reach the ground.",
        ans,
        "s",
        f"The initial vertical velocity is 0, so \\(0 = 20 - \\frac12(9.80) t^2\\). Then \\(t = \\sqrt{{40/9.80}}\\), which equals \\({show(ans)}\\,\\mathrm{{s}}\\). The horizontal speed sets where it lands, not when it lands.",
        launch_fig("8 m/s", 0, "horizontal launch from a roof", cliff_px=52, height_label="20 m"),
        "A roof labeled 20 meters above the ground and a horizontal launch arrow labeled 8 meters per second. The time of flight is not written.",
    )
    b.find_error(
        3,
        r"Two projectiles are launched from level ground with the same speed, one at \(30^\circ\) and one at \(60^\circ\). Air resistance is left out. Exactly one step is false.",
        [
            r"The horizontal range depends on \(\sin 2\theta\).",
            r"\(\sin 60^\circ = \sin 120^\circ\), so the two ranges are equal.",
            "The time of flight depends on the initial vertical velocity, so the two times are equal as well.",
            r"The vertical acceleration of each projectile is \(-g\) the whole time.",
        ],
        2,
        r"Complementary angles share \(\sin 2\theta\), so they share a range. The time of flight depends on \(\sin\theta\), and \(\sin 60^\circ\) is not \(\sin 30^\circ\). The vertical acceleration is \(-g\) for both.",
        reasons=[
            "The times differ because the initial vertical velocities differ.",
            "The ranges are not equal.",
            "The vertical acceleration is zero at the top.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Two projectiles leave level ground with the same speed, one at \(30^\circ\) and one at \(60^\circ\) above the horizontal. Air resistance is left out. They",
        [
            "have different ranges and the same time of flight.",
            "have the same maximum height.",
            "have the same range and different times of flight.",
            "both have zero speed at the top.",
        ],
        2,
        r"The range depends on \(\sin 2\theta\), and \(2\cdot 30^\circ\) and \(2\cdot 60^\circ\) have the same sine. The time of flight and the maximum height depend on \(\sin\theta\), which differs. Neither projectile stops at the top, because the horizontal velocity remains.",
    )
    ans = 20 * math.sqrt(2 * 12 / G)
    b.num(
        4,
        r"A package is launched horizontally at \(20\,\mathrm{m/s}\) from a height of \(12\,\mathrm{m}\). Air resistance is left out. Use \(g = 9.80\,\mathrm{m/s^2}\) with upward positive. The figure marks the height and the launch speed. Enter the horizontal distance from the launch point to the landing point.",
        ans,
        "m",
        f"The fall satisfies \\(0 = 12 - \\frac12(9.80) t^2\\), so \\(t = \\sqrt{{24/9.80}}\\). The horizontal velocity stays \\(20\\,\\mathrm{{m/s}}\\), and the distance is \\(20 t\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Using \\(12\\,\\mathrm{{m}}\\) as the horizontal distance confuses the height with the range.",
        launch_fig("20 m/s", 0, "horizontal launch from 12 meters", cliff_px=44, height_label="12 m"),
        "A roof labeled 12 meters and a horizontal launch labeled 20 meters per second. The landing distance is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Air resistance is left out, and upward is positive. Select every true statement about a projectile.",
        [
            "The horizontal velocity is constant.",
            "The acceleration is constant.",
            "The vertical velocity is constant.",
            "The speed is constant.",
        ],
        [0, 1],
        r"With air resistance left out, \(a_x = 0\) and \(a_y = -g\), so both the horizontal velocity and the acceleration are constant. The vertical velocity changes at \(-g\), and the speed changes with it unless the motion is purely horizontal.",
        preview=p,
    )
    b.mc(
        4,
        r"A ball is thrown horizontally from a roof. While it is in the air, with air resistance left out,",
        [
            r"its horizontal velocity decreases at \(g\).",
            "its vertical velocity stays constant.",
            "its acceleration points along the velocity.",
            "its horizontal velocity stays constant.",
        ],
        3,
        r"No horizontal force acts, so the horizontal velocity stays at the launch value. The vertical velocity changes at \(-g\). The acceleration is vertical, not along the velocity, except at the single instant when the velocity is vertical.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_centrip_a(token):
    sid = "centripetal-acceleration"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"For motion in a circle at constant speed, the acceleration",
        [
            "points toward the center.",
            "points along the velocity.",
            "is zero, because the speed is constant.",
            "points away from the center.",
        ],
        0,
        r"The velocity vector changes direction toward the inside of the turn, so the acceleration points toward the center. It is perpendicular to the velocity, not along it. Constant speed does not mean zero acceleration on a curve. An outward arrow is the opposite direction.",
        circle_fig("r", "v", "constant-speed circular motion"),
        "A circle, a tangent speed arrow, and an inward arrow. No acceleration value is written.",
    )
    ans = (5 ** 2) / 2.5
    b.num(
        1,
        r"A particle moves in a circle of radius \(2.5\,\mathrm{m}\) at a constant speed of \(5\,\mathrm{m/s}\). The figure marks the radius and the speed. Enter the magnitude of the acceleration.",
        ans,
        "m/s^2",
        f"The magnitude is \\(v^2/r = 25/2.5\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\), toward the center. Using \\(v/r\\) gives an angular speed in radians per second, not this acceleration.",
        circle_fig("r = 2.5 m", "v = 5 m/s", "radius and speed on a circle"),
        "A circle of radius 2.5 meters with tangent speed 5 meters per second and an inward arrow. The acceleration value is not written.",
    )
    b.order(
        1,
        r"The period and the radius of uniform circular motion are known, and the centripetal acceleration is wanted. The figure marks a radius and a tangent velocity. Put the steps in order.",
        [
            r"Divide \(2\pi\) by the period. Call the quotient the angular speed.",
            "Multiply that angular speed by the radius. Call the product the speed.",
            "Square that speed.",
            "Divide that square by the radius.",
        ],
        r"The angular speed comes from the period, the linear speed is that angular speed times the radius, and the acceleration divides the square of the speed just obtained by the radius. Squaring the radius instead of the speed answers a different expression.",
        circle_fig("r", "v", "radius and tangent velocity"),
        "A circle with a radius and a tangent velocity. The acceleration is not written.",
    )
    ans = math.sqrt(7.2 * 0.8)
    b.num(
        2,
        r"The centripetal acceleration has magnitude \(7.2\,\mathrm{m/s^2}\) on a circle of radius \(0.8\,\mathrm{m}\). The figure marks the radius and the inward acceleration and does not mark the speed. Enter the speed.",
        ans,
        "m/s",
        f"From \\(a = v^2/r\\), \\(v = \\sqrt{{a r}} = \\sqrt{{7.2 \\cdot 0.8}} = \\sqrt{{5.76}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Dividing the acceleration by the radius leaves an inverse time, not a speed.",
        circle_fig("r = 0.8 m", None, "radius and inward acceleration", inward_label="7.2 m/s^2"),
        "A circle of radius 0.8 meters with an inward arrow labeled 7.2 meters per second squared. The speed is not written.",
    )
    b.sym(
        2,
        r"A particle moves at speed \(v\) on a circle of radius \(r\). Enter the magnitude of the centripetal acceleration using the names v and r.",
        "v^2/r",
        {"v": (0.5, 12.0), "r": (0.3, 8.0)},
        r"The magnitude is \(v^2/r\), directed toward the center. Using \(v/r\) gives the angular speed. Using \(r/v^2\) inverts the acceleration.",
        alternates=["(v^2)/r", "v**2/r"],
    )
    b.mc(
        2,
        r"If the speed doubles and the radius stays the same, the centripetal acceleration",
        [
            "doubles.",
            "stays the same, because the radius is fixed.",
            "becomes four times as large.",
            "is cut in half.",
        ],
        2,
        r"The acceleration magnitude is \(v^2/r\). Doubling \(v\) multiplies \(v^2\) by four, and the radius did not change. A single factor of two would be right for \(v\), not for \(v^2\).",
    )
    ans = 2 * math.pi * 0.4 / 0.5
    b.num(
        3,
        r"A particle goes once around a circle of radius \(0.4\,\mathrm{m}\) in a period of \(0.5\,\mathrm{s}\), at constant speed. The figure marks the radius. Enter the speed.",
        ans,
        "m/s",
        f"The speed is the circumference divided by the period, \\(2\\pi r/T = 2\\pi(0.4)/0.5\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The angular speed \\(2\\pi/T\\) is in radians per second and is not the linear speed until it is multiplied by the radius.",
        circle_fig("r = 0.4 m", None, "a circle with a marked radius", inward=False),
        "A circle labeled with radius 0.4 meters. The speed is not written.",
    )
    b.find_error(
        3,
        r"A particle moves at constant speed \(v\) on a circle of radius \(r\). Exactly one step is false.",
        [
            "The velocity vector changes direction.",
            "The acceleration points toward the center.",
            r"The magnitude of the acceleration is \(v/r\).",
            "The acceleration is perpendicular to the velocity.",
        ],
        2,
        r"Direction change means the acceleration is not zero, it points toward the center, and it is perpendicular to the velocity because the speed is constant. The magnitude is \(v^2/r\), not \(v/r\). The ratio \(v/r\) is the angular speed.",
        reasons=[
            r"The magnitude is \(v^2/r\). The ratio \(v/r\) is the angular speed.",
            "The acceleration is along the velocity.",
            "Constant speed means the acceleration is zero.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"With \(\omega\) the angular speed in radians per second, the centripetal acceleration magnitude \(v^2/r\) is also",
        [
            r"\(\omega / r\).",
            r"\(v / r\).",
            r"\(\omega^2 / r\).",
            r"\(\omega^2 r\).",
        ],
        3,
        r"The angular speed is defined by \(\omega = v/r\), so \(v = \omega r\) and \(v^2/r = \omega^2 r\). Dividing by an extra factor of \(r\), or forgetting one factor of \(\omega\), changes the units and the value.",
    )
    ans = (3.5 ** 2) * 1.2
    b.num(
        4,
        r"A wheel rim moves at constant angular speed \(3.5\,\mathrm{rad/s}\) on a circle of radius \(1.2\,\mathrm{m}\). The figure marks the radius and the angular speed. Enter the magnitude of the centripetal acceleration.",
        ans,
        "m/s^2",
        f"With \\(\\omega = v/r\\), the acceleration magnitude is \\(\\omega^2 r = (3.5)^2(1.2)\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\), toward the center. Using \\(\\omega r\\) without the square gives the linear speed, not the acceleration.",
        circle_fig("r = 1.2 m", "3.5 rad/s", "angular speed on a circle"),
        "A circle of radius 1.2 meters with the angular speed 3.5 radians per second marked on the tangent. The acceleration value is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"A particle moves in a circle at constant speed. Select every true statement.",
        [
            "The velocity vector changes direction.",
            r"The acceleration magnitude is \(v^2/r\).",
            "The acceleration is zero.",
            "The acceleration is tangent to the circle.",
        ],
        [0, 1],
        r"A changing direction means the velocity vector is changing, so the acceleration is not zero. Its magnitude is \(v^2/r\) and its direction is toward the center, perpendicular to the tangent velocity.",
        preview=p,
    )
    b.mc(
        4,
        r"At the same speed, a larger radius means",
        [
            "a larger centripetal acceleration.",
            "zero acceleration, because the curve is gentler.",
            "an acceleration along the tangent.",
            "a smaller centripetal acceleration.",
        ],
        3,
        r"The magnitude \(v^2/r\) gets smaller as \(r\) grows, at fixed \(v\). The acceleration stays toward the center. It is not zero on a finite radius, and it is not tangent while the speed is constant.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_fbd(token):
    sid = "free-body-diagram"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A book is at rest on a table. The figure shows this book and the table, with no arrows. Which pair belongs on the free-body diagram of this book?",
        [
            "The gravitational force on this book, and the normal force from the table on this book.",
            "The gravitational force on this book, and the force this book exerts on the table.",
            "Only the normal force, because this book is at rest.",
            "The normal force on this book, and the weight of the table.",
        ],
        0,
        r"The diagram of this book contains forces on this book: gravity, and the table pushing up. The force this book exerts on the table acts on the table. Rest does not remove gravity. The table's weight acts on the table.",
        table_scene("a book at rest on a table", mass_label="book"),
        "A book drawn on a horizontal surface. No force arrows are drawn.",
    )
    ans = 2
    b.num(
        1,
        r"A book rests on a horizontal table, with no other contact. The figure shows this book and the table and does not draw arrows. How many force arrows belong on the free-body diagram of this book?",
        ans,
        "(unitless)",
        f"This book has two forces on it: its weight, straight down, and the normal force from the table, straight up. The force this book exerts on the table is not on this diagram. The count is \\({show(ans)}\\).",
        table_scene("book on a table, arrows not yet drawn", mass_label="book"),
        "A book on a horizontal table. No arrows are drawn.",
    )
    b.order(
        1,
        r"A free-body diagram of one block is being drawn. The figure shows the block on a surface, with no force arrows. Put the steps in order.",
        [
            "Name the one body the diagram is about, and set every other object aside.",
            "Add the long-range force on that body, its weight, as a downward arrow.",
            "Add one arrow for each thing touching that body, in the direction of the force on it.",
            "Stop before drawing any force that this body exerts on something else.",
        ],
        r"The body has to be chosen before its weight can be attached to it. Contact arrows are added for that same body. Forces it exerts elsewhere are excluded only after those on-body arrows exist, otherwise a partner force can be drawn on the wrong object.",
        table_scene("one block before its forces are drawn"),
        "A block on a horizontal line. No force arrows are drawn.",
    )
    ans = 4
    b.num(
        2,
        r"A block on a rough horizontal surface is pulled by one rope and does not leave the surface. The figure shows the block, the surface, and the rope, with no arrows. How many force arrows belong on the block's diagram?",
        ans,
        "(unitless)",
        f"The block has weight, a normal force, tension along the rope, and friction along the surface. That is \\({show(ans)}\\) arrows. The force the block exerts on the rope is a fifth idea, and it belongs on the rope, not on the block.",
        table_scene("a block pulled by a rope", rope=True, rough=True),
        "A block on a hatched surface with a rope to the right. No force arrows are drawn.",
    )
    b.multi(
        2,
        r"A block at rest on a rough horizontal surface is pulled by a horizontal rope and does not move. Select every force that belongs on the block's diagram.",
        [
            "The gravitational force on the block.",
            "The normal force from the surface on the block.",
            "The tension pulling on the block.",
            "The static friction on the block.",
            "The force the block exerts on the rope.",
        ],
        [0, 1, 2, 3],
        r"Weight, the normal force, the rope's pull on the block, and static friction all act on the block. The force the block exerts on the rope acts on the rope. Leaving friction off would be right only if the surface were smooth.",
    )
    b.mc(
        2,
        r"Friction on a free-body diagram is drawn",
        [
            "on the surface, rather than on the body that is slipping or about to slip.",
            "on the body the friction acts on, along the surface.",
            "vertically, beside the weight.",
            "only when the body is already moving, never when it is at rest.",
        ],
        1,
        r"Friction is a contact force on the chosen body, directed along the surface. Drawing it on the surface puts it on the wrong object. It is not vertical. A body at rest can still have static friction.",
    )
    ans = 90 - 28
    b.num(
        3,
        r"A block rests on an incline that makes \(28^\circ\) with the horizontal. The figure marks that angle and does not draw the normal force. Enter the angle, in degrees, between the normal force on the block and the horizontal.",
        ans,
        "degrees",
        f"The normal force is perpendicular to the surface. A surface \\(28^\\circ\\) from the horizontal has a normal \\(28^\\circ\\) from the vertical, which is \\(90^\\circ - 28^\\circ = {show(ans)}\\) degrees from the horizontal. The weight, not the normal, is vertical.",
        incline_fig(28, "an incline of 28 degrees", "block"),
        "A block on an incline marked 28 degrees. The normal force is not drawn.",
    )
    b.find_error(
        3,
        r"A pendulum bob hangs at rest from one string. Exactly one step is false.",
        [
            "The diagram is of the bob alone.",
            "The gravitational force on the bob is included.",
            "The force the bob exerts on the string is included on the bob.",
            "The tension on the bob, along the string and away from the bob, is included.",
        ],
        2,
        r"The bob feels gravity and the string's tension. The force the bob exerts on the string acts on the string. Including it on the bob double-counts the interaction and puts a force on the wrong body.",
        reasons=[
            "The partner force acts on the string, not on the bob.",
            "The bob's weight should be left off because the bob is at rest.",
            "Tension on the bob points toward the bob along the string.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Which force is left off the free-body diagram of a single pendulum bob?",
        [
            "The gravitational force on the bob.",
            "The tension in the string pulling on the bob.",
            "The force the bob exerts on the string.",
            "Both of the forces that act on the bob.",
        ],
        2,
        r"The diagram keeps forces on the bob and drops forces on other objects. The bob pulls on the string, so that arrow belongs on the string. Gravity and the string's pull on the bob stay.",
    )
    ans = 3
    b.num(
        4,
        r"A block is at rest on a rough incline. Nothing touches it except the incline, and the air is ignored. The figure shows the block on the incline and does not draw arrows. How many force arrows belong on the block?",
        ans,
        "(unitless)",
        f"The block has its weight, the normal force perpendicular to the incline, and static friction along the incline. That is \\({show(ans)}\\) arrows. A tension would be a fourth only if a rope were attached.",
        incline_fig(32, "a block at rest on a rough incline", "block"),
        "A block on an incline. No force arrows are drawn.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every arrow that belongs on the free-body diagram of a block at rest on a rough incline, with no rope.",
        [
            "Weight, straight down.",
            "The normal force, perpendicular to the surface and away from it.",
            "Static friction, along the surface.",
            "The force the block exerts on the incline.",
        ],
        [0, 1, 2],
        r"Weight, the normal force, and static friction act on the block. The push of the block on the incline acts on the incline. Drawing that push on the block puts both members of an interaction on one body.",
        preview=p,
    )
    b.mc(
        4,
        r"The normal force on a block on an incline is drawn",
        [
            "vertically upward.",
            "parallel to the surface, up the incline.",
            "toward the surface.",
            "perpendicular to the surface, away from the surface.",
        ],
        3,
        r"Normal means perpendicular. The surface pushes the block away from itself, not into itself. Straight up is the flat-floor direction, and along the surface is the direction of friction, not of the normal force.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_n1(token):
    sid = "newton-first-law"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Newton's first law says that a body moving at constant velocity",
        [
            "has zero net force.",
            "needs a continuing net force in the direction of the velocity.",
            "has zero mass.",
            "is accelerating.",
        ],
        0,
        r"Constant velocity, including a nonzero constant velocity, means the acceleration is zero, so the net force is zero. A continuing net force would change the velocity. Zero mass is not the law, and acceleration is the opposite of constant velocity.",
        body_forces({"E": "F = 0 net"}, "a body with no net force"),
        "A body with a label that the net force is zero. No acceleration is written.",
    )
    ans = 18 + 22
    b.num(
        1,
        r"A crate slides in a straight line at constant velocity. The known horizontal forces are \(18\,\mathrm{N}\) east and \(22\,\mathrm{N}\) east. The figure shows those two forces. Enter the magnitude of the additional westward force needed to keep the net force zero.",
        ans,
        "N",
        f"The eastward forces sum to \\(18 + 22 = {show(ans)}\\,\\mathrm{{N}}\\). A westward force of that magnitude cancels them. Either eastward force alone would leave a nonzero net force, so the velocity would change.",
        body_forces({"E": "18 N and 22 N"}, "two eastward forces on a crate"),
        "A body with the eastward forces 18 newtons and 22 newtons labeled together. The westward force is not drawn.",
    )
    b.order(
        1,
        r"Several known forces act on a body that must keep a constant velocity. An unknown force is being found. The figure shows two known horizontal arrows and no magnitudes. Put the steps in order.",
        [
            "Add the known forces as vectors. Call the sum the known resultant.",
            "Reverse that known resultant.",
            "Assign the reversed resultant to the unknown force.",
            "Check that the total, known plus unknown, is the zero vector.",
        ],
        r"The unknown force is defined as the opposite of the sum, so the sum has to be formed first and then reversed. The check uses that reversed force and is not available before it exists.",
        body_forces({"E": "known", "W": "known"}, "two known forces"),
        "A body with two arrows labeled known. The unknown force is not drawn.",
    )
    ans = 60 * G
    b.num(
        2,
        r"An elevator moves vertically at constant velocity. A \(60\,\mathrm{kg}\) person stands on its floor. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure shows the person in the elevator and does not mark forces. Enter the magnitude of the normal force from the floor on the person.",
        ans,
        "N",
        f"Constant velocity means zero net force. The upward normal force balances the weight \\(mg = 60\\cdot 9.80\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). A larger normal force would mean the elevator is accelerating upward.",
        table_scene("a person standing in an elevator", mass_label="60 kg"),
        "A 60 kilogram person on a horizontal floor. No force values are written.",
    )
    b.sym(
        2,
        r"Two horizontal forces \(F_1\) and \(F_2\) are known, with the positive direction to the right. The body must keep a constant velocity. Enter the additional horizontal force, using the names F1 and F2.",
        "-(F1+F2)",
        {"F1": (1.0, 20.0), "F2": (-12.0, 12.0)},
        r"The net force is zero, so the unknown force cancels \(F_1 + F_2\). Its signed value is \(-(F_1+F_2)\). Using only one of the known forces leaves the other one unbalanced.",
        alternates=["-F1-F2", "(-1)*(F1+F2)"],
    )
    b.mc(
        2,
        r"A body at rest stays at rest when",
        [
            "every individual force on it is zero.",
            "the net force on it is zero.",
            "a net force acts upward.",
            "its velocity is changing.",
        ],
        1,
        r"Rest is a constant velocity of zero, so the first law asks for zero net force, not for every force to vanish. An unbalanced upward force would start the body moving. A changing velocity is acceleration, which needs a nonzero net force.",
    )
    ans = -(8 + 3 - 5)
    b.num(
        3,
        r"Three horizontal forces on a puck are \(+8\,\mathrm{N}\), \(+3\,\mathrm{N}\), and \(-5\,\mathrm{N}\). The positive direction is to the right. The puck's velocity must stay constant. The figure marks the three known forces. Enter the signed value of the additional horizontal force.",
        ans,
        "N",
        f"The known forces sum to \\(8 + 3 - 5 = 6\\,\\mathrm{{N}}\\). The additional force is \\(-6\\,\\mathrm{{N}}\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). Leaving off the negative sign would double the net force instead of canceling it.",
        body_forces({"E": "+8, +3", "W": "-5"}, "three known horizontal forces"),
        "A body labeled with +8 newtons, +3 newtons, and -5 newtons. The additional force is not drawn.",
    )
    b.find_error(
        3,
        r"A puck moves in a straight line at constant speed. Exactly one step is false.",
        [
            "The velocity is constant.",
            "The acceleration is zero.",
            "The net force is zero.",
            "A nonzero net force in the direction of motion is required to keep the speed constant.",
        ],
        3,
        r"Constant velocity means zero acceleration and therefore zero net force. A nonzero net force along the motion would change the speed. The first three steps are the first law. The last step contradicts them.",
        reasons=[
            "Constant velocity needs zero net force, not a forward net force.",
            "The acceleration is not zero.",
            "The velocity is changing.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"If the net force on a body is zero,",
        [
            "the velocity must be zero.",
            "the acceleration is a nonzero constant.",
            "the velocity is constant, and that constant may be nonzero.",
            "the body must sit on a horizontal surface.",
        ],
        2,
        r"Zero net force means zero acceleration, so the velocity does not change. It can be a nonzero constant. Requiring rest, a nonzero acceleration, or a horizontal surface adds a condition the first law does not have.",
    )
    ans = 2.5 * G + 6
    b.num(
        4,
        r"A \(2.5\,\mathrm{kg}\) object hangs at rest from a string. An extra downward pull of \(6\,\mathrm{N}\) also acts on the object. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure shows the object, the string, and the extra pull without a tension value. Enter the tension in the string.",
        ans,
        "N",
        f"The weight is \\(2.5\\cdot 9.80 = 24.5\\,\\mathrm{{N}}\\) downward. At rest the upward tension balances the weight plus the extra \\(6\\,\\mathrm{{N}}\\), so the tension is \\({show(ans)}\\,\\mathrm{{N}}\\). Using the weight alone leaves the extra pull unbalanced.",
        body_forces({"N": "string", "S": "weight + 6 N"}, "a hanging object with an extra downward pull"),
        "A body with an upward string and a downward label for the weight plus 6 newtons. The tension value is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"The net force on a body is zero. Select every true statement.",
        [
            "The acceleration is zero.",
            "The velocity may be a nonzero constant.",
            "The velocity must be zero.",
            "Every separate force must be zero.",
        ],
        [0, 1],
        r"Zero net force means zero acceleration, so the velocity is constant and need not be zero. Separate forces can be nonzero as long as they cancel. Requiring every force to vanish, or requiring rest, is stronger than the first law.",
        preview=p,
    )
    b.mc(
        4,
        r"An elevator moves upward at constant speed. For a rider standing on the floor,",
        [
            "the normal force is larger than the rider's weight.",
            "the normal force is smaller than the rider's weight.",
            "no forces act on the rider.",
            "the normal force equals the rider's weight.",
        ],
        3,
        r"Constant speed means zero net force, so the upward normal force equals the downward weight. A larger normal force is the accelerating-upward case. A smaller one is accelerating downward. The two forces are present even though they cancel.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_n2(token):
    sid = "newton-second-law"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Newton's second law says that",
        [
            "the net force equals the mass times the acceleration.",
            "each separate force equals the mass times a different acceleration.",
            "the net force equals the mass times the velocity.",
            "the weight equals the normal force in every situation.",
        ],
        0,
        r"One net force and one acceleration are related by the mass. Separate forces are added first. Velocity is not what the mass multiplies. The normal force equals the weight only in special cases, such as rest on a horizontal surface.",
        body_forces({"E": "Fnet"}, "a single net force on a body"),
        "A body with one arrow marked as the net force. No acceleration is written.",
    )
    ans = 14 / 3.5
    b.num(
        1,
        r"The net force on a \(3.5\,\mathrm{kg}\) block has magnitude \(14\,\mathrm{N}\). The figure marks the mass and the net force. Enter the magnitude of the acceleration.",
        ans,
        "m/s^2",
        f"\\(a = F_{{net}}/m = 14/3.5\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Multiplying the force by the mass, or dividing by \\(g\\), does not produce the acceleration.",
        body_forces({"E": "14 N"}, "a 14 newton net force"),
        "A body with a 14 newton arrow. The acceleration is not written.",
    )
    b.order(
        1,
        r"A frictionless block is released from rest on an incline, and the distance it slides in a time \(t\) is wanted. The figure marks the incline and the block. Put the steps in order.",
        [
            r"Resolve the weight into a component \(mg\sin\theta\) along the incline.",
            "Divide that component by the mass. Call the quotient the acceleration down the incline.",
            r"Multiply that acceleration by \(t^2\) and then by one half, because the block starts from rest.",
            "Report that product as the distance along the incline.",
        ],
        r"The downhill force is identified before the acceleration exists, and the distance uses the acceleration just obtained. From rest, the integral of \(v = at\) is \(\frac12 at^2\). Skipping the one-half uses the wrong integral.",
        incline_fig(25, "a block on an incline", "block"),
        "A block on an incline marked 25 degrees. The distance is not written.",
    )
    ans = G * math.sin(math.radians(30))
    b.num(
        2,
        r"A block slides on a frictionless incline of \(30^\circ\). Use \(g = 9.80\,\mathrm{m/s^2}\). Take the positive direction down the incline. The figure marks the angle. Enter the acceleration.",
        ans,
        "m/s^2",
        f"The net force along the incline is \\(mg\\sin 30^\\circ\\), so \\(a = g\\sin 30^\\circ = 9.80\\cdot 0.5\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Using \\(\\cos 30^\\circ\\) gives the direction of the normal-force balance, where the acceleration is zero.",
        incline_fig(30, "a frictionless 30 degree incline", "block"),
        "A block on a 30 degree incline. The acceleration is not written.",
    )
    b.sym(
        2,
        r"The net force has magnitude \(F\) and the mass is \(m\). Enter the magnitude of the acceleration using the names F and m.",
        "F/m",
        {"F": (0.5, 40.0), "m": (0.3, 10.0)},
        r"The second law is \(F = ma\), so \(a = F/m\). Multiplying \(F\) by \(m\) produces neither an acceleration nor the right units. The mass in the denominator is the inertial mass.",
        alternates=["F*m^(-1)"],
    )
    b.mc(
        2,
        r"If the net force doubles and the mass stays the same, the acceleration",
        [
            "stays the same.",
            "doubles.",
            "is cut in half.",
            "doubles the mass as well.",
        ],
        1,
        r"Acceleration is the net force divided by the mass. Doubling only the force doubles the quotient. The mass was stated to stay fixed, so it does not double, and the acceleration does not stay the same.",
    )
    ans = 8 * (G + 1.5)
    b.num(
        3,
        r"An \(8\,\mathrm{kg}\) package rests on the floor of an elevator. The elevator's acceleration is \(1.5\,\mathrm{m/s^2}\) upward. Use \(g = 9.80\,\mathrm{m/s^2}\) and take upward as positive. The figure shows the package on the floor. Enter the normal force on the package.",
        ans,
        "N",
        f"Upward positive: \\(N - mg = ma\\), so \\(N = m(g + a) = 8(9.80 + 1.5)\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). Using \\(m(g - a)\\) is the downward-acceleration case. The weight alone is the constant-velocity case.",
        table_scene("a package on an elevator floor", mass_label="8 kg"),
        "An 8 kilogram package on a horizontal floor. The normal force is not written.",
    )
    b.find_error(
        3,
        r"A frictionless block is on an incline of angle \(\theta\). Exactly one step is false.",
        [
            r"The weight has magnitude \(mg\) and points straight down.",
            r"The component of the weight along the incline has magnitude \(mg\sin\theta\).",
            "The normal force cancels the component perpendicular to the incline.",
            r"The acceleration along the incline is \(g\cos\theta\).",
        ],
        3,
        r"The downhill component is \(mg\sin\theta\), and dividing by \(m\) gives \(g\sin\theta\). The cosine belongs to the perpendicular component, which the normal force cancels, so the perpendicular acceleration is zero. The last step swaps sine and cosine.",
        reasons=[
            r"The acceleration along the incline is \(g\sin\theta\), not \(g\cos\theta\).",
            "The weight is along the incline.",
            "The normal force does not cancel the perpendicular component.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A frictionless block on an incline has an acceleration down the incline of magnitude",
        [
            r"\(g\cos\theta\).",
            r"\(g\).",
            "zero, because the normal force cancels the weight.",
            r"\(g\sin\theta\).",
        ],
        3,
        r"The unbalanced component is \(mg\sin\theta\) down the incline, so \(a = g\sin\theta\). The cosine component is balanced by the normal force. The normal force does not cancel the whole weight. The full \(g\) would be a vertical free fall.",
    )
    ans = 0.5 * (22 / 4) * 9
    b.num(
        4,
        r"A constant net force of \(22\,\mathrm{N}\) acts on a \(4\,\mathrm{kg}\) block that starts from rest. The force is horizontal and the surface is frictionless. The figure marks the force and the mass. Enter the distance traveled in \(3\,\mathrm{s}\).",
        ans,
        "m",
        f"The acceleration is \\(22/4 = 5.5\\,\\mathrm{{m/s^2}}\\). From rest, the distance is \\(\\frac12 a t^2 = \\frac12(5.5)(9)\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Leaving off the one-half doubles the distance. The acceleration itself is not a distance.",
        body_forces({"E": "22 N"}, "a 22 newton net force on a 4 kilogram block"),
        "A body with a 22 newton arrow. The distance is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about Newton's second law.",
        [
            "The acceleration equals the net force divided by the mass.",
            "A nonzero net force changes the velocity.",
            "A single force on the diagram is always equal to the weight.",
            "Zero net force implies zero velocity.",
        ],
        [0, 1],
        r"The acceleration is \(F_{net}/m\), so a nonzero net force produces a nonzero acceleration and the velocity changes. One force equals the weight only in special cases. Zero net force allows a nonzero constant velocity.",
        preview=p,
    )
    b.mc(
        4,
        r"The mass in Newton's second law is",
        [
            "always equal to the net force.",
            "the weight of the body.",
            "zero when the velocity is constant.",
            "the inertial mass that multiplies the acceleration.",
        ],
        3,
        r"The second law uses the inertial mass in \(F_{net} = ma\). Weight is \(mg\), a force. The mass does not become zero when the velocity is constant, and it is not equal to the net force.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_n3(token):
    sid = "newton-third-law"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The two forces of a third-law pair",
        [
            "have equal magnitude, opposite direction, and act on different bodies.",
            "act on the same body and cancel on its diagram.",
            "are equal only when both bodies are at rest.",
            "point in the same direction.",
        ],
        0,
        r"An interaction puts one force on each participant. The magnitudes match and the directions are opposite, whether or not the bodies are at rest. They do not cancel on one diagram, because only one of them is on that diagram.",
        two_blocks("A", "B", "pair", "two bodies in one interaction"),
        "Two blocks side by side with an external arrow. The contact force between them is not labeled.",
    )
    ans = 3 * (20 / 5)
    b.num(
        1,
        r"Blocks of \(2\,\mathrm{kg}\) and \(3\,\mathrm{kg}\) sit on a frictionless horizontal surface. A \(20\,\mathrm{N}\) push acts on the \(2\,\mathrm{kg}\) block, toward the \(3\,\mathrm{kg}\) block. The figure shows the masses and the push. Enter the magnitude of the force of the rear block on the front block.",
        ans,
        "N",
        f"The acceleration of both blocks is \\(20/(2+3) = 4\\,\\mathrm{{m/s^2}}\\). The front block's only horizontal force is the contact force, so that force is \\(3\\cdot 4 = {show(ans)}\\,\\mathrm{{N}}\\). The full \\(20\\,\\mathrm{{N}}\\) is not the contact force, because the rear block also accelerates.",
        two_blocks("2 kg", "3 kg", "20 N", "two blocks pushed on a frictionless surface"),
        "Blocks of 2 kilograms and 3 kilograms with a 20 newton push on the rear block. The contact force is not labeled.",
    )
    b.order(
        1,
        r"Two blocks are pushed along a frictionless surface, and the contact force on the front block is wanted. The figure shows the two blocks and the external push, with no masses. Put the steps in order.",
        [
            "Add the two masses. Call the sum the total mass.",
            "Divide the external push by that total mass. Call the quotient the common acceleration.",
            "Multiply the front block's mass by that acceleration.",
            "Assign that product to the contact force on the front block, and the opposite force to the rear block.",
        ],
        r"The common acceleration uses the total mass and the external push. The contact force on the front block is that acceleration times the front mass, so it is not known until the acceleration exists. The third-law partner is the opposite of the force just found.",
        two_blocks("rear", "front", "push", "two blocks and an external push"),
        "Two blocks labeled rear and front, with a push on the rear block. The contact force is not labeled.",
    )
    ans = 2.5 * G / 6.0e24
    b.num(
        2,
        r"The Earth pulls a \(2.5\,\mathrm{kg}\) book with a force of magnitude \(mg\). Use \(g = 9.80\,\mathrm{m/s^2}\). The Earth's mass is \(6.0\times 10^{24}\,\mathrm{kg}\). The figure shows this book and the Earth without an acceleration. Enter the magnitude of the Earth's acceleration toward this book.",
        ans,
        "m/s^2",
        f"The third-law partner has the same magnitude, \\(2.5\\cdot 9.80 = 24.5\\,\\mathrm{{N}}\\), and it acts on the Earth. The Earth's acceleration has magnitude \\(24.5/(6.0\\times 10^{{24}})\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). This book's acceleration is \\(g\\), not the Earth's.",
        two_blocks("2.5 kg", "Earth", "pair", "a book and the Earth"),
        "A small mass labeled 2.5 kilograms beside a large mass labeled Earth. No acceleration is written.",
    )
    b.sym(
        2,
        r"Two skaters push off from each other. Their masses are \(m_1\) and \(m_2\), and this pair is the net force on each skater during the push. Enter the ratio of the magnitude of skater 1's acceleration to the magnitude of skater 2's acceleration, using the names m1 and m2.",
        "m2/m1",
        {"m1": (0.5, 8.0), "m2": (0.5, 8.0)},
        r"The forces have equal magnitude, so \(m_1 a_1 = m_2 a_2\) and \(a_1/a_2 = m_2/m_1\). The heavier skater has the smaller acceleration. The ratio of the masses in the other order is the ratio of the accelerations swapped.",
        alternates=["m2*m1^(-1)"],
    )
    b.mc(
        2,
        r"The Earth pulls a book downward. The third-law partner of that pull is",
        [
            "the normal force from a table on this book.",
            "this book's weight drawn a second time on this book.",
            "this book pulling the Earth upward with the same magnitude.",
            "a force the table exerts on the Earth.",
        ],
        2,
        r"The interaction is between this book and the Earth, so the partner is this book pulling the Earth. The normal force is a different interaction, between this book and the table. Drawing the weight twice still puts only forces on this book.",
    )
    ans = 72 / 48
    b.num(
        3,
        r"Two skaters of masses \(48\,\mathrm{kg}\) and \(72\,\mathrm{kg}\) push off from each other. During the push, that pair is the net force on each skater. The figure labels the masses. Enter the magnitude of the \(48\,\mathrm{kg}\) skater's acceleration divided by the magnitude of the \(72\,\mathrm{kg}\) skater's acceleration.",
        ans,
        "(unitless)",
        f"Equal force magnitudes give \\(48 a_1 = 72 a_2\\), so \\(a_1/a_2 = 72/48\\), which equals \\({show(ans)}\\). The lighter skater has the larger acceleration. The ratio of the masses in the other order would be less than 1.",
        two_blocks("48 kg", "72 kg", "push", "two skaters pushing apart"),
        "Two skaters labeled 48 kilograms and 72 kilograms. No accelerations are written.",
    )
    b.find_error(
        3,
        r"Block A pushes block B to the right. Exactly one step is false.",
        [
            "The force of A on B points to the right.",
            "The force of B on A has the same magnitude.",
            "The force of B on A points to the left.",
            "The two forces cancel, so neither block can accelerate.",
        ],
        3,
        r"The pair is equal and opposite, with the partner on A pointing left. They act on different blocks, so they do not cancel in the motion of either block. Each block can accelerate.",
        reasons=[
            "The two forces act on different bodies, so they do not cancel on one body.",
            "The magnitudes are not equal.",
            "The force of B on A points to the right.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Third-law partners",
        [
            "always cancel on the diagram of the heavier body.",
            "are unequal when the masses differ.",
            "never appear together as the two forces on one free-body diagram.",
            "must point along different lines.",
        ],
        2,
        r"Each partner acts on a different body, so a single diagram contains only one of them. The magnitudes stay equal when the masses differ. They lie on the same line of interaction, not on different lines.",
    )
    ans = 6 * (32 / 8)
    b.num(
        4,
        r"A \(2\,\mathrm{kg}\) block pushes a \(6\,\mathrm{kg}\) block along a frictionless horizontal surface. The external force on the rear block is \(32\,\mathrm{N}\). The figure shows the masses and the external force. Enter the magnitude of the contact force.",
        ans,
        "N",
        f"The acceleration is \\(32/(2+6) = 4\\,\\mathrm{{m/s^2}}\\). The contact force on the \\(6\\,\\mathrm{{kg}}\\) block is \\(6\\cdot 4\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). The rear block feels the same magnitude backward. Using \\(32\\,\\mathrm{{N}}\\) skips the rear block's acceleration.",
        two_blocks("2 kg", "6 kg", "32 N", "a 32 newton push on two blocks"),
        "Blocks of 2 kilograms and 6 kilograms with a 32 newton push. The contact force is not labeled.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true feature of a third-law pair.",
        [
            "The magnitudes are equal.",
            "The directions are opposite.",
            "The two forces act on different bodies.",
            "The two forces cancel on one free-body diagram.",
        ],
        [0, 1, 2],
        r"Equal magnitude, opposite direction, and different bodies are the whole content of the third law. Cancellation on one diagram would require both forces to act on that one body, which they do not.",
        preview=p,
    )
    b.mc(
        4,
        r"If block A pushes block B to the right, then",
        [
            "B pushes A to the right as well.",
            "A and B feel no forces.",
            "the forces cancel, so neither block can accelerate.",
            "B pushes A to the left with the same magnitude.",
        ],
        3,
        r"The partner on A is opposite the push on B and has the same magnitude. It does not point the same way. The blocks can still accelerate, because each feels only one member of the pair, plus whatever external forces are present.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_static(token):
    sid = "static-friction"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Static friction on a body that is not sliding",
        [
            r"adjusts up to a maximum \(\mu_s N\) and opposes the would-be slip.",
            r"always equals \(\mu_s N\).",
            r"always equals \(\mu_k N\).",
            "points in the direction of the would-be slip.",
        ],
        0,
        r"Below the maximum, static friction matches whatever force is trying to start the slip, and it points the other way. It equals \(\mu_s N\) only on the verge. Kinetic friction is the sliding case. The direction is against the would-be slip, not along it.",
        table_scene("a block that is not sliding", rough=True),
        "A block on a hatched horizontal surface. No friction value is written.",
    )
    ans = 0.35 * 6 * G
    b.num(
        1,
        r"A \(6\,\mathrm{kg}\) crate rests on a horizontal surface with \(\mu_s = 0.35\). No other vertical forces act. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the mass. Enter the maximum static friction.",
        ans,
        "N",
        f"The normal force equals the weight, \\(6\\cdot 9.80\\). The maximum is \\(0.35\\) times that weight, which equals \\({show(ans)}\\,\\mathrm{{N}}\\). A smaller push would produce a smaller friction force, not this maximum.",
        table_scene("a crate on a rough horizontal surface", rough=True, mass_label="6 kg"),
        "A 6 kilogram crate on a hatched surface. The maximum friction is not written.",
    )
    b.order(
        1,
        r"A horizontal push is applied to a crate at rest, and the question is whether the crate starts to slide. The figure shows the crate on a rough horizontal surface. Put the steps in order.",
        [
            "Set the normal force equal to the weight, when no other vertical forces act.",
            r"Multiply that normal force by \(\mu_s\). Call the product the maximum static friction.",
            "Compare the push with that maximum.",
            "If the push is smaller, keep the crate at rest and set the friction equal to the push, not to the maximum.",
        ],
        r"The maximum uses the normal force, so the normal force comes first. The comparison uses that maximum. The actual friction equals the push only after the comparison says the push is below the maximum.",
        table_scene("a crate at rest on a rough surface", rough=True, mass_label="crate"),
        "A crate on a hatched surface. No friction value is written.",
    )
    ans = 0.40 * 5 * G
    b.num(
        2,
        r"A \(5\,\mathrm{kg}\) box is at rest on a horizontal surface with \(\mu_s = 0.40\). A horizontal pull of \(12\,\mathrm{N}\) acts on it. No other vertical forces act. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure shows the box and the rough surface. Enter the maximum static friction, not the friction that is actually present.",
        ans,
        "N",
        f"The maximum is \\(\\mu_s mg = 0.40\\cdot 5\\cdot 9.80\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). The actual friction is the \\(12\\,\\mathrm{{N}}\\) pull, because \\(12\\) is below this maximum and the box stays at rest. Reporting 12 answers the actual force, not the maximum the question asks for.",
        table_scene("a box at rest with a pull below the maximum", rough=True, mass_label="5 kg"),
        "A 5 kilogram box on a hatched surface. The maximum friction is not written.",
    )
    b.sym(
        2,
        r"A block of mass \(m\) rests on a horizontal surface. The static coefficient is \(\mu_s\), and the gravitational acceleration has magnitude \(g\). No other vertical forces act. Enter the maximum static friction using the names mu_s, m, and g.",
        "mu_s*m*g",
        {"mu_s": (0.05, 0.9), "m": (0.4, 12.0), "g": (9.7, 9.9)},
        r"The normal force is \(mg\), and the maximum is \(\mu_s\) times that normal force. Leaving out \(\mu_s\) gives the weight. Leaving out \(m\) or \(g\) drops part of the normal force.",
        alternates=["m*g*mu_s", "mu_s*(m*g)"],
    )
    b.mc(
        2,
        r"On a horizontal surface, with no other vertical forces, the normal force magnitude is",
        [
            r"\(\mu_s\) times the weight.",
            "always larger than the weight.",
            "the weight.",
            "zero, because the body is at rest.",
        ],
        2,
        r"Vertical balance at rest sets the normal force equal to the weight. The coefficient \(\mu_s\) multiplies the normal force to make the friction maximum. It does not replace the normal force. Rest does not make the normal force zero.",
    )
    ans = math.tan(math.radians(25))
    b.num(
        3,
        r"A block is on the verge of sliding down an incline of \(25^\circ\). The figure marks the angle. Enter the minimum static coefficient that can hold the block.",
        ans,
        "(unitless)",
        f"On the verge, \\(mg\\sin 25^\\circ = \\mu_s mg\\cos 25^\\circ\\), so \\(\\mu_s = \\tan 25^\\circ\\), which equals \\({show(ans)}\\). The mass and \\(g\\) cancel. Using the sine alone leaves a number that is not the coefficient.",
        incline_fig(25, "an incline of 25 degrees on the verge of slipping", "block"),
        "A block on an incline marked 25 degrees. The coefficient is not written.",
    )
    b.find_error(
        3,
        r"A crate is at rest on a horizontal floor. A horizontal push is smaller than \(\mu_s N\). Exactly one step is false.",
        [
            "The crate is not sliding.",
            r"The maximum static friction is \(\mu_s N\).",
            r"The actual static friction equals \(\mu_s N\).",
            "The actual static friction equals the push and points against it.",
        ],
        2,
        r"Below the maximum, the friction adjusts to the push. It equals \(\mu_s N\) only on the verge. The crate is at rest, the maximum really is \(\mu_s N\), and the actual friction matches the push.",
        reasons=[
            r"Below the maximum, static friction equals the push, not \(\mu_s N\).",
            "The crate is already sliding.",
            r"The maximum is \(\mu_k N\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A block can stay at rest on an incline when",
        [
            r"\(\sin\theta\) is greater than \(\mu_s\).",
            r"\(\mu_s\) is zero.",
            r"\(\tan\theta\) is no larger than \(\mu_s\).",
            "the normal force is zero.",
        ],
        2,
        r"Balance along the incline gives \(mg\sin\theta = f_s \le \mu_s mg\cos\theta\), so \(\tan\theta \le \mu_s\). A larger sine than \(\mu_s\) is not the condition. A zero coefficient cannot hold a nonzero angle, and a zero normal force would mean no friction maximum either.",
    )
    ans = 16
    b.num(
        4,
        r"An \(8\,\mathrm{kg}\) crate is at rest on a horizontal surface with \(\mu_s = 0.25\). Two horizontal forces act: \(30\,\mathrm{N}\) east and \(14\,\mathrm{N}\) west. No other vertical forces act. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the two forces. Enter the magnitude of the static friction.",
        ans,
        "N",
        f"The net push is \\(30 - 14 = 16\\,\\mathrm{{N}}\\) east. The maximum is \\(0.25\\cdot 8\\cdot 9.80 = 19.6\\,\\mathrm{{N}}\\). Because \\(16 < 19.6\\), the crate stays at rest and the friction is \\({show(ans)}\\,\\mathrm{{N}}\\), not the maximum.",
        body_forces({"E": "30 N", "W": "14 N"}, "two horizontal forces on a crate at rest"),
        "A body with 30 newtons east and 14 newtons west. The friction force is not drawn.",
        preview=p,
    )
    b.multi(
        4,
        r"A \(10\,\mathrm{N}\) horizontal push acts on a crate at rest. The maximum static friction is \(16\,\mathrm{N}\). Select every true statement.",
        [
            r"The static friction is \(10\,\mathrm{N}\).",
            "The crate's acceleration is zero.",
            r"The static friction is \(16\,\mathrm{N}\).",
            "The crate is sliding.",
        ],
        [0, 1],
        r"The push is below the maximum, so the crate stays at rest, the acceleration is zero, and the friction matches the \(10\,\mathrm{N}\) push. The value \(16\,\mathrm{N}\) is the ceiling, not the force that is present.",
        preview=p,
    )
    b.mc(
        4,
        r"The would-be driving force stays below the old maximum, and \(\mu_s\) is then increased. The actual static friction",
        [
            r"increases with \(\mu_s\).",
            "drops to zero.",
            "starts the body sliding.",
            "stays equal to the driving force.",
        ],
        3,
        r"The actual friction was already equal to the driving force, and that force did not change. Raising the ceiling does not raise the friction that is needed for zero acceleration. The body remains at rest.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_kinetic(token):
    sid = "kinetic-friction"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Kinetic friction on a sliding body",
        [
            r"has magnitude \(\mu_k N\) and points opposite the velocity.",
            r"has magnitude \(\mu_s N\).",
            "points in the direction of the velocity.",
            "is zero whenever the body is moving.",
        ],
        0,
        r"Once the surfaces slide, the friction magnitude is \(\mu_k N\) and the direction is opposite the relative velocity. The static coefficient is the at-rest ceiling. Motion does not turn the friction off or reverse it into the direction of travel.",
        table_scene("a block sliding on a rough surface", rough=True),
        "A block on a hatched surface. No friction arrow is drawn.",
    )
    ans = 0.22 * G
    b.num(
        1,
        r"A block slides on a horizontal surface with \(\mu_k = 0.22\). Kinetic friction is the only horizontal force, and no other vertical forces act. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure shows the rough surface. Enter the magnitude of the acceleration.",
        ans,
        "m/s^2",
        f"The friction magnitude is \\(\\mu_k mg\\), so \\(a = \\mu_k g = 0.22\\cdot 9.80\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\), opposite the velocity. Multiplying by the mass again would leave a force.",
        table_scene("sliding with kinetic friction only", rough=True, mass_label="block"),
        "A block on a hatched horizontal surface. The acceleration is not written.",
    )
    b.order(
        1,
        r"A block is sliding on a horizontal surface and the stopping distance is wanted. Kinetic friction is the only horizontal force. The figure shows the block on a rough surface. Put the steps in order.",
        [
            r"Set the acceleration magnitude equal to \(\mu_k g\), opposite the velocity.",
            "Square the initial speed.",
            "Divide that square by twice the acceleration magnitude.",
            "Report that quotient as the distance traveled before the block stops.",
        ],
        r"The acceleration magnitude has to be known before the stopping formula can use it. The numerator is the square of the speed, and the distance is that square divided by \(2a\). Dividing by \(a\) only, without the 2, is a different relation.",
        table_scene("a sliding block on a rough surface", rough=True),
        "A block on a hatched surface. The stopping distance is not written.",
    )
    ans = (8 ** 2) / (2 * 0.25 * G)
    b.num(
        2,
        r"A block slides at \(8\,\mathrm{m/s}\) on a horizontal surface with \(\mu_k = 0.25\). Kinetic friction is the only horizontal force. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the initial speed. Enter the distance the block travels before it stops.",
        ans,
        "m",
        f"The acceleration magnitude is \\(\\mu_k g = 2.45\\,\\mathrm{{m/s^2}}\\). From \\(0 = v^2 - 2 a \\Delta x\\), the distance is \\(64/(2\\cdot 2.45)\\), which equals \\({show(ans)}\\,\\mathrm{{m}}\\). Dividing the speed by the acceleration gives a time, not this distance.",
        coord_line([(0, "8 m/s"), (1, "stop")], "sliding until a stop", "stage"),
        "A line marked with an initial speed of 8 meters per second and a stop. The distance is not written.",
    )
    b.sym(
        2,
        r"A block slides on a horizontal surface. The kinetic coefficient is \(\mu_k\), and the gravitational acceleration has magnitude \(g\). Kinetic friction is the only horizontal force. Enter the magnitude of the acceleration using the names mu_k and g.",
        "mu_k*g",
        {"mu_k": (0.05, 0.8), "g": (9.7, 9.9)},
        r"The friction magnitude is \(\mu_k mg\) and the mass cancels, leaving \(\mu_k g\). Including an extra factor of the mass would make a force. Using \(\mu_s\) would answer the static ceiling instead.",
        alternates=["g*mu_k"],
    )
    b.mc(
        2,
        r"On a horizontal surface, with kinetic friction as the only horizontal force, the acceleration magnitude is",
        [
            r"\(\mu_k m g\).",
            r"\(g / \mu_k\).",
            r"\(\mu_k g\).",
            "zero, because the normal force cancels the weight.",
        ],
        2,
        r"Dividing \(\mu_k mg\) by \(m\) leaves \(\mu_k g\). The product \(\mu_k mg\) is the friction force, not the acceleration. The normal force cancels the weight vertically, which does not cancel the horizontal friction.",
    )
    ans = G * (math.sin(math.radians(30)) - 0.15 * math.cos(math.radians(30)))
    b.num(
        3,
        r"A block slides down a \(30^\circ\) incline with \(\mu_k = 0.15\). Use \(g = 9.80\,\mathrm{m/s^2}\), and take the positive direction down the incline. The figure marks the angle. Enter the acceleration.",
        ans,
        "m/s^2",
        f"Down the incline, \\(a = g(\\sin 30^\\circ - \\mu_k\\cos 30^\\circ)\\). With \\(\\sin 30^\\circ = 0.5\\) and \\(\\cos 30^\\circ = \\sqrt{{3}}/2\\), this equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Dropping the friction term leaves \\(g/2\\), the frictionless value.",
        incline_fig(30, "a block sliding down a 30 degree incline", "block"),
        "A block on a 30 degree incline. The acceleration is not written.",
    )
    b.find_error(
        3,
        r"A block slides to the right on a rough horizontal surface. Exactly one step is false.",
        [
            r"The normal force has magnitude \(mg\) when no other vertical forces act.",
            r"The kinetic friction has magnitude \(\mu_k N\).",
            "The kinetic friction points to the right, along the velocity.",
            "The horizontal acceleration therefore points to the left.",
        ],
        2,
        r"Friction opposes the velocity, so a rightward slide gets a leftward friction force and a leftward acceleration. The magnitude formulas in the first two steps are right. Pointing the friction along the velocity is the false step.",
        reasons=[
            "Kinetic friction points opposite the velocity, not along it.",
            r"The magnitude is \(\mu_s N\) while the block slides.",
            r"The normal force is not \(mg\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A block is sliding down an incline. Kinetic friction on the block points",
        [
            "down the incline.",
            "perpendicular to the surface, away from it.",
            "vertically upward.",
            "up the incline.",
        ],
        3,
        r"The velocity is down the incline, so kinetic friction is up the incline. Down the incline would be along the velocity. Perpendicular to the surface is the normal force. Straight up is the opposite of the weight, not the friction direction.",
    )
    ans = (40 - 0.30 * 10 * G) / 10
    b.num(
        4,
        r"A \(10\,\mathrm{kg}\) box is sliding on a horizontal surface with \(\mu_k = 0.30\). A horizontal pull of \(40\,\mathrm{N}\) acts in the direction of the velocity. No other vertical forces act. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the pull. Enter the acceleration in the direction of the velocity.",
        ans,
        "m/s^2",
        f"The friction is \\(0.30\\cdot 10\\cdot 9.80 = 29.4\\,\\mathrm{{N}}\\) against the velocity. The net force in the direction of the velocity is \\(40 - 29.4 = 10.6\\,\\mathrm{{N}}\\), so \\(a = 10.6/10\\), which equals \\({show(ans)}\\,\\mathrm{{m/s^2}}\\). Ignoring friction would leave \\(4\\,\\mathrm{{m/s^2}}\\).",
        body_forces({"E": "40 N"}, "a pull on a sliding box"),
        "A body with a 40 newton arrow. The friction force is not drawn.",
        preview=p,
    )
    b.multi(
        4,
        r"A block is sliding to the right on a horizontal surface. Select every true statement.",
        [
            "Kinetic friction points to the left.",
            r"Its magnitude is \(\mu_k N\).",
            "It points to the right.",
            r"Its magnitude is defined to be \(\mu_s N\).",
        ],
        [0, 1],
        r"The velocity is to the right, so kinetic friction points left, with magnitude \(\mu_k N\). Pointing it to the right would be along the velocity. The static coefficient is not the sliding magnitude.",
        preview=p,
    )
    b.mc(
        4,
        r"The kinetic coefficient and the static coefficient on the same pair of surfaces",
        [
            "are required by the second law to be equal.",
            r"are required by the second law to satisfy \(\mu_k > \mu_s\).",
            "are a single coefficient with two names.",
            "are separate measured numbers, and the kinetic one is the one to use while sliding.",
        ],
        3,
        r"The second law does not fix the numerical relation between the two coefficients. Each is measured. While the surfaces slide, the force magnitude is \(\mu_k N\). The static coefficient is the ceiling before sliding starts.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_centrip_f(token):
    sid = "centripetal-force"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"In uniform circular motion, the centripetal force is",
        [
            "the name for the net force toward the center, not an extra force to add.",
            "an extra force drawn in addition to tension, weight, and the normal force.",
            "always a tension, whatever else is touching the body.",
            "zero, because the speed is constant.",
        ],
        0,
        r"The second law needs a net force \(mv^2/r\) toward the center. That net force is supplied by the real forces already on the diagram. Adding another arrow double-counts. Constant speed makes the tangential net force zero, not the radial one.",
        circle_fig("r", "v", "uniform circular motion"),
        "A circle with a tangent speed and an inward arrow. No force value is written.",
    )
    ans = 0.40 * (6 ** 2) / 1.2
    b.num(
        1,
        r"A \(0.40\,\mathrm{kg}\) mass moves in a horizontal circle of radius \(1.2\,\mathrm{m}\) at \(6\,\mathrm{m/s}\). A string supplies the only horizontal force. The figure marks the radius and the speed. Enter the tension.",
        ans,
        "N",
        f"The tension is the net horizontal force, \\(m v^2/r = 0.40\\cdot 36/1.2\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). Leaving off the square on the speed, or multiplying by the radius, answers a different expression.",
        circle_fig("r = 1.2 m", "v = 6 m/s", "a mass on a horizontal string"),
        "A circle of radius 1.2 meters with speed 6 meters per second. The tension is not written.",
    )
    b.order(
        1,
        r"A mass is at the bottom of a vertical circle on a string, and the tension is wanted. The figure marks the circle and a tangent velocity. Put the steps in order.",
        [
            "Take upward as positive, which is toward the center at the bottom.",
            "Write the net force upward as tension minus weight.",
            r"Set that net force equal to \(m v^2/r\).",
            r"Solve for the tension by adding the weight to \(m v^2/r\).",
        ],
        r"The positive direction is chosen before the net force is written. The second law uses that net force. The tension is isolated only after \(mv^2/r\) is on the right-hand side. Adding the weight before the equation exists has nothing to add it to.",
        circle_fig("r", "v", "the bottom of a vertical circle"),
        "A circle with a radius and a tangent velocity. The tension is not written.",
    )
    ans = 1.5 * (25 / 2) + 1.5 * G
    b.num(
        2,
        r"A \(1.5\,\mathrm{kg}\) mass is at the bottom of a vertical circle of radius \(2\,\mathrm{m}\), moving at \(5\,\mathrm{m/s}\). Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the radius and the speed. Enter the tension in the string.",
        ans,
        "N",
        f"Toward the center is upward, so \\(T - mg = mv^2/r\\). Here \\(mv^2/r = 1.5\\cdot 25/2 = 18.75\\,\\mathrm{{N}}\\) and \\(mg = 14.7\\,\\mathrm{{N}}\\). The tension is \\(18.75 + 14.7\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). Setting the tension equal to the weight leaves no net force toward the center.",
        circle_fig("r = 2 m", "v = 5 m/s", "the bottom of a vertical circle"),
        "A circle of radius 2 meters with speed 5 meters per second. The tension is not written.",
    )
    b.sym(
        2,
        r"A mass \(m\) moves at speed \(v\) on a circle of radius \(r\). Enter the magnitude of the net force toward the center using the names m, v, and r.",
        "m*v^2/r",
        {"m": (0.2, 8.0), "v": (0.5, 12.0), "r": (0.3, 6.0)},
        r"Newton's second law multiplies the centripetal acceleration \(v^2/r\) by the mass. The product \(m v r\) is not that force. Leaving out the mass leaves an acceleration.",
        alternates=["(m*v^2)/r", "m*v**2/r"],
    )
    b.mc(
        2,
        r"At the bottom of a vertical circle, the tension in the string is",
        [
            "equal to the weight.",
            "smaller than the weight.",
            "larger than the weight, because the net force is upward toward the center.",
            "horizontal.",
        ],
        2,
        r"The center is above the mass, so the net force is upward. Tension upward and weight downward can leave an upward net force only if the tension is larger. Equality would mean zero net force. At the bottom the string is vertical, not horizontal.",
    )
    ans = math.sqrt(15 * 0.8 / 0.5)
    b.num(
        3,
        r"A \(0.50\,\mathrm{kg}\) mass moves in a horizontal circle of radius \(0.80\,\mathrm{m}\). The string tension is \(15\,\mathrm{N}\), and it is the only horizontal force. The figure marks the radius and the tension. Enter the speed.",
        ans,
        "m/s",
        f"\\(T = mv^2/r\\), so \\(v = \\sqrt{{T r/m}} = \\sqrt{{15\\cdot 0.80/0.50}} = \\sqrt{{24}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Dividing the tension by the mass gives an acceleration, not the speed.",
        circle_fig("r = 0.80 m", None, "a string tension toward the center", inward_label="15 N"),
        "A circle of radius 0.80 meters with an inward arrow labeled 15 newtons. The speed is not written.",
    )
    b.find_error(
        3,
        r"A mass moves in a horizontal circle at constant speed on a string. Exactly one step is false.",
        [
            "The speed is constant, so the tangential net force is zero.",
            "The tension is the net horizontal force toward the center.",
            "An extra outward force must be added on the diagram.",
            r"The tension has magnitude \(mv^2/r\).",
        ],
        2,
        r"Constant speed removes the tangential net force. The tension already supplies \(mv^2/r\) toward the center. An extra outward force is not part of the ground-frame equation and would change the net force.",
        reasons=[
            "No extra outward force is drawn. The tension is already the net inward force.",
            "The tangential net force is not zero.",
            r"The tension has magnitude \(mv/r\).",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"In uniform circular motion the net tangential force is",
        [
            r"\(mv^2/r\).",
            "the weight.",
            "directed outward.",
            "zero, because the speed is constant.",
        ],
        3,
        r"A constant speed means the component of acceleration along the velocity is zero, so the tangential net force is zero. The value \(mv^2/r\) is the inward net force. The weight is vertical and is not, by itself, the tangential force.",
    )
    ans = 0.5 * (16 / 0.6 - G)
    b.num(
        4,
        r"A \(0.50\,\mathrm{kg}\) mass is at the top of a vertical circle of radius \(0.60\,\mathrm{m}\), moving at \(4\,\mathrm{m/s}\). Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the radius and the speed. Enter the tension in the string.",
        ans,
        "N",
        f"At the top, toward the center is downward, so \\(T + mg = mv^2/r\\). Here \\(mv^2/r = 0.50\\cdot 16/0.60\\) and \\(mg = 4.90\\,\\mathrm{{N}}\\). The tension is the difference, which equals \\({show(ans)}\\,\\mathrm{{N}}\\). Adding the weight instead of subtracting it is the bottom-of-the-circle equation.",
        circle_fig("r = 0.60 m", "v = 4 m/s", "the top of a vertical circle"),
        "A circle of radius 0.60 meters with speed 4 meters per second. The tension is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"A mass whirls on a string in a horizontal circle at constant speed. Select every true statement.",
        [
            "The tension is the net horizontal force toward the center.",
            r"The tension has magnitude \(mv^2/r\).",
            "The tension is zero because the speed is constant.",
            "An extra outward force must be added before using the second law.",
        ],
        [0, 1],
        r"The string is the only horizontal force, so it is the net inward force and its magnitude is \(mv^2/r\). Constant speed does not make that force zero. An extra outward arrow would double-count.",
        preview=p,
    )
    b.mc(
        4,
        r"The radius is fixed and the speed increases. The center-directed net force",
        [
            "stays the same.",
            "decreases.",
            "becomes tangent to the circle.",
            "increases with the square of the speed.",
        ],
        3,
        r"The required magnitude is \(mv^2/r\). At fixed mass and radius it grows with \(v^2\). It does not stay constant, decrease, or swing to the tangent. The tangent direction is where a force would change the speed.",
        preview=p,
    )
    finish_bank(b, sid, token)


def push_fig(force, angle_deg, dist, title):
    w, h = 360, 200
    y = 148
    body = b2b_arrow(36, y, 300, y)
    body += b2b_text(168, y + 22, dist, size=12)
    ang = math.radians(angle_deg)
    x0 = 72
    length = 78
    ax = x0 + length * math.cos(ang)
    ay = y - length * math.sin(ang)
    body += b2b_arrow(x0, y, ax, ay)
    body += b2b_text(ax, ay - 14, force, size=12)
    body += b2b_text(x0 + 36, y + 22, f"{angle_deg:g}\u00b0", size=12)
    return guard(b2b_svg(w, h, body, title))


def bank_const_work(token):
    sid = "constant-force-work"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The work done by a constant force is",
        [
            "the force magnitude times the displacement magnitude times the cosine of the angle between them.",
            "the force magnitude times the elapsed time.",
            "the force magnitude alone, with no displacement.",
            "always negative when the force is constant.",
        ],
        0,
        r"Work is the dot product of the force with the displacement. The cosine is 1 when they are parallel, 0 when they are perpendicular, and negative when the angle is obtuse. Time does not appear, a force with no displacement does no work, and the sign follows the angle rather than the fact that the force is constant.",
        body_forces({"E": "F"}, "a constant force and a displacement along the same line"),
        "A body with one horizontal force arrow. No work value is written.",
    )
    ans = 18 * 2.5
    b.num(
        1,
        r"A constant force of \(18\,\mathrm{N}\) points in the same direction as a \(2.5\,\mathrm{m}\) displacement. The figure marks both. Enter the work done by the force.",
        ans,
        "J",
        f"The angle between the force and the displacement is 0, so \\(\\cos 0 = 1\\). The work is \\(18\\cdot 2.5\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). Dividing the force by the displacement gives a spring constant, not work.",
        coord_line([(0, "0"), (2.5, "2.5 m, 18 N")], "displacement parallel to an 18 newton force", "x (m)"),
        "A line marked from 0 to a displacement of 2.5 meters with an 18 newton force. The work is not written.",
    )
    b.order(
        1,
        r"Several constant forces act during one displacement, and the net work is wanted. Put the steps in order.",
        [
            "For one force, multiply its magnitude by the displacement magnitude. Call the product the product of the sizes.",
            "Multiply that product by the cosine of the angle between that force and the displacement.",
            "Call the result the work of that one force.",
            "Add the works of the remaining forces, each computed the same way, to that result.",
        ],
        r"The cosine multiplies the product of the sizes, so that product has to exist first. The work of one force is that product after the cosine. The net work adds the other works to the one just obtained.",
    )
    ans = 25 * 4 * math.cos(math.radians(60))
    b.num(
        2,
        r"A constant \(25\,\mathrm{N}\) force acts at \(60^\circ\) to a \(4\,\mathrm{m}\) displacement. The figure marks the force, the angle, and the displacement. Enter the work done by the force.",
        ans,
        "J",
        f"\\(W = F d \\cos\\theta = 25\\cdot 4\\cdot \\cos 60^\\circ\\). The cosine of \\(60^\\circ\\) is \\(1/2\\), so the work is \\({show(ans)}\\,\\mathrm{{J}}\\). Using the sine would count the component perpendicular to the displacement, which does no work.",
        push_fig("25 N", 60, "4 m", "a 25 newton force at 60 degrees to a 4 meter displacement"),
        "A horizontal displacement labeled 4 meters and a 25 newton arrow at 60 degrees to it. The work is not written.",
    )
    b.sym(
        2,
        r"A constant force of magnitude \(F\) makes an angle \(\theta\) with a displacement of magnitude \(d\). The angle \(\theta\) is in radians. Enter the work using the names F, d, and theta.",
        "F*d*cos(theta)",
        {"F": (0.5, 30.0), "d": (0.2, 8.0), "theta": (0.1, 1.2)},
        r"The parallel component is \(F\cos\theta\), and work is that component times \(d\). The sine would keep the perpendicular component, which contributes nothing. The angle is the angle between the two vectors, in radians for this expression.",
        alternates=["(F*d)*cos(theta)", "d*F*cos(theta)"],
    )
    b.mc(
        2,
        r"A constant force perpendicular to the displacement does",
        [
            "positive work equal to the force times the displacement.",
            "negative work equal to the force times the displacement.",
            "no work.",
            "work equal to the force alone.",
        ],
        2,
        r"The cosine of a right angle is zero, so the dot product is zero. The force can still change the direction of the velocity, as a string does in uniform circular motion, without doing work. Positive or negative work would require a component along the displacement.",
    )
    ans = 5 * 3 + (-2) * 4
    b.num(
        3,
        r"A constant force has components \(F_x = 5\,\mathrm{N}\) and \(F_y = -2\,\mathrm{N}\). The displacement has components \(\Delta x = 3\,\mathrm{m}\) and \(\Delta y = 4\,\mathrm{m}\). The figure marks those four components. Enter the work.",
        ans,
        "J",
        f"Work is \\(F_x\\Delta x + F_y\\Delta y = 5\\cdot 3 + (-2)\\cdot 4 = 15 - 8\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). Adding the magnitudes of the two forces, or dropping the negative sign on \\(F_y\\), counts a different product.",
        force_disp_fig("force components and a separate displacement"),
        "Arrows labeled 5 newtons right, 2 newtons down, 3 meters right, and 4 meters up. The work is not written.",
    )
    b.find_error(
        3,
        r"A crate is lifted at constant velocity. Exactly one step is false.",
        [
            "The lifting force is upward and the displacement is upward.",
            "The angle between that force and the displacement is zero.",
            "The lifting force does positive work.",
            "The work done by the lifting force equals the net work.",
        ],
        3,
        r"The lifting force is parallel to the displacement, so its work is positive. At constant velocity the net force is zero, so the net work is zero. Gravity does negative work that cancels the lifting work. Equating the lifting work to the net work is the false step.",
        reasons=[
            "At constant velocity the net work is zero. Gravity cancels the positive work of the lift.",
            "The lifting force is perpendicular to the displacement.",
            "The lifting force does negative work.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Gravity does negative work on a body when",
        [
            "the body moves horizontally.",
            "the body moves downward.",
            "the body is at rest.",
            "the body moves upward.",
        ],
        3,
        r"With upward positive, the gravitational force is \(-mg\) and the work is \(-mg\) times the upward displacement. An upward displacement therefore makes the work negative. A downward displacement makes it positive. Horizontal motion and rest give zero gravitational work.",
        heights_fig("higher", "lower", "two heights on a vertical line"),
        "A vertical axis with a higher mark and a lower mark. No work is written.",
    )
    ans = 4 * G * 1.5
    b.num(
        4,
        r"A \(4\,\mathrm{kg}\) package is lifted \(1.5\,\mathrm{m}\) upward at constant velocity. Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the upward displacement. Enter the work done by the lifting force.",
        ans,
        "J",
        f"Constant velocity means the lifting force equals the weight, \\(4\\cdot 9.80\\,\\mathrm{{N}}\\). That force is parallel to the upward displacement, so the work is \\(4\\cdot 9.80\\cdot 1.5\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). The net work is zero, because gravity does the opposite amount.",
        heights_fig("1.5 m up", "start", "an upward lift of 1.5 meters"),
        "A vertical axis with a start and a mark 1.5 meters higher. The work is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"A block slides on a horizontal surface. Select every force that does no work.",
        [
            "The vertical normal force.",
            "The vertical weight.",
            "A horizontal kinetic friction force.",
            "A horizontal pull in the direction of the displacement.",
        ],
        [0, 1],
        r"The normal force and the weight are perpendicular to a horizontal displacement, so each has cosine zero. Kinetic friction is opposite the displacement and does negative work. A pull along the displacement does positive work.",
        preview=p,
    )
    b.mc(
        4,
        r"The sign of the work done by a single constant force is the sign of",
        [
            "the mass.",
            "the cosine of the angle between the force and the displacement.",
            "the elapsed time.",
            "the normal force, always.",
        ],
        1,
        r"The magnitudes \(F\) and \(d\) are positive, so the sign of \(Fd\cos\theta\) is the sign of the cosine. An acute angle gives positive work, a right angle gives zero, and an obtuse angle gives negative work. Mass, time, and the normal force do not set that sign.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_var_work(token):
    sid = "variable-force-work"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The work done by a force that varies along a straight line is",
        [
            "the integral of the parallel component over the displacement.",
            "the force at the midpoint times the elapsed time.",
            "always equal to the force at the starting point.",
            "the product of the two endpoint forces, with no displacement.",
        ],
        0,
        r"On a line, work is \(\int F_x\,dx\) between the endpoints. A varying force cannot be replaced by the starting value, and the endpoint forces alone do not include the interval. Time is not the variable of the integral.",
        coord_line([(0, "start"), (1, "end")], "an interval for a varying force", "x (m)"),
        "A line with a start and an end. No work is written.",
    )
    ans = 0.5 * 5 * 9
    b.num(
        1,
        r"The force along a line is \(F_x = 5x\), with \(F_x\) in newtons and \(x\) in meters. The figure marks the interval from \(x = 0\) to \(x = 3\,\mathrm{m}\). Enter the work done by this force over that interval.",
        ans,
        "J",
        f"An antiderivative of \\(5x\\) is \\(\\frac12\\cdot 5\\, x^2 = 2.5 x^2\\). From 0 to 3 that difference is \\(2.5\\cdot 9\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). Multiplying the force at the endpoint by the whole length treats a growing force as constant.",
        coord_line([(0, "x = 0"), (3, "x = 3 m")], "interval from 0 to 3 meters", "x (m)"),
        "A line marked at 0 and at 3 meters. The work is not written.",
    )
    b.order(
        1,
        r"A force \(F_x\) is given as a function of position, and its work from \(x_i\) to \(x_f\) is wanted. Put the steps in order.",
        [
            r"Find an antiderivative of \(F_x\). Call it \(G(x)\).",
            "Evaluate that antiderivative at the final position.",
            "Subtract the value of the same antiderivative at the initial position.",
            r"Call that difference the work from \(x_i\) to \(x_f\).",
        ],
        r"The antiderivative has to exist before either endpoint can be substituted. The final value is formed first, and the initial value is subtracted from it. The work is that difference, not the antiderivative itself.",
    )
    ans = (12 * 2 - 2 * 4) - 0
    b.num(
        2,
        r"The force along a line is \(F_x = 12 - 4x\), with \(F_x\) in newtons and \(x\) in meters. The figure marks the interval from \(x = 0\) to \(x = 2\,\mathrm{m}\). Enter the work done by this force.",
        ans,
        "J",
        f"An antiderivative is \\(12x - 2x^2\\). At \\(x = 2\\) it equals \\(24 - 8 = 16\\), and at \\(x = 0\\) it equals 0. The work is \\({show(ans)}\\,\\mathrm{{J}}\\). Using only the force at one endpoint misses the change along the interval.",
        coord_line([(0, "x = 0"), (2, "x = 2 m")], "interval from 0 to 2 meters", "x (m)"),
        "A line marked at 0 and at 2 meters. The work is not written.",
    )
    b.sym(
        2,
        r"The force along a line is \(F_x = cx\), with \(c\) a constant. The motion runs from \(x = 0\) to \(x = L\), and \(L\) is positive. Enter the work using the names c and L.",
        "c*L^2/2",
        {"c": (0.2, 8.0), "L": (0.3, 4.0)},
        r"The integral of \(cx\) from 0 to \(L\) is \(c L^2/2\). The factor \(1/2\) is the integral of \(x\). Using \(cL\) would treat the force as constant at its final value.",
        alternates=["(c*L^2)/2", "0.5*c*L**2"],
    )
    b.mc(
        2,
        r"The force exerted by an ideal spring, with \(x\) measured from the unstretched position, is",
        [
            r"\(F_x = -kx\).",
            r"\(F_x = kx\), pointing in the same direction as the displacement from the unstretched position.",
            r"\(F_x = -mg\), whatever the stretch.",
            "zero at every stretch.",
        ],
        0,
        r"The spring pulls or pushes back toward the unstretched position, so the force component is \(-kx\). A positive \(kx\) would point the same way as the stretch and would increase the stretch. The weight is a different force, and the spring force is zero only at \(x = 0\).",
        spring_fig("x", "a spring measured from the unstretched position"),
        "A spring, a mass, and a mark at the unstretched position. No work is written.",
    )
    ans = 0.5 * 150 * (0.01 - 0.09)
    b.num(
        3,
        r"A spring has constant \(k = 150\,\mathrm{N/m}\). It is stretched from \(0.10\,\mathrm{m}\) to \(0.30\,\mathrm{m}\), both measured from the unstretched position. The figure shows the spring. Enter the work done by the spring.",
        ans,
        "J",
        f"The spring force is \\(-kx\\). Its work from \\(x_i\\) to \\(x_f\\) is \\(\\frac12 k(x_i^2 - x_f^2) = \\frac12(150)(0.01 - 0.09)\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). The work is negative because the spring pulls back while the end moves farther out. The change in \\(\\frac12 kx^2\\) has the opposite sign.",
        spring_fig("0.10 to 0.30 m", "a spring stretched farther from the unstretched position"),
        "A spring with the stretch interval 0.10 meters to 0.30 meters labeled. The work is not written.",
    )
    b.find_error(
        3,
        r"A spring is stretched farther from its unstretched position. Exactly one step is false.",
        [
            "The spring force points back toward the unstretched position.",
            "The displacement of the end is away from the unstretched position.",
            "The work done by the spring is negative.",
            r"The work done by the spring equals \(+\frac12 k x^2\) at the final stretch.",
        ],
        3,
        r"The spring opposes the outward displacement, so its work is negative and equal to \(\frac12 k(x_i^2 - x_f^2)\). The stored \(\frac12 kx^2\) increases, which is the opposite of the work done by the spring. Reporting the stored energy as the work of the spring is the false step.",
        reasons=[
            r"The work done by the spring is the negative of the increase in \(\frac12 kx^2\).",
            "The spring force points in the direction of the stretch.",
            "The work done by the spring is positive while the spring is stretched farther.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"While a spring is stretched farther from its unstretched position, the work done by the spring is",
        [
            "positive.",
            "zero, because the force is not constant.",
            "equal to the weight of the mass.",
            "negative.",
        ],
        3,
        r"The spring force points inward while the end moves outward, so the parallel component and the displacement have opposite signs. A varying force still does work, given by the integral. The weight is a different force.",
    )
    ans = 27 - 1
    b.num(
        4,
        r"The force along a line is \(F_x = 3x^2\), with \(F_x\) in newtons and \(x\) in meters. The figure marks the interval from \(x = 1\,\mathrm{m}\) to \(x = 3\,\mathrm{m}\). Enter the work done by this force.",
        ans,
        "J",
        f"An antiderivative of \\(3x^2\\) is \\(x^3\\). The difference from 1 to 3 is \\(27 - 1\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). Evaluating the force at the midpoint and multiplying by 2 meters is a rectangle approximation, not this integral.",
        coord_line([(1, "x = 1 m"), (3, "x = 3 m")], "interval from 1 meter to 3 meters", "x (m)"),
        "A line marked at 1 meter and at 3 meters. The work is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about work along a line.",
        [
            r"The work of \(F_x\) is the integral of \(F_x\) with respect to \(x\).",
            r"A spring's force \(F_x = -kx\) does negative work while \(x\) moves away from zero.",
            r"The work equals the force at the starting point, for every \(F_x\).",
            "The integral can be replaced by the product of the two endpoint forces.",
        ],
        [0, 1],
        r"Work along a line is \(\int F_x\,dx\). For \(F_x = -kx\), an outward displacement makes the integrand negative. The starting force is enough only when \(F_x\) is constant. The product of the endpoint forces is not the integral.",
        preview=p,
    )
    b.mc(
        4,
        r"The integral of \(F_x\) from \(x_i\) to \(x_f\) equals",
        [
            r"the value of \(F_x\) at \(x_f\).",
            "the elapsed time.",
            r"an antiderivative evaluated at \(x_f\), minus the same antiderivative at \(x_i\).",
            r"\(F_x(x_f)\) times \(F_x(x_i)\).",
        ],
        2,
        r"The fundamental theorem says the definite integral is the difference of an antiderivative at the two endpoints. The force at one endpoint, the elapsed time, and the product of the endpoint forces are different quantities.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_wet(token):
    sid = "work-energy-theorem"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"The work-energy theorem says that",
        [
            "the net work equals the change in kinetic energy.",
            "the net work equals the change in potential energy.",
            "kinetic energy is always constant.",
            "the net force equals the mass times the velocity.",
        ],
        0,
        r"Net work is the work of every force, and it equals \(K_f - K_i\). Potential energy is a later bookkeeping of the work of conservative forces. Kinetic energy changes whenever the net work is not zero. The second law uses acceleration, not velocity.",
        body_forces({"E": "Fnet"}, "a net force that changes the kinetic energy"),
        "A body with one arrow marked as the net force. No kinetic energy is written.",
    )
    ans = 0.5 * 3 * (36 - 4)
    b.num(
        1,
        r"A \(3\,\mathrm{kg}\) body speeds up from \(2\,\mathrm{m/s}\) to \(6\,\mathrm{m/s}\). The figure marks the two speeds. Enter the net work done on the body.",
        ans,
        "J",
        f"The change in kinetic energy is \\(\\frac12 m(v_f^2 - v_i^2) = \\frac12(3)(36 - 4)\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). The net work equals that change. Using the speeds without squaring, or forgetting the one-half, answers a different quantity.",
        coord_line([(2, "2 m/s"), (6, "6 m/s")], "initial and final speeds", "speed"),
        "A line marked 2 meters per second and 6 meters per second. The net work is not written.",
    )
    b.order(
        1,
        r"The net work and the initial speed are known, and the final speed is wanted. The figure marks an initial speed and a later instant. Put the steps in order.",
        [
            "Compute the initial kinetic energy from the mass and the initial speed.",
            "Add the net work to that kinetic energy. Call the sum the final kinetic energy.",
            "Multiply that final kinetic energy by 2 and divide by the mass.",
            "Take the positive square root of that quotient. The result is the final speed.",
        ],
        r"The final kinetic energy is the initial kinetic energy plus the net work, so the initial kinetic energy has to be formed first. The square of the speed is \(2K/m\), and the speed is the square root of that quotient.",
        coord_line([(0, "vi"), (1, "later")], "an initial speed and a later instant", "stage"),
        "A line marked with an initial speed and a later instant. The final speed is not written.",
    )
    ans = math.sqrt(9 + 2 * 50 / 4)
    b.num(
        2,
        r"The net work on a \(4\,\mathrm{kg}\) body is \(50\,\mathrm{J}\). The initial speed is \(3\,\mathrm{m/s}\). The figure marks the mass. Enter the final speed.",
        ans,
        "m/s",
        f"\\(K_i = \\frac12(4)(9) = 18\\,\\mathrm{{J}}\\). Then \\(K_f = 18 + 50 = 68\\,\\mathrm{{J}}\\), and \\(v_f = \\sqrt{{2K_f/m}} = \\sqrt{{34}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Adding the work to the speed, instead of to the kinetic energy, mixes a joule with a meter per second.",
        table_scene("a 4 kilogram body", mass_label="4 kg"),
        "A body labeled 4 kilograms. The final speed is not written.",
    )
    b.sym(
        2,
        r"The net work is \(W\), the mass is \(m\), and the initial speed is \(v_i\). The net work is positive. Enter the final speed using the names vi, W, and m.",
        "sqrt(vi^2+2*W/m)",
        {"vi": (0.2, 6.0), "W": (0.5, 40.0), "m": (0.3, 8.0)},
        r"Adding \(W\) to \(\frac12 m v_i^2\) and solving for the speed gives \(\sqrt{v_i^2 + 2W/m}\). The factor 2 comes from clearing the one-half. Dividing \(W\) by \(m\) without the 2 leaves an expression that is not a squared speed.",
        alternates=["sqrt(vi**2+2*W*m^(-1))", "sqrt(vi**2+2*W/m)"],
    )
    b.mc(
        2,
        r"If the net work on a body is negative, then",
        [
            "the kinetic energy increases.",
            "the kinetic energy decreases.",
            "the mass decreases.",
            "the displacement is zero.",
        ],
        1,
        r"Net work equals the change in kinetic energy, so a negative net work means the final kinetic energy is smaller. The mass does not change. A zero displacement would make the work of every force zero, which is not a negative net work.",
    )
    ans = math.sqrt(19)
    b.num(
        3,
        r"A \(2\,\mathrm{kg}\) block slides with initial speed \(7\,\mathrm{m/s}\). The only work done on it is \(-30\,\mathrm{J}\) of kinetic friction. The figure marks the initial speed. Enter the final speed.",
        ans,
        "m/s",
        f"The initial kinetic energy is \\(\\frac12(2)(49) = 49\\,\\mathrm{{J}}\\). After \\(-30\\,\\mathrm{{J}}\\) the kinetic energy is \\(19\\,\\mathrm{{J}}\\), so the speed is \\(\\sqrt{{19}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Subtracting 30 from the speed treats joules as meters per second.",
        coord_line([(0, "7 m/s"), (1, "later")], "a slide that starts at 7 meters per second", "stage"),
        "A line marked with an initial speed of 7 meters per second. The final speed is not written.",
    )
    b.find_error(
        3,
        r"A body speeds up. Exactly one step is false.",
        [
            "The final kinetic energy is larger than the initial kinetic energy.",
            "The net work is positive.",
            r"The net work equals \(K_f - K_i\).",
            "The net work equals the final kinetic energy, even when the body was already moving.",
        ],
        3,
        r"A speed increase means \(K_f > K_i\), so the net work is the positive difference. That difference equals the final kinetic energy only when the initial kinetic energy is zero. Dropping a nonzero initial kinetic energy is the false step.",
        reasons=[
            r"The net work is \(K_f - K_i\), so a nonzero initial kinetic energy must be subtracted.",
            "A speed increase means the net work is negative.",
            "The final kinetic energy is smaller.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Kinetic energy \(\frac12 mv^2\) depends on",
        [
            "the direction of the velocity.",
            "the square of the speed, so reversing direction does not change it.",
            "the elapsed time, even when the speed stays the same.",
            "the height, even when the speed stays the same.",
        ],
        1,
        r"The square of the velocity removes the sign, so kinetic energy depends on the speed. Height belongs to gravitational potential energy. Time does not appear in \(\frac12 mv^2\).",
    )
    ans = math.sqrt(2 * 84 / 5)
    b.num(
        4,
        r"A \(5\,\mathrm{kg}\) crate starts from rest. A \(40\,\mathrm{N}\) pull and a \(12\,\mathrm{N}\) kinetic friction force act along the same line for a \(3\,\mathrm{m}\) displacement. The pull is in the direction of the displacement and the friction is opposite it. The figure marks the two forces. Enter the final speed.",
        ans,
        "m/s",
        f"The net work is \\((40 - 12)\\cdot 3 = 84\\,\\mathrm{{J}}\\). From rest, \\(\\frac12 m v^2 = 84\\), so \\(v = \\sqrt{{168/5}} = \\sqrt{{33.6}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Using only the pull forgets the negative work of friction.",
        body_forces({"E": "40 N", "W": "12 N"}, "a pull and kinetic friction over one displacement"),
        "A body with 40 newtons one way and 12 newtons the other way. The final speed is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement about the work-energy theorem.",
        [
            r"The net work equals \(K_f - K_i\).",
            "Zero net work means the kinetic energy does not change.",
            "The theorem uses only the work of gravity.",
            "A negative net work increases the kinetic energy.",
        ],
        [0, 1],
        r"Every force's work is included, and the sum equals the change in kinetic energy. Zero net work leaves \(K\) unchanged. Gravity is only one possible contributor. A negative net work decreases \(K\).",
        preview=p,
    )
    b.mc(
        4,
        r"A body starts from rest. After a net work \(W\), its kinetic energy is",
        [
            "zero, because it started from rest.",
            r"\(W\), when \(W\) is the net work.",
            r"\(W\) divided by the mass, with no factor of 2.",
            "the weight of the body.",
        ],
        1,
        r"From rest, \(K_i = 0\), so \(K_f = W\). The speed is then \(\sqrt{2W/m}\), which is not the kinetic energy. The weight is a force, not the kinetic energy, and a nonzero net work does not leave the kinetic energy at zero.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_pe(token):
    sid = "potential-energy"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"A force is conservative when",
        [
            "its work between two points depends only on those points, not on the path.",
            "it is always a friction force.",
            "its work is zero on every path.",
            "it cannot be written as the slope of a potential energy.",
        ],
        0,
        r"Path independence is the definition used here. The work then equals the drop in a potential energy, \(W = -\Delta U\). Kinetic friction depends on the path length. A force whose work is zero on every path is the special case of a constant potential. The force of a potential energy is the negative slope, \(F_x = -dU/dx\).",
        heights_fig("y", "y = 0", "a height measured upward from a chosen zero"),
        "A vertical axis with a height and a zero. No potential energy is written.",
    )
    ans = 2.5 * G * 3.2
    b.num(
        1,
        r"Take \(U = 0\) at \(y = 0\), with \(y\) upward, and use \(g = 9.80\,\mathrm{m/s^2}\). A \(2.5\,\mathrm{kg}\) object is at \(y = 3.2\,\mathrm{m}\). The figure marks that height. Enter the gravitational potential energy.",
        ans,
        "J",
        f"\\(U = mgy = 2.5\\cdot 9.80\\cdot 3.2\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). The mass times \\(g\\) is the weight, not the potential energy, until it is multiplied by the height.",
        heights_fig("y = 3.2 m", "y = 0", "a height of 3.2 meters"),
        "A vertical axis with a mark at 3.2 meters and a zero. The potential energy is not written.",
    )
    b.order(
        1,
        r"The gravitational potential energy changes between two heights, with \(y\) upward and the same zero at both. The figure marks a lower height and an upper height. Put the steps in order.",
        [
            "Subtract the lower height from the upper height. Call the difference the height change.",
            r"Multiply that height change by \(g\).",
            "Multiply that product by the mass.",
            "Call the result the increase in gravitational potential energy from the lower height to the upper height.",
        ],
        r"The height change is the input to the factor \(g\), and the mass multiplies the product just obtained. The increase in \(U\) is that final product. Swapping an adjacent pair uses a quantity that has not been formed yet.",
        heights_fig("upper", "lower", "two heights for a change in potential energy"),
        "A vertical axis with an upper mark and a lower mark. No energy is written.",
    )
    ans = 0.5 * 120 * (0.25 ** 2)
    b.num(
        2,
        r"A spring has constant \(k = 120\,\mathrm{N/m}\), and \(x\) is measured from the unstretched position. The stretch is \(0.25\,\mathrm{m}\). The figure marks the stretch. Enter the spring potential energy.",
        ans,
        "J",
        f"\\(U = \\frac12 kx^2 = \\frac12(120)(0.25)^2 = 60\\cdot 0.0625\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). Using \\(kx\\) gives the force magnitude, not the stored energy. The one-half is part of the antiderivative of \\(kx\\).",
        spring_fig("0.25 m", "a spring stretched 0.25 meters"),
        "A spring with a stretch labeled 0.25 meters. The stored energy is not written.",
    )
    b.sym(
        2,
        r"The gravitational potential energy is \(mgy\), with \(y\) upward and \(U = 0\) at \(y = 0\). The gravitational acceleration has magnitude \(g\). Enter that potential energy using the names m, g, and y.",
        "m*g*y",
        {"m": (0.2, 8.0), "g": (9.7, 9.9), "y": (0.2, 6.0)},
        r"Near Earth, with this choice of zero and with \(y\) upward, the potential energy is the weight times the height. Leaving out the height leaves the weight. Leaving out \(g\) leaves a mass times a length.",
        alternates=["m*(g*y)", "y*m*g"],
    )
    b.mc(
        2,
        r"The component of a conservative force is related to its potential energy by",
        [
            r"\(F_x = dU/dx\).",
            r"\(F_x = U\).",
            r"\(F_x = -dU/dx\).",
            r"\(F_x = -U\), with no derivative.",
        ],
        2,
        r"The work of the force is \(-\Delta U\), so the force is the negative slope of \(U\). A positive slope would point the force toward higher potential energy. \(U\) itself is an energy, not a force.",
    )
    ans = -10 * 0.6 + 2
    b.num(
        3,
        r"The potential energy along a line is \(U = 5x^2 - 2x\), with \(U\) in joules and \(x\) in meters. The figure marks \(x = 0.6\,\mathrm{m}\). Enter the force component \(F_x = -dU/dx\) at that position.",
        ans,
        "N",
        f"The derivative is \\(dU/dx = 10x - 2\\), so \\(F_x = -10x + 2\\). At \\(x = 0.6\\) this is \\(-6 + 2\\), which equals \\({show(ans)}\\,\\mathrm{{N}}\\). Reporting \\(U\\) itself, or the derivative without the minus sign, answers a different quantity.",
        coord_line([(0, "x = 0"), (0.6, "x = 0.6 m")], "the position where the force is requested", "x (m)"),
        "A line marked at 0 and at 0.6 meters. The force is not written.",
    )
    b.find_error(
        3,
        r"A book is raised to a higher shelf. Exactly one step is false.",
        [
            "The height increases.",
            r"The gravitational potential energy increases when \(y\) is upward.",
            "The work done by gravity is negative.",
            r"The work done by gravity equals \(+\Delta U\).",
        ],
        3,
        r"Raising this book increases \(U = mgy\). Gravity points down, so its work is negative and equal to \(-\Delta U\). Saying the work equals \(+\Delta U\) flips that sign.",
        reasons=[
            r"The work done by gravity is \(-\Delta U\), not \(+\Delta U\).",
            "The potential energy decreases when this book is raised.",
            "The work done by gravity is positive on the way up.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"Spring potential energy \(\frac12 kx^2\) is",
        [
            "negative whenever the spring is stretched.",
            "measured from the unstretched position, and it is the same for a stretch and for an equal compression.",
            r"equal to \(kx\).",
            r"zero at every value of \(x\).",
        ],
        1,
        r"The square makes \(+x\) and \(-x\) store the same energy, and the zero is the unstretched position. The product \(kx\) is a force magnitude. The energy is zero only at \(x = 0\), and a stretch makes it positive.",
    )
    ans = 0.8 * G * 2.5
    b.num(
        4,
        r"A \(0.8\,\mathrm{kg}\) object moves from \(y = 0\) to \(y = 2.5\,\mathrm{m}\), with \(y\) upward and \(U = 0\) at \(y = 0\). Use \(g = 9.80\,\mathrm{m/s^2}\). The figure marks the two heights. Enter the change in gravitational potential energy.",
        ans,
        "J",
        f"\\(\\Delta U = mg\\Delta y = 0.8\\cdot 9.80\\cdot 2.5\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). The work done by gravity on the way up is the negative of this change. The weight alone is not the change in potential energy.",
        heights_fig("y = 2.5 m", "y = 0", "a rise of 2.5 meters"),
        "A vertical axis with marks at 2.5 meters and at zero. The change in potential energy is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every true statement.",
        [
            r"Near Earth, \(U = mgy\) when \(y\) is upward and the zero is at \(y = 0\).",
            r"For a spring, \(U = \frac12 kx^2\) when \(x\) is measured from the unstretched position.",
            "Kinetic friction has a potential energy of the same kind.",
            r"\(F_x = -dU/dx\) points toward increasing \(U\).",
        ],
        [0, 1],
        r"Uniform gravity and the ideal spring are conservative, with those potential energies. Kinetic friction depends on the path, so it is not given a potential energy. The minus sign in \(F_x = -dU/dx\) points the force toward decreasing \(U\).",
        preview=p,
    )
    b.mc(
        4,
        r"Moving the zero of gravitational potential energy",
        [
            r"changes the force, because the force is \(U\) itself.",
            r"changes differences in \(U\) between two heights.",
            r"adds the same constant to \(U\) at every height, so differences in \(U\) stay the same.",
            r"makes \(g\) depend on the zero.",
        ],
        2,
        r"A new zero adds a constant. The derivative, and every difference between two heights, is unchanged. The force is the negative slope, not the value of \(U\), and \(g\) is not reset by the choice of zero.",
        preview=p,
    )
    finish_bank(b, sid, token)


def bank_me(token):
    sid = "mechanical-energy"
    b = Bank(sid)
    p = PREV[sid]
    b.mc(
        1,
        r"Mechanical energy \(K + U\) stays constant when",
        [
            "every force that does work is conservative, or does no work.",
            "kinetic friction does work.",
            "the kinetic energy is required to stay constant by itself.",
            "the potential energy is required to stay constant by itself.",
        ],
        0,
        r"The work of a conservative force is \(-\Delta U\), so it moves energy between \(K\) and \(U\) without changing the sum. A normal force perpendicular to the velocity does no work and does not change the sum either. Kinetic friction does negative work that leaves the mechanical energy. Neither \(K\) nor \(U\) has to stay constant on its own.",
        heights_fig("start", "later", "two positions of one motion"),
        "A vertical axis with a start and a later height. No speeds are written.",
    )
    ans = 12 + 28 - 9
    b.num(
        1,
        r"A body has kinetic energy \(12\,\mathrm{J}\) and potential energy \(28\,\mathrm{J}\). Later, only conservative forces have done work, and the potential energy is \(9\,\mathrm{J}\). The figure marks the two potential energies. Enter the later kinetic energy.",
        ans,
        "J",
        f"The total is \\(12 + 28 = 40\\,\\mathrm{{J}}\\). It is unchanged, so the later kinetic energy is \\(40 - 9\\), which equals \\({show(ans)}\\,\\mathrm{{J}}\\). Reporting the drop in potential energy forgets the kinetic energy the body already had.",
        heights_fig("U = 28 J", "U = 9 J", "two potential energies"),
        "A vertical axis labeled with potential energies 28 joules and 9 joules. The later kinetic energy is not written.",
    )
    b.order(
        1,
        r"A body is moving, only conservative forces do work, and the final speed is wanted. The figure marks an initial height and a later height. Put the steps in order.",
        [
            "Add the initial kinetic energy to the initial potential energy. Call the sum the total mechanical energy.",
            "Subtract the final potential energy from that total.",
            "Multiply the difference by 2 and divide by the mass.",
            "Take the positive square root of that quotient. The result is the final speed.",
        ],
        r"The total is fixed by the initial energies. The final kinetic energy is that total minus the final potential energy. The squared speed is \(2K/m\), and the speed is its square root.",
        heights_fig("initial", "later", "two heights of one motion"),
        "A vertical axis with an initial height and a later height. No speed is written.",
    )
    ans = math.sqrt(2 * 3.6 / 0.45)
    b.num(
        2,
        r"A \(0.45\,\mathrm{kg}\) block is released from rest against a spring of constant \(180\,\mathrm{N/m}\) that is compressed \(0.20\,\mathrm{m}\). The surface is frictionless, and the spring's other end is fixed. The figure marks the compression. Enter the speed of the block as it passes the unstretched position.",
        ans,
        "m/s",
        f"The spring energy is \\(\\frac12(180)(0.20)^2 = 3.6\\,\\mathrm{{J}}\\), and the kinetic energy there is 0. At the unstretched position the spring energy is 0, so \\(\\frac12(0.45)v^2 = 3.6\\). Then \\(v = \\sqrt{{16}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Using \\(kx\\) as an energy skips the one-half and the extra factor of the compression.",
        spring_fig("0.20 m", "a spring compressed 0.20 meters"),
        "A spring with a compression labeled 0.20 meters. The speed is not written.",
    )
    b.sym(
        2,
        r"A body is released from rest at height \(h\) above the chosen zero. Only gravity does work, \(y\) is upward, and the gravitational acceleration has magnitude \(g\). Enter the speed at the zero using the names g and h.",
        "sqrt(2*g*h)",
        {"g": (9.7, 9.9), "h": (0.2, 8.0)},
        r"The lost potential energy \(mgh\) becomes kinetic energy \(\frac12 mv^2\). The mass cancels and \(v = \sqrt{2gh}\). Leaving out the square root leaves an energy per unit mass, not a speed.",
        alternates=["sqrt(2*h*g)"],
    )
    b.mc(
        2,
        r"A block slides down a fixed frictionless track. The normal force from the track",
        [
            "removes mechanical energy, because it is large.",
            "does no work, because it is perpendicular to the velocity.",
            "does positive work equal to the weight times the height.",
            "is a kinetic friction force.",
        ],
        1,
        r"On a fixed track the normal force is perpendicular to the instantaneous displacement, so its work is zero and \(K+U\) is conserved. The size of the normal force does not matter when the cosine is zero. It is not friction, and it is not the source of the work \(mgh\).",
    )
    ans = math.sqrt(2 * G * 2.4)
    b.num(
        3,
        r"A stone is released from rest at a height of \(2.4\,\mathrm{m}\). Only gravity does work. Use \(g = 9.80\,\mathrm{m/s^2}\), with \(y\) upward and \(U = 0\) at the bottom. The figure marks the height. Enter the speed at the bottom.",
        ans,
        "m/s",
        f"\\(mgh = \\frac12 mv^2\\), so \\(v = \\sqrt{{2gh}} = \\sqrt{{2\\cdot 9.80\\cdot 2.4}}\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). The mass cancels. The product \\(gh\\) is not the speed.",
        heights_fig("2.4 m", "y = 0", "a release from 2.4 meters"),
        "A vertical axis with a release height of 2.4 meters and a zero. The speed is not written.",
    )
    b.find_error(
        3,
        r"A crate slides down a rough incline. Exactly one step is false.",
        [
            "Kinetic friction does negative work.",
            "The mechanical energy decreases.",
            "The lost mechanical energy equals the absolute value of the friction work.",
            "The speed at the bottom is the same as it would be on a frictionless incline of the same height.",
        ],
        3,
        r"Friction removes mechanical energy, so the crate arrives slower than it would on a frictionless incline of the same height. The first three steps match that accounting. The last step would be true only if friction did no work.",
        reasons=[
            "Friction removes mechanical energy, so the speed is lower than the frictionless result.",
            "Kinetic friction does positive work on the way down.",
            "Mechanical energy stays constant on a rough incline.",
        ],
        correct_reason=0,
    )
    b.mc(
        3,
        r"A pendulum bob swings on a string of fixed length. At the bottom, compared with a higher point on the same swing,",
        [
            "the kinetic energy is smaller.",
            "the potential energy is larger.",
            "the total mechanical energy is larger, because the bob is moving.",
            r"the kinetic energy is larger, and the total \(K+U\) is the same if the string and gravity are the only forces doing work.",
        ],
        3,
        r"The bottom is the low point of \(U\), so \(K\) is larger there. The tension is perpendicular to the velocity and does no work, and gravity is conservative, so the sum \(K+U\) is the same at both points. Motion does not add a third store of energy on top of \(K\).",
    )
    ans = math.sqrt(2 * (0.5 * 0.6 * 9 + 0.6 * G * 1.8 - 0.6 * G * 0.5) / 0.6)
    b.num(
        4,
        r"A \(0.60\,\mathrm{kg}\) bead slides on a frictionless wire. It passes \(y = 1.8\,\mathrm{m}\) at \(3\,\mathrm{m/s}\), with \(y\) upward. Only gravity and the normal force from the wire act, and the normal force does no work. Use \(g = 9.80\,\mathrm{m/s^2}\) and \(U = 0\) at \(y = 0\). The figure marks the two heights. Enter the speed at \(y = 0.50\,\mathrm{m}\).",
        ans,
        "m/s",
        f"The initial mechanical energy is \\(\\frac12(0.60)(9) + (0.60)(9.80)(1.8)\\). At \\(y = 0.50\\,\\mathrm{{m}}\\) the potential energy is \\((0.60)(9.80)(0.50)\\). The difference is the kinetic energy, and the speed is its square root after multiplying by \\(2/m\\), which equals \\({show(ans)}\\,\\mathrm{{m/s}}\\). Dropping the initial kinetic energy uses only the height change.",
        heights_fig("y = 1.8 m", "y = 0.50 m", "two heights on a frictionless wire"),
        "A vertical axis with marks at 1.8 meters and at 0.50 meters. The later speed is not written.",
        preview=p,
    )
    b.multi(
        4,
        r"Select every situation in which \(K+U\) is conserved.",
        [
            "A block slides down a fixed frictionless track.",
            "A pendulum swings on a string, with no air resistance.",
            "A crate slides down a rough incline.",
            "A spring launches a block across a rough patch.",
        ],
        [0, 1],
        r"On the frictionless track the normal force does no work and gravity is conservative. On the pendulum the tension does no work and gravity is conservative. Kinetic friction on the incline and on the rough patch removes mechanical energy.",
        preview=p,
    )
    b.mc(
        4,
        r"A body is released from rest and only gravity does work. The speed after a drop \(h\) is",
        [
            r"\(gh\).",
            r"\(\sqrt{gh}\).",
            r"\(2gh\).",
            r"\(\sqrt{2gh}\).",
        ],
        3,
        r"The lost potential energy \(mgh\) equals \(\frac12 mv^2\). Canceling \(m\) and solving gives \(\sqrt{2gh}\). The product \(gh\) has the units of a squared speed. Leaving out the 2, or the square root, does not solve \(\frac12 v^2 = gh\).",
        preview=p,
    )
    finish_bank(b, sid, token)


def main():
    tok = worked_tokens()
    sections = explainers(tok)
    builders = [
        ("one-dimensional-motion", bank_line),
        ("constant-acceleration", bank_const),
        ("planar-components", bank_planar),
        ("projectile-motion", bank_projectile),
        ("centripetal-acceleration", bank_centrip_a),
        ("free-body-diagram", bank_fbd),
        ("newton-first-law", bank_n1),
        ("newton-second-law", bank_n2),
        ("newton-third-law", bank_n3),
        ("static-friction", bank_static),
        ("kinetic-friction", bank_kinetic),
        ("centripetal-force", bank_centrip_f),
        ("constant-force-work", bank_const_work),
        ("variable-force-work", bank_var_work),
        ("work-energy-theorem", bank_wet),
        ("potential-energy", bank_pe),
        ("mechanical-energy", bank_me),
    ]
    for sid, _fn in builders:
        secs = sections[sid]
        n = words(secs)
        if not 250 <= n <= 500:
            raise SystemExit(f"{sid} words {n}")
        if secs[2]["heading"] != "Worked example":
            raise SystemExit(f"{sid} worked heading")
        if tok[sid] not in secs[2]["body_md"]:
            raise SystemExit(f"{sid} token missing from worked example")
        save_skill(sid, secs)
        print(f"explainer {sid} {n}")
    for sid, fn in builders:
        figs = fn(tok[sid])
        print(f"bank {sid} figures {figs}")
    publish_graph()
    print("published", len(builders), "skills")


if __name__ == "__main__":
    main()
