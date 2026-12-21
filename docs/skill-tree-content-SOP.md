---
name: mastery-quiz-content
description: >-
  Use when building or expanding a multi-subject mastery skill graph (any STEM
  subject): onboarding a subject, deduping skills, splitting shared skills into
  neutral cores and domain applications, copyright-safe content, writing quiz
  banks and explainers, verification gates, versioning, learner feedback, and
  shipping.
---
## 1. One global graph, many boxes
- A skill is a real-world concept worth about 20–40 minutes of learning. It exists independently of any course or subject.
- Ids are flat, global, permanent slugs (`kcl`, `bode`, `diode-iv-shockley`). Rename the display name, never the id.
- Name ids descriptively and specifically. Disambiguate by concept, never by course or subject. Avoid obscure acronyms. Check uniqueness, including near-matches, against the whole graph.
- Prerequisite edges connect any two skills. The graph must stay acyclic.
- Boxes are a course plus topic-named sub-sections. The course box's `title` is the topic, and that is what the tree, plan notes, group labels, and skill panel show. The course selection tab renders `tab_title`. A course selector label uses `<Topic course title> (<University> <Course number>)`, for example `Microelectronic Devices and Circuits (Berkeley EE 105)`. When there is no single source course, the parenthetical is `(Generic)`, as in `Feedback Systems (Generic)`. University names and course numbers are allowed only in that selector label. Sub-sections are named by the topic, never by a textbook, a source chapter, a week, or a lecture. One skill can sit in many boxes, and boxes never change a skill. Every skill sits in at least one top-level box.
- A skill goes in a course or subject box only if that course's materials explicitly teach it, so selecting a course shows only what the course teaches. Prerequisites outside the box are normal and expected, especially with vertically stacked courses; they show as starred outside prerequisites. Never copy a prerequisite into a box to make it self-contained.
- **Dedupe first (the key rule).** With flat ids, a duplicate splits progress and content. Search every box by id, name, synonyms (`owns` until a skill has a `synonyms` field), and summary. Reuse what exists, add the new box membership and sources, and log each decision.
- **Dedupe gate.** `tools/skilltree-content/dedupe_gate.py` compares each new or changed skill's name, synonyms, and summary with every other skill, using normalized token overlap. It is a hard gate in `run_gates.py`. A hit is a likely duplicate. Resolve it by reusing the existing skill, splitting a neutral core from a domain application, or recording that decision in `docs/dedupe-decisions.json` and naming it in the batch report. Do not record a decision to hide a real duplicate.

### Merging overlaps: neutral cores and domain applications
- **Core.** Any skill in 2+ top-level boxes, or one another box needs as a prerequisite, is a core. A core teaches the idea in domain-neutral terms. Its prerequisites are neutral math or systems skills only, never a skill that lives in just one domain's boxes. A learner in one course must never be forced through another course's domain material (e.g. LTI theory must not require RLC circuits).
- **Applications.** Domain-specific uses of a core get their own skills, with natural descriptive names (e.g. "Op-amp stability and compensation", "Stability margins in control loop design"), not literal "applications to X" labels. Each lists the core plus the domain skills as prerequisites and sits only in that domain's boxes.
- **When overlapping skills merge:** combine the knowledge that works across domains into one core, then split each domain's specifics into its own application skill.
- **Ids and progress.** The existing id stays with the neutral core, so progress stays attached. A merged-away id goes in the `retired` map with a progress migration. New application skills start at zero.
- **Banks and explainers.** Core banks use neutral notation (u, y, G(s), generic units, or several domains mixed so that none is required), with a full bank of neutral questions before shipping. Move domain questions to the application skill by question id, after reading each one, and log the moves. Core explainers may mention domain examples as "for instance", but no step may require domain knowledge.
- **Validator.** Every skill sits in at least one box. A skill in no box fails the graph check; fix that placement, or waive it in the CHANGELOG with a reason. A prerequisite that lives only in other boxes stays there and shows as a starred outside prerequisite.

