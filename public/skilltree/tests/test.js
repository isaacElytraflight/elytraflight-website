/**
 * Skill Tree UI test runner.
 *
 * Loads each feature file and runs it in the original order.
 * SKILLTREE_GREP is a case-insensitive regex matched against the test
 * name. A name that does not match is skipped. Chrome starts after the
 * video-gate tests and before every page test, even when the regex
 * matches nothing: a skip still walks the list, then finish prints
 * "0 passed, 0 failed" and exits 0. A failure exits 1.
 *
 *   cd public/skilltree/tests && node test.js
 */
const harness = require('./harness');
const video = require('./video.test.js');
const music = require('./music.test.js');
const quiz = require('./quiz.test.js');
const code = require('./code.test.js');
const progress = require('./progress.test.js');
const tree = require('./tree.test.js');
const plan = require('./plan.test.js');
const load = require('./load.test.js');
const lazy = require('./lazy.test.js');
const explainer = require('./explainer.test.js');
const scope = require('./scope.test.js');
const todo = require('./todo.test.js');
const profile = require('./profile.test.js');
const feedback = require('./feedback.test.js');
const focus = require('./focus.test.js');
const measure = require('./measure.test.js');
const dashboard = require('./dashboard.test.js');
const grid = require('./grid.test.js');
const calculator = require('./calculator.test.js');
const placement = require('./placement.test.js');
const tutor = require('./tutor.test.js');
const scenery = require('./scenery.test.js');
const chrome = require('./chrome.test.js');
const tour = require('./tour.test.js');
const ginkgoEditor = require('./ginkgo-editor.test.js');
const ginkgoLabels = require('./ginkgo-labels.test.js');
const ginkgoStyle = require('./ginkgo-style.test.js');
const ginkgoLeafStage = require('./ginkgo-leaf-stage.test.js');
const ginkgoCore = require('./ginkgo-core.test.js');
const ginkgoControls = require('./ginkgo-controls.test.js');
const ginkgoSearch = require('./ginkgo-search.test.js');
const ginkgoScale = require('./ginkgo-scale.test.js');
const exam = require('./exam.test.js');
const perf = require('./perf.test.js');
const garden = require('./garden.test.js');

