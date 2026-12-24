# Skill Tree Backbone & Content Pipeline Specification

This document is the single source of truth for building the **Skill Tree Global Knowledge Backbone** and generating verified student-facing mastery content with Grok 4.8. Every fresh agent run starts here; do not assume any terminology outside this file and `AGENTS.md`.

---

## 1. The 3-Layer Architecture

Skill Tree separates **reference sources**, **true knowledge structure**, and **student-facing curricula** into three independent layers:

1. **Layer 1 — The Atlas (Knowledge Registry)**
   - A catalog of ~3,700+ course-sized topics across human knowledge paired with verified open-access textbooks, syllabi, lecture notes, and topic outlines.
   - **Role:** Inspiration, source grounding, and gap-checking. **Never** treat Atlas entries as rigid course walls.
2. **Layer 2 — The Global Knowledge Backbone (Hidden Curriculum DAG)**
   - One contiguous, **course-agnostic** Directed Acyclic Graph (DAG) of **Skills** and **Atomic Learning Goals (ALGs)** spanning all of human knowledge.
   - Grown **bottom-up from the true basics** along a priority corridor first (e.g., foundational Math, Physics, and Computing climbing into Berkeley EECS), then widened outward.
   - **Hard Prerequisite & Existing-Skill Rule:** Every prerequisite ID referenced by a new node MUST already exist in `backbone/frontier.json` (which is updated whenever a Stage 2 slice is approved) or be an earlier node defined in the same slice. Stage 1 and Stage 2 also check the live graph (`skilltree/skills.json`) so any Skill that already ships keeps its canonical `skill_id` (preserving student progress) instead of minting a duplicate ID. Zero dangling IDs, zero cycles, zero duplicates.
3. **Layer 3 — The Public Skill Tree (Student-Facing Views)**
   - Courses, chapters, and multi-course tracks (e.g., UC Berkeley EE 66, EE 105, MIT 6.002, AP Physics C, or custom learning paths) are **named groupings of Layer 2 Skills** projected after the fact.
   - Mastering a Skill in one course automatically grants mastery in every other course view that includes it.

---

## 2. Core Definitions (Zero Assumed Jargon)

### Atomic Learning Goal (ALG)
One single, crisp, testable cognitive move—either:
- **A conceptual connection:** *"Recognizes why X forces Y in context Z,"* or
- **A transferable method:** *"Applies X to solve Y."*

**Sizing rule:** **1 ALG ≈ 1 puzzle-like question** (~3–5 minutes of focused student thought).

| Quality | Example | Why |
|---|---|---|
| **Good** | *"Predicts how doubling a single branch resistor changes node voltages across a bridge without re-solving the full system."* | Specific, testable in one puzzle-like question, real insight. |
| **Good** | *"Applies Kirchhoff's current law at a supernode containing a floating voltage source to eliminate an unknown branch current."* | One concrete, transferable technique. |
| **Bad (too broad)** | *"Understands DC circuit analysis."* | Describes an entire chapter, not one testable move. |
| **Bad (too trivial)** | *"Recalls that Ohm's law is V = IR."* | Pure memorization; no reasoning or "aha!" moment. |
| **Bad (course-bound)** | *"Solves Problem 3 from EE 16A Homework 2."* | Tied to a specific university course instead of being course-agnostic. |

### Skill
A cohesive, **course-agnostic** bundle of **12 to 24 ordered ALGs** representing roughly **~1 hour of student effort**.
- **Minimum:** **12 ALGs** per Skill, with **at least 3 ALGs in each of the 4 mastery rounds** (`R1`, `R2`, `R3`, `R4`) to guarantee a 1-to-1 match with Skill Tree's 3-question × 4-round mastery quiz structure (zero filler questions).
- **Split rule:** If a Skill naturally grows beyond **24 ALGs**, split it into two cohesive **~12-ALG Skills** whenever possible.
- **Naming:** Name Skills after the underlying concept (e.g., *Nodal Analysis & Supernodes*), never after a course number.

