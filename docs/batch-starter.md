# Content-batch starter

A short pack for an agent writing one content batch for Elytraflight's Skill Tree. The rules live in `docs/skill-tree-content-SOP.md`. This file is the order of work. The batch plan wins if a prompt disagrees with it.

Read `docs/agent-map.md` first. It is the list of exact paths. Do not search the repo to find a file that the map names. Then read `docs/validator-cheatsheet.md`. It is the schema, id, quota, preview, figure, reference, KaTeX, video, and `write_batch_docs.py` rules. Do not open validator or gate source.

## Onboarding a course

The goal is gap-free coverage (AGENTS.md, Mission): map every syllabus, lecture, discussion, homework, lab and exam topic to a skill and include the coverage table in the PR. Never stop at a skill count.

These stand for every coming-soon course, before the first question bank.

- Content batches never edit tests. `run_gates.py` rewrites `docs/catalog-snapshot.json` from the skill graph and `skilltree/collections.json`. Commit that file. `test-content.js` checks structure (every box has a title, every skill is in a box, prerequisites resolve, course labels match the allowlist pattern) and that the snapshot still matches. Add a new course's `tab_title` to `tools/skilltree-content/reference_allowlist.txt`. Do not add the id to a test.
- Do not leave a box of two or three skills. Merge it into a neighbor box unless the syllabus truly separates them. Boxes hold about 5–8 skills.
- After a Bugbot fix, re-run `run_gates.py --batch <id> --no-browser --summary` only for the batch ids the fix touched. Run the browser suite once per pull request, and only if a changed path is not content.

## Reminders

- Recommended video: follow SOP section 14. Search YouTube with `python3 tools/skilltree-content/yt_search.py "<query>"`, not Google. Try at least three queries before giving up: the exact skill name, the plain-words concept, and the topic plus a trusted channel (3Blue1Brown, Steve Brunton, MIT OpenCourseWare, Stanford Online / Boyd, Khan Academy, Brian Douglas, Visually Explained, Gilbert Strang). A lecture segment is fine via `start`. If nothing fits, use a parent-concept video and label it in `title`. Hard rule: reject a video that mainly teaches a different skill in the tree, including when its title names that other skill. When the field is omitted, the pull request body lists the queries tried.
- Pedagogy: follow the SOP pedagogy section for clear wording and direct continuity. Do not restate it here.
- Ordering questions: adjacent steps must be real dependencies, not interchangeable; note the check in the batch self-review. See the SOP.
- Diagrams: only where that item needs one, and labeled for it; note which items got diagrams and why in the self-review. See the SOP.
- Reverse wiring: SOP section 4. A course box holds only skills that course teaches, and every onboarding also adds those skills as prerequisites of existing skills in other courses where the dependency is real.

## Cloud-agent environment, search, and merge

First step: `bash tools/skilltree-content/agent_bootstrap.sh`. It installs sympy and numpy when `import` fails, and KaTeX 0.16.47 under `/tmp/katex-home` when that copy is missing. It also installs scipy when that import fails, and puppeteer-core under `public/skilltree/tests` when `node_modules/puppeteer-core` is missing. It does not install npm packages at the repo root. `--box <box-id>` prints that box's skills and which of them are in the grandfather `skills` list (`none` when there are none).

The checkout is `/agent/repos/elytraflight-website`. Start with `git fetch origin main && git merge --ff-only origin/main`.

`skilltree/collections.json` is `{version, boxes:[{id, title, skills, ...}]}`. The grandfather key is `skills`. A skill goes in a course or subject box only if that course's materials explicitly teach it, so selecting a course shows only what the course teaches. Prerequisites outside the box are normal and expected, especially with vertically stacked courses; they show as starred outside prerequisites. Never copy a prerequisite into a box to make it self-contained. The full rule is in `docs/skill-tree-content-SOP.md`.

A missing sympy install fails the first generator or verifier on a fresh VM. Do not run `npm install` or `npm ci` at the repo root for content work. That is the Vite app. `katex_check.cjs` already searches `/tmp/katex-home/node_modules/katex`.