## 2. Sources and copyright
- Ground each skill in two or more canonical sources: open textbooks, standard references, and course materials used with permission. Check each source's license page and record it in `docs/sources.md` and on the skill's `sources` array. That array is authoring metadata. The public build does not copy it, and the skill panel does not render it. Treat anything not openly licensed as fully copyrighted. Every onboarding follows a real recent syllabus or course schedule for scope. Use that schedule to decide which topics exist. Do not copy its wording.
- **Reference, not source.** Read the section, close it, and write from understanding. Never draft with the source open.
- **Paraphrase from understanding.** Read the section, close it, and write in your own words. Do not copy wording, problems, parameter sets, or figures. Standard equations and notation are facts and fine to use.
- **No borrowed problems.** Don't reuse exercises, worked examples, or their parameter sets. Invent scenarios, use fresh numbers, and frame questions differently. Do not reuse a real exam question or a real homework question.
- **Write it yourself.** Do not copy or closely paraphrase a textbook, a reader, slides, homework, an exam, or a solution site. Facts, standard formulas, and a topic list are fine.
- **Nothing restricted in git.** Do not commit a PDF, a solution set, a screenshot of a copyrighted page, or any other file you are not allowed to redistribute. An open source is allowed only when its license is compatible. Record that license in `docs/sources.md` and on the skill's `sources` array. Attribution stays in that metadata.
- **Say when a model helped.** If a model drafted or edited the text, say so in the pull request. Some of that text may not be copyrightable. `NOTICE` covers whatever rights exist. The same copyright rules are restated for contributors in `CONTRIBUTING.md`.
- **Figures.** Never trace, redraw or screenshot a source figure. Generate every figure from our own code, data and labels.
- **No source names in learner-facing content.** Stems, choices, explanations, explainers, figure captions, alt text, skill titles, skill descriptions, chapter names, sub-section names, tooltips, and help text never name a reader, a textbook, lecture notes, slides, a professor or instructor, a university, a week number, a lecture number, a homework or discussion number, or a chapter or section number or name that comes from a source. A course selector label (`tab_title`) is the only exception: it may name a university and a course number, in the form `<Topic course title> (<University> <Course number>)`, or `(Generic)` when there is no single source course. Record citations in the source registry, not in a further-reading line. Never quote the source, show its pages, or ship or link its PDF.
- **Reference gate.** `tools/skilltree-content/reference_gate.py` scans that learner-facing text and fails on a banned reference. It is a hard gate in `run_gates.py`. The exact course selector labels are the `tab_title` values on `skilltree/collections.json`. Those strings pass the university-name and course-number checks when they are the `tab_title`. A university name or a course number anywhere else still fails, and a professor, textbook, reader, week, or lecture still fails inside a selector label.
- **Shingle gate and spot audit, deferred.** The automated 8-word shingle gate (`tools/skilltree-content/verbatim_gate.py`) and the manual 10% spot audit are not part of the batch pipeline. They wait until source texts are available outside the repo. The writing rules above apply whether or not that gate is running.
- **Errata.** Log source errata and use the correct version.

## 3. Notation
- Keep one constants and notation registry keyed by topic area. Areas are tags, not owners.
- When sources conflict, pick one convention and list the aliases.
- Writers read the areas their skills and prerequisites touch. New symbols are added in the same change.