### Spiral Depth (`L1`–`L4`)
The same core idea often appears multiple times across a learner's life at deeper mathematical or conceptual precision. Tag every ALG with one spiral depth so deeper treatments link to earlier ones instead of colliding:
- **`L1` (Foundational / Pre-college):** Intuitive, visual, or algebraic treatment (e.g., energy conservation in simple ramps and circuits).
- **`L2` (Introductory College / Lower-Division):** Standard calculus/linear-algebra formulation (e.g., linear ODEs, basic nodal/mesh circuits).
- **`L3` (Upper-Division / Specialist):** Rigorous, multi-method, or design-level mastery (e.g., small-signal MOSFET analog stages, Laplace stability margins).
- **`L4` (Graduate / Frontier):** Proof-level, research-grade, or specialized frontier treatment (e.g., nonlinear Lyapunov stability, stochastic optimal control).

---

## 3. Zero-Gaps & Continuity Standard (Avoid Gaps at All Costs)

Skill Tree's core promise is an **effectively gap-free** education across all of human knowledge. Be pedantic: a student who has mastered a node's prerequisites must never hit an unexplained concept, notation, mathematical step, or hidden leap.

Enforce continuity at **all four levels**:
1. **Problem-level continuity:** No question may rely on an unstated theorem, trick, or notation outside its ALG, earlier ALGs in the same Skill, or declared prerequisites. (Round 4 applications must supply enough self-contained background to finish cleanly even without the follow-up Skill.)
2. **ALG-to-ALG continuity (within a Skill):** Order ALGs so each builds smoothly on the last. If stepping from ALG *k* to ALG *k+1* skips an intuitive or algebraic bridge, insert the missing ALG.
3. **Skill-to-Skill continuity (across the Backbone):** Never assume a student "probably picked up" a math, physics, or terminology tool somewhere else. If a prerequisite is missing from `backbone/frontier.json`, surface it and add it bottom-up rather than glossing over it.
4. **Course & Atlas completeness:** Every topic in the relevant Atlas entries and real course syllabi (lectures, discussions, homework, labs, and exams) must map to concrete ALGs and Skills—leave zero uncovered topics.

**Never stop at a count target:** The 12–24 ALG range is a *splitting* rule, not a reason to trim material. If covering a concept without gaps requires more than 24 ALGs, keep every ALG and split the Skill into two cohesive ~12-ALG Skills instead of dropping or compressing steps.

---

## 4. Question Pedagogy & The 4 Mastery Rounds

### Universal Standard (Applies to ALL Four Rounds)
- **Puzzle-like "aha!" moments first:** Every round—including Round 1—aims for questions that spark genuine insight and deep thinking, alongside teaching real calculations.
- **Clean numbers, non-obvious units:** Use hand-calculable numbers that work out cleanly, paired with realistic, non-obvious units (e.g., mA, kOhm, uF, ms) so students practice real engineering fluency.
- **Original & copyright-safe:** Never copy or lightly paraphrase textbook or exam problems.
- **Find-the-error questions:** Vary where the wrong step sits (early or middle at least as often as last), make the slip subtle and plausible rather than an obvious contradiction of the stem, and keep subsequent steps algebraically consistent with the flaw.

### What Distinguishes Each Round
- **Round 1 (`R1`, Practiced):** Simple, welcoming intro—low algebraic overhead, still puzzle-like with a clear "aha!"
- **Round 2 (`R2`, Level 1):** Solid core example—standard multi-step calculation or reasoning exercising the Skill's main method.
- **Round 3 (`R3`, Level 2):** Harder problems **specifically targeting common misconceptions** (sign traps, false linearity assumptions, boundary cases, hidden invalid simplifications).
- **Round 4 (`R4`, Level 3):** Applications that supply **enough self-contained background** for the student to finish cleanly *even without having taken the follow-up Skill*.

