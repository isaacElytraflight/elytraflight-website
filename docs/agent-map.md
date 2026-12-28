# Skill Tree agent map

Read this file once before opening anything else. Then open only the path you need. Search with `bash tools/skilltree-content/find.sh <pattern> [path...]`. Do not grep the whole repo.

A content batch reads `docs/validator-cheatsheet.md` next. That page is the bank, explainer, and gate rules. Do not open `skilltree/validate_bank.py`, `tools/skilltree-content/validate_bank.py`, `run_gates.py`, `write_batch_docs.py`, or a gate module to learn a rule.

## Content versus tests

Tests never overlap content. A correct content pull request that cannot pass a gate is a tooling bug: report it, and do not patch the validator, the tests, or the shared tools in that pull request. Content pull requests never edit UI, CSS, JS, Puppeteer tests, or shared tooling, including `skilltree/validate_bank.py`, `tools/skilltree-content/validate_bank.py`, `public/skilltree/tests/test-merge.js`, `write_batch_docs.py`, and `run_gates.py` timeouts. They run only `python3 tools/skilltree-content/build.py`, `python3 tools/skilltree-content/run_gates.py --batch <id> --summary --no-browser` in the foreground (no tmux polling), and the batch verifier. A browser-suite failure is out of scope.

Real-content tests keep structural invariants: every prerequisite exists, the graph has no cycle, master leaves 0 skills at Level 2, and every Level 2 extra is a real outside prerequisite. Planner behavior is tested on a synthetic graph built inside the test, with no live skill id, name, or count. Round-4 `preview` ids are other live skills. There is no per-leaf allowlist.

## How to orient

The standing how-to is **How to orient** in `AGENTS.md`. Use that section; this is the short form.