Do not commit `__pycache__` or `node_modules`. Before committing: `rm -rf skilltree/__pycache__ tools/skilltree-content/__pycache__`.

Search with `bash tools/skilltree-content/find.sh <pattern> [path...]`. With no paths it searches only `skilltree/`, `tools/skilltree-content/`, `docs/`, and `public/skilltree/`, and it prints at most 40 lines. Do not run a repo-wide grep. Do not search the web unless the brief asks. The published catalog file name is in `public/skilltree/manifest.json`.

Iterate with the slice generator and verifier. On the candidate, run `python3 tools/skilltree-content/run_gates.py --batch <batch-id> --docs --summary` once. See Gates for the `--docs` rewrite and the summary table. A content-only pull request skips Puppeteer; one short smoke check is enough.

After pushing, run `bash tools/skilltree-content/wait_bugbot.sh <head sha> <pr>` in that same run and do not end the run until it returns. Always pass the PR number. On `TOO_LARGE` (exit 3) do not merge; stop and report to the owner. `mergeStateStatus` stays `BLOCKED` / `REVIEW_REQUIRED` because the `main` ruleset requires an approving review. Merge only on `CLEAN`, `SKIPPED`, or `SKIPPED-CLEAN`, with the gates passing and the pull request mergeable: `gh pr merge <n> --squash --admin --match-head-commit <sha>`. Without `--admin` the merge fails. On `FINDINGS`, fix and wait again, with no round cap, until the latest head is clean. Recurring catches: invalid symbolic sample ranges, non-unique order chains, ambiguous wording, a prompt name that differs from the graded name (`K_p` vs `Kp`), and over-strong claims.

Mechanical bank edits (small, predictable, scripted changes across existing banks, e.g. normalizing a field value, with no new questions or wording changes) skip Bugbot: merge with `--squash --admin --match-head-commit <sha>` once `run_gates.py --summary` passes and the PR is mergeable, and say "Bugbot skipped: mechanical bank edit" in the PR body. Bugbot still runs for code, tooling and new or reworded content.

## Read in this order

Read `docs/agent-map.md` first. Then read each file below once. Do not re-read a file you have already read, and do not re-read a file you just edited. Do not search the web unless the brief asks.

1. `docs/agent-map.md`. Paths and rebuild commands.
2. `docs/validator-cheatsheet.md`. Every bank, explainer, and gate rule, with the error and the fix. Do not open `skilltree/validate_bank.py`, `tools/skilltree-content/validate_bank.py`, `write_batch_docs.py`, or the dedupe, reference, figure-bounds, video, deep-quota, or KaTeX sources.
3. The batch plan for this subject: `docs/nlo-content-batches.md` or `docs/me132-content-batches.md`. It is the skill list and the scope.
4. `docs/skill-tree-content-SOP.md`, including the brief template in section 12.
5. The newest brief in `docs/briefs/` for the shape of a generated brief. Briefs are generated. Do not edit them by hand.
6. `docs/notation.md` for every area the skills and their prerequisites touch. Add new symbols in the same change.
7. `docs/sources.md` for licenses. Sources are authoring metadata. Learner-facing text never names a reader, textbook, notes, slides, professor, university, week, lecture, homework, or a source chapter. A class name appears only in the course selection tab.
8. Copy `tools/skilltree-content/eecs127_eb1_gen.py` and `skilltree/verify_eecs127_eb1.py` as the generator and verifier. The verifier must not import the generator. Do not copy `nlo_nb2_gen.py`, `skilltree/verify_nlo_nb2.py`, or any `batch2a` / `batch2b` file. `banklib.py` and `verify_harness.py` are the helpers those files already use. Their signatures are in the cheat sheet.
9. The coming-soon records for this batch in `skilltree/skills.json`. Do not edit `public/skilltree/tests/`.

## Helpers

`Bank` in `tools/skilltree-content/banklib.py` writes `skilltree/bank/<id>.json`. Field lists and the error each mistake raises are in `docs/validator-cheatsheet.md`.