### Concrete Question Contrast
- **Dull (avoid):** *"A 10 V source is connected across a 5 Ohm resistor. Find the current."* (Pure plug-and-chug; zero insight.)
- **Puzzle-like `R1` (target):** *"Two identical resistors in series draw 4 mA from a battery. If you wire those same two resistors in parallel across the same battery, what current leaves the battery?"* (Forces the 4x scaling "aha!" with clean mental math.)
- **Misconception-targeting `R3` (target):** *"A student claims that adding a third resistor in parallel to a circuit 'adds resistance' so the battery current must drop. Using a 12 V supply with 6 kOhm, 3 kOhm, and a newly added 2 kOhm branch, identify the exact flaw and compute the new total current."*

---

## 5. Handoff Schema (`backbone/slices/<slice-id>.json`)

```json
{
  "slice_id": "dc-resistive-networks",
  "skills": [
    {
      "skill_id": "skill.circuits.kvl_kcl_nodal",
      "title": "Kirchhoff's Laws & Nodal Analysis",
      "summary": "Formulate and solve linear resistive networks using KCL, KVL, and supernodes.",
      "prereq_skill_ids": ["skill.math.linear_systems_2x2", "skill.phys.electric_potential"],
      "atlas_refs": ["EECS 16A", "EE 105", "STEM PHYS-04"],
      "algs": [
        {
          "id": "alg.circuits.kcl_node_conservation",
          "round": "R1",
          "spiral_depth": "L2",
          "goal": "Recognizes why the algebraic sum of currents leaving any isolated node must vanish under steady-state charge conservation.",
          "prereq_alg_ids": ["alg.phys.current_charge_rate"],
          "atlas_refs": ["EECS 16A", "STEM PHYS-04"]
        }
      ]
    }
  ]
}
```

---

## 6. The 4-Stage Separated Pipeline (One Fresh Agent Run per Stage)

Splitting into four narrow runs prevents context bleed, guarantees independent auditing, and lets content runs execute in parallel. Every fresh run receives `AGENTS.md`, this file (`docs/agent-briefs/backbone-pipeline-spec.md`), and its single-stage prompt—plus ONLY the narrow input files listed below.

| Stage | Scope | Inputs | Hard Boundaries | Output & Exit Gate |
|---|---|---|---|---|
| **Stage 1: Backbone Author** | 1 tight domain slice (~5–15 Skills) | `backbone/frontier.json` + live `skilltree/skills.json` + relevant Atlas entries | Course-agnostic only; reuse existing shipped `skill_id`s when a concept already exists; write NO explainers or questions | `backbone/slices/<slice-id>.json` (12–24 ALGs/Skill, >=3/round, 0 cycles, 0 dangling prereqs, 0 duplicate live IDs) |
| **Stage 2: Fresh Continuity & Gap Auditor** | Independent review & frontier lock | Stage 1 slice + `backbone/frontier.json` + live `skilltree/skills.json` + Atlas outlines | Fresh context; never the Stage 1 author | Approved slice + `<slice-id>-audit.md` + updated `backbone/frontier.json` (so subsequent slices can depend on newly approved IDs; 0 Atlas gaps, 0 hidden prereqs, 0 duplicates, clean ALG grain) |
| **Stage 3: Content Author** | **1 locked Skill per run** | That Skill's 12–24 ALGs + immediate prereq ALGs + `content-batch-template.md` | Content files only; NEVER edit UI, CSS, JS, tests, or shared tooling | Explainer + 1-to-1 question bank + `verify_<skill>.py` passing standalone bank validation (`validate_bank.py` on the authored bank) and `verify_<skill>.py` with 0 errors |
| **Stage 4: Layer 3 Course Projector & Integration Gate** | Register locked Skills into `skilltree/skills.json` & project courses/chapters | Locked slice + Stage 3 content + `skilltree/skills.json` + Layer 3 course manifests + real syllabi | Read-only on Layer 2 ALG definitions and Stage 3 content | Updated `skilltree/skills.json` (non-`coming_soon`, assigned to boxes) + course manifests + syllabus coverage table + `python3 tools/skilltree-content/build.py` & `python3 tools/skilltree-content/run_gates.py --batch <id> --summary --no-browser` passing with 0 errors |
