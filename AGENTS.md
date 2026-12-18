# Agent rules

The file map is `docs/agent-map.md`. Bank and gate rules are `docs/validator-cheatsheet.md`. Content batches start from `docs/agent-briefs/content-batch-template.md`. This page is the rules those docs must keep.

**This file is the single source of truth for coding-agent rules.** A brief says "follow AGENTS.md" and adds only what is specific to the job: the goal, the files and symbols to read, the scope, and the states to self-review. Every rule here applies unless the brief explicitly overrides it. New standing rules are added here (and to `docs/agent-map.md` or the content batch template where relevant), never only in a brief.

## Mission: gap-free coverage

Skill Tree's goal is an effectively gap-free undergraduate education, on the way to cataloging and curating all of human knowledge. Be pedantic: every topic a real course teaches gets a skill.

- **Coverage, not counts.** Build a course from the real syllabus, the full lecture schedule, and the discussion, homework, lab, and exam topics. Every item there maps to at least one skill, or is recorded as covered by a named existing skill. A count target is never a reason to stop.
- **Coverage table.** Every onboarding or expansion PR includes a table from each syllabus or lecture item to its skill ids, with no blank rows. List anything deliberately left out and why.
- **Size check.** A full-semester course usually lands near EE 105 (115 skills in 18 boxes). If a course comes in well under that, the PR explains which part of the schedule is genuinely smaller. "About 50" is not enough.
- **Borrowed skills count only once.** Skills owned by another course don't fill gaps in this one; check what the course teaches that nobody else owns yet.

## Model

Every Skill Tree job, code or content, runs on the best Grok model available. Never pick a cheaper or faster model to save tokens, especially for student-facing content. Save tokens through tighter orientation and tooling instead (Isaac, Dec 16).

- **Current standard (Isaac, Dec 17):** Until Grok 4.8 drops, run all UI and non-content PRs on `grok-4.7` with `reasoning_effort: "high"`, `fast: false`, and `context: "256k"`. Hold all content PRs and content audits until Grok 4.8 is out, then run a 3-way side-by-side comparison (`4.8 high` vs `4.8 extra high` vs `4.7 high`, or the matching effort tiers) on the same small content PR to evaluate quality for the price.

## Engineering standard

Treat this codebase as enterprise-grade. Never cut corners to finish faster (Isaac, Dec 16).

- Write readable code: clear, descriptive names, small single-purpose functions, and no clever one-liners that hide intent.
- Keep code organized: put new code in the module that owns that feature, follow the existing file layout, and reuse shared helpers instead of duplicating logic.
- Document as you go: give each new or changed public function a short doc comment saying what it does, its inputs, and its result, and add a comment wherever the reason for a choice isn't obvious. Update `docs/agent-map.md` when you add a file or move a symbol.
- Think before writing: the PR body explains the design choice and the alternatives you rejected, in plain words.
- Leave no debris: no dead code, commented-out blocks, stray logging, TODOs without an issue number, or unused files.
- Every behavior change comes with a test for it.

## Finishing a pull request

- End every pull request body with an **Agent notes** section of three short bullets: what was easiest to find or do, what was hardest to understand from an agent's point of view (a missing map entry, a confusing file, a tool that misbehaved), and one concrete change to the docs or tools that would have saved calls. Dwight collects these weekly and turns them into doc and tool fixes (Isaac, Dec 16).
- Do not merge. When the latest head is Bugbot-clean, report the pull request number, the head sha, the states × disruptions table, and any measured numbers to the manager who briefed you.
- Deliver the best result for the fewest tokens without weakening correctness: reuse shared helpers, run targeted tests only, and do not commit logs or verbose output, run `npm install`, or poll.
- Changes to `public/skilltree/index.html` `?v=` tokens never run in parallel with another open pull request that also bumps them.

## Content versus tests

Tests never overlap content. Real-content tests keep structural invariants only: every prerequisite exists, the graph has no cycle, master leaves 0 skills at Level 2, and every Level 2 extra is a real outside prerequisite. Planner behavior is tested on a synthetic graph built inside the test, with no live skill id, name, or count.

A correct content pull request that cannot pass a gate is a tooling bug. Report it. Do not patch the validator, the tests, or the shared tools in the content pull request.

Content pull requests never edit UI, CSS, JS, Puppeteer tests, or shared tooling, including `skilltree/validate_bank.py`, `tools/skilltree-content/validate_bank.py`, `public/skilltree/tests/test-merge.js`, `write_batch_docs.py`, and `run_gates.py` timeouts. They run only:

```bash
python3 tools/skilltree-content/build.py
python3 tools/skilltree-content/run_gates.py --batch <id> --summary --no-browser
```

and the batch verifier. The gate command runs in the foreground. Do not start it under tmux and poll. A browser-suite failure is out of scope.

Round-4 `preview` targets are other live skill ids. There is no per-leaf allowlist.

## Pre-push self-review

Before every push, put a states × disruptions table in the pull request. States are the modes and data shapes the change touches. Disruptions are reload, a second tab, timeout, a failed save, a late async reply, and a second call. Each cell is the outcome. Add a test for any surprising cell.

For each new toggle, mode, or lifecycle path, note what it tears down and what a second call, a reload, or a hidden document does. Add one second-call test.

## Run budget