- The brief names the exact files and symbols. Pull those with one `context_pack.sh` call (or `show.sh` once per symbol), then start editing. Do not survey the repo first, and do not re-open a symbol you already read (#344, #361).
- `find.sh` needs a path. For the app, the path is `public/skilltree`. For banks and docs, pass `skilltree/` or `docs/`. Never glob the repo root.
- Never start a dev server by hand; `ui_test.sh` starts and stops its own. Run `wait_bugbot.sh`; do not read its source.
- UI checks go through `ui_test.sh` with a test-name regex. Run `ui_test.sh --all` at most once, on the final head. A timeout is final. Put `timeout 60` on every ad-hoc Node command, browser or not. Take a screenshot only of the state under review; `screenshot_cap.sh` enforces the cap.
- Merge `origin/main` once, immediately before the final `wait_bugbot.sh`. `bump_tokens.sh` runs once, on the final commit.

## UI

The live sidebar is the to-do list (`#todoBook`), the course scope picker, and the skill panel (`#panel`). Edit the three served files. No generator writes them.

App/UI-only change: targeted SKILLTREE_GREP test; no content batch.

| Path | What it is |
| --- | --- |
| `public/skilltree/index.html` | Served page. Sidebar markup: `#todoBook`, `#panel`. Edit in place. |
| `public/skilltree/garden/` | Opt-in Bliss Garden 3D preview. Isolated from the live tree. Spec: `docs/bliss-garden-3d-spec.md`. |
| `public/skilltree/admin.html` | Owner admin console. Loads `admin-chart.js` then `admin.js`. |
| `public/skilltree/admin.js` | Admin dashboard, including tutor spend and active-tutor charts (`chartPlot`, `chartSvg`). |
| `public/skilltree/admin-chart.js` | Nice y-axis scales and tick labels (`chartScale`, `formatChartTick`) for the admin charts. Dual export for the node unit test. |
| `public/skilltree/skilltree.js` | Bootstrap, loaded last: `BASE_URL` and `init()`. Feature code lives in the `skilltree-*.js` modules below. |
| `public/skilltree/skilltree.css` | Served layout for the sidebar, tree, and panel. Edit in place. |
| `skilltree/app/template.html` | Offline demo page, including the `#panel` sidebar. Not what the site serves. |
| `skilltree/app/parts/p3_js_a.js` | Demo script, first half (storage, tree, quiz). The site does not load this file. |
| `skilltree/app/parts/p4_js_b.js` | Demo script, second half (stats, panel refresh, import). The site does not load this file. |
| `skilltree/app/parts/p1_css.html` | Demo CSS fragment for the same panel. |
| `skilltree/app/parts/p2_body.html` | Demo body, including the `#panel` aside. |
| `skilltree/app/parts/p2b_simcore.html` | Demo learning-plan simulator script. |
| `skilltree/app/parts/p1k_katex.html` | Demo KaTeX, inlined for offline math. |
| `skilltree/app/build_app.py` | Rebuilds the demo only. |

**Cache bust.** `index.html` loads each `skilltree*.js?v=<hash>` and `simcore.js?v=<hash>`. Any PR that changes one of those scripts must set its `?v=` to the first 8 hex characters of the file's sha256. Run `bash tools/skilltree-content/bump_tokens.sh` once, on the final commit only, to rewrite every `?v=` token. Any PR that touches `index.html` must also run `node public/skilltree/tests/test-profile-fallbacks.mjs` (under a second).

## UI work: test harness, symbol map, recipes

Run a targeted UI test with one command. It installs `puppeteer-core` if missing, starts `python3 -m http.server 5000 --directory public` if nothing answers on :5000, runs once, and prints only the result lines (and the first assertion on failure):

```bash
bash tools/skilltree-content/ui_test.sh '<test name regex>' ['<another regex>' ...]
bash tools/skilltree-content/ui_test.sh --all                 # full browser suite, 600s timeout
bash tools/skilltree-content/ui_test.sh --list [word]      # filename and full test names
```

Do not set up npm, Chrome, or the server by hand. `test.js` needs `/usr/bin/google-chrome`, the server on :5000, and `public/skilltree/tests/node_modules/puppeteer-core`. The regex is case-insensitive and matches the test name. A run takes about 4 to 14 s. An unmatched name exits 1. A timeout is final: do not rerun it. Read one function by name instead of guessing a line range:

```bash
python3 tools/skilltree-content/index_symbols.py --lookup hitAt '#ginkgoTree'
bash tools/skilltree-content/context_pack.sh public/skilltree/ginkgo-live-input.js:hitAt
bash tools/skilltree-content/context_pack.sh ginkgo-live-camera.js:frameScope
bash tools/skilltree-content/show.sh public/skilltree/skilltree-quiz.js renderQuiz
```

`--lookup` prints the file and a one-line module role. An unknown CSS id is one miss; other names in the same call still print, and the command exits 0 when any name hit. A CSS file, or any file with no indexed symbols, prints a short note and exits 0. A non-zero `ui_test.sh` run prints the failing test name and a short assertion/stack tail; the full transcript stays in the log.

**Writing a UI test.** `public/skilltree/tests/test.js` is the runner. It loads `harness.js` and the feature files below, in the original order. `node test.js` and `ui_test.sh '<regex>'` still enter through `test.js`. Add a test in the feature file for that behavior, in the phase the runner already calls. Shape: `await test('name', async () => { const p = await newPage(seed, opts); ... await p._ctx.close(); });`

| File | What it covers |
| --- | --- |
| `public/skilltree/tests/harness.js` | Shared page, fixture server, assertions. `newPage` serves `tests/fixture/`. Pass `opts.realTree` to load the live bank from the server (the fixture tree is the small frozen set; a zoom or layout check that needs the full live tree uses `realTree`). The tour is skipped unless `opts.showTour`. Each named test times out after `SKILLTREE_TEST_TIMEOUT_MS` (default 60000) and records that test's name. |
| `public/skilltree/tests/test.js` | Runner. Chrome starts after the video-gate tests. `SKILLTREE_GREP` skips other names. |
| `public/skilltree/tests/video.test.js` | Video URL gate and the recommended-video card. |
| `public/skilltree/tests/music.test.js` | Ambient music gesture and the persisted off switch. |
| `public/skilltree/tests/quiz.test.js` | Quiz rounds, sounds, queue, figures, and the quiz-open class. |
| `public/skilltree/tests/code.test.js` | In-quiz code box: lazy runner, edit/reset, mocked run, timeout, grading, night and phone layout, teardown. |
| `public/skilltree/tests/test-code-runner.js` | Node unit tests for the language-runner registry. |
| `public/skilltree/tests/progress.test.js` | Export/import merge and retired skill ids. |
| `public/skilltree/tests/tree.test.js` | Collections, header, published Ginkgo tree, and course sort. |
| `public/skilltree/tests/plan.test.js` | Learning plan, exam dates, saved plans, pace. |
| `public/skilltree/tests/load.test.js` | Base URL and the Google sign-in button. |
| `public/skilltree/tests/explainer.test.js` | Explainer modal, including the lazy explainer video poster. |
| `public/skilltree/tests/test-explainer-video.js` | Node unit tests for YouTube URL parsing and explainer video shape. |
| `public/skilltree/tests/scope.test.js` | Scope picker, university filter, shared skills, and saved scope. |
| `public/skilltree/tests/todo.test.js` | To-do notebook. |
| `public/skilltree/tests/feedback.test.js` | Feedback posts and the UI screenshots. |
| `public/skilltree/tests/focus.test.js` | Focus URL and collapsed chapters. |
| `public/skilltree/tests/measure.test.js` | Question flags and usage batches. |
| `public/skilltree/tests/dashboard.test.js` | Admin analytics and the tutor-usage dashboard. |
| `public/skilltree/tests/test-admin-chart.js` | Node unit tests for admin chart tick scaling (`chartScale`). |
| `public/skilltree/tests/test-seo.js` | Node checks for `public/sitemap.xml`, `public/robots.txt`, canonical tags on public pages, and `noindex` on admin and the tree editor. Pass `--build` to also run `npm run build` and check `build/`. |
| `public/skilltree/tests/profile.test.js` | Profile page, usernames, leaderboard fixtures. |
| `public/skilltree/tests/grid.test.js` | Grid focus and lazy grid build. |
| `public/skilltree/tests/calculator.test.js` | Graphing calculator. |
| `public/skilltree/tests/placement.test.js` | Placement walk, practice quiz, effort label. |
| `public/skilltree/tests/tutor.test.js` | Tutor chat and the discussion tree. |
| `public/skilltree/tests/tour.test.js` | Guided tour, phone chrome, and the tour on a culled Ginkgo tree. |
| `public/skilltree/tests/chrome.test.js` | Header, toolbar, contribute, panel, banner, and the Settings popup, including the location map pin and lat/lon sync, pin-centered zoom, and the night SVG ocean. |
| `public/skilltree/tests/scenery.test.js` | Ginkgo pan, ground strip, live day and night scenery, and the distant background horizon. |
| `public/skilltree/tests/ginkgo-editor.test.js` | Ginkgo editor seed tree, shoots, JSON, leaf geometry, slider, handles, and the university picker. Helpers: `ginkgo-editor-helpers.js`. |
| `public/skilltree/tests/test-ginkgo-override.js` | Node unit tests for sparse university tree-shape overrides (`universitySlug`, `applyShapeOverride`, `diffShapeOverride`). |
| `public/skilltree/tests/ginkgo-labels.test.js` | Ginkgo editor labels: automatic placement, saved anchors, zoom fade, and drag. |
| `public/skilltree/tests/ginkgo-style.test.js` | Ginkgo editor style: badges, leaf count, trunk, tree size, twigs, and legacy files. |
| `public/skilltree/tests/ginkgo-leaf-stage.test.js` | Ginkgo leaf stage: shape maps, sparkle loop, scaled hits, and legacy preview. |
| `public/skilltree/tests/ginkgo-core.test.js` | Ginkgo live tree: default flag, `?ui=ginkgo` alias, Grid fallback when assets fail or one Ginkgo script fails (Tree stays hidden, saved Tree preference is kept), progress, overview bitmap, decorative leaves attached to wood, hover, highlight links, and university shape overrides. |
| `public/skilltree/tests/ginkgo-controls.test.js` | Ginkgo Phase 4 controls: scope framing, compact course panel, grid fallback, and tour sizes. Helpers: `ginkgo-live-helpers.js`. |
| `public/skilltree/tests/ginkgo-search.test.js` | Ginkgo Phase 6 search: open, filter, select, keyboard, and lazy DOM. |
| `public/skilltree/tests/ginkgo-scale.test.js` | Ginkgo overview labels, zoom, Phase 7 scale LOD including far-LOD leaf shapes, 10k/100k stress, Phase 5 start-here at the trunk base. |
| `public/skilltree/tests/exam.test.js` | Timed exam, tab locks, load speed, review page. |
| `public/skilltree/tests/perf.test.js` | Reduced motion, static views with no running animation, decorative bitmap cache, tree park/unpark, pan redraw coalescing, university-switch lookup maps, grid teardown, open/close node and listener bounds, course-filter world reuse, overview canvas sizing, wheel and pointer pan fill of newly exposed content, zoom focus, mid snapshot leaf stacking, skill-panel recentering on the live SVG width, idle rAF, hidden-tab sparkle teardown, sparkle sway and sine fade, pan hover without `elementFromPoint`, deferred music unlock, and course-filter layout batching. |
| `public/skilltree/tests/garden.test.js` | Bliss Garden preview route, idle rAF, camera fly-overs, astronomical presets, plot planting, Professor Ginkgo sapling builder, and WebGL fallback. |
| `public/skilltree/tests/lazy.test.js` | Lazy boot: vendor and feature modules stay off the first tree paint, then load from the real trigger. Ginkgo scripts download in parallel and execute in template order. Leaflet and the land file stay off boot and load on the first Settings open. |
| `public/skilltree/tests/bench-boot.js` | Cold-boot benchmark. Median of five cache-disabled runs: DCL, FCP, tree-ready, requests, JS+CSS bytes, heap. Binds an ephemeral port by default (`bench-serve.js`); `--median` prints only the median line. |
| `public/skilltree/tests/bench-render.js` | Ginkgo render benchmark. Median of five cache-disabled runs: SVG draw, pan/zoom frame times, hover/filter latency, heap and DOM leak check. Pan and filter timings include animation-frame waits. Binds an ephemeral port by default; `--median` prints only the median line. |
| `public/skilltree/tests/bench-memory.js` | Memory and leak benchmark. Median of five runs: idle Nodes / JSEventListeners / post-GC heap, open+close latency for Grid, Scope, Search, Quiz, Calculator, Profile, Settings, and Study Plan, and cycle-1 vs cycle-5 leak deltas. Open+close latency includes Puppeteer round-trips, and Grid close uncovers Ginkgo. Idle CDP `Performance.Nodes` counts the closed shadow trees of SVG `<use>` leaves, which a light-DOM walk does not. Binds an ephemeral port by default. Without `--median` it already prints every run; `--median` prints only the median line. |
| `public/skilltree/tests/bench-hotspots.js` | Hot-spot benchmark. Median of five cache-disabled runs: idle rAF count, `elementFromPoint` count, course-filter layouts, first pan with a real mouse, separate Grid and Quiz open and close times, and CDP node counts while Quiz, Grid, and Profile cover the tree. Hover `elementFromPoint` uses a real mouse move and waits a frame, because `sampleHoverOnTree` runs on the next animation frame. Internal time limit `HOTSPOT_TIMEOUT_MS` (default 180000). `--list-metrics` prints the keys. Binds an ephemeral port by default; `--median` prints only the median line. |
| `public/skilltree/tests/bench-serve.js` | Shared bench static server. Default bind is `127.0.0.1:0`. Reuses `SKILLTREE_URL` when set. Does not inspect or kill port 5000. |
| `public/skilltree/tests/test-bench-serve.js` | Node test that the bench helper binds an ephemeral port while a holder keeps 5000, reuses `SKILLTREE_URL`, and leaves the holder up after stop. |
| `public/skilltree/tests/test-bench-hotspots.js` | Node test that `bench-hotspots.js` lists the required metrics, a second `--list-metrics` call still works, and a 1 ms `HOTSPOT_TIMEOUT_MS` fails with a time-limit error. |
| `public/skilltree/tests/test-harness-timeout.js` | Node test that a hung `harness.test` fails under its own name and a second call still runs. |

- `newPage(seed, opts)` lives in `harness.js`. `seed` is the progress object stored under `skilltree.progress.v1` (UI prefs live under `skilltree.ui.v1`). `opts`: `viewport`, `noStorage`, `dnt`, `session`, `realTree` (use the live catalog instead of the fixture), `videoPatch`, `explainerPatch`, `feedbackMode`, `eventsMode`, `eventsFail`, `flagsMode`, `dashboardBody`, `profileMode`, `profiles`, `showTour`.
- `newPage` serves the ME 132 fixture bank (`tests/fixture/`, including course `me132`), not the live bank. A check that needs live skill ids, start-here, or the full catalog passes `{ realTree: true }`.
- Helpers (read one with `show.sh` on `harness.js`): `showAll(p)`, `openSkill(p, id)`, `pickBoxes(p, ids)`, `openGrid(p, query)`, `showGrouped(p)`, `showTree(p)`, `installAudioMock(p)`, `answerQuiz(p, skill, pattern, hooks)`, `openOwnProfile(p)`, `flushMeasure(p)`, `eventRows(p)`, `sleep(ms)`.
- Requests are answered from `public/skilltree/tests/fixture/` by `serveFixture` (called from `routeRequest`). The fixture has 58 skills and 20 boxes: courses `ee105-ucb` (chapters `ee105-ch1`, `ee105-ch2`, `ee105-ch8`, `ee105-ch11`, `ee105-ch17`), `me132` (`me132/m1`, `m3`, `m4`, `m9`), `nlo-tugraz` (`nlo-tugraz/l1`, `l2`, `l12`), and textbook `am08` (`am08/ch5`, `ch8`, `ch9`, `ch99`). A test that needs a different shape patches the JSON it serves, or edits `fixture/collections.json` by hand. Do not run `fixture/build_fixture.py` for that.
- In-page debug API: `window.__skillgrove` (defined near the end of `init()` in `skilltree.js`). Members used by tests: `collections` (`selected`, `setSelected`, `scope`, `boxById`, `data`), `university` (`choice`, `visibleIds`, `migrate`), `rows` and `setRows`, `readyOrder`, `plan`, `savedPlan`, `currentSession`, `calculatePlan`, `todo` (`list`, `add`, `remove`, `move`, `queueSession`), `exams`, `qa`, `camera`, `dom`, `telemetry`, `profile`. Live Ginkgo camera and leaf copies are on `window.GinkgoLive`. Debug aliases: `calculatePlan` calls `calculateAndSavePlan`, and `showPanel` is `renderPanel` (there is no `showPanel` function).
- Screenshots: take at most 3, with a small script run from `public/skilltree/tests` against `http://localhost:5000/skilltree/`. Launch with `puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] })`. Never run Chrome from the command line (`--dump-dom`, `--virtual-time-budget`); it can hang for 10 minutes.

**`public/skilltree/sky.js`.** Live sun and moon. `SkillgroveSky.observer`, `setObserver`, `clampLat`, `clampLon`, `defaultObserver`, `moonBrightLimb`, `sunTimes`. Distant land: `bgHorizonTint`, `bgHorizonProfile`, `bgHorizonRidge`, `bgHorizonEdge` draw `#skyBgHorizon` on the viewport `HORIZON`, in front of the sun and moon and behind `#skyGround`. Observer coordinates live in `localStorage` key `skilltree.sky.location.v1`, never in progress. A failed save keeps the chosen place for the current session, ahead of an older stored record, so the sky still follows Settings.

**`public/skilltree/explainer-video.js`.** Shared YouTube URL parse and explainer-video shape. `parseYouTubeUrl`, `parseExplainerVideo`, `embedSrc`, `watchHref`, `thumbSrc`. Loaded before the panel and explainer modules, because the skill panel builds a video card synchronously. Node tests `require()` the same file.

**Skill Tree modules.** `index.html` loads the boot scripts below with `defer`, then `skilltree-lazy.js`, `skilltree.js`, and `telemetry.js`. Tutor, exam, calculator, music, the code runner, profile, tour, feedback, import/export, explainer markdown, MathQuill, KaTeX, `supabase.min.js`, and `migrate.js` load on first use through `SkillgroveLazy`. Empty anonymous boots keep `supabase.min.js` and `migrate.js` off the tree-ready path. Saved progress or a legacy `skilltree.planscope.v1` starts `migrate.js` during parse and runs it before `loadProgress()`. A stored Supabase session, an OAuth callback, a standalone profile page, or a Sign In / Profile / Plan click loads both files immediately. Returning anonymous learners still defer `supabase.min.js`. Idle boot then loads `supabase.min.js` and settles auth, so the first pan is not blocked on the vendor parse. `explainer-video.js` stays on the boot path because the skill panel reads `SkilltreeVideo` while rendering. `#lazyAssets` holds their `?v=` tokens so `bump_tokens.sh` keeps them in sync. A name missing from the table is still indexed: `python3 tools/skilltree-content/index_symbols.py --lookup <name>`. They share one non-enumerable `globalThis.SkillgroveApp`. A binding another module reads or writes is `app.name` on the factory parameter (a live getter/setter when the binding is `let` or `var`). `skilltree.js` loads last among boot modules: it sets `BASE_URL` from its own script URL, exports it, then calls `init()`. Open a function with `show.sh` on the file that owns it.

Cross-module state that does not sit next to its feature: `progress` and the leaderboard route counters are declared in `skilltree-progress.js`; `rowMode` is declared in `skilltree-layout.js`; `view` and the tree DOM nodes are declared in `skilltree-nav.js`; calculator session lets (`calcFields`, `calcFnFields`, `calcResize`) are declared in `skilltree-quiz.js`; `const Sim = window.SkillSim` is declared in `skilltree-plan.js`.

| Order | File | Indexed symbols |
| --- | --- | --- |
| 1 | `skilltree-data.js` | Catalog fetch and graph caches. `DATA`, `COLLECTIONS`, `loadManifest`, `initCollections`, `getSkillBox`, `getSkillColorIndex`, `cachedDescendantSkills`, `invalidateDescendantSkills`, `skillListedOnBox`, `fetchBank`, `fetchExplainer` |
| 2 | `skilltree-const.js` | Constants, colors, bank probes. `KEY`, `UIKEY`, `ginkgoFlag` (always true; `?ui=classic` was removed in #396), `ginkgoOwnsTree`, `profileStandalone`, `ownProfilePath`, `publicProfileHref`, `PLAN_SCOPE_KEY`, `OUTSIDE_KEY`, `FOCUS_SHORT_TO_ID`, `TIERS`, `FILL`, `PALETTE`, `initData`, `linkStartHere`, `chColor`, `hex2rgb`, `rgba`, `textOn`, `hasBank`, `hasRound`, `roundQsCount`, `isPlayable`, `invalidatePlayable`, `hasExplainer` |
| 3 | `skilltree-progress.js` | Progress load/save. `probeStorage`, `normalizeSkill`, `normalizeProgress`, `knownSkillIds`, `applyRetirement`, `loadProgress`, `saveProgress`, `showWarn`, `flashSaved`, `sk`, `tierOf`, `lastOf` |
| 4 | `skilltree-helpers.js` | DOM, math, readiness. `el`, `MATH_RE`, `appendMathSpan`, `setMath`, `mathCacheStats`, `mathPlain`, `shortMath`, `SVG_BAD`, `figureNode`, `$`, `ago`, `fmtDate`, `toast`, `colorVars`, `colorOf`, `READY_TIER`, `prereqGaps`, `isReady`, `examDueSkillIds`, `readySkillsOrdered`, `queue`. `appendMathSpan` keeps a 256-entry KaTeX fragment cache keyed by display mode and TeX. `setMath` inserts its runs in one fragment. `readySkillsOrdered` reuses a catalog row-layer scan until the graph, row mode, or catalog identity changes. |
| 5 | `skilltree-formula.js` | Shared MathQuill formula field. `formulaMathQuill`, `latexToSkill`, `formulaExprFromLatex`, `mountFormulaField`, `releaseFormulaTree`, `syncFormulaAnswer`. Calculator, tutor, quiz, and exam all mount this field. Revert disposes MathQuill `byId` entries so closed fields do not keep detached DOM. |
| 6 | `skilltree-layout.js` | Course-box helpers and the row-layer scan used by ready order. `assignRowLayers` forwards to `simcore.js`. `knownRowMode`, `rowMode`, `topLevelBoxes`, `isCourseLike`, `chapterLabel` |
| 7 | `skilltree-canvas.js` | Night sky preference and music controls. `setNightPref`, `musicControls`. Live sun and moon use `SkillgroveSky.observer()`. |
| 8 | `skilltree-nav.js` | Shared tree-view state, park/unpark, chrome, and Ginkgo zoom. `syncTreeMount`, `goHome`, `goFit`, `focusTile`, `focusScope` |
| 9 | `skilltree-grid.js` | Grid view and Grid tiles. `buildGrid`, `ensureGrid`, `releaseGrid`, `invalidateGridCaches`, `applyGridFilter`, `buildTile`, `refreshTile`, `ensureGridSkill`, `fillAllGridSections`. Opening Grid mounts chapter shells and fills visible or nearby sections; off-screen tiles build on scroll, jump, or Tab. Tiles clone a shared skeleton, paint before they mount, and filter/refresh reuse the mounted section list. |
| 10 | `skilltree-scope.js` | Scope picker, university, refresh. `setScope`, `setView`, `refreshAll`, `universityOf`, `buildControls`, `ensureScopeCourseRows`, `releaseScopePickerRows`, `readUi`, `writeUi`, `invalidateUiCache`. `setView('tree')` stays on Grid when Ginkgo did not start, and a failed load does not persist Grid over a saved Tree preference. |
| 11 | `skilltree-panel.js` | Skill panel. `renderPanel`, `selectSkill`, `recommendedVideoCard` (there is no `showPanel` function; use `renderPanel`/`selectSkill`, or `openGinkgoCourse` in `skilltree-ginkgo.js` for the compact course panel). |
| 12 | `skilltree-code-runner.js` | Language-runner registry and the lazy code box. `registerRunner`, `getRunner`, `listRunners`, `runQuestion`, `gradeCodeItems`, `mountCodeQuestion`, `dispose`. Python runs in `code-worker-python.js`; Pyodide loads only on the first code run. |
| 13 | `skilltree-quiz.js` | Quiz, placement, sounds. Calculator lets live here. `renderQuiz`, `startQuiz`, `ensureAudio`, `primeQuizSound`. `renderQuiz` builds the question detached and inserts it once. Symbolic answers use `mountFormulaField`. Code questions use `mountCodeQuestion`. |
| 14 | `skilltree-calc.js` | Graphing calculator. `mountCalcPanel`, `drawCalc`, `paintCalc`, `calcPalette`, `mountCalcMath`, `calcReorder`. `mountCalcMath` calls `mountFormulaField`; `latexToSkill` lives in `skilltree-formula.js`. Pan and zoom coalesce graph redraws to one animation frame, and identical view samples are reused. Calculator rows (`calcState.exprs`, `calcFields`, `calcFnFields`) are session-only in memory and are never persisted to `localStorage` or progress. |
| 15 | `skilltree-modal.js` | Shared modal. `openModal`, `closeModal`, `openTreeScope`, `closeTreeScope` |
| 16 | `skilltree-explainer.js` | Explainer modal. `openExplainer`, `renderExplainerVideo`, `mountExplainerVideo`, `tearDownExplainerVideo`, `openQueue`, `openHelp` |
| 17 | `skilltree-plan.js` | Learning plan. Declares `Sim`. `runPlan`, `openPlan`, `calculateAndSavePlan`, `bootFocus` |
| 18 | `skilltree-io.js` | Export, import, reset. `exportProgress`, `importFile`, `resetProgress` |
| 19 | `skilltree-todo.js` | To-do list and plan exam dates. `todoList`, `addTodo`, `queueNextSession`, `renderTodo` |
| 20 | `skilltree-profile.js` | Profile, public page, leaderboard. `openProfileInPage`, `openProfileEditor`, `closeProfilePage`, `loadLeaderboard`, `saveProfile`. From the booted tree, Profile loads `skilltree-io.js` before the editor is shown, then changes the address with `history.pushState` and parks the tree. A document that loaded on `/profile/…` still navigates with `location.assign`. |
| 21 | `skilltree-feedback.js` | Feedback. `openFeedback`, `submitFeedback`, `openContribute` |
| 22 | `skilltree-tour.js` | First-visit tour. `startTour`, `maybeAutoTour`, `finishTour` |
| 23 | `skilltree-exam.js` | Timed exam and practice-exam host. `startCourseExam`, `renderExam`, `finishExam`, `bindExamRemote`. Pairs with `exam-runner.js` (`itemAnswered`, scoring/timing). Formula questions reuse `fillQuestionBody`. Code questions reuse `mountCodeQuestion`; submit awaits `gradeCodeItems`. |
| 24 | `skilltree-keys.js` | Global shortcuts. `setupKeyboard` |
| 25 | `skilltree-settings.js` | Settings popup. `openSettings`, `closeSettings`, `settingsOpen`, `bindSettings`. Sound controls and the local-only sky location live here; the body is built on open and released on close. The location map lazy-loads vendored Leaflet and `vendor/world/land-110m.json` on first open, caches the decoded land, and destroys the Leaflet instance on close. The + and − buttons under the map zoom around the selected pin. If Leaflet fails, the same land is drawn as inline SVG. |
| 26 | `skilltree-ginkgo.js` | Ginkgo loader, hooks, and compact course panel. `loadGinkgoAssets`, `ginkgoHooks`, `openGinkgoCourse`, `closeGinkgoCourse`, `courseHasExam`, `prepareGinkgoShape`, `refreshGinkgoUniversity`, `resolveGinkgoCourse` (`learner` seeds decorative leaves). The default view (and `?ui=ginkgo`) then downloads `ginkgo-override.js`, `ginkgo-icons.js`, `ginkgo-render-layout.js`, `ginkgo-render-draw.js`, `ginkgo-render-labels.js`, `ginkgo-render-decor.js`, `ginkgo-render-snap.js`, `ginkgo-render.js`, `ginkgo-scale.js` (`GinkgoScale`: spatial grid, LOD, sprite atlas, stress catalog), `ginkgo-live-core.js`, `ginkgo-live-camera.js`, `ginkgo-live-snap.js`, `ginkgo-live-input.js`, and `ginkgo-live.js`. At lazy boot, `loadGinkgoAssets` inserts `<link rel=preload as=script>` for those 14 cache-busted URLs, then the original sequential `<script src>` chain executes them in that order from the preload cache. A failed Ginkgo asset load falls back to Grid for that visit without saving Grid over a Tree preference. A missing `tree-shape.<slug>.json` falls back to the base shape. |
| 27 | `skilltree-search.js` | Ginkgo search box. `openGinkgoSearch`, `closeGinkgoSearch`, `ginkgoSearchShortcut`, `bindGinkgoSearch`, `prepareSearchItem`, `invalidateSearchIndex`, `searchIndexReady`. The trigram index builds on the first Search open or search call, and rebuilds after catalog reload or university switch. Hidden university boxes are computed once per index build. Selecting a skill writes `?skill=` then calls `selectSkill`; `selectSkill` itself does not write the URL. Course, chapter, and discipline rows call `GinkgoLive.fitSearchTarget`, which holds the target with `showTarget` and flies the camera. `searchSurfaceBlocked` also treats an open Settings popup as a blocking surface. |
| 28 | `skilltree-lazy.js` | On-demand loader. `SkillgroveLazy.load`, `ensureQuizRuntime`, `disableMathQuill`, `armMusicGesture`, `ensureMigrate`, `ensureSupabase`, `ensureAuthRuntime`, `authNeededNow`. Concurrent callers share one promise; a failed tag is removed so a retry can succeed. Quiz runtime loads KaTeX and MathQuill together, then calculator and tutor. The first unlocking gesture calls `ensureAudio` when sound is on, then loads `music.js` after pointer-up. Muted sound skips that unlock. Empty anonymous boots defer `supabase.min.js` and `migrate.js` until after tree-ready. Saved progress or scope starts `migrate.js` during parse and waits for it before `loadProgress()`. A stored session, real OAuth callback, profile page, or auth/account click loads both files sooner. `?type=foo` is not a callback. `supabase.min.js` stays off for returning anonymous learners until idle after tour-ready, or until Sign In. |
| 29 | `skilltree.js` | Bootstrap, loaded last. `BASE_URL`, `init`. `window.__skillgrove` is still assigned at the end of `init`. A failed Ginkgo asset load falls back to Grid for that visit and does not overwrite a saved Tree preference. |

**Tutor.** `tutor-core.js` owns the discussion tree: `discussionNormalize` (including legacy pair-shaped migration), `discussionShown`, `discussionMerge`, `pruneDiscussion`, `discussionAdd`, `discussionLayout`. `tutor.js` renders one message per node, alternating learner white and tutor green, and merges a second tab before save.

**Ginkgo modules** (indexed with the other `public/skilltree/*.js` files; look up with `index_symbols.py --lookup` or `context_pack.sh ginkgo-live-input.js:hitAt`):

| File | Role |
| --- | --- |
| `ginkgo-override.js` | Sparse university tree-shape overrides. `universitySlug`, `applyShapeOverride`, `diffShapeOverride`. Shared by the live tree and the editor. |
| `ginkgo-icons.js` | Badge icon paths. |
| `ginkgo-render-layout.js` | Geometry, style, leaf hit shapes, and `layout`. Loads first among the renderer modules and creates `root.__GinkgoRenderCore`. `requiredLength`, `resolveStyle`, `stageGeometry`, `leafContains`. |
| `ginkgo-render-draw.js` | Bark, leaf symbols, world rebuild, LOD, sky, and sparkles. `leafSymbols`, `syncLiveLeafDom`, `applyLodBand` (zoom LOD cross hides leaves with CSS, keeps the focused or selected leaf visible, and skips the settle cull). Node maps (`worldIndex`) are cached per draw and dropped on rebuild. Twigs and leaves use `aria-label` instead of SVG `<title>` nodes. Float-bud sparkles animate with CSS, so an idle tree does not schedule a rAF loop. Rise and sine fade use the 1.7s life; sway uses a wrapper on the 2π·420ms period. Hidden-tab teardown removes `.bud-sparkles` from the mounted SVG (`#ginkgoTree`, or `#tree` in the editor). Reduced motion keeps sparkles paused when no float bud is on screen. Leaf art is an SVG `<use>`; `data-wr` is the leaf hit radius (`leaf.radius`). Closed `<use>` shadow trees are why idle CDP `Performance.Nodes` is higher than a light-DOM walk. |
| `ginkgo-render-labels.js` | Badges, label layers, and selection highlight. `layoutBadges`, `hitBadge`, `highlightTarget` (selection stroke without a full redraw). Badge widths use canvas `measureText` in the badge font, with the hidden `#ginkgoBadgeMeasure` SVG as a fallback, so measurement does not layout the live tree. `invalidateLabelLayout` drops packed positions and keeps measured widths; `invalidateLabelCache` also drops widths after a font load. |
| `ginkgo-render-decor.js` | Decorative crown foliage. `decorativePlan` (learner-seeded crown leaves, click-through), `ensureDecor`. `placeDecorative` roots every decorative twig on a real shoot, limb, or twig in the gaps between real twigs. `decorBlocks` disks sit on the drawn fan centroid (`leafFanPoint` / `FAN_CENTROID`) with reach `scale * DECOR_REAL_REACH`. `clearRadius` is the full-fan label clearance (`leafRadiusOf(..., 'green')`), not the current-stage leaf body. |
| `ginkgo-render-snap.js` | Pan and zoom viewport snapshots. `ensurePanBitmap` (overview pan blit; zoomed-in views return to vectors), `ensureZoomBitmap` (viewport snapshot scaled during zoom and scope flights; `zoomBitmapMatches` requires the settled camera, and a newer capture drops an older raster; mid and far captures bake the leaf hide, copy `#ginkgoLeafCanvas` before the SVG raster, draw that raster, then the capture-time leaves, then the selection-ring boxes and the settled label boxes so rings and labels stay above the leaves; fading label layers are left out; the vector world stays laid out and is only `visibility:hidden` under the snapshot; hiding it restores focus only when focus was lost and the saved leaf is still a visible keyboard stop, and `restoreZoomFocus` retries after the settle draw marks that leaf kept). |
| `ginkgo-render.js` | Renderer entry. Loads last among the split modules and publishes `window.GinkgoRender`. `draw`, `fillPanView`, `cull`, `holdSparkles`. `fillPanView` mounts newly exposed near-LOD leaves and labels and repaints the mid/far canvas without rebuilding wood. The live page and the tree editor load the six renderer files in the order above. |
| `ginkgo-scale.js` | Phase 7 spatial grid, LOD, sprite atlas, stress catalog. Overview canvas paints reuse a small camera/state cache. `paintCanvas` draws mid-LOD atlas sprites and far-LOD leaf shapes at each leaf's real position, rotation, and state; a far leaf thinner than one CSS pixel uses a small leaf stamp. It uses `viewW` and `viewH` when the caller already measured the SVG, so a restore paint does not read `clientWidth` again. `hideCanvas` keeps the backing store so the next overview paint does not reallocate. |
| `ginkgo-live-core.js` | Live shared state and layout. Loads first among the live modules and creates `root.__GinkgoLiveCore`. `relayout`, `refresh`, `stats`, `loadStress`. Cover keeps `#treeWorld` mounted and drops live leaves; uncover remounts those leaves. |
| `ginkgo-live-camera.js` | Live camera, pan transform, zoom, fit/home, and scope flights. `applyCamera`, `fit`, `home`, `flyTo`, `zoomAt`, `frameScope`, `fitSearchTarget`. `clientSize` reuses the measured SVG box until a resize, park, cover, or skill-panel open clears it; fit, home, and camera flights read the live box, and the paint that follows reuses that size. A window resize drops the cache before the next camera read. `viewport` uses that size. `flushPaint` applies a pending frame immediately. `frameScope` flies the camera to the selected courses and leaves other leaves painted. |
| `ginkgo-live-snap.js` | Live LOD bands and pan/zoom snapshots. `paint`, `paintUncovered`, `drawOptions`, `scheduleZoomBitmap`, `noteZoom`, `tryScalePan`. `paintUncovered` remounts leaves after cover. It reuses the last painted SVG box unless a resize or skill-panel toggle landed while the tree was hidden. Pointer and wheel pans keep `#treeWorld` visible, move the camera with a CSS transform, and fill newly exposed leaves, labels, and the mid/far canvas once per animation frame; they settle leaf DOM, labels, and LOD on pointer-up or the wheel-pan timeout. A pointer press, a pan, and a wheel pan with the scale canvas loaded cancel a queued zoom-snapshot capture, and the delayed capture also returns while `drag` or `wheelPanTimer` is set. A press leaves a ready snapshot hidden so `#treeWorld` stays visible until a zoom or pinch shows it. A second finger leaves a queued pan fill running until the pinch moves; the first pinch move then cancels that fill and clears the pan hold so the fill cannot hide the zoom snapshot. Zoom and scope flights scale a viewport snapshot captured at the settled camera, including a snapshot from another LOD when the new band is not captured yet, and settle labels/LOD after 80 ms. `drawOptions` keeps the keyboard leaf, or the leaf waiting on snapshot settle, visible at mid and far, and passes the measured box to the overview canvas. A zoom LOD band change paints `applyLodBand` immediately. |
| `ginkgo-live-input.js` | Live hit testing, pointer pan, keyboard focus, and selection. `hitAt` uses world geometry, not `document.elementFromPoint`. Hover uses the pointer event target (`pointerOnTree`) so a parked stage or overlay is not a hit, and a pan or course-filter paint does not call `elementFromPoint`. Keyboard leaf order skips leaves hidden at mid and far. A flight paints the selection stroke immediately and leaves `#treeWorld` in the layout. Covering the tree removes every live `#treeWorld .leaf` and uncover remounts them. `#treeWorld` stays in the SVG so wood is not rebuilt on a normal close. |
| `ginkgo-live.js` | Live entry. Loads last among the split live modules and publishes `window.GinkgoLive`. `start`, `setShape`, `rebuildLayout`. `setShape` and `rebuildLayout` apply a university override or a course-key rematch. `openGinkgoCourse` is the compact course panel in `skilltree-ginkgo.js`. The live page loads the five live files in the order above. The tree editor does not load them. |

**Ginkgo and UI test gotchas.**

- Hit tests: click a leaf through `GinkgoLive` geometry (`hitAt` / `clientPoint`). `document.elementFromPoint` on `#ginkgoTree` is the hover-over-tree check, and it misses when `#treeView` is parked.
- Scope picker rows are lazy: `ensureScopeCourseRows` builds them when the picker opens, and `releaseScopePickerRows` drops them on close. Query the rows after opening the picker.
- Opening profile parks `#treeView` (`syncTreeMount` / `parkNode`): `document.getElementById('treeView')` is null and `window.__skillgrove.dom().parked` is true until the profile closes. The same park happens for quiz, exam, and tutor.
- Covering the tree removes every live `#treeWorld .leaf`. Do not keep those leaves, or any other removed nodes, in a parked world or detached cache so uncover is faster. A parked DOM node is still detached DOM (#419). Before pushing a cover or uncover change, run `bash tools/skilltree-content/ui_test.sh 'covered quiz profile and grid keep zero live leaves and low node counts'`.
- The live tree's SVG is `#ginkgoTree`. `#tree` is the tree editor. Teardown and queries for live sparkles, leaves, and the world use `#ginkgoTree` (#418).
- After Grid closes, let `frameScope` finish before waiting for near-zoom `.leaf` nodes. The camera flight is still settling until then (#419).
- Mid LOD can uncover with zero DOM `.leaf` nodes. A wait for `#treeWorld .leaf` after Grid closes can hang; wait for uncover, and require DOM leaves only at near LOD.
- `prereqGaps` lives in `skilltree-helpers.js`. `ginkgoHooks` lives in `skilltree-ginkgo.js`.

Row order (balanced, adventurous, methodical) is computed by `assignRowLayers` in `public/skilltree/simcore.js`. `readySkillsOrdered` still uses that scan. Grid tiles keep the `.tile` styles.

**Recipe: add a synced UI preference.** `nightMode`, `university`, and `musicOn` all use the same touch points. Copy the one for `university`:
1. `public/skilltree/migrate.js`: add `known<Name>(raw)` and `merge<Name>(local, remote)` (later save wins; a missing value never wipes a known one), call both inside `mergeProgress`, and add a line to the header comment.
2. `skilltree-progress.js` `normalizeProgress`: keep the field only when `window.SkillgroveMigrate.known<Name>` accepts it.
3. `skilltree-io.js` `exportProgress`: write the field.
4. `skilltree-io.js` `importFile` (merged remote result) and `resetProgress`: copy the field into `progress`, or delete it when the merged value is empty.
5. The control: a `<name>Control()` builder, a `sync<Name>Control()`, and a `set<Name>Pref(value)` that sets `progress.<name>`, saves, and refreshes. Add the control in `buildControls`.
6. Tests: `tests/test-merge.js` for the merge, the feature file under `public/skilltree/tests/` for persistence (`ui_test.sh '<name>'`, entered through `test.js`), and `node public/skilltree/tests/test-profile-fallbacks.mjs` once if `index.html` changed.

**`public/skilltree/music.js` (about 1000 lines).** One IIFE exporting `SkillgroveMusic`. Pure score: `spec(mode)`, `score(mode, duration)`, `hashScore`. Graph and teardown: `ensureSide`, `ensureGraph`, `silence`, `dropGraph`, `releaseGraph`, `cancelRelease`, `finishRelease`. Reverb and echo: `comb`, `allpass`, `schroeder`, `pingPong`, `widthNodes`, `mixStereo`; the comb damper uses `LOOP_LP_Q` (a biquad Q above 0 dB adds loop gain and the tail grows). Scheduling: `scheduleRange`, `tickSchedule`, `startTimers`, `trigger`. Start and stop: `reallyStart`, `armGesture`, `start`, `stop`, `setMuted`, `setVolume`, `duck`, `bind`. Sky blend: `skyAmount`, `updateSky`, `setSide`. Music tests: `node public/skilltree/tests/test-music.js` (determinism hashes, no browser) and `node public/skilltree/tests/test-music-render.js` (starts its own headless Chrome over DevTools and renders the day/night crossfade, stop, and mute with an OfflineAudioContext; reports peaks, NaNs, tail growth; 120 s timeout, kills Chrome when done). `node tools/space-music/render.mjs --seconds 20 --mode both --out /tmp/m` writes the day and night WAVs. To reproduce an audio bug, add a case to `test-music-render.js`. Never run `google-chrome --dump-dom` or `--virtual-time-budget` by hand; it hung for 10 minutes in the #250 run.

`python3 skilltree/app/build_app.py` reads `skilltree/app/template.html` plus `skilltree/bank/*.json` and writes `skilltree/app/skilltree.html`. It does not write `public/skilltree/skilltree.js`.

`python3 skilltree/app/make_katex_part.py` rewrites `skilltree/app/parts/p1k_katex.html`.

## Data

| Path | What it is |
| --- | --- |
| `skilltree/skills.json` | Skill graph: ids, names, prerequisites, optional `video`. |
| `skilltree/collections.json` | Course and topic boxes (`boxes[].id`, `title`, `skills`). |
| `skilltree/bank/<id>.json` | Question bank for one skill. This is the bank folder to edit. |
| `skilltree/explainers/<id>.json` | Explainer for one skill. Optional `video` (`url`, `title?`, `start?`, `chapters?`, `starts?`) is copied into the built explainer JSON. |
| `skilltree/deep_quota_grandfather.json` | Grandfather list. The `skills` array stays empty. |

## Generators and gates

| Path | What it is |
| --- | --- |
| `tools/skilltree-content/build.py` | Writes the served content files. Run this after bank, explainer, or graph edits. |
| `tools/skilltree-content/run_gates.py` | One gate run. `--summary` prints the pass/fail table. |
| `tools/skilltree-content/ab_bench.py` | Alternate a Skill Tree bench between a base SHA and this branch. Prepares a base worktree, links `tests/node_modules`, runs N times per side, prints each run and both medians, and removes the worktree on success or failure. Timeout, SIGINT, and SIGTERM collect `/proc` descendants first, including Chrome in its own session, then kill that tree. `python3 tools/skilltree-content/ab_bench.py <sha> <boot\|render\|memory\|hotspots> [--runs N]`. |
| `tools/skilltree-content/banklib.py` | `Bank` helpers that write `skilltree/bank/<id>.json`. |
| `tools/skilltree-content/templates.py` | Figure templates. |
| `tools/skilltree-content/agent_bootstrap.sh` | Installs sympy, numpy, and KaTeX on a fresh VM. On a fresh VM this runs automatically via .cursor/environment.json; run_gates.py also self-bootstraps. Run it manually before any generator or test if needed. |
| `tools/skilltree-content/find.sh` | Capped search. Use this instead of a repo-wide grep. |
| `tools/skilltree-content/wait_bugbot.sh` | Blocks until the `Cursor Bugbot` check on a sha completes. Always pass the PR number. On `TOO_LARGE` (exit 3) do not merge; stop and report to the owner. |
| `tools/skilltree-content/video_gate.py` | Video URL gate for skill cards and explainer videos. `--sample` checks a skill video; `--explainer-sample` checks an explainer video. |
| `tools/skilltree-content/reference_gate.py` | No source names in learner-facing text. |
| `tools/skilltree-content/deep_quota_gate.py` | At least 25% deep-type questions. |
| `tools/skilltree-content/dedupe_gate.py` | Cross-skill name and summary overlap. |
| `tools/skilltree-content/*_gen.py` | One generator per content batch. Run `python3 tools/skilltree-content/<batch>_gen.py`. New batches copy `eecs127_eb1_gen.py`. |
| `skilltree/validate_bank.py` | Bank schema. Rules are in `docs/validator-cheatsheet.md`. Do not open this file to learn them. |
| `skilltree/validate_graph.py` | Graph cycles, orphans, box membership. |
| `skilltree/validator_domain.py` | Domain validator, including the deep-type quota. |
| `skilltree/figure_bounds.py` | Figure size gate. |
| `skilltree/verify_harness.py` | Shared numeric and symbolic checker. Batch verifiers are `skilltree/verify_<batch>.py`. New batches copy `skilltree/verify_eecs127_eb1.py`. |

New batches copy `tools/skilltree-content/eecs127_eb1_gen.py` and `skilltree/verify_eecs127_eb1.py`. Leave `nlo_nb2_gen.py`, `skilltree/verify_nlo_nb2.py`, and the remaining `batch2a` / `batch2b` files as history. The old `batch2a_validate.py` / `batch2b_validate.py` copies and `skilltree/gen/validate_bank.py` were removed; they still carried `LEAF_PREVIEW_ALLOWED`. The verifier must not import the generator.

Always pass the pull request number to `wait_bugbot.sh`. On `TOO_LARGE` (exit 3) do not merge; stop and report to the owner.

Mechanical bank edits (small, predictable, scripted changes across existing banks, e.g. normalizing a field value, with no new questions or wording changes) skip Bugbot: merge with `--squash --admin --match-head-commit <sha>` once `run_gates.py --summary` passes and the PR is mergeable, and say "Bugbot skipped: mechanical bank edit" in the PR body. Bugbot still runs for code, tooling and new or reworded content.

## Docs

| Path | What it is |
| --- | --- |
| `docs/agent-map.md` | This map. Read it first. |
| `docs/bliss-garden-3d-spec.md` | Opt-in Bliss Garden 3D preview: route isolation, scene pipeline, sky lighting, camera rig, saplings, and Professor Ginkgo. |
| `docs/agent-briefs/content-batch-template.md` | Fill-in brief for one content batch. Copy it; do not edit the template in a batch PR. |
| `docs/validator-cheatsheet.md` | Bank, explainer, and gate rules, each with the error and the fix. Read this instead of validator or gate source. |
| `docs/skill-tree-content-SOP.md` | Full content rules. The SOP wins over the starter. |
| `docs/batch-starter.md` | Order of work for one batch, including the merge step. |
| `CONTRIBUTING.md` | Contributor setup and the agent merge rule. |

## Pre-push checklist

- Static views (quiz, exam, results/review, dashboard/profile) have zero running animations; see AGENTS.md Performance.
- While Quiz, Profile, or Grid covers the tree, no live or detached leaves remain. Check with `covered quiz profile and grid keep zero live leaves and low node counts`.
- If saved progress or a saved scope exists, including a legacy `skilltree.planscope.v1` with no progress record, `migrate.js` runs before `app.loadProgress()` reads or writes that state. Do not delay migration past tree-ready to improve a boot benchmark (#420).

Walk this list before the final push. A content batch copies [`docs/agent-briefs/content-batch-template.md`](agent-briefs/content-batch-template.md) and still checks the content rows here.

Before every push, put a states × disruptions table in the pull request. States are the modes and data shapes this change touches. Disruptions are reload, a second tab, timeout, a failed save, a late async reply, and a second call. Each cell is the outcome. Add a test for any surprising cell. For each new toggle, mode, or lifecycle path, note what it tears down and what a second call, a reload, or a hidden document does, and add one second-call test.

- [ ] **FIG (content):** Figure geometry and labels match the problem values. For every figure, check direction (weights down, rotation sense, launch path), angles, distance ordering, and float/submerge fractions against the stem's numbers. No label overlaps a drawn body, no clipping, and no answer leakage in the figure or its alt text.
- [ ] **Hit testing (tree editor):** Hit tests use the drawn geometry, scale, and paint order. Topmost painted item wins. Pointer, wheel, and widget-key routing use that same lookup key. Never reuse culling bounds as hit areas. Test a click on a visible point of a large or scaled item, including extreme scale values. A canvas transition commits with the model.
- [ ] **Failed/early load:** Test a failed load and a load before data is ready. Fail closed: Save stays disabled or never writes defaults (especially `is_public`). A re-render drops a stale mode, selection, or error. Sync accepts a legacy shape and does not clamp-overwrite a newer record. In-flight saves are generation-checked, and a check after `await` drops a stale reply. Errors are cleared on restart. A second init or load call adds no duplicate listeners.
- [ ] **Saved exam/session/preference lifecycle:** Check what persists across reload, tab close, a second tab, finish/reset, and sign-out. Never clobber a newer saved record or leave stale in-progress state after completion.
- [ ] **Stale cache, bitmap, or snapshot invalidation:** Key every cache, bitmap, or viewport snapshot to all of its inputs (camera, scale, progress, university, scope). Invalidate on every mutation and guard async captures with a generation counter so an older capture never overwrites a newer one.
- [ ] **Camera fly vs pointer, hover, and snapshots:** Cancel or defer queued snapshots during pointer/wheel pans and camera flights. Keep hover, hit testing, and selection strokes in sync with the live camera while flying.
- [ ] **CSS / night mode / MathQuill styling:** Target the element actually painted (including the MathQuill host container, not only an inner span or wrapper) and verify both day and night modes.
- [ ] **Keyboard focus and tab stops after redraws:** Never steal focus the user moved elsewhere during an async redraw or snapshot hide. Skip hidden or LOD-culled leaves in keyboard order, and restore focus only to a visible, focusable element.
- [ ] **`pointercancel` handling:** Every `pointerdown` / pointer-capture flow cleans up on `pointercancel` as well as `pointerup`, releasing capture and resetting drag, hover, and snapshot state.
- [ ] **Updating gates and tooling after file splits:** Whenever you split, rename, or move a module, check every gate, test helper, and script referencing the old filename (`index.html`, `docs/agent-map.md`, `test-profile-fallbacks.mjs`, `bump_tokens.sh`, validators). The renderer split is `ginkgo-render-layout.js`, `ginkgo-render-draw.js`, `ginkgo-render-labels.js`, `ginkgo-render-decor.js`, `ginkgo-render-snap.js`, and `ginkgo-render.js`. The live-tree split is `ginkgo-live-core.js`, `ginkgo-live-camera.js`, `ginkgo-live-snap.js`, `ginkgo-live-input.js`, and `ginkgo-live.js`.
- [ ] **Scale params:** When adding a size, scale, or thickness parameter, clamp and validate it. Find every consumer of that geometry (hit pads, culling pads, glow, fit bounds, labels, flags) and scale it too. Everything follows the scaled geometry.
- [ ] **Tour/panel (UI):** Any change to `#panel` placement or chrome runs the tour tests at ~600px height, at 600px width, at phone width, and at 390×600, including z-index where chrome overlaps. The tour avoids `#panel` and refreshes on camera move and `setView`.
- [ ] **Audio lifecycle:** Creating an `AudioContext` or oscillator also defines the gesture that starts it, and what a second call, a reload, and a hidden document tear down.
- [ ] **Startup and parsers:** File load finishes before the catalog is treated as ready. Parser tests include an empty delimiter, a doubled delimiter, a trailing delimiter, and a nested delimiter.
- [ ] **Supabase:** Grants are explicit and caps fail closed.
- [ ] **Stem wording (content):** Question stems are balanced and unambiguous. Write formulas with explicit parentheses, e.g. `(y − ŷ)^2`, never "the square of A minus B".
- [ ] **Summary sync (content):** When a bank or explainer claim is corrected, update the skill summary in `skills.json` in the same PR. Regenerate the gate summary and the batch docs so they stay in sync with the content.
- [ ] **Tooling:** Changes to `write_batch_docs.py` are run in all three modes below, and each mode that writes a batch still updates `docs/CHANGELOG.md` and `docs/content-versions.json` (changelog upsert keeps other batches; a version row already listed stays, and a higher version updates that row):
  - **No `--batch` (unnamed run).** Briefs, reports, the changelog, and the version list refresh from every batch whose skills all have a bank and an explainer. A partly playable batch is skipped. `audit-136` is skipped unless it is named.
  - **Ready batch.** `--batch <id>` when every listed skill has a bank and an explainer. Writes that batch's brief and report, and updates that batch's changelog section and its version rows.
  - **Partial batch.** `--batch <id>` when some listed skills are not yet playable. Documents the skills that already have a bank and an explainer, writes that brief and report, and still updates that changelog section and those version rows. If none are playable, the run exits with `<id>: missing a bank or an explainer`.

## Rebuild

Served content, after any edit under `skilltree/bank/`, `skilltree/explainers/`, `skilltree/skills.json`, or `skilltree/collections.json`:

```bash
python3 tools/skilltree-content/build.py
```

That writes `public/skilltree/manifest.json`, `public/skilltree/skills.<hash>.json`, `public/skilltree/collections.<hash>.json`, `public/skilltree/banks/<id>.<hash>.json`, and `public/skilltree/explainers/<id>.<hash>.json`. `build.py` keeps the previous `generated` timestamp when the rest of the manifest is unchanged, so `run_gates.py` leaves the worktree clean. A real content change still updates `generated`. Do not edit those files by hand. Do not grep `public/skilltree/banks/` or `public/skilltree/explainers/`. `.rgignore` hides them, including from `find.sh`.

The served UI (`public/skilltree/skilltree.js`, `index.html`, `skilltree.css`) is not a build product. Edit it directly.

The offline demo is the other rebuild: `python3 skilltree/app/build_app.py` writes `skilltree/app/skilltree.html`.

## Tooling

`bash tools/skilltree-content/bump_tokens.sh` rewrites `?v=` tokens in `public/skilltree/index.html` to the current content hashes, including tokens inside `#ginkgoAssets` and `#lazyAssets`. A second edit on the same branch still updates every changed file. A re-run is a no-op when every hash already matches. It prints bumped and unchanged assets.

`python3 tools/skilltree-content/ab_bench.py <base-sha> <bench> [--runs N]` alternates `bench-boot.js`, `bench-render.js`, `bench-memory.js`, or `bench-hotspots.js` between a detached worktree of `base-sha` and this checkout. It prints every run and the median for both sides, then deletes the worktree. On timeout, SIGINT, or SIGTERM it walks `/proc` for descendants, including a Chrome process that started its own session, and kills those PIDs before removing the worktree.

`bash tools/skilltree-content/sync_main.sh [--batch <id>]` runs `git fetch origin && git merge origin/main`. Conflicts only in `docs/content-versions.json`, `docs/catalog-snapshot.json`, `docs/CHANGELOG.md`, and `docs/cs189-content-batches.md` take main's copy. Regeneration runs `build.py`, `node public/skilltree/tests/write-catalog-snapshot.js`, and `write_batch_docs.py --batch <id>` (`--batch` is required then). The CS 189 plan has no generator: main's copy is kept and the branch copy path is printed. A failed regeneration aborts the merge. Any other conflict aborts and lists the files.