## 4. Onboarding a subject
1. Start from a real recent syllabus or course schedule and use it for scope. Check the licenses of any canonical texts used beside it. Those texts stay in the source registry.
2. Draft the concepts, merge them into skills, and dedupe against the whole graph. Split shared skills into cores and applications (see 1).
3. Review granularity: split two-idea skills and merge trivial ones. Skill size matches the existing courses: EE 105 has 115 skills in 18 boxes, NLO 105/12, EECS 127 70/11, ME 132 62/9. That's roughly 5–8 skills per box and about 2–3 skills per lecture or textbook section. One testable idea per skill. If a skill's `owns` lists two separable techniques or results (e.g. computing vs. applying, or two different rules), split it. Do not leave a box of two or three skills: merge it into a neighbor box unless the schedule makes that block its own unit. Granularity follows the real syllabus or lecture schedule. Coverage is gap-free: every syllabus, lecture, discussion, homework, lab and exam topic maps to a skill (new or existing), and the PR carries the full topic-to-skill coverage table. A full-semester course usually lands near EE 105's size; if it is well under, the PR names the part of the schedule that is genuinely smaller. A skill count is never the stopping point.
4. Set the depth. Wire prerequisites, then check for cycles, orphans and cross-domain prerequisite leaks.
5. Add registry areas and create the course box plus topic-named sub-section boxes. Do not name a box after a textbook, a source chapter, a week, or a lecture. Set `tab_title` to `<Topic course title> (<University> <Course number>)`, or to `<Topic> (Generic)` when there is no single source course. A topic that sits outside one course still gets a topic title, as Feedback Systems does.
6. Optionally ship the tree first as "coming soon" skills with no banks, so the owner can review it.
7. Extend the figure library for the subject.
8. Isaac reviews the graph before content batches start: ids, names, prerequisites, the core and application split, and the topic-named boxes. Do not start a batch on a graph he has not accepted.
9. Order batches breadth-first.
10. Courses are self-contained by content, not by prerequisites. A course box holds only skills its materials teach, but its skills are wired into the whole graph in both directions. Every onboarding includes a reverse-wiring pass: add new skills as prerequisites of existing skills in other courses wherever there is a genuine teaching dependency, and use other courses' skills as prerequisites freely. Expect many cross-course prerequisite edits per new course.
11. If a course teaches a topic whose existing skill is an out-of-scope expansion, add a lighter in-scope skill for it rather than dropping the topic.

Open course work is one GitHub issue per roadmap id, titled `[SG-xxx] <title>`. The current list, and the rule for keeping the spreadsheet in sync while both exist, is in `docs/roadmap.md`.

## 5. Question banks
- Fixed structure, e.g. 4 rounds × 3 questions (pass at 2 of 3; failing never lowers a level):
  - **Round 1 (Practiced):** simple intro to the core idea and basic mechanics.
  - **Round 2 (Level 1):** solid, representative examples.
  - **Round 3 (Level 2):** harder/deeper problems or items that directly target common misconceptions.
  - **Round 4 (Level 3):** real applications (with preview links to other live skills) that still provide all background needed for the learner to finish the question even if they have not completed the follow-up skill yet.
- Explanations work the answer and say why tempting wrong answers fail. No option letters.
- Types, all auto-graded. Each one is simply correct or incorrect. Mastery thresholds do not change.
  - **Multiple choice:** 4 options, balanced positions, real-mistake distractors.
  - **Numeric:** non-zero answer, unit, relative tolerance (usually 1–3%).
  - **Symbolic:** the learner types an expression in the declared variables. The app grades it by evaluating that expression and the key at several random points inside the declared ranges, within a relative tolerance. The parser does not use eval. List equivalent forms in `alternates`. The verifier checks the key and those forms with SymPy. Variable names cannot be `e`, `E`, or a function name. `e` is the constant, and `2e-3` is scientific notation.
  - **Ordering:** shuffled steps of a derivation or procedure. The learner restores the correct order. All-or-nothing.
  - **Find-the-error:** a short derivation with exactly one flawed step. The learner picks that step, and a reason when reasons are given. All-or-nothing.
  - **Multi-select:** choose every correct option. All-or-nothing.