Start orientation with the symbol index and context packer instead of raw `rg`/`sed`/`awk` or multiple file reads (#361, #369):

```bash
# Find symbols or fetch exact line-numbered bodies in one call:
python3 tools/skilltree-content/index_symbols.py --lookup <sym1> <sym2>
bash tools/skilltree-content/context_pack.sh <file.js:sym1> <sym2>
bash tools/skilltree-content/show.sh <file> <function> [max_lines]   # warns on stderr above 150 lines

# Scoped search (path required; banks/ and explainers/ refused unless --allow-wide; capped at 40 matches):
bash tools/skilltree-content/find.sh <pattern> <path> [path...]

# Enforce the 3-screenshot cap across shells:
bash tools/skilltree-content/screenshot_cap.sh

# Concise summary output (full transcript written to a temp log):
bash tools/skilltree-content/ui_test.sh '<regex>' [--verbose]
bash tools/skilltree-content/wait_bugbot.sh <sha> <pr>
```

- Pull the brief's named symbols in one `context_pack.sh` call (or `show.sh` once per symbol) and start editing within about 15 tool calls. Do not re-read a range, a file you just edited, or `skilltree.js`, and do not survey the repo first (#344, #361).
- Never start a dev server or static server by hand. `ui_test.sh` starts and stops its own (#344).
- Run `wait_bugbot.sh`; do not read its source (#344).
- `find.sh` requires a path under `public/skilltree`, `tools`, `docs`, `skilltree`, `scripts`, or `src`. Never glob the repo root.
- `git diff --stat` or `git diff -U0 | head -60`. No whole diffs and no process lists.
- UI tests go through `bash tools/skilltree-content/ui_test.sh`, targeted, never the full gate or browser suite. Do not rerun a timed-out suite by hand. No debug logging. At most 3 screenshots (tracked by `screenshot_cap.sh`). `timeout 60` on every ad-hoc browser or Puppeteer script.
- Reproduce an audio bug only with `node public/skilltree/tests/test-music-render.js` or `node tools/space-music/render.mjs`.
- Merge `origin/main` once, immediately before the final `bash tools/skilltree-content/wait_bugbot.sh <sha> <pr>`.
- `bash tools/skilltree-content/bump_tokens.sh` once, on the final commit. Do not hand-edit `?v=` tokens in `public/skilltree/index.html`. If `bump_tokens.sh` would change that file and the task says to leave it untouched, do not commit the token change.

- `public/skilltree/tree-shape.json` is Isaac's hand-made export from the Ginkgo tree editor. Never edit its values (trunk, limbs, shoots, twigs) unless the task explicitly says to (Isaac, Dec 16, after #351 changed his limb proportions). Fix how things look in the renderer, or ask. Tests must not depend on the real shape's values; use small fixture shapes. Isaac's new exports are committed directly to main by the manager (the file plus `bump_tokens.sh`), with no agent or PR; if main moved under your branch, merge it rather than reverting the shape. Docs-only edits to the agent docs (`AGENTS.md`, `docs/agent-map.md`, `docs/agent-briefs/`, `docs/batch-starter.md`, `docs/skill-tree-content-SOP.md`) are also pushed directly to main by the manager, with no agent, PR, or Bugbot (Isaac, Dec 16).

## Performance

- Static views run zero animations. While a quiz, exam, results/review screen, or the dashboard/profile is open, `document.getAnimations().filter(a => a.playState === 'running')` must be empty: no infinite CSS keyframes, transitions left running, or rAF loops behind it (Isaac, Dec 15). Any change to those views or to the tree's animations keeps the UI test that asserts this passing, and a new view gets the same assertion.
- Prefer unmounting large surfaces that are not visible (for example the tree while a quiz is open) over hiding them with CSS (Isaac, Dec 15).
- Do not build large DOM until it is needed (Isaac, Dec 16). Any surface with many elements (roughly 100+), such as popups, modals, scope lists, collapsed sections, or off-screen lists, is built when the user first opens or expands it, not at page load, and is released again if it is large and closed. Tests open or expand the surface before querying its rows instead of relying on hidden pre-built DOM.
- Cache intelligently so lazy building stays fast (Isaac, Dec 16). Cache fetched data and computed results (parsed JSON, layout, derived lists) in memory, keyed so they invalidate when the inputs change, so reopening a surface rebuilds DOM from cached data without refetching or recomputing. Prefetch or warm the cache during idle time when a surface is likely to be opened soon. Keep caches bounded, and do not keep detached DOM alive as a "cache".

## Bugbot

There is no round cap. On `FINDINGS`, fix and run `wait_bugbot.sh` again until the latest head is clean. Stop on `TIMEOUT` or `TOO_LARGE` (exit 3). A finding in a file you did not author that arrived via merge: reply `out of scope, arrived via merge`.

Before pushing, check the touched areas:

- A re-render does not leave a stale mode, selection, or error. Sync accepts a legacy shape and does not clamp-overwrite a newer record. Never save defaults before data is ready, especially `is_public`. In-flight saves are generation-checked, and a check after `await` drops a stale reply. Errors clear on restart. Test a failed load and a load that returns before data is ready.
- Layout at 390×600, including z-index. `#panel` and chrome changes run the tour tests at about 600px height and at phone width.
- `AudioContext`, oscillators, and the gesture that starts them: what a second call, a reload, and a hidden document tear down.
- Pointer, wheel, and widget-key routing share a lookup key. A canvas transition commits with the model. Hit testing uses drawn geometry, scale, and paint order (topmost wins), never culling bounds, and is tested on a large or scaled item. A new size or scale also scales hit pads, culling, glow, and fit bounds.
- File load finishes before the catalog is treated as ready. Parser tests cover an empty, doubled, trailing, and nested delimiter.
- Supabase grants are explicit and caps fail closed.
- Figures match the stem's direction, angles, distance order, and submerged fraction. No label sits on a body. Formulas use explicit parentheses. A corrected bank claim updates the `skills.json` summary.
- A change to `write_batch_docs.py` is run in all three modes (no `--batch`, a ready batch, and a partial batch).
