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
const progress = require('./progress.test.js');
const tree = require('./tree.test.js');
const plan = require('./plan.test.js');
const load = require('./load.test.js');
const explainer = require('./explainer.test.js');
const lights = require('./lights.test.js');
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

(async () => {
  harness.preflight();
  await video.gate(harness.ctx);
  await harness.launchBrowser();
  await music.play(harness.ctx);
  await quiz.core(harness.ctx);
  await progress.transfer(harness.ctx);
  await tree.rows(harness.ctx);
  await plan.modal(harness.ctx);
  await load.boot(harness.ctx);
  await explainer.open(harness.ctx);
  await lights.zoom(harness.ctx);
  await tree.collections(harness.ctx);
  await quiz.figures(harness.ctx);
  await progress.retired(harness.ctx);
  await scope.picker(harness.ctx);
  await todo.notebook(harness.ctx);
  await profile.page(harness.ctx);
  await feedback.box(harness.ctx);
  await focus.url(harness.ctx);
  await measure.flags(harness.ctx);
  await dashboard.admin(harness.ctx);
  await profile.account(harness.ctx);
  await plan.schedule(harness.ctx);
  await grid.focus(harness.ctx);
  await measure.batches(harness.ctx);
  await profile.standalone(harness.ctx);
  await video.card(harness.ctx);
  await calculator.open(harness.ctx);
  await tree.edges(harness.ctx);
  await placement.walk(harness.ctx);
  await tree.published(harness.ctx);
  await tutor.discussion(harness.ctx);
  await plan.highlight(harness.ctx);
  await tree.groupedEdges(harness.ctx);
  await scenery.camera(harness.ctx);
  await calculator.rows(harness.ctx);
  await plan.parts(harness.ctx);
  await tree.legend(harness.ctx);
  await tutor.composer(harness.ctx);
  await chrome.header(harness.ctx);
  await chrome.settings(harness.ctx);
  await calculator.graph(harness.ctx);
  await tour.guided(harness.ctx);
  await tree.courseSort(harness.ctx);
  await profile.defaults(harness.ctx);
  await chrome.toolbar(harness.ctx);
  await tour.short(harness.ctx);
  await chrome.banner(harness.ctx);
  await tutor.latex(harness.ctx);
  await ginkgoEditor.editor(harness.ctx);
  await ginkgoLabels.labels(harness.ctx);
  await ginkgoStyle.style(harness.ctx);
  await ginkgoLeafStage.leafStage(harness.ctx);
  await exam.session(harness.ctx);
  await dashboard.tutorUsage(harness.ctx);
  await quiz.openState(harness.ctx);
  await perf.motion(harness.ctx);
  await exam.graded(harness.ctx);
  await grid.lazy(harness.ctx);
  await perf.virtual(harness.ctx);
  await tour.virtual(harness.ctx);
  await perf.rows(harness.ctx);
  await ginkgoCore.live(harness.ctx);
  await ginkgoControls.controls(harness.ctx);
  await ginkgoSearch.search(harness.ctx);
  await scenery.dayNight(harness.ctx);
  await ginkgoScale.overview(harness.ctx);
  await harness.finish();
})();
