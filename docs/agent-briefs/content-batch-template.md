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

No CSS, JS, `index.html`, `test.js`, `write_batch_docs.py`, or `run_gates.py` edits. Do not edit `skilltree/deep_quota_grandfather.json`.

## Gates and commands

- Every `run_gates.py` run passes `--no-browser`, runs in the foreground, and is read once. Do not start it under tmux and poll. Example: `python3 tools/skilltree-content/run_gates.py --batch <batch-id> --no-browser --summary`
- A browser-suite failure on this PR is out of scope. Report it. Do not debug it and do not fix it.
- Never change `run_gates.py` timeouts. Never add a debug `console.log`.
- Prefix any ad-hoc browser or screenshot command with `timeout 60`.
- Run `bash tools/skilltree-content/bump_tokens.sh` once, on the final commit only.
- Merge `origin/main` at most once, immediately before the final `wait_bugbot.sh`. Do not merge main in the middle of a Bugbot loop. Use `tools/skilltree-content/sync_main.sh` when available.
- Run `bash tools/skilltree-content/wait_bugbot.sh <sha> <pr>` in the foreground and wait until it returns. `SKIPPED-CLEAN` is clean. Stop on `BUGBOT_TOO_LARGE_TO_REVIEW` or `TIMEOUT`.
- A Bugbot finding in a file you did not author, including one that arrived via merge: do not edit it. Reply on the thread with `out of scope, arrived via merge`, list it as a follow-up, and stop.
- No force-push and no rebase. No deploy, no SQL, and no secrets. Do not merge.

## Standing content rules

- Each bank has 12 questions in 4 rounds (3 questions in each of rounds 1–4).
- Deep quota: at least 25% of the bank (`deep_quota(n)`, `ceil(3n/12)`) is symbolic, ordering, find-the-error, or multi-select. A 12-question bank needs 3. Do not add ids to `skilltree/deep_quota_grandfather.json`.
- Each explainer has five sections (The idea, Key equations, Worked example, Pitfalls, Where this leads), at least one figure, and a `video` link on the skill. Never set `endorsed`.
- Learner-facing text is original and copyright-safe. Do not copy or closely paraphrase a textbook, reader, slides, homework, exam, or solution.
- Prerequisites are listed on the skill and are enough for the bank. Each question stem is self-contained: it states the values it needs and does not refer to another question.
- The verifier is independent: `skilltree/verify_<batch-id>.py` does not import the generator, and it prints `0 mismatches`.
- Before the final push, walk the content rows of the pre-push checklist in `docs/agent-map.md` (FIG, stem parentheses, summary sync).

## Deliverables

- Banks, explainers, graph rows, generator, verifier, and the generated brief, report, changelog section, and version rows.
- Gate summary for <batch-id> on the head you push.
- Follow-ups (foreign Bugbot findings and anything left out of scope): <follow-ups>