- **Deep-type quota (hard rule).** Every bank needs at least 25% deep-type questions, rounded up: `ceil(3n/12)`, which is `deep_quota(n)` in `banklib.py`. A 12-question bank needs 3. The deep types are the ones newer batches already use: symbolic, ordering, find-the-error, and multi-select. They are how a proof or a concept becomes a decision: justify a step, find the flaw, pick a counterexample, trace a procedure, or finish a multi-step application. `tools/skilltree-content/deep_quota_gate.py` fails a bank under that line. It is a hard gate in `run_gates.py`. The same check also runs inside the domain validator.
- SG-063 ([#55](https://github.com/isaacElytraflight/elytraflight-website/issues/55)) is complete and closed. `skilltree/deep_quota_grandfather.json` stays, with an empty `skills` list. Keep the file and `deep_quota_gate.py`. Do not add ids. The quota applies to every bank.
- Author deep questions with `Bank.sym`, `Bank.order`, `Bank.find_error`, and `Bank.multi` in `tools/skilltree-content/banklib.py`. Do not hand-build those JSON fields.
- Each question stands alone: never refer to another question, round, or mastery level ("the same device as before"), and never state the answer in the stem.
- The key must be true in every case the stem allows. Write "possibly different", not "different", when equality is possible.
- State every assumption the key depends on: the model (unity feedback, error = r − y), the sign or direction convention (current positive in +x), and exactly which quantity is wanted (the eigenvalue or the mode; the rate as an expression in which variables).
- Proofread each stem, explanation, and pitfall as rendered before shipping: no repeated phrases, stray fragments, or notes to the author, and every formula written in an explanation matches the one the verifier computes (no dropped square root).
- If a numeric or symbolic answer needs a function the answer box lacks (for example log10, since `log` is the natural log), say so in the stem or hint, or rephrase so it is not needed. Do not ask for an artificial form just to fit the input. When the answer is a pair or list, say exactly how to enter it.

## 6. Figures and math
- Figures on at least 50% of questions (aim for 75%) and in every explainer.
- Build them from `tools/skilltree-content/templates.py` (s-plane, block diagram, mass-spring-damper, matrix, Bode, step response, Nyquist, root locus, generic plot). The templates fit themselves to the viewBox. Extend that library for a shape it does not have.
- Sanitize SVG: well-formed, viewBox, size cap, no scripts, embeds, links, styles, handlers or URLs.
- Alt text on every figure. Neither the figure nor the alt text reveals the answer.
- Use one math delimiter convention with no `$`, and render in strict mode. Use raw strings in code.
- Figure text is plain SVG text: no raw `_`, `^`, `{}` or TeX in labels. Draw subscripts and superscripts with the template label helper or `<tspan>` baseline shift (ω/ωₚ, not `ω/ω_p`; e^{jωt} drawn as a superscript).
- Figures are physically consistent with the item: circuits are closed (every wire meets a node and the source loop is complete, with a ground where one is implied), and plots match the stated numbers (a system that starts at rest starts at 0, a pulse returns to its baseline, and key values such as final level, τ, amplitude, and duration are labeled on the axes).
- Every label, polarity, and direction in a figure agrees with the text, the key, and the alt text (forward-bias terminals, field arrow direction, which dopant atom). Alt text describes only what is drawn: never a marker, value, or part the figure lacks. Two figures in the same explainer must show different things, each matching its caption (for example zero bias vs reverse bias).

## 7. Explainers
- Sections: idea, key equations, worked example, pitfalls, where this leads.
- 250–500 words, at least one figure, the registry's notation.
- Nothing from any quiz question appears in the worked example.
- Learner text is plain text plus math in the one delimiter convention. Do not use markdown (`**bold**`, `_italic_`, `#`, backticks, or list markup) in explainer or bank strings unless the renderer is confirmed to format it. A line starting with `- `, `* `, or `1.` renders literally. Write Common pitfalls (and any list) as separate plain sentences, not markdown bullets. Check the rendered page for literal markup before shipping.
- Every explainer figure is referenced and explained in the text. Remove a figure the text never mentions.
- Key equations are derived, or the explainer names the prerequisite skill that derives them and restates the bridge in one or two lines. Do not assert a result (a transfer function, step response, averaged power formula) that a learner cannot reproduce from what was taught.
- The worked example shows every substituted value and constant (for example ε_si, q, n_i with units) and each intermediate result, so the learner can check the arithmetic. Do not drop in side facts the skill neither teaches nor tests (a one-line diffusion length, velocity saturation); cut them, or mention them only in "Where this leads" with the later skill that teaches them.
- The explainer and bank cover what the skill title promises. A skill is not a recap of earlier skills.

## 8. Versioning
- Ids are stable forever. Any content edit bumps the item's version, and history stores (id, version).
- Retire items; never delete them. A retired skill maps to its survivor, with a progress migration that keeps the higher tier and the latest practice time and is idempotent.
- Changelog per batch.

## 9. Throughput
- A coordinator splits the work into batches of 5–15 skills (one breadth-first layer of a box, prerequisites done) and reserves new ids up front.
- Parallel writers get a fixed brief and own disjoint files; shared-file changes come back as patches.
- **One fresh agent per batch.** Start each future batch in a new agent. Do not continue from another batch's transcript. Stay on subscription-included Grok-native models. Do not switch to Auto, a third-party model, paid fallback, extra reviewers, raised caps, or prepaid credits. If included usage cannot run the batch, stop and report that blocker.
- **Shared writers, thin verifiers.** Do not paste a new copy of the bank writer or the numeric-check loop. `tools/skilltree-content/banklib.py` writes the bank and explainer (B1 keeps its own word counter and copies `sym`, `order`, `find_error`, and `multi` off this class). `skilltree/verify_harness.py` loads banks, checks every numeric answer against values computed in the batch file, checks every symbolic key with SymPy, and prints the usual `0 mismatches` line. The command stays `python3 skilltree/verify_me132_bN.py`. Pass the loaded banks to `finish` so the symbolic check runs. Answer formulas stay in that batch file and must not be imported from the generator. RK4 and the proportional-loop simulation live in the harness because B2 and B3 both used them as an independent method.
- The repeated block is that writer and that check loop. B2 and B3 are not a shared 1117-line program: the longest identical run is the writer (about 60 lines). Do not rewrite an already shipped bank just to share code. B1's verifier stays as it is; its checks are functions, not a table of expected numbers.
- **Tests.** While fixing, run the batch verifier and any other check the edit can break. Run `python3 tools/skilltree-content/run_gates.py --batch <id> --docs` once on the candidate you intend to push. A content-only diff skips the full browser suite and still runs the content gates below. `--browser` forces the suite. `--no-browser` skips it. If a later edit is not content-only, run the command again. Do not report a gate result from an older commit.
- **Bugbot.** Use the repository's existing review. Do not start a paid reviewer. Fix valid findings, then allow one more review of that head. If valid findings remain after that second review, stop and report them. Do not merge to get past them. If Bugbot says the pull request is too large to review, stop and split it. The merge rule is in `CONTRIBUTING.md`.
- **Logs.** Do not commit scratch files, terminal logs, or screenshots from the run. Summarize in the report. Leave long command output in the tool log instead of pasting it. Do not poll CI or review; subscribe once and wait.
- **Hard gates.** One command, `python3 tools/skilltree-content/run_gates.py --batch <id>`, runs:
  - the schema, graph, and domain validators
  - the video URL gate (`video_gate.py`) for an optional `video` field
  - the reference gate (`reference_gate.py`)
  - the deep-type quota (`deep_quota_gate.py`, at least 25%)
  - the dedupe gate (`dedupe_gate.py`)
  - the batch's independent numeric verifier (0 mismatches)
  - the figure-bounds check
  - strict math rendering
  - `test-content`, `test-merge`, and `test-migrate`
- The full browser suite (`public/skilltree/tests/test.js`) is skipped when every path changed against `origin/main` is content: question banks, explainers, the skill graph, everything under `docs/`, and the authoring sources under `tools/skilltree-content` and `skilltree/` data. It runs otherwise. `public/skilltree/index.html`, any `*.js`, and the gate and tool scripts still run the suite. `--browser` forces it. `--no-browser` skips it. The command prints which way it decided. Every pull request, content or UI, still ends with one short browser smoke check: load the tree, open one changed skill, and take 1–2 screenshots.
- The shingle gate and the 10% spot audit are deferred. They are not part of this command.
- The writer looks at rendered previews.

## 10. Learner feedback loop
- A flag button on every question: wrong, unclear, typo, figure, other.
- Track per-question p-correct, distractor choices and flag rate.
- Alert on extreme difficulty, a distractor beating the key, or a high flag rate.
- Triage weekly: fix and bump the version, or retire and replace.

## 11. Ship
- Build into hashed content files plus a manifest, and load them lazily.
- Content changes get their own pull requests. Tests never overlap that content: a correct content pull request that cannot pass is a tooling bug to report, not a test or validator edit in the content pull request. If merging deploys, check the live site afterwards.
- Never put secrets in briefs or repos.

## 12. Brief template
Start from `docs/batch-starter.md`. It is the read order, the helper APIs (`banklib` and `verify_harness`), the gate command, where generated files live, the deep-type quota, the cloud-agent environment, the review procedure, and the efficiency rules.
Every batch brief states:
- the box, layer and reserved skill ids
- the prerequisites, the registries to read, and the sources with their licenses. Section numbers stay in the source registry. They are not learner-facing text
- the bank and explainer specs, and the core/application split
- the deep-type quota: at least 25% (`deep_quota(n)`, `ceil(3n/12)`) among symbolic, ordering, find-the-error, and multi-select (`Bank.sym`, `Bank.order`, `Bank.find_error`, `Bank.multi` in `banklib.py`). SG-063 is complete ([#55](https://github.com/isaacElytraflight/elytraflight-website/issues/55) closed). The empty `skills` list in `skilltree/deep_quota_grandfather.json` is not a reason to skip the quota on a new bank
- the dedupe check against the whole graph, and where a resolved overlap is recorded
- the gates, including the reference gate, the video URL gate, the deep-quota gate, and the dedupe gate
- the pedagogy checks in section 15, and the recommended video in section 14 or an omitted field
- deliverables (content, generator, verifier, patches) and the generated report (counts, gate outputs, dedupe pointer)
- "do not publish"

## 13. Quality baseline
A new bank or a new course ships only when every line below holds. The sections named here are the full rule.

- Learner-facing text follows section 2. It does not name a source, and it does not copy problems.
- Sub-sections are topic names. They are not a textbook, a source chapter, a week, or a lecture (section 1). A university and a course number appear only in `tab_title`.
- The dedupe check is cross-course. Compare the skill with the whole graph. Reuse an existing skill, split a neutral core from a domain application, or record the resolution in `docs/dedupe-decisions.json` (section 1).
- At least 25% of each new bank is a deep-type question: symbolic, ordering, find-the-error, or multi-select. That is `deep_quota(n)`, `ceil(3n/12)` (section 5).
- Ids stay. A content edit bumps the version. Retired ids map to a survivor (section 8).
- Coverage is gap-free: every topic of the real syllabus and lecture schedule maps to a skill, shown in a coverage table (section 4, step 3).
- A new course starts from a real recent syllabus or course schedule, used for scope only. Isaac has accepted the graph before batches start (section 4).
- Wording, continuity, ordering questions, and diagrams follow section 15.
- A recommended video follows section 14, or the field is omitted.

## 14. Recommended video

Optional per-skill field `video: { url, title?, start?, endorsed? }` on the skill in `skilltree/skills.json`. The generator copies it onto the published skill. No field, no card, no placeholder.

- `url` is an `http` or `https` link to `youtube.com/watch?v=` or `youtu.be/` (optional `www.`) with one 11-character video id. `start`, when present, is a non-negative integer of seconds. `title`, when present, is a non-empty string. `endorsed`, when present, is a boolean and defaults to absent.
- Agents never set `endorsed=true` themselves; only Isaac does.
- `tools/skilltree-content/video_gate.py` is a hard gate in `run_gates.py`. It accepts only those URLs.
- Search YouTube directly with `python3 tools/skilltree-content/yt_search.py "<query>"`. Do not use Google. The script prints `id | title | channel | duration` and needs no API key.
- Run at least three queries before giving up:
  1. the exact skill name
  2. the concept in plain words
  3. the topic plus a trusted channel for that subject
- A segment of a longer lecture is fine. Set `start` to the second where that skill begins.
- Keep a short trusted-channel list per subject. Examples:
  - Linear algebra: 3Blue1Brown, Gilbert Strang, MIT OpenCourseWare, Khan Academy
  - Optimization: Stanford Online / Boyd, Visually Explained
  - Control and dynamics: Steve Brunton, Brian Douglas
  - Circuits, signals, and early calculus: Khan Academy, MIT OpenCourseWare
- If no result teaches this skill, link a parent-concept video and label it in `title` (for example `Parent concept: convex functions — <video title>`).
- **Hard rule:** the video must not mainly teach a different skill in the tree. Reject it when its title names another skill. QR factorization does not get a video whose title is about Gram-Schmidt.
- When the field is omitted, the pull request body lists every query that was tried.
- Do not backfill existing skills unless that is the task. The card loads its thumbnail from `i.ytimg.com`. Do not download or store the image, and do not add an API key.

## 15. Pedagogy

Be extra careful to follow good standard pedagogical practice. This section is the source. Briefs point here and stay short.

### Outcome-first curriculum narrative

- Design courses for continuity at three levels: **between problems, between skills, and between courses**.
- Before writing any explainers or question banks for a course, first list **specific learning outcomes in order** for each skill—enough outcomes that a student who meets them fully masters the material, with any gaps obvious at a glance.
- Combine every skill's learning outcomes into one **master learning-outcomes list for the course** and audit it against the syllabus and adjacent courses for gaps or broken handoffs.
- Only once that thorough, gapless narrative is in place, write the explainers and tailor each skill's 12 questions so they explicitly cover the skill's ordered learning outcomes.

### "Aha!" moments, puzzles, and clean numbers

- Focus on **"aha!" moments** first and foremost while staying anchored to the skill's learning outcomes.
- A great question feels like a **puzzle** (especially in Rounds 3 and 4): it sparks deep thinking and insight while still teaching the student how to perform real calculations.
- Avoid ugly arithmetic, and avoid dead-obvious trivial numbers. Use **clean, easily calculable numbers with reasonable physical/domain units** so the student spends their brainpower on the concept rather than messy decimals.

### Clear wording and continuity

- Clear, unambiguous wording in explainers and question banks (define terms before use, one idea per sentence where possible, no trick phrasing, consistent notation across a course).
- Design skills so a student feels **direct continuity** between prerequisites and later skills: each explainer explicitly builds on what its prerequisites taught (same notation, a short bridge from the prerequisite idea), and early questions in a bank connect back to the prerequisite before extending it.
- **Prerequisite-term audit (hard check).** For every explainer and every question (stem, options, figure labels, and explanation), list each technical term, symbol, unit convention, identity, and tool used (for example dB, pole, s-plane, Laplace transform, atan2, radians vs degrees, KCL, Thevenin resistance, log10 change of base, cos²+sin²=1). Each must be taught in this skill's explainer or in a skill on its prerequisite chain. Otherwise define it briefly in the explainer, add the missing prerequisite, or remove it. A term defined in a later skill cannot appear in an earlier one. Distractors count too: an option a learner can only rule out with untaught knowledge (for example "diode") is not allowed. Content agents record the audit in the batch self-review.
- **Course-level gaps.** When the same untaught concept shows up in three or more skills of a course (for example energy bands and the Fermi level across EE 105 device skills), add one prerequisite skill for it and wire it into each, instead of a gloss in every skill. "Where this leads" may name a later skill, but a later skill's term (cascode, Miller effect, channel-length modulation) never appears in the idea, key equations, worked example, figures, or explanations.
- **No reliance on coming-soon skills.** A shipped bank or explainer must not depend on a prerequisite that is still coming soon. Teach the needed fact in this skill's explainer, or keep this skill coming soon until the prerequisite ships.
- Use one name per quantity within a skill and across its prerequisites (do not call the field E in the explainer and F in a question, or the gain H in the explainer and G_v in a question). When a sign convention matters, say which (the pole is at s = −ωp; the pole frequency is ωp).

### Ordering questions

- For any "put these steps in order" question, check every pair of adjacent steps: if two steps could be swapped and the sequence would still be correct (they are parallel / independent), the question is ambiguous.
- Fix it by rewording the steps so that each one truly depends on the step before it, merging the parallel steps into one, or dropping one of them. Never accept just one of several valid orders.
- Content agents note this check in the batch self-review.

### Diagrams only where needed

- Never add a diagram just to have one. Attach a diagram to a question or explainer only when it is necessary for that particular item, or when it genuinely helps the student visualize something important.
- Every diagram must fit its specific question and be clearly labeled (axes, variables, parts referenced in the text). No generic, unlabeled, or loosely related "decorative" diagrams.
- When in doubt, leave it out.
- Content agents note in the batch self-review which items got diagrams and why.
- Section 6's figure share applies to items that need a figure. It is not a reason to add a decorative one.
