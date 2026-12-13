#!/usr/bin/env python3
# Content agents: read docs/validator-cheatsheet.md. Do not read this file to learn the rules.
# When a rule in this file changes, update that cheat sheet in the same change.
"""Shared question-bank validator for every skill bank in Elytraflight's Skill Tree (merged from validate_bank.py,
batch2a_validate.py and batch2b_validate.py). Checks schema, ids, round structure, MC option positions,
round-4 preview targets (DAG descendants + LEAF_PREVIEW_ALLOWED from batch2a and batch2b), letter references,
LaTeX math delimiters (\\( \\) / \\[ \\] balanced, no '$'), and figure SVG safety (well-formed, viewBox,
no script/foreignObject/image/use/a/style, no on* handlers, no href/URLs).
Figures whose circles, line endpoints, text anchors, or paths fall outside the viewBox are warnings.
Usage: python3 validate_bank.py [bank_dir] [skills.json];  VALIDATE_SKILLS="a,b" limits the set (default ALL).
Exit code 0 = all good."""
import json, os, re, sys, math
from expr import FUNCS, ExprError, free_names, parse as parse_expr

_d = os.path.dirname(os.path.abspath(__file__))
HERE = _d if os.path.isdir(os.path.join(_d, "bank")) else os.path.dirname(_d)   # works from gen/ or the repo root
BANK = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "bank")
SKILLS = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "skills.json")

BATCH = None   # default: every bank/*.json (all 55 skills)
# Optional: VALIDATE_SKILLS="a,b,c" checks those skills; VALIDATE_SKILLS=ALL checks every bank/*.json present.
_vs = os.environ.get("VALIDATE_SKILLS", "ALL").strip() or "ALL"
if _vs == "ALL":
    BATCH = sorted(f[:-5] for f in os.listdir(BANK) if f.endswith(".json"))
elif _vs:
    BATCH = [x.strip() for x in _vs.split(",") if x.strip()]

# Skills with NO dependents in the draft DAG: round-4 previews may point to these
# conceptually-later skills instead (they are not DAG descendants; flagged in the report).
LEAF_PREVIEW_ALLOWED = {
    'step-resp': {'octc', 'cs-cap-load', 'slew', 'stability'},
    'freq-char': {'noise-dist', 'opamp-fr', 'fb-errors', 'freq-basics', 'lti-mech'},
    # Laplace is no longer on the path into the first-order core. Its round 4
    # still names the skills that use transforms, as conceptual follow-ons.
    'laplace': {'first-order-sys', 'second-order-sys', 'pid'},
    'rlc':       {'amp-compensation', 'freq-basics', 'opamp-fr'},
    'ac-power':  {'slew', 'datasheet', 'cs-intro'},
    'mos-cv':    {'mos-caps', 'nmos-regions', 'triode', 'mosfet-struct'},
    'mos-fields': {'nmos-regions', 'square-law', 'mos-caps', 'body-effect', 'triode'},
}
# batch2b leaf/conceptual follow-ons (skills with no DAG dependents, or whose natural follow-on is not a DAG descendant)
# batch v2 (66 remaining EE 105 skills): leaf skills and conceptual follow-ons
LEAF_PREVIEW_ALLOWED.update({
    'ic-fab':     {'mosfet-struct'},
    'sheet-res':  {'mos-caps', 'triode', 'square-law'},
    'solar-cell': {'led', 'diode-ss'},
    'led':        {'diode-ss', 'mos-caps'},
})
LEAF_PREVIEW_ALLOWED.update({
    'bias-coupling': {'freq-basics', 'diff-intro', 'cs-cascade'},
    'bias-current': {'datasheet', 'noise-dist'},
    'datasheet':    {'cmrr', 'ft', 'diff-intro'},
    'stability':    {'miller', 'cs-cap-load', 'ft', 'cmrr'},
    'fb-errors':    {'degeneration', 'cd', 'cs-analysis'},
    'fb-impedance': {'cd', 'degeneration', 'cs-analysis', 'two-port'},
    'inverting':    {'miller', 'cs-analysis', 'degeneration', 'cs-brute'},
    'diode-ss':     {'bjt-ss', 'ss-model', 'mos-caps', 'ft', 'bjt-action'},
})

LEAF_PREVIEW_ALLOWED.update({   # batches 4-9 (post-merge): leaf skills -> conceptual follow-ons
    'pmos':        {'high-load', 'cs-analysis', 'mirror-load', 'cascode-bias'},
    'bjt-ss':      {'cs-analysis', 'ft', 'cd', 'diff-intro'},
    'ft':          {'miller', 'cs-cascade-freq', 'cd-freq', 'octc'},
    'ref-gen':     {'cascode-bias', 'big-circuit', 'offset'},
    'amp-choice':  {'cascode-amp', 'big-circuit', 'cs-cascade'},
    'high-load':   {'cascode-src', 'mirror-load', 'cascode-amp'},
    'cascode-src': {'cascode-amp', 'cascode-bias'},
    'diff-dc':     {'half-circuit', 'cmrr', 'mirror-load'},
    'cg-freq':     {'cascode-amp', 'octc'},
    'mirror-load': {'offset', 'opamp-models', 'gbw'},
    'cd-freq':     {'big-circuit', 'octc'},
    'cs-cascade-freq': {'gbw', 'amp-compensation', 'opamp-fr'},
    'octc':        {'opamp-fr', 'amp-compensation', 'cascode-amp'},
    'cs-cap-load': {'amp-compensation', 'opamp-fr', 'gbw'},
    'cascode-bias': {'opamp-models', 'big-circuit'},
    'big-circuit': {'opamp-models', 'mirror-load', 'noise-dist'},
})

