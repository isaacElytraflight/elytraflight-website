# Content batch brief: <batch-id>

Copy this file for the batch. Replace every placeholder. Do not edit this template in the batch PR.

- **Issue:** <issue>
- **Batch id:** <batch-id>
- **Box:** <box>
- **Skills:** <skill list>
- **Prerequisites:** <prerequisite ids>
- **Sources (licenses stay in the source registry, not in learner text):** <sources>

## STRICT content-only scope

Edit only this batch's files:

- banks: `skilltree/bank/<skill>.json`
- explainers: `skilltree/explainers/<skill>.json`
- `skilltree/skills.json`
- generator: `tools/skilltree-content/<batch-id>_gen.py`
- verifier: `skilltree/verify_<batch-id>.py`
- batch docs: `docs/batches/<batch-id>.json`, the brief and report `write_batch_docs.py` writes for this id, and the changelog and version rows that command updates
- build outputs of `python3 tools/skilltree-content/build.py` and of `run_gates.py` for this batch (hashed served files, `docs/catalog-snapshot.json`, `docs/gates/<batch-id>.json`)

Tests never overlap content. A test may lock structure (every prerequisite exists, no cycle, master leaves 0 skills at Level 2, every Level 2 extra is a real outside prerequisite). It must not lock skill ids, names, or counts. Planner behavior belongs on a synthetic graph inside the test.

A content change that is structured correctly and still fails a gate is a tooling bug. Report it. Do not patch the validator, the tests, or the shared tools in the content pull request.

Content PRs never edit UI, CSS, JS, Puppeteer tests, or shared tooling. That includes `skilltree/validate_bank.py`, `tools/skilltree-content/validate_bank.py`, `public/skilltree/tests/test-merge.js`, `public/skilltree/tests/test.js`, `write_batch_docs.py`, and `run_gates.py` timeouts. Do not edit `skilltree/deep_quota_grandfather.json`.

Run only `python3 tools/skilltree-content/build.py`, `python3 tools/skilltree-content/run_gates.py --batch <id> --summary --no-browser` (foreground, no tmux polling), and the batch verifier.

## Gates and commands

- Every `run_gates.py` run passes `--no-browser`, runs in the foreground, and is read once. Do not start it under tmux and poll. Example: `python3 tools/skilltree-content/run_gates.py --batch <batch-id> --no-browser --summary`
- A browser-suite failure on this PR is out of scope. Report it. Do not debug it and do not fix it.
- Never change `run_gates.py` timeouts. Never add a debug `console.log`.
- Prefix any ad-hoc browser or screenshot command with `timeout 60`.
- Run `bash tools/skilltree-content/bump_tokens.sh` once, on the final commit only.
- Merge `origin/main` at most once, immediately before the final `wait_bugbot.sh`. Do not merge main in the middle of a Bugbot loop. Use `tools/skilltree-content/sync_main.sh` when available.
- Run `bash tools/skilltree-content/wait_bugbot.sh <sha> <pr>` in the foreground and wait until it returns. `SKIPPED-CLEAN` is clean. There is no Bugbot round cap: on `FINDINGS`, fix and run it again until the latest head is clean. Stop on `BUGBOT_TOO_LARGE_TO_REVIEW` or `TIMEOUT`.
- A Bugbot finding in a file you did not author, including one that arrived via merge: do not edit it. Reply on the thread with `out of scope, arrived via merge`, list it as a follow-up, and stop.
- No force-push and no rebase. No deploy, no SQL, and no secrets. Do not merge.

## Standing content rules

- Gap-free coverage comes first (AGENTS.md, Mission). If the batch's skills miss a topic the course's syllabus or lecture schedule teaches, say so in the PR body instead of skipping it.
- Content batches always run on the best Grok model available, never a cheaper one (AGENTS.md, Model).
- Each bank has 12 questions in 4 rounds (3 questions in each of rounds 1–4).
- Deep quota: at least 25% of the bank (`deep_quota(n)`, `ceil(3n/12)`) is symbolic, ordering, find-the-error, or multi-select. A 12-question bank needs 3. Do not add ids to `skilltree/deep_quota_grandfather.json`.
- Find-the-error questions vary where the wrong step sits. Across a batch, put the flaw in an early or middle step at least as often as in the last step, and never always last. The wrong step is a subtle, plausible slip a real student makes (a sign, a dropped factor, a wrong formula or condition, a units or index error), not a step that openly contradicts the problem statement. Steps after an early flaw follow from it consistently, so the error carries forward and the learner has to trace it back (Isaac, Dec 16).
- Each explainer has five sections (The idea, Key equations, Worked example, Pitfalls, Where this leads), at least one figure, and a `video` link on the skill. Never set `endorsed`.
- Learner-facing text is original and copyright-safe. Do not copy or closely paraphrase a textbook, reader, slides, homework, exam, or solution.
- Prerequisites are listed on the skill and are enough for the bank. Each question stem is self-contained: it states the values it needs and does not refer to another question.
- The verifier is independent: `skilltree/verify_<batch-id>.py` does not import the generator, and it prints `0 mismatches`.
- Before the final push, walk the pre-push checklist in `docs/agent-map.md` (FIG, stem parentheses, summary sync, and the Bugbot rows for the files you touched).
- Before every push, put a states × disruptions table in the pull request. States are the modes and data shapes you touched. Disruptions are reload, a second tab, timeout, a failed save, a late async reply, and a second call. Each cell is the outcome. Add a test for any surprising cell. For each new toggle, mode, or lifecycle path, note what it tears down and what a second call, a reload, or a hidden document does, and add one second-call test.
- Read a symbol once with `bash tools/skilltree-content/show.sh`. Do not re-read a range, a file you just edited, or `skilltree.js`. Name functions, not line numbers.
- Orientation is capped: the brief names the exact files and symbols to read. Read those with `show.sh` and start editing within about 15 tool calls. Do not survey the repo first (Dec 15 audit, #344).
- Never start a dev server or static server by hand. `ui_test.sh` starts and stops its own (#344).
- Run `wait_bugbot.sh`; do not read its source (#344).
- Read each file at most once per symbol. Do not re-open the same test or source file to re-check something you already read (#344).
- Search with `bash tools/skilltree-content/find.sh <pattern> public/skilltree` (or `skilltree/` and `docs/` by explicit path). Never glob the repo root.
- Review with `git diff --stat` or `git diff -U0 | head -60`. Do not print a whole diff or a process list.
- UI tests go through `bash tools/skilltree-content/ui_test.sh`, one targeted name, never the full gate or browser suite. Do not rerun a timed-out suite by hand. No debug logging. At most 3 screenshots.
- Reproduce an audio bug only with `node public/skilltree/tests/test-music-render.js` or `node tools/space-music/render.mjs`.

## Deliverables

- Banks, explainers, graph rows, generator, verifier, and the generated brief, report, changelog section, and version rows.
- Gate summary for <batch-id> on the head you push.
- Follow-ups (foreign Bugbot findings and anything left out of scope): <follow-ups>