- `mc`, `num`: four-option multiple choice, and a nonzero numeric answer with a unit and relative tolerance 0.02.
- `sym(rnd, prompt, answer, variables, explanation, alternates=...)`: symbolic. `variables` is `{name: (min, max)}`. The answer is a plain expression in those names, and it must use every name. `alternates` are equivalent forms. Do not use `e` or `E` as a variable, and do not use a function name (`sqrt`, `abs`, `exp`, `ln`, `log`, `sin`, `cos`, `tan`).
- `order(rnd, prompt, steps, explanation)`: steps in the correct order. The quiz shuffles them.
- `find_error(rnd, prompt, steps, flaw, explanation, reasons=..., correct_reason=...)`: `flaw` is the 0-based index of the one wrong step. Vary `flaw` across the batch: put it in an early or middle step at least as often as the last, make it a subtle, plausible slip rather than an obvious contradiction of the stem, and let later steps follow from it consistently.
- `multi(rnd, prompt, options, correct, explanation)`: `correct` is every correct index. Grading is all-or-nothing.
- Round 4 needs `preview`, a list of other live skill ids. The id is in the graph and is not the skill itself. It does not have to be a descendant, and there is no per-leaf allowlist in `skilltree/validate_bank.py`.
- `save_explainer(sid, title, sections)` writes `skilltree/explainers/<id>.json`. Sections are idea, key equations, worked example, pitfalls, where this leads. 250–500 words, at least one figure, and the worked example uses none of that skill's quiz numbers.

`deep_quota(n)` is `ceil(3n/12)`, at least 25% rounded up. A 12-question bank needs at least 3 questions of type symbolic, order, error, or multi.

`skilltree/verify_harness.py` loads banks, checks every numeric answer against values computed in the batch verifier, checks every symbolic key with SymPy, and prints `0 mismatches`. Pass the loaded banks to `finish`. Answer formulas stay in `skilltree/verify_<batch>.py`. Do not import the generator.

Figures come from `tools/skilltree-content/templates.py`. Alt text does not reveal the answer. Aim for a figure on at least three quarters of the questions.

## Gates

While fixing, run the batch verifier and any check the edit can break:

```
python3 tools/skilltree-content/<batch>_gen.py
python3 skilltree/verify_<batch>.py
```

The rule each gate enforces, and the usual fix, is in `docs/validator-cheatsheet.md`. Do not open the gate sources to interpret a failure.

On the candidate you intend to push, run once:

```
python3 tools/skilltree-content/run_gates.py --batch <id> --docs --summary
```

`--summary` is the gate output to read. It runs the same gates, writes the same `docs/gates/<id>.json`, and prints a pass/fail table. When a gate fails, it also prints that first failure's last 30 lines. Omit `--summary` only when you need every gate's one-line detail.

That command first rewrites `docs/catalog-snapshot.json`, then runs the build, schema, video URL, reference, graph, domain, deep-quota, dedupe, numeric verifier, figure bounds, strict KaTeX, test-content, test-merge, and test-migrate gates. Commit the snapshot with the content. A content-only diff still runs those gates, including schema validation, the no-source-references gate, the 25% deep-type quota, dedupe, and the reference checks, and skips the full Puppeteer suite. The suite runs when any changed path is not content, including app or UI code (`public/skilltree/*.js`, `*.css`, `*.html`) or the app or build code. `docs/catalog-snapshot.json` is content, so a snapshot-only diff does not run the suite. `--browser` forces it. `--no-browser` skips it. The browser suite tests the app on a frozen fixture, not the batch. Run it once per pull request, and only if a changed path is not content, never once per batch id. On a pull request with several batch ids, pass `--no-browser` for every id. Without `--summary`, the command prints that decision. With `--summary`, a skipped suite is a `SKIP` row. There is no separate CI workflow for content; this runner is the gate. `--docs` regenerates the changelog, the brief, and the report, and rewrites all of `docs/content-versions.json` from every `docs/batches/*.json`. A large diff, including pre-existing `bjt-ss` duplicate rows, is expected and is not a regression. After a text-only review fix, run only the focused check for what changed, not the full gate run again. Run the full command again only if the later edit is not content-only.