(async () => {
  harness.preflight();
  const phaseTimes = [];
  async function runPhase(name, fn) {
    const started = Date.now();
    await fn();
    phaseTimes.push([name, Date.now() - started]);
  }
  await runPhase('video.gate', () => video.gate(harness.ctx));
  await harness.launchBrowser();
  await runPhase('music.play', () => music.play(harness.ctx));
  await runPhase('quiz.core', () => quiz.core(harness.ctx));
  await runPhase('code.box', () => code.box(harness.ctx));
  await runPhase('progress.transfer', () => progress.transfer(harness.ctx));
  await runPhase('plan.modal', () => plan.modal(harness.ctx));
  await runPhase('load.boot', () => load.boot(harness.ctx));
  await runPhase('lazy.boot', () => lazy.boot(harness.ctx));
  await runPhase('explainer.open', () => explainer.open(harness.ctx));
  await runPhase('tree.collections', () => tree.collections(harness.ctx));
  await runPhase('quiz.figures', () => quiz.figures(harness.ctx));
  await runPhase('progress.retired', () => progress.retired(harness.ctx));
  await runPhase('scope.picker', () => scope.picker(harness.ctx));
  await runPhase('todo.notebook', () => todo.notebook(harness.ctx));
  await runPhase('profile.page', () => profile.page(harness.ctx));
  await runPhase('feedback.box', () => feedback.box(harness.ctx));
  await runPhase('focus.url', () => focus.url(harness.ctx));
  await runPhase('measure.flags', () => measure.flags(harness.ctx));
  await runPhase('dashboard.admin', () => dashboard.admin(harness.ctx));
  await runPhase('profile.account', () => profile.account(harness.ctx));
  await runPhase('plan.schedule', () => plan.schedule(harness.ctx));
  await runPhase('grid.focus', () => grid.focus(harness.ctx));
  await runPhase('measure.batches', () => measure.batches(harness.ctx));
  await runPhase('profile.standalone', () => profile.standalone(harness.ctx));
  await runPhase('video.card', () => video.card(harness.ctx));
  await runPhase('calculator.open', () => calculator.open(harness.ctx));
  await runPhase('placement.walk', () => placement.walk(harness.ctx));
  await runPhase('tree.published', () => tree.published(harness.ctx));
  await runPhase('tutor.discussion', () => tutor.discussion(harness.ctx));
  await runPhase('plan.highlight', () => plan.highlight(harness.ctx));
  await runPhase('scenery.camera', () => scenery.camera(harness.ctx));
  await runPhase('calculator.rows', () => calculator.rows(harness.ctx));
  await runPhase('plan.parts', () => plan.parts(harness.ctx));
  await runPhase('tutor.composer', () => tutor.composer(harness.ctx));
  await runPhase('chrome.header', () => chrome.header(harness.ctx));
  await runPhase('chrome.settings', () => chrome.settings(harness.ctx));
  await runPhase('calculator.graph', () => calculator.graph(harness.ctx));
  await runPhase('tour.guided', () => tour.guided(harness.ctx));
  await runPhase('tree.courseSort', () => tree.courseSort(harness.ctx));
  await runPhase('profile.defaults', () => profile.defaults(harness.ctx));
  await runPhase('chrome.toolbar', () => chrome.toolbar(harness.ctx));
  await runPhase('tour.short', () => tour.short(harness.ctx));
  await runPhase('chrome.banner', () => chrome.banner(harness.ctx));
  await runPhase('tutor.latex', () => tutor.latex(harness.ctx));
  await runPhase('ginkgoEditor.editor', () => ginkgoEditor.editor(harness.ctx));
  await runPhase('ginkgoLabels.labels', () => ginkgoLabels.labels(harness.ctx));
  await runPhase('ginkgoStyle.style', () => ginkgoStyle.style(harness.ctx));
  await runPhase('ginkgoLeafStage.leafStage', () => ginkgoLeafStage.leafStage(harness.ctx));
  await runPhase('exam.session', () => exam.session(harness.ctx));
  await runPhase('dashboard.tutorUsage', () => dashboard.tutorUsage(harness.ctx));
  await runPhase('quiz.openState', () => quiz.openState(harness.ctx));
  await runPhase('perf.motion', () => perf.motion(harness.ctx));
  await runPhase('exam.graded', () => exam.graded(harness.ctx));
  await runPhase('grid.lazy', () => grid.lazy(harness.ctx));
  await runPhase('perf.virtual', () => perf.virtual(harness.ctx));
  await runPhase('tour.virtual', () => tour.virtual(harness.ctx));
  await runPhase('ginkgoCore.live', () => ginkgoCore.live(harness.ctx));
  await runPhase('ginkgoControls.controls', () => ginkgoControls.controls(harness.ctx));
  await runPhase('ginkgoSearch.search', () => ginkgoSearch.search(harness.ctx));
  await runPhase('scenery.dayNight', () => scenery.dayNight(harness.ctx));
  await runPhase('scenery.horizon', () => scenery.horizon(harness.ctx));
  await runPhase('ginkgoScale.overview', () => ginkgoScale.overview(harness.ctx));
  await runPhase('garden.preview', () => garden.preview(harness.ctx));
  const byFile = {};
  for (const [name, ms] of phaseTimes) {
    const file = name.split('.')[0];
    byFile[file] = (byFile[file] || 0) + ms;
  }
  console.log('\n=== Per-file timing (slowest first) ===\n');
  Object.entries(byFile).sort((a, b) => b[1] - a[1]).forEach(([file, ms]) => {
    console.log(String(ms).padStart(6) + ' ms  ' + file);
  });
  await harness.finish();
})();