errors, warns = [], []
# v3 application leaves
LEAF_PREVIEW_ALLOWED.update({"lti-circuits": ["cs-cap-load", "octc", "slew"], "freq-resp-circuits": ["noise-dist", "opamp-fr", "two-port"], "bode-circuits": ["freq-basics", "gbw", "rlc"], "fb-amp": ["fb-amp-errors", "fb-impedance", "gbw", "inverting"], "fb-amp-errors": ["cd", "cs-analysis", "degeneration", "opamp-fr"], "amp-compensation": ["cs-cap-load", "miller", "opamp-fr"], "lti-mech": ["cruise-control", "sys-id"], "loop-margin-design": ["loop-shaping", "robust-stability", "time-delay"]})
LEAF_PREVIEW_ALLOWED.update({
    # model-method has no dependents. Round 4 names the later modeling skills.
    "model-method": ["linearization", "sys-id", "equilibria"],
})
LEAF_PREVIEW_ALLOWED.update({
    # ME132 B3 skills: leaf skills with conceptual follow-ons
    "app-examples": ["realization", "discrete-time", "linearization"],
    "cruise-control": ["pid-tuning", "feedforward", "gain-scheduling"],
})
LEAF_PREVIEW_ALLOWED.update({
    # ME132 B5 leaves: no dependents in the graph.
    "gen-gain-phase": ["robust-stability", "lyapunov", "adaptive"],
    "pid-impl": ["time-delay", "integral-action", "mpc"],
    "pid-tuning": ["loop-shaping", "gain-scheduling", "robust-perf"],
    "windup": ["integral-action", "mpc", "pid-impl"],
})
LEAF_PREVIEW_ALLOWED.update({
    # ME132 B4 skills: leaf skills with conceptual follow-ons
    "discrete-time": ["freq-resp-lti", "time-delay", "pid-impl"],
    "eig-modes": ["realization", "lin-algebra-review", "observability"],
    "limit-cycles": ["lyapunov", "gen-gain-phase", "adaptive"],
})
LEAF_PREVIEW_ALLOWED.update({
    # Cauchy-Schwarz has no dependents. Round 4 names later uses of the inequality.
    "cauchy-schwarz-inequality": ["induced-matrix-norms", "open-closed-sets", "convergence-rates"],
    # Frobenius and Schatten norms have no dependents. Round 4 names later uses.
    "frobenius-schatten-norms": ["induced-matrix-norms", "linear-least-squares"],
})
LEAF_PREVIEW_ALLOWED.update({
    # ME132 B6 leaves: no dependents in the graph.
    "lyapunov": ["lqr", "fb-linearization", "adaptive"],
    "root-locus": ["loop-shaping", "fund-limits", "robust-stability"],
    "time-delay": ["fund-limits", "loop-shaping", "robust-stability"],
})
LEAF_PREVIEW_ALLOWED.update({
    # Differentiability has no dependents. Round 4 names later uses of the linear approximation.
    "differentiability-multivariable": [
        "taylor-approximation-multivariable",
        "first-order-optimality",
        "convexity-first-order",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # ME132 B7 leaves: no dependents in the graph.
    "adaptive": ["gain-scheduling", "robust-perf", "mpc"],
    "fund-limits": ["robust-perf", "robust-stability", "time-delay"],
    "robust-perf": ["loop-shaping", "fund-limits", "adaptive"],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB4 leaves: no dependents in the graph.
    "convexity-second-order": ["second-order-optimality", "quadratic-function-minimization", "convex-optimality-global"],
    "hessian-vector-products-ad": ["newton-method-optimization", "conjugate-gradient-method", "second-order-optimality"],
    "backprop-neural-network": ["nonlinear-least-squares", "descent-directions", "incremental-gradient-methods"],
})
LEAF_PREVIEW_ALLOWED.update({
    # ME132 B8 leaves: no dependents in the graph.
    "fb-linearization": ["gain-scheduling", "mpc", "lyapunov"],
    "gain-scheduling": ["adaptive", "mpc", "robust-perf"],
    "gen-controller": ["integral-action", "lqr", "mpc"],
    "integral-action": ["gen-controller", "lqr", "mpc"],
    "lqr": ["mpc", "integral-action", "kalman"],
    "mpc": ["lqr", "robust-perf", "adaptive"],
    "kalman-optimal-observer": ["gen-controller", "lqr", "mpc"],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB5 leaf: classifying stationary points has no dependents.
    "stationary-point-classification": [
        "newton-method-optimization",
        "lagrange-multiplier-equality",
        "descent-directions",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB6 leaves: no dependents in the graph.
    "lp-graphical-solution": [
        "polyhedra-extreme-points",
        "basic-feasible-solutions",
        "simplex-method-iteration",
    ],
    "simplex-phase-one": [
        "lp-duality-kkt",
        "affine-scaling-method",
        "primal-dual-interior-point",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB7 leaves: no dependents in the graph.
    "circle-fitting-least-squares": [
        "gauss-newton-method",
        "levenberg-marquardt",
    ],
    "svm-quadratic-program": [
        "kkt-conditions",
        "lagrange-multiplier-equality",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB8 leaf: zig-zag has no dependents. Round 4 names the rate and conjugacy that follow it.
    "gradient-zigzag": [
        "condition-number-gradient-rate",
        "q-conjugate-directions",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB9 leaves: nothing in the graph lists these as prerequisites.
    "levenberg-marquardt": [
        "newton-globalization",
    ],
    "extended-kalman-filter": [
        "newton-root-finding",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB10 leaves: nothing in the graph lists these as prerequisites.
    "newton-local-quadratic-convergence": [
        "conjugate-gradient-method",
        "heavy-ball-method",
        "nesterov-accelerated-gradient",
    ],
    "newton-globalization": [
        "scaled-gradient-projection",
        "primal-dual-interior-point",
    ],
    "bfgs-update": [
        "conjugate-gradient-method",
        "scaled-gradient-projection",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB11 leaves: nothing in the graph lists these as prerequisites.
    "conjugate-gradient-method": [
        "heavy-ball-method",
        "nesterov-accelerated-gradient",
    ],
    "nesterov-accelerated-gradient": [
        "gradient-projection-method",
        "frank-wolfe-conditional-gradient",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # NB12 leaves: nothing in the graph lists these as prerequisites.
    # Primal-dual sits beside Frank-Wolfe in the same chapter, without an edge.
    # Power iteration on A^T A is the same normalization, applied to a top singular vector.
    "primal-dual-interior-point": [
        "frank-wolfe-conditional-gradient",
    ],
    "power-method-eigenvector": [
        "singular-value-decomposition",
    ],
    # The quadratic reading of least squares has no dependents. Round 4 names
    # the later fits that start from the same normal equations.
    "least-squares-quadratic": [
        "nonlinear-least-squares",
        "kalman-recursive-least-squares",
        "circle-fitting-least-squares",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # Optional NLO introduction leaves: nothing in the graph lists these as prerequisites.
    # Previews name later skills that specialize the same idea, without an edge.
    "calculus-of-variations": [
        "lqr",
        "mpc",
    ],
    "largest-inscribed-ellipsoid": [
        "primal-dual-interior-point",
    ],
    "trajectory-optimization": [
        "mpc",
        "lqr",
    ],
})
LEAF_PREVIEW_ALLOWED.update({
    # EB1 leaves: nothing in the graph lists these as prerequisites.
    # Thin QR backsolves a least-squares problem. The four subspaces are the
    # geometry of that same fit. A large least-squares condition number is why
    # a squared penalty is added. Principal-components regression drops whole
    # directions; the lasso is the later penalty that can zero coefficients
    # without discarding a principal direction first.
    "qr-factorization": ["linear-least-squares"],
    "fundamental-subspaces": ["linear-least-squares"],
    "least-squares-perturbation": ["ridge-regression"],
    "principal-components-regression": ["lasso-regression"],
})
LEAF_PREVIEW_ALLOWED.update({
    # EB2 leaves: nothing in the graph lists these as prerequisites.
    # A rewritten convex problem is often recognized as a quadratic program.
    # Rates of gradient methods use the strong-convexity modulus. A cyclic
    # pass over blocks is the neighbor of a random gradient draw. A conjugate
    # is how a dual value is computed once the gap is zero. An absolute prior
    # is the later penalty after the Gaussian prior.
    "convex-reparameterization": ["quadratic-program"],
    "strong-convexity": ["gradient-method-convergence"],
    "stochastic-gradient-descent": ["incremental-gradient-methods"],
    "convex-conjugate": ["strong-duality"],
    "maximum-a-posteriori-estimation": ["lasso-regression"],
})
LEAF_PREVIEW_ALLOWED.update({
    # EB3 leaves: nothing in the graph lists these as prerequisites.
    # An inscribed ellipsoid keeps a positive definite shape; it is not a
    # general spectrahedron. A primal-dual method tracks a cone certificate
    # while a gap is driven down. An exact coordinate step on a separable
    # absolute penalty is the soft-threshold map, and that map is the
    # certificate the coordinate pass enforces.
    "semidefinite-program": ["largest-inscribed-ellipsoid"],
    "conic-duality": ["primal-dual-interior-point"],
    "lasso-stationarity": ["coordinate-descent"],
    "coordinate-descent": ["lasso-stationarity"],
})
LEAF_PREVIEW_ALLOWED.update({
    # CS 189 batch 2 leaves: nothing in the graph lists these as prerequisites.
    # A smaller neighbor count is the flexibility the squared-error split measures.
    # Reconstruction is what a later regression in those coordinates, and a
    # low-rank truncation, both use. A mixture is the parametric density that
    # follows a bump average. Logistic regression is the next likelihood model
    # after the mixture alternation. A squared penalty is the later control on
    # the variance term.
    "k-nearest-neighbors": ["bias-variance-tradeoff"],
    "pca-reconstruction": [
        "principal-components-regression",
        "low-rank-approximation",
    ],
    "kernel-density-estimate": ["gaussian-mixture-model"],
    "expectation-maximization": ["logistic-regression"],
    "bias-variance-tradeoff": ["ridge-regression", "weight-decay"],
})
LEAF_PREVIEW_ALLOWED.update({
    # CS 189 batch 3 leaves: nothing in the graph lists these as prerequisites.
    # After the zero-score hyperplane is known, the next calculation is the
    # gradient of the logistic loss. That full gradient is what a later
    # stochastic step estimates with one training row.
    "logistic-decision-boundary": ["logistic-regression-gradient"],
    "logistic-regression-gradient": ["stochastic-gradient-descent"],
})
LEAF_PREVIEW_ALLOWED.update({
    # validation-split has no dependents. Round 4 names the later uses of a
    # held-out choice: a neighbor count, a squared-error decomposition after
    # the predictor is chosen, and a penalty weight.
    "validation-split": ["k-nearest-neighbors", "bias-variance-tradeoff", "ridge-regression"],
})
LEAF_PREVIEW_ALLOWED.update({
    # CS 189 feedforward batch leaves: nothing in the graph lists these as
    # prerequisites. A class loss is the same negative log probability a later
    # next-token model uses, and training it needs one layer's weight gradient.
    # That gradient is what a stochastic step estimates and what a quadratic
    # penalty modifies. Initial weight variance is separate from the minibatch
    # rescaling that follows it. Dropout is the later training-time mask.
    "output-layer-and-loss": ["next-token-prediction", "layer-gradient"],
    "layer-gradient": ["stochastic-gradient-descent", "weight-decay"],
    "weight-initialization": ["batch-normalization"],
    "batch-normalization": ["dropout"],
})
LEAF_PREVIEW_ALLOWED.update({
    # CS 189 batch cs189-b4s leaves: nothing in the graph lists these as
    # prerequisites. Weight decay is the other training penalty after the
    # dropout mask. A convolutional filter is a later weight array that same
    # penalty can hit. Attention is the later sequence map after a pooling
    # window. Position is the order signal the heads do not create. A
    # next-token loss is the later training objective on a positioned sequence.
    "dropout": ["weight-decay"],
    "weight-decay": ["convolutional-layer"],
    "pooling-layer": ["scaled-dot-product-attention"],
    "multi-head-attention": ["positional-encoding"],
    "positional-encoding": ["next-token-prediction"],
})
LEAF_PREVIEW_ALLOWED.update({
    # CS 189 tokens and decisions leaves: nothing in the graph lists these
    # as prerequisites. Post-training's second objective is the reward a
    # policy gradient ascends, including a group-relative weight. Several
    # agents acting for one person hand that person's return to the same
    # gradient. The centered group weight is what a later loop can use after
    # the policy has been updated.
    "pretraining-and-post-training": [
        "reinforce-policy-gradient",
        "group-relative-policy",
    ],
    "delegated-multi-agent": ["reinforce-policy-gradient"],
    "group-relative-policy": ["tool-using-agent"],
})
LEAF_PREVIEW_ALLOWED.update({
    # CS 189 generation leaves: nothing in the graph lists these as
    # prerequisites. Several tempered draws are prediction-time compute. A
    # tool loop is one way to spend that budget, and the noising process is
    # the next construction after the loop. A denoised sample is unlabeled,
    # which is what a pretext consumes. A contrastive encoder is a pretraining
    # stage that a second, labeled objective can follow.
    "temperature-sampling": ["test-time-compute"],
    "test-time-compute": ["tool-using-agent"],
    "tool-using-agent": ["diffusion-forward-process"],
    "diffusion-reverse-step": ["self-supervised-pretext"],
    "contrastive-loss": ["pretraining-and-post-training"],
})
LEAF_PREVIEW_ALLOWED.update({
    # Physics 7A batch 1 leaves: nothing in the graph lists these as prerequisites.
    # Speed after a height change is the energy question a projectile sets up.
    # Kinetic friction does non-conservative work, so the energy change is next.
    "projectile-motion": ["mechanical-energy"],
    "kinetic-friction": ["work-energy-theorem"],
})
LEAF_PREVIEW_ALLOWED.update({
    # Physics 7A batch 2 leaves: nothing in the graph lists these as prerequisites.
    # An elastic collision is read from the center-of-mass velocity, which the
    # collision does not change. Tangential speed is what the inertia sum squares.
    # The center-of-mass motion is the translation once rotation is separated off.
    # A shifted inertia is the I in the rotational second law.
    "elastic-collisions": ["center-of-mass-motion"],
    "center-of-mass-motion": ["rotational-kinematics"],
    "tangential-velocity": ["moment-of-inertia"],
    "parallel-axis-theorem": ["rotational-second-law"],
})
LEAF_PREVIEW_ALLOWED.update({
    # Physics 7A batch 3 leaves: nothing in the graph lists these as prerequisites.
    # A later static balance is the other place a zero-torque condition is used.
    # Steady pipe flow is the next fluid law after a floating body.
    # Bernoulli closes the fluids; the oscillator is the next motion.
    # A pendulum trades the same kinetic and potential energy.
    # A traveling wave is what carries a pendulum's timing down a medium.
    # A sound wave is the next wave that can match a string's frequencies.
    # A moving source is the next change in the sound an intensity describes.
    "angular-momentum-conservation": ["static-equilibrium"],
    "buoyant-force": ["volume-flow-rate"],
    "bernoulli-principle": ["simple-harmonic-motion"],
    "oscillator-energy": ["simple-pendulum"],
    "simple-pendulum": ["traveling-waves"],
    "string-harmonics": ["sound-waves"],
    "sound-intensity": ["doppler-effect"],
})
LEAF_PREVIEW_ALLOWED.update({
    # start-here is a stored leaf. Round 4 names skills a learner can open next.
    "start-here": ["lti-def", "function-families", "set-membership"],
})
LEAF_PREVIEW_ALLOWED = {k: set(v) for k, v in LEAF_PREVIEW_ALLOWED.items()}
def err(sid, msg): errors.append(f"[{sid}] {msg}")
def warn(sid, msg): warns.append(f"[{sid}] {msg}")

try:
    sk = json.load(open(SKILLS))
except Exception as e:
    print("cannot read skills json:", e); sys.exit(2)
skills = {s['id']: s for s in sk['skills']}

# descendants (skills that have X as a direct or indirect prerequisite)
children = {i: set() for i in skills}
for s in skills.values():
    for p in s['prereqs']:
        children[p].add(s['id'])
def descendants(x):
    out, stack = set(), [x]
    while stack:
        for c in children[stack.pop()]:
            if c not in out:
                out.add(c); stack.append(c)
    return out

ids_seen = set()
n_q = n_mc = n_num = n_sym = n_order = n_errq = n_multi = 0
pos_counts = [0]*4
LATEX = re.compile(r"\$")   # '$' math delimiters are not allowed; use \( ... \) and \[ ... \]
def check_delims(qid, field, v):
    # math delimiters must be balanced, non-nested, in order
    toks = re.findall(r"\\\(|\\\)|\\\[|\\\]", v)
    state = None
    for t in toks:
        if t in ("\\(", "\\["):
            if state is not None: err(qid, f"nested/unclosed math delimiter in {field}"); return
            state = t
        else:
            if (state, t) not in (("\\(", "\\)"), ("\\[", "\\]")): err(qid, f"unbalanced math delimiter in {field}"); return
            state = None
    if state is not None: err(qid, f"unclosed math delimiter in {field}")
import xml.etree.ElementTree as ET
from figure_bounds import geometry_message

def check_figure(qid, q):
    fg = q.get("figure"); alt = q.get("figure_alt")
    if fg is None:
        if alt is not None: err(qid, "figure_alt without figure")
        return
    if not (isinstance(fg, str) and fg.lstrip().startswith("<svg")): err(qid, "figure must be an SVG string starting with <svg"); return
    if not (isinstance(alt, str) and alt.strip()): warn(qid, "figure without figure_alt")
    if len(fg) > 60000: err(qid, "figure too large")
    try: root = ET.fromstring(fg)
    except Exception as e: err(qid, f"figure is not well-formed XML: {e}"); return
    if not root.tag.endswith("svg"): err(qid, "figure root is not <svg>"); return
    if "viewBox" not in root.attrib: err(qid, "figure <svg> needs a viewBox")
    else:
        msg = geometry_message(root)
        if msg: warn(qid, msg)
    for el in root.iter():
        tag = el.tag.split("}")[-1].lower()
        if tag in ("script", "foreignobject", "image", "iframe", "object", "embed", "use", "a", "style"): err(qid, f"figure contains forbidden <{tag}>")
        for k, v in el.attrib.items():
            kl = k.split("}")[-1].lower()
            if kl.startswith("on"): err(qid, f"figure has event-handler attribute {k}")
            if kl == "href": err(qid, "figure has href")
            if re.search(r"(https?:|//|javascript:|data:|url\()", str(v), re.I): err(qid, f"figure attribute {k} references external/URL content")
LETTER_REF = re.compile(r"\b(option|choice|answer)\s+\(?[A-D]\)?\b|\(\s*[A-D]\s*\)\s*(is|are)|\bchoice\s+[A-D]\b", re.I)
NAME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]*$")
COMMON_FIELDS = {"id", "round", "type", "prompt", "explanation", "figure", "figure_alt", "preview", "version"}
TYPE_FIELDS = {
    "mc": {"options", "correct_index"},
    "numeric": {"answer", "unit", "tolerance"},
    "symbolic": {"answer", "variables", "tolerance", "alternates"},
    "order": {"steps"},
    "error": {"steps", "flaw_index", "reasons", "correct_reason"},
    "multi": {"options", "correct_indices"},
}

def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)

def check_text(qid, field, text):
    if not isinstance(text, str) or not text.strip():
        err(qid, f"empty {field}")
        return False
    if LATEX.search(text):
        err(qid, f"'$' math delimiter in {field}")
    check_delims(qid, field, text)
    return True

def check_string_list(qid, field, values, lo, hi, distinct=True):
    if not (isinstance(values, list) and lo <= len(values) <= hi and all(isinstance(x, str) and x.strip() for x in values)):
        err(qid, f"{field} needs {lo} to {hi} non-empty strings")
        return False
    for i, text in enumerate(values):
        check_text(qid, f"{field}[{i}]", text)
    if distinct and len(set(x.strip() for x in values)) != len(values):
        err(qid, f"{field} entries are not distinct")
    return True

def check_symbolic(qid, q):
    answer = q.get("answer")
    if not (isinstance(answer, str) and answer.strip()):
        err(qid, "symbolic needs a text answer")
        answer = ""
    elif "\\" in answer or "$" in answer:
        err(qid, "symbolic answer must be a plain expression, not TeX")
    specs = q.get("variables")
    names = []
    if not isinstance(specs, list) or not specs:
        err(qid, "symbolic needs a non-empty variables list")
    else:
        for i, spec in enumerate(specs):
            if not isinstance(spec, dict):
                err(qid, f"variables[{i}] must be an object")
                continue
            name = spec.get("name")
            if not (isinstance(name, str) and NAME_RE.fullmatch(name)):
                err(qid, f"variables[{i}] has a bad name")
                continue
            if name in FUNCS:
                err(qid, f"variable {name} is a function name")
            if name in ("e", "E"):
                err(qid, f"variable {name} is reserved for the constant e and for scientific notation")
            if name in names:
                err(qid, f"duplicate variable {name}")
            names.append(name)
            lo, hi = spec.get("min"), spec.get("max")
            if not (isinstance(lo, (int, float)) and isinstance(hi, (int, float)) and not isinstance(lo, bool) and not isinstance(hi, bool) and math.isfinite(lo) and math.isfinite(hi) and lo < hi):
                err(qid, f"variable {name} needs min < max")
    tol = q.get("tolerance")
    if not (isinstance(tol, (int, float)) and not isinstance(tol, bool) and 0 < tol <= 0.25):
        err(qid, f"bad tolerance {tol}")
    alts = q.get("alternates", [])
    if alts is None:
        alts = []
    if not isinstance(alts, list) or not all(isinstance(x, str) and x.strip() for x in alts):
        err(qid, "alternates must be a list of non-empty strings")
        alts = []
    seen = set()
    if isinstance(answer, str):
        seen.add(re.sub(r"\s+", "", answer))
    for alt in alts:
        if "\\" in alt or "$" in alt:
            err(qid, "alternate must be a plain expression, not TeX")
        key = re.sub(r"\s+", "", alt)
        if key in seen:
            err(qid, "alternate repeats the key or another alternate")
        seen.add(key)
    if names and isinstance(answer, str) and answer.strip() and "\\" not in answer and "$" not in answer:
        try:
            ast = parse_expr(answer, names)
        except ExprError as exc:
            err(qid, f"symbolic answer did not parse: {exc}")
        else:
            missing = [name for name in names if name not in free_names(ast)]
            if missing:
                err(qid, "symbolic answer does not use " + ", ".join(missing))
        for alt in alts:
            if "\\" in alt or "$" in alt:
                continue
            try:
                parse_expr(alt, names)
            except ExprError as exc:
                err(qid, f"alternate did not parse: {exc}")

def check_order(qid, q):
    check_string_list(qid, "steps", q.get("steps"), 3, 6)

def check_error(qid, q):
    steps = q.get("steps")
    ok = check_string_list(qid, "steps", steps, 3, 6)
    flaw = q.get("flaw_index")
    if not is_int(flaw):
        err(qid, f"bad flaw_index {flaw}")
    elif ok and not (0 <= flaw < len(steps)):
        err(qid, f"flaw_index {flaw} is outside the steps")
    if "reasons" not in q and "correct_reason" not in q:
        return
    reasons = q.get("reasons")
    if not check_string_list(qid, "reasons", reasons, 2, 5):
        return
    cr = q.get("correct_reason")
    if not (is_int(cr) and 0 <= cr < len(reasons)):
        err(qid, f"bad correct_reason {cr}")

def check_multi(qid, q):
    options = q.get("options")
    if not check_string_list(qid, "options", options, 3, 6):
        return
    idxs = q.get("correct_indices")
    if not (isinstance(idxs, list) and idxs and all(is_int(i) for i in idxs)):
        err(qid, "multi needs a non-empty correct_indices list")
        return
    if len(set(idxs)) != len(idxs):
        err(qid, "correct_indices has duplicates")
    if any(i < 0 or i >= len(options) for i in idxs):
        err(qid, "correct_indices is outside the options")
    if len(idxs) >= len(options):
        err(qid, "multi needs at least one wrong option")

for sid in BATCH:
    path = os.path.join(BANK, f"{sid}.json")
    if not os.path.exists(path):
        err(sid, "file missing"); continue
    try:
        d = json.load(open(path, encoding="utf-8"))
    except Exception as e:
        err(sid, f"invalid JSON: {e}"); continue
    if sid not in skills: err(sid, "skill id not in skills JSON")
    if d.get("skill_id") != sid: err(sid, f"skill_id mismatch: {d.get('skill_id')}")
    if not (isinstance(d.get("version"), int) and d.get("version") >= 1): err(sid, f"version should be an int >= 1, got {d.get('version')}")
    qs = d.get("questions")
    if not isinstance(qs, list) or len(qs) != 12:
        err(sid, f"expected 12 questions, got {len(qs) if isinstance(qs, list) else 'none'}")
        if not isinstance(qs, list): continue
    per_round = {1: 0, 2: 0, 3: 0, 4: 0}
    retired = d.get("retired_questions", [])
    if retired is None:
        retired = []
    if not isinstance(retired, list) or not all(isinstance(item, dict) for item in retired):
        err(sid, "retired_questions must be a list of question objects")
        retired = []
    expected_ids = {f"{sid}-r{r}-q{k}" for r in range(1, 5) for k in range(1, 4)}
    got_ids = {q.get("id") for q in qs}
    retired_ids = [q.get("id") for q in retired]
    if len(retired_ids) != len(set(retired_ids)):
        err(sid, "retired question ids are not unique")
    retired_id_set = set(retired_ids)
    reused = sorted(x for x in (got_ids & retired_id_set) if x)
    if reused:
        err(sid, f"retired question ids reused: {reused}")
    if not retired:
        if got_ids != expected_ids:
            err(sid, f"id set mismatch: missing {sorted(expected_ids - got_ids)}, extra {sorted(x for x in got_ids - expected_ids if x)}")
    else:
        # A swapped question keeps its old id on retired_questions and takes a new id.
        # Canonical ids may not disappear, and a retired id may not come back.
        dropped = sorted(expected_ids - got_ids - retired_id_set)
        if dropped:
            err(sid, f"question ids dropped without retirement: {dropped}")
        for q in retired:
            qid = q.get("id")
            rr = q.get("round")
            m = re.fullmatch(rf"{re.escape(sid)}-r(\d)-q(\d+)", str(qid))
            if not m or int(m.group(1)) != rr:
                err(sid, f"retired id does not match pattern/round: {qid}")
            ver = q.get("version")
            if not (isinstance(ver, int) and ver >= 1):
                err(qid if isinstance(qid, str) else sid, f"retired question needs version >= 1, got {ver}")
            if qid in ids_seen:
                err(sid, f"duplicate id {qid}")
            if isinstance(qid, str):
                ids_seen.add(qid)
    allowed_prev = descendants(sid) | LEAF_PREVIEW_ALLOWED.get(sid, set())
    for q in qs:
        n_q += 1
        qid = q.get("id", "<no id>")
        if qid in ids_seen: err(sid, f"duplicate id {qid}")
        ids_seen.add(qid)
        r = q.get("round")
        if r not in (1, 2, 3, 4): err(qid, f"bad round {r}"); continue
        per_round[r] += 1
        m = re.fullmatch(rf"{re.escape(sid)}-r(\d)-q(\d+)", str(qid))
        if not m or int(m.group(1)) != r: err(qid, "id does not match pattern/round")
        for fld in ("prompt", "explanation"):
            v = q.get(fld)
            if not isinstance(v, str) or not v.strip(): err(qid, f"empty {fld}")
        if isinstance(q.get("explanation"), str) and len(q["explanation"]) < 60:
            warn(qid, "very short explanation")
        for fld in ("prompt", "explanation"):
            v = q.get(fld, "")
            if isinstance(v, str) and LATEX.search(v): err(qid, f"'$' math delimiter in {fld}")
            if isinstance(v, str): check_delims(qid, fld, v)
        if isinstance(q.get("explanation"), str) and LETTER_REF.search(q["explanation"]):
            warn(qid, "explanation may refer to options by letter")
        check_figure(qid, q)
        t = q.get("type")
        if t not in TYPE_FIELDS:
            err(qid, f"bad type {t}")
        else:
            for extra in sorted(k for k in q if k not in COMMON_FIELDS and k not in TYPE_FIELDS[t]):
                err(qid, f"{t} has unexpected field '{extra}'")
        if t == "mc":
            n_mc += 1
            o = q.get("options")
            if not (isinstance(o, list) and len(o) == 4 and all(isinstance(x, str) and x.strip() for x in o)):
                err(qid, "mc needs exactly 4 non-empty string options")
            elif len(set(x.strip() for x in o)) != 4:
                err(qid, "mc options are not distinct")
            ci = q.get("correct_index")
            if not (is_int(ci) and 0 <= ci <= 3):
                err(qid, f"bad correct_index {ci}")
            else:
                pos_counts[ci] += 1
        elif t == "numeric":
            n_num += 1
            a = q.get("answer")
            if not (isinstance(a, (int, float)) and not isinstance(a, bool) and math.isfinite(a)): err(qid, "numeric answer must be a finite number")
            if not (isinstance(q.get("unit"), str)): err(qid, "numeric needs a 'unit' string")
            elif q.get("unit").strip() == "1": err(qid, "numeric unit \"1\" is not a unit; use \"(unitless)\"")
            tol = q.get("tolerance")
            if not (isinstance(tol, (int, float)) and not isinstance(tol, bool) and 0 < tol <= 0.25): err(qid, f"bad tolerance {tol}")
            if isinstance(a, (int, float)) and not isinstance(a, bool) and a == 0: err(qid, "answer 0 with relative tolerance is ungradable")
        elif t == "symbolic":
            n_sym += 1
            check_symbolic(qid, q)
        elif t == "order":
            n_order += 1
            check_order(qid, q)
        elif t == "error":
            n_errq += 1
            check_error(qid, q)
        elif t == "multi":
            n_multi += 1
            check_multi(qid, q)
        if r == 4:
            pv = q.get("preview")
            if not (isinstance(pv, list) and pv and all(isinstance(x, str) for x in pv)):
                err(qid, "round 4 needs non-empty 'preview' list")
            else:
                for x in pv:
                    if x not in skills: err(qid, f"preview id '{x}' not in skills JSON")
                    elif x == sid: err(qid, "preview points at the skill itself")
                    elif x not in allowed_prev:
                        err(qid, f"preview '{x}' is not a later skill (no prereq path from {sid})")
                    elif x not in descendants(sid):
                        warn(qid, f"preview '{x}' is a conceptual (non-DAG) follow-on; {sid} has no dependents in the JSON")
        else:
            if "preview" in q: err(qid, "preview only allowed in round 4")
    for q in retired:
        qid = q.get("id", "<no id>")
        r = q.get("round")
        if r not in (1, 2, 3, 4):
            err(qid, f"bad round {r}")
            continue
        for fld in ("prompt", "explanation"):
            v = q.get(fld)
            if not isinstance(v, str) or not v.strip():
                err(qid, f"empty {fld}")
        for fld in ("prompt", "explanation"):
            v = q.get(fld, "")
            if isinstance(v, str) and LATEX.search(v):
                err(qid, f"'$' math delimiter in {fld}")
            if isinstance(v, str):
                check_delims(qid, fld, v)
        check_figure(qid, q)
        t = q.get("type")
        if t not in TYPE_FIELDS:
            err(qid, f"bad type {t}")
        else:
            for extra in sorted(k for k in q if k not in COMMON_FIELDS and k not in TYPE_FIELDS[t]):
                err(qid, f"{t} has unexpected field '{extra}'")
        if t == "mc":
            o = q.get("options")
            if not (isinstance(o, list) and len(o) == 4 and all(isinstance(x, str) and x.strip() for x in o)):
                err(qid, "mc needs exactly 4 non-empty string options")
            ci = q.get("correct_index")
            if not (is_int(ci) and 0 <= ci <= 3):
                err(qid, f"bad correct_index {ci}")
        elif t == "numeric":
            a = q.get("answer")
            if not (isinstance(a, (int, float)) and not isinstance(a, bool) and math.isfinite(a) and a != 0):
                err(qid, "numeric answer must be a finite nonzero number")
        elif t == "symbolic":
            check_symbolic(qid, q)
        elif t == "order":
            check_order(qid, q)
        elif t == "error":
            check_error(qid, q)
        elif t == "multi":
            check_multi(qid, q)
        if r == 4:
            pv = q.get("preview")
            if not (isinstance(pv, list) and pv and all(isinstance(x, str) for x in pv)):
                err(qid, "round 4 needs non-empty 'preview' list")
        elif "preview" in q:
            err(qid, "preview only allowed in round 4")
    for r in (1, 2, 3, 4):
        if per_round[r] != 3: err(sid, f"round {r} has {per_round[r]} questions, expected 3")

print(f"Checked {len(BATCH)} skills, {n_q} questions ({n_mc} mc, {n_num} numeric, {n_sym} symbolic, {n_order} order, {n_errq} find-the-error, {n_multi} multi).")
print(f"mc correct_index distribution (0..3): {pos_counts}")
seen_w = {}
for w in warns:
    seen_w[w] = 1
for w in seen_w: print("WARN ", w)
if errors:
    for e in errors: print("ERROR", e)
    print(f"FAILED with {len(errors)} error(s)")
    sys.exit(1)
print("OK: all checks passed" + (f" ({len(warns)} warning(s))" if warns else ""))