## Generated files

`tools/skilltree-content/build.py` writes hashed files:

- `public/skilltree/banks/`
- `public/skilltree/explainers/`
- `public/skilltree/skills.<hash>.json`
- `public/skilltree/collections.<hash>.json`

Never grep or glob those directories, or the whole repo. `.rgignore` excludes them. Search the source banks in `skilltree/bank/` and `skilltree/explainers/`, and search specific source directories.

## Deep-type quota

At least 25% of the bank (`deep_quota(n)`) is symbolic, ordering, find-the-error, or multi-select. `deep_quota_gate.py` fails a bank under that line. SG-063 ([#55](https://github.com/isaacElytraflight/elytraflight-website/issues/55)) is complete and closed. `skilltree/deep_quota_grandfather.json` stays, and its `skills` list is empty. Keep the file and the gate. Do not add ids.

## Dedupe

`dedupe_gate.py` compares this batch's names, synonyms (`owns` or `synonyms`), and summaries with every other skill. A warning means the skill is probably already in the graph. Reuse it, split a neutral core from a domain application, or record the resolution in `docs/dedupe-decisions.json`. The batch report points at that decision.

## Review and merge

Use the repository's Cursor Bugbot review. Do not start a paid reviewer. The rule for people is in `CONTRIBUTING.md`.

After the pull request is open, wait in the same run. Do not end the run until this command returns. Always pass the PR number:

```
bash tools/skilltree-content/wait_bugbot.sh <head sha> <pr>
```

It polls `gh api repos/isaacElytraflight/elytraflight-website/commits/<sha>/check-runs` every 30 seconds for up to 30 minutes, and each poll also checks issue comments for `BUGBOT_TOO_LARGE_TO_REVIEW`. It prints one line: `CLEAN`, `FINDINGS`, `SKIPPED`, `SKIPPED-CLEAN`, `TIMEOUT`, or `TOO_LARGE`. With a pull request number it adds that check's title, the first 500 characters of its summary, and the inline review comments on that sha.

Merge only on `CLEAN`, `SKIPPED`, or `SKIPPED-CLEAN`, and only when the gates passed and the pull request is mergeable. Pass that head sha:

```
gh pr merge <n> --squash --admin --match-head-commit <sha>
```

The repository deletes the head branch. `CLEAN` means the check finished with no findings. `SKIPPED` means the check completed as skipped. `SKIPPED-CLEAN` means this head was skipped because no file changed since the last review, and that review succeeded. It is mergeable on the same terms as `CLEAN`. A check-run result that says the pull request is too large to review is `FINDINGS`, not `CLEAN`, `SKIPPED`, or `SKIPPED-CLEAN`. `TOO_LARGE` (exit 3) means Bugbot posted that the pull request is too large and created no check-run. Do not merge. Stop and report to the owner.

On `FINDINGS`, fix them, push, and run `wait_bugbot.sh` again. There is no round cap: keep fixing until the latest head is clean. A text-only fix does not need another full gate run. If the line is `TIMEOUT` or `TOO_LARGE`, do not merge. Stop and report the result to the owner. A finding in a file you did not author that arrived via merge: reply `out of scope, arrived via merge`.

Mechanical bank edits (small, predictable, scripted changes across existing banks, e.g. normalizing a field value, with no new questions or wording changes) skip Bugbot: merge with `--squash --admin --match-head-commit <sha>` once `run_gates.py --summary` passes and the PR is mergeable, and say "Bugbot skipped: mechanical bank edit" in the PR body. Bugbot still runs for code, tooling and new or reworded content.

If the pull request is not mergeable because of conflicts, merge the base branch in, regenerate the generated files, re-run the gates, and wait for Bugbot again. That counts as a fix round.

Outside contributors do not self-merge. Branch protection on `main` uses a ruleset with an admin bypass (see `docs/branch-protection.md`), so this self-merge path keeps working.

## Efficiency

- Read `docs/agent-map.md` first, then `docs/validator-cheatsheet.md`. Do not open validator or gate source. Do not re-read a file you just edited, a range you already printed, or `skilltree.js`. Read a function once with `bash tools/skilltree-content/show.sh` and name the function, not a line number. See Working habits below.
- Never grep or glob over `public/skilltree/banks`, `public/skilltree/explainers`, or the whole repo. Use `bash tools/skilltree-content/find.sh <pattern> <directory>` with an explicit directory: `public/skilltree` for the app, `skilltree/` or `docs/` otherwise.
- Review a change with `git diff --stat` or `git diff -U0 | head -60`. Do not print a whole diff or a process list. UI tests go through `bash tools/skilltree-content/ui_test.sh`, targeted only. A content batch does not run the full browser suite. Do not rerun a suite that timed out. At most 3 screenshots. `timeout 60` on every ad-hoc browser script. No debug logging.
- Do not search the web unless the brief asks.
- Use the shared helpers. Do not paste a new bank writer or numeric-check loop.
- Focused tests while working, then one `run_gates.py --batch <id> --docs --summary` at the end. Read that table, not a full gate log.
- Run the browser suite once per pull request, and only if a changed path is not content. Never once per batch id. Content gates still run for every batch id. Content batches never edit tests.
- After pushing, run `wait_bugbot.sh <head sha> <pr>` in the same run and do not end the run until it returns. Always pass the PR number. On `TOO_LARGE` (exit 3) do not merge; stop and report to the owner. Mechanical bank edits skip this wait; see Review and merge.
- Commit no scratch files, terminal logs, or screenshots from the run.
- One short browser smoke check on every pull request, content or UI: load the tree, open one changed skill, and take 1–2 screenshots. That check is not the full browser suite.

## Working habits

These come from measured batch transcripts (EB1 read 43 files before its first write; EB2, with the cheat sheet, read 24 but re-read its own generator 14 times).

- Keep a short scratch note (in your head or a file you don't commit) of each file's structure the first time you read it: function names, line ranges, field names. Work from the note instead of re-reading.
- Your own generator is the worst offender. Write it in whole-skill blocks from the start, then edit one function or one skill block at a time with targeted replacements. Read back only the region you changed, never the whole file.
- When a gate fails, read only the failing message and the cheat sheet row for it. Open the gate source only if the cheat sheet doesn't explain the error.
- After a fix that only touches wording (no ids, numbers, or structure that gates check), re-run only the focused check (for example the bank validator or KaTeX check for that skill), not the full gate suite.
- Copy the newest batch's generator and verifier as the template (currently `tools/skilltree-content/eecs127_eb1_gen.py` and `skilltree/verify_eecs127_eb1.py`), and don't read older batch generators.
- Owners: when a transcript review finds a new repeated waste, add a line here so every agent gets it, not just the next brief.

## Video backfill

For data-only PRs that add `video` to existing skills (SOP §14). These run only the schema and video checks below: no full gates, no Bugbot.

- Skills still missing a video (source of truth is `skilltree/skills.json`, a dict with a `skills` list):
  `python3 -c "import json;[print(s['id'],'|',s.get('name','')) for s in json.load(open('skilltree/skills.json'))['skills'] if 'video' not in s]"`
- Search: `python3 tools/skilltree-content/yt_search.py "<query>" --n 8` prints `id | title | channel | duration`. Run at least 3 queries per skill (exact skill name, plain-words concept, topic plus a trusted channel) and list the queries in the PR for any skill left without a video.
- Embed check, required for every new link (must print 200):
  `curl -s -o /dev/null -w '%{http_code}\n' "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=<id>&format=json"`
- Field shape is in docs/validator-cheatsheet.md. Never set `endorsed`; only Isaac does.
- After editing the draft: `python3 tools/skilltree-content/build.py`, then `python3 tools/skilltree-content/video_gate.py`.
- Behavior tests in `public/skilltree/tests/test.js` load a frozen fixture, not the live catalog. Content batches do not edit that file or `test-content.js`. `test-content.js` derives playable and coming-soon counts from the graph. The committed course and box list is `docs/catalog-snapshot.json`, which `run_gates.py` rewrites.
