/**
 * Content integrity for the v2 skill graph, banks, explainers, and collections.
 * Run from anywhere: node public/skilltree/tests/test-content.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..', '..');
const SRC = path.join(REPO, 'skilltree');
const PUB = path.join(REPO, 'public', 'skilltree');

const { migrateRetiredProgress } = require('../migrate.js');
const { buildSnapshot, loadSnapshot, snapshotText } = require('./catalog-snapshot.js');

const LABEL_RE = /^.+ \((?:Berkeley [A-Z][A-Za-z]* \d+[A-Z]?|Generic|TU Graz)\)$/;
const TITLE_CODE_RE = /\b(Berkeley|Graz|Stanford|EECS)\b|\b(?:EE|ME|Math|Physics)\s+\d+/;

function allowlistedLabels() {
  const raw = fs.readFileSync(path.join(REPO, 'tools', 'skilltree-content', 'reference_allowlist.txt'), 'utf8');
  const labels = new Set();
  for (const line of raw.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts[1] === '=') labels.add(parts[2]);
  }
  return labels;
}

function playableSkills(list) {
  return list.filter(skill => skill.status !== 'coming-soon');
}

function assertCatalog(graphDoc, collectionsDoc) {
  const rows = graphDoc.skills;
  const ids = new Set(rows.map(skill => skill.id));
  assert.strictEqual(ids.size, rows.length, 'skill ids are unique');
  const boxes = collectionsDoc.boxes;
  const byId = Object.fromEntries(boxes.map(box => [box.id, box]));
  assert.strictEqual(Object.keys(byId).length, boxes.length, 'box ids are unique');
  const seen = new Set();
  for (const box of boxes) {
    assert(box.title && !TITLE_CODE_RE.test(box.title), box.id + ' title names a course: ' + box.title);
    if (box.kind === 'chapter') {
      assert(Array.isArray(box.skills) && box.skills.length > 0, box.id + ' has no skills');
      assert.strictEqual((box.children || []).length, 0, box.id + ' chapter also has children');
    } else {
      assert(box.kind === 'course' || box.kind === 'textbook', box.id + ' kind ' + box.kind);
      assert(Array.isArray(box.children) && box.children.length > 0, box.id + ' has no chapters');
      assert(LABEL_RE.test(box.tab_title), box.id + ' tab_title ' + box.tab_title);
    }
    for (const sid of box.skills || []) {
      assert(ids.has(sid), box.id + ' lists unknown skill ' + sid);
      seen.add(sid);
    }
    for (const child of box.children || []) {
      const nested = byId[child];
      assert(nested, box.id + ' child ' + child + ' does not resolve');
      assert.strictEqual(nested.kind, 'chapter', child + ' is nested but is not a chapter');
    }
  }
  for (const id of ids) assert(seen.has(id), 'skill missing from every box: ' + id);
  const visiting = new Set();
  const visited = new Set();
  const bySkill = Object.fromEntries(rows.map(skill => [skill.id, skill]));
  const retiredIds = new Set(Object.keys(graphDoc.retired || {}));
  function walk(id, stack) {
    assert(ids.has(id), 'missing skill ' + id);
    if (visited.has(id)) return;
    assert(!visiting.has(id), 'cycle: ' + stack.concat(id).join(' -> '));
    visiting.add(id);
    const skill = bySkill[id];
    assert(Array.isArray(skill.prereqs), id + ' has no prereqs array');
    for (const pre of skill.prereqs) {
      assert(!retiredIds.has(pre), id + ' prerequisite ' + pre + ' is retired');
      walk(pre, stack.concat(id));
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const skill of rows) walk(skill.id, []);
}


const graph = JSON.parse(fs.readFileSync(path.join(SRC, 'ee105_skills_draft.json'), 'utf8'));
const collections = JSON.parse(fs.readFileSync(path.join(SRC, 'collections.json'), 'utf8'));
const skills = graph.skills;
const retired = graph.retired || {};
const skillIds = new Set(skills.map(s => s.id));
const retiredIds = new Set(Object.keys(retired));

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
    passed++;
  } catch (e) {
    console.log(`✗ ${name}`);
    console.error('  ', e.message);
    failed++;
  }
}

function readJsonDir(dir) {
  const out = {};
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    out[file.replace(/\.json$/, '')] = data;
  }
  return out;
}

console.log("\n=== Elytraflight's Skill Tree content integrity ===\n");

test('graph version and ids stay consistent with the files', () => {
  assert.strictEqual(graph.version, 4);
  assert.strictEqual(new Set(skills.map(s => s.id)).size, skills.length, 'skill ids are unique');
  assert.strictEqual(retired.margins, 'stability');
  const playable = playableSkills(skills);
  assert.strictEqual(playable.length + skills.filter(s => s.status === 'coming-soon').length, skills.length);
  const byId = Object.fromEntries(skills.map(s => [s.id, s]));
  assert.strictEqual(byId['kalman'].name, 'Kalman filter');
  assert.deepStrictEqual(byId['kalman'].prereqs, ['lin-algebra-review', 'gaussian-random-vectors', 'discrete-time']);
  assert.deepStrictEqual(byId['gaussian-random-vectors'].prereqs, ['lin-algebra-review']);
  assert.deepStrictEqual(byId['kalman-optimal-observer'].prereqs, ['kalman', 'observer']);
  assert.ok(byId['kalman-recursive-least-squares'].prereqs.includes('kalman'));
  assert.strictEqual(byId['kalman-recursive-least-squares'].status, undefined);
  assert.deepStrictEqual(byId['extended-kalman-filter'].prereqs, ['kalman-recursive-least-squares']);
  assert.strictEqual(byId['extended-kalman-filter'].status, undefined);
});

test('every retired id points at a live survivor and is not itself live', () => {
  for (const [oldId, survivorId] of Object.entries(retired)) {
    assert.strictEqual(skillIds.has(oldId), false, oldId + ' is still a live skill');
    assert.strictEqual(skillIds.has(survivorId), true, oldId + ' -> missing ' + survivorId);
    assert.strictEqual(retiredIds.has(survivorId), false, survivorId + ' is also retired');
  }
});

test('playable skills have quiz banks and coming-soon skills do not', () => {
  const banks = readJsonDir(path.join(SRC, 'bank'));
  const playable = playableSkills(skills);
  const soon = skills.filter(s => s.status === 'coming-soon');
  assert.strictEqual(Object.keys(banks).length, playable.length);
  assert.strictEqual(soon.length, skills.length - playable.length);
  for (const skill of skills) {
    const bank = banks[skill.id];
    if (skill.status === 'coming-soon') {
      assert(!bank, skill.id + ' is coming soon and must not have a question bank');
      continue;
    }
    assert(bank, 'missing bank for ' + skill.id);
    assert.strictEqual(bank.skill_id, skill.id);
    assert(Array.isArray(bank.questions) && bank.questions.length > 0, skill.id + ' bank is empty');
    assert(bank.questions.some(q => q.round === 1), skill.id + ' has no round-1 questions');
  }
  for (const id of Object.keys(banks)) {
    assert(skillIds.has(id), 'bank for unknown skill ' + id);
    assert(!retiredIds.has(id), 'bank for retired skill ' + id);
  }
});

test('playable skills have explainers and coming-soon skills do not', () => {
  const explainers = readJsonDir(path.join(SRC, 'explainers'));
  assert.strictEqual(Object.keys(explainers).length, playableSkills(skills).length);
  for (const skill of skills) {
    const exp = explainers[skill.id];
    if (skill.status === 'coming-soon') {
      assert(!exp, skill.id + ' is coming soon and must not have an explainer');
      continue;
    }
    assert(exp, 'missing explainer for ' + skill.id);
    assert.strictEqual(exp.id, skill.id);
    assert(Array.isArray(exp.sections) && exp.sections.length > 0, skill.id + ' explainer is empty');
  }
  for (const id of Object.keys(explainers)) {
    assert(skillIds.has(id), 'explainer for unknown skill ' + id);
    assert(!retiredIds.has(id), 'explainer for retired skill ' + id);
  }
});

test('half-circuit prerequisites match the skills its questions assume', () => {
  const byId = Object.fromEntries(skills.map(s => [s.id, s]));
  assert.deepStrictEqual(byId['half-circuit'].prereqs, [
    'diff-intro',
    'cs-analysis',
    'degeneration',
    'ss-model',
    'lti-def'
  ]);
  assert.deepStrictEqual(byId['diff-intro'].prereqs, ['degeneration']);
  assert.deepStrictEqual(byId['diff-dc'].prereqs, ['diff-intro']);
  assert.deepStrictEqual(byId['cmrr'].prereqs, ['half-circuit', 'mirror']);
  assert.deepStrictEqual(byId['mirror-load'].prereqs, ['diff-intro', 'mirror', 'half-circuit']);
});

test('every prerequisite resolves to a live skill and the graph is acyclic', () => {
  const visiting = new Set();
  const visited = new Set();
  function walk(id, stack) {
    assert(skillIds.has(id), 'missing skill ' + id);
    if (visited.has(id)) return;
    assert(!visiting.has(id), 'cycle: ' + stack.concat(id).join(' -> '));
    visiting.add(id);
    const skill = skills.find(s => s.id === id);
    assert(Array.isArray(skill.prereqs), id + ' has no prereqs array');
    for (const pre of skill.prereqs) {
      assert(!retiredIds.has(pre), id + ' prerequisite ' + pre + ' is retired');
      assert(skillIds.has(pre), id + ' prerequisite ' + pre + ' does not resolve');
      walk(pre, stack.concat(id));
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const skill of skills) walk(skill.id, []);
  assert.strictEqual(visited.size, skills.length);
});

function topLevelBoxes(boxes) {
  const childIds = new Set();
  for (const box of boxes) for (const child of box.children || []) childIds.add(child);
  return boxes.filter(box => !childIds.has(box.id));
}

function skillsInBox(box, byId) {
  const out = new Set(box.skills || []);
  for (const child of box.children || []) {
    const nested = byId[child];
    assert(nested, 'missing child box ' + child);
    for (const id of skillsInBox(nested, byId)) out.add(id);
  }
  return out;
}

test('collections reference no retired ids and every skill sits in a top-level box', () => {
  const byId = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  const seen = new Set();
  for (const box of collections.boxes) {
    assert(!retiredIds.has(box.id), 'box id is a retired skill id: ' + box.id);
    for (const sid of box.skills || []) {
      assert(skillIds.has(sid), box.id + ' lists unknown skill ' + sid);
      assert(!retiredIds.has(sid), box.id + ' lists retired skill ' + sid);
      seen.add(sid);
    }
    for (const child of box.children || []) {
      assert(byId[child], box.id + ' child ' + child + ' does not resolve');
      assert(!retiredIds.has(child), box.id + ' child ' + child + ' is a retired skill id');
    }
  }
  for (const id of skillIds) assert(seen.has(id), 'live skill missing from collections: ' + id);

  assertCatalog(graph, collections);
  const byBox = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  for (const top of topLevelBoxes(collections.boxes)) {
    const seenInTop = new Set();
    for (const child of top.children || []) {
      for (const sid of byBox[child].skills || []) {
        assert(!seenInTop.has(sid), sid + ' is in two chapters of ' + top.id);
        seenInTop.add(sid);
      }
    }
  }
});

test('margins progress merges into stability and new application skills start at zero', () => {
  const input = {
    version: 1,
    savedAt: 5,
    skills: {
      margins: { tier: 3, lastPracticed: 20, history: [{ t: 4, passed: true }] },
      stability: { tier: 1, lastPracticed: 10, history: [{ t: 2, passed: false }] },
      bode: { tier: 2, lastPracticed: 8, history: [] }
    }
  };
  const { progress, changed } = migrateRetiredProgress(input, retired);
  assert.strictEqual(changed, true);
  assert.strictEqual(progress.skills.margins, undefined);
  assert.strictEqual(progress.skills.stability.tier, 3);
  assert.strictEqual(progress.skills.stability.lastPracticed, 20);
  assert.deepStrictEqual(progress.skills.stability.history.map(h => h.t), [2, 4]);
  assert.strictEqual(progress.skills.bode.tier, 2);
  const untouched = skills.map(s => s.id).filter(id => !input.skills[id]).slice(0, 4);
  for (const id of untouched) {
    assert.strictEqual(progress.skills[id], undefined, id + ' starts with no progress record');
  }
  const again = migrateRetiredProgress(progress, retired);
  assert.strictEqual(again.changed, false);
});

test('ME 132 and Feedback Systems closures contain no EE-only skill', () => {
  const byId = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  const me = skillsInBox(byId.me132, byId);
  const book = skillsInBox(byId.am08, byId);
  const ee = skillsInBox(byId['ee105-ucb'], byId);
  const eeOnly = new Set([...ee].filter(id => !me.has(id) && !book.has(id)));
  const prereqs = Object.fromEntries(skills.map(s => [s.id, s.prereqs]));
  function closure(id) {
    const out = new Set();
    const stack = prereqs[id].slice();
    while (stack.length) {
      const pre = stack.pop();
      if (out.has(pre)) continue;
      out.add(pre);
      for (const next of prereqs[pre]) stack.push(next);
    }
    return out;
  }
  for (const id of new Set([...me, ...book])) {
    const leak = [...closure(id)].filter(pre => eeOnly.has(pre));
    assert.deepStrictEqual(leak, [], id + ' closure includes an EE-only skill: ' + leak.join(', '));
  }
});

test('no retired id is referenced by the built app payload', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.json'), 'utf8'));
  const built = JSON.parse(fs.readFileSync(path.join(PUB, manifest.skills.file), 'utf8'));
  assert.deepStrictEqual(built.retired, retired);
  const builtIds = built.skills.map(s => s.id);
  assert.strictEqual(builtIds.length, skills.length);
  const playableCount = playableSkills(skills).length;
  assert.strictEqual(Object.keys(built.banks).length, playableCount);
  assert.strictEqual(Object.keys(built.explainers).length, playableCount);
  for (const id of builtIds) {
    assert(!retiredIds.has(id), 'built graph still contains ' + id);
    const skill = built.skills.find(s => s.id === id);
    for (const pre of skill.prereqs) {
      assert(builtIds.includes(pre), id + ' prereq ' + pre + ' missing from built graph');
      assert(!retiredIds.has(pre), id + ' prereq ' + pre + ' is retired');
    }
    if (skill.status === 'coming-soon') {
      assert(!built.banks[id], 'coming-soon skill has a built bank: ' + id);
      assert(!built.explainers[id], 'coming-soon skill has a built explainer: ' + id);
      continue;
    }
    assert(built.banks[id], 'built manifest missing bank for ' + id);
    assert(fs.existsSync(path.join(PUB, built.banks[id].file)), 'missing ' + built.banks[id].file);
    assert(built.explainers[id], 'built manifest missing explainer for ' + id);
    assert(fs.existsSync(path.join(PUB, built.explainers[id].file)), 'missing ' + built.explainers[id].file);
  }
  for (const id of Object.keys(built.banks)) assert(!retiredIds.has(id), 'built bank for retired ' + id);
  const builtCollections = JSON.parse(fs.readFileSync(path.join(PUB, manifest.collections.file), 'utf8'));
  const builtById = Object.fromEntries(builtCollections.boxes.map(box => [box.id, box]));
  const builtTops = topLevelBoxes(builtCollections.boxes).map(box => box.id);
  assert.deepStrictEqual(builtTops, topLevelBoxes(collections.boxes).map(box => box.id));
  const covered = new Set();
  for (const topId of builtTops) for (const sid of skillsInBox(builtById[topId], builtById)) covered.add(sid);
  for (const id of builtIds) assert(covered.has(id), 'built skill missing from top-level boxes: ' + id);
  for (const box of builtCollections.boxes) {
    for (const sid of box.skills || []) {
      assert(builtIds.includes(sid), 'built collection lists unknown ' + sid);
      assert(!retiredIds.has(sid), 'built collection lists retired ' + sid);
    }
  }
});

test('course selector labels follow the pattern and the allowlist', () => {
  const allow = allowlistedLabels();
  const byId = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  const shell = fs.readFileSync(path.join(REPO, 'public', 'skilltree', 'skilltree.js'), 'utf8');
  assert(!shell.includes('EECS 127'), 'the course label lives on the box, not in the app shell');
  const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.json'), 'utf8'));
  const built = JSON.parse(fs.readFileSync(path.join(PUB, manifest.collections.file), 'utf8'));
  const builtById = Object.fromEntries(built.boxes.map(box => [box.id, box]));
  for (const box of topLevelBoxes(collections.boxes)) {
    assert(LABEL_RE.test(box.tab_title), box.id + ' ' + box.tab_title);
    assert(allow.has(box.tab_title), 'allowlist missing ' + box.tab_title);
    assert(!TITLE_CODE_RE.test(box.title), box.title);
    assert.strictEqual(builtById[box.id].tab_title, box.tab_title, 'built ' + box.id);
  }
  for (const box of collections.boxes) assert(byId[box.id].title, box.id);
});

test('the committed catalog snapshot matches the authoring files', () => {
  assert.deepStrictEqual(loadSnapshot(), buildSnapshot(graph, collections));
});

test('adding a course box needs no new expected list', () => {
  const graph2 = JSON.parse(JSON.stringify(graph));
  const cols2 = JSON.parse(JSON.stringify(collections));
  graph2.skills.push({ id: 'fake-skill', name: 'Fake skill', prereqs: [], status: 'coming-soon' });
  cols2.boxes.push({
    id: 'fake-ee199',
    title: 'Example topic',
    tab_title: 'Example Topic (Berkeley EE 199)',
    kind: 'course',
    children: ['fake-ee199/ch1']
  });
  cols2.boxes.push({
    id: 'fake-ee199/ch1',
    title: 'First ideas',
    kind: 'chapter',
    skills: ['fake-skill'],
    color_index: 3
  });
  assertCatalog(graph2, cols2);
  const before = buildSnapshot(graph, collections);
  const after = buildSnapshot(graph2, cols2);
  const beforeIds = new Set(before.boxes.map(box => box.id));
  const added = after.boxes.filter(box => !beforeIds.has(box.id)).map(box => box.id);
  assert.deepStrictEqual(added, ['fake-ee199', 'fake-ee199/ch1']);
  assert.strictEqual(after.counts.skills, before.counts.skills + 1);
  assert.strictEqual(after.counts.comingSoon, before.counts.comingSoon + 1);
  assert.strictEqual(after.counts.courses, before.counts.courses + 1);
  assert.notStrictEqual(snapshotText(before), snapshotText(after));
  const committed = loadSnapshot();
  assert.strictEqual(committed.courses.some(course => course.id === 'fake-ee199'), false);
  console.log('  snapshot diff: skills ' + before.counts.skills + ' -> ' + after.counts.skills
    + ', comingSoon ' + before.counts.comingSoon + ' -> ' + after.counts.comingSoon
    + ', courses ' + before.counts.courses + ' -> ' + after.counts.courses
    + ', added ' + added.join(', '));
});

test('series block-diagram alt text matches the number of blocks drawn', () => {
  const bank = JSON.parse(fs.readFileSync(path.join(SRC, 'bank', 'block-diagram.json'), 'utf8'));
  const counted = { 2: /\bTwo\b/, 3: /\bThree\b/ };
  for (const q of bank.questions) {
    if (!q.figure) continue;
    const boxes = (q.figure.match(/<rect\b/g) || []).length;
    if (boxes < 2) continue;
    assert(counted[boxes], q.id + ' draws an uncounted ' + boxes + ' blocks');
    assert(counted[boxes].test(q.figure_alt), q.id + ' draws ' + boxes + ' blocks but alt is ' + q.figure_alt);
    if (boxes !== 2) assert(!/\bTwo\b/.test(q.figure_alt), q.id + ' alt still says two blocks');
  }
  for (const id of ['block-diagram-r3-q3', 'block-diagram-r4-q3']) {
    const q = bank.questions.find(item => item.id === id);
    assert.strictEqual(q.version, 2, id + ' alt edit should bump the question version');
    assert.strictEqual((q.figure.match(/<rect\b/g) || []).length, 3, id);
  }
});

function svgTexts(svg) {
  return [...svg.matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*>([^<]*)<\/text>/g)]
    .map(m => ({ x: Number(m[1]), y: Number(m[2]), t: m[3] }));
}

function svgCircles(svg) {
  return [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)]
    .map(m => ({ x: Number(m[1]), y: Number(m[2]), r: Number(m[3]) }));
}

function svgLines(svg) {
  return [...svg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
    .map(m => ({ x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) }));
}

test('feedback labels, signs, and disturbance topology match the stems', () => {
  const skills = ['block-diagram', 'first-order-sys', 'onoff-pid-intro'];
  const banks = skills.map(id =>
    JSON.parse(fs.readFileSync(path.join(SRC, 'bank', id + '.json'), 'utf8')));
  const questions = banks.flatMap(bank => bank.questions);
  const explainers = skills.map(id =>
    JSON.parse(fs.readFileSync(path.join(SRC, 'explainers', id + '.json'), 'utf8')));
  const figures = [
    ...questions.filter(q => q.figure).map(q => ({ id: q.id, svg: q.figure, alt: q.figure_alt || '', version: q.version })),
    ...explainers.flatMap(exp => exp.sections.filter(s => s.figure_svg).map(s => ({
      id: exp.id + ' explainer', svg: s.figure_svg, alt: s.figure_alt || '', version: exp.version,
    }))),
  ];
  const loops = figures.filter(item => /subtract|added at the input|disturbance/.test(item.alt) && /<circle\b/.test(item.svg));
  assert(loops.length >= 8, 'expected the feedback figures from the banks and explainers');
  for (const item of loops) {
    const texts = svgTexts(item.svg);
    const circles = svgCircles(item.svg);
    const junction = circles.reduce((a, b) => (a.x < b.x ? a : b));
    const label = name => texts.find(t => t.t === name);
    const ref = label('r');
    const err = label('e');
    if (ref) assert(ref.x < junction.x, item.id + ' puts r on the wrong side of the summer');
    if (err) assert(err.x > junction.x, item.id + ' puts the error before the summer');
    const returnSign = texts.find(t => (t.t === '−' || t.t === '+') && t.y > junction.y + 8 && Math.abs(t.x - junction.x) < 40);
    const referenceSign = texts.find(t => t.t === '+' && t.y < junction.y - 4 && Math.abs(t.x - junction.x) < 40);
    assert(referenceSign, item.id + ' does not mark the reference input with a plus');
    const upward = svgLines(item.svg).some(ln =>
      Math.abs(ln.x1 - junction.x) < 1.5 && Math.abs(ln.x2 - junction.x) < 1.5 && ln.y1 > ln.y2);
    assert(upward, item.id + ' return arrow does not enter the summer');
    if (/subtract/.test(item.alt)) {
      assert(returnSign && returnSign.t === '−', item.id + ' return is not marked minus');
    }
    if (/added at the input/.test(item.alt)) {
      assert(returnSign && returnSign.t === '+', item.id + ' return is not marked plus');
      assert(!texts.some(t => t.t === '−'), item.id + ' positive loop still shows a minus');
    }
    if (/disturbance/.test(item.alt)) {
      assert(circles.length >= 2 && label('d'), item.id + ' does not draw the output disturbance');
      const rects = [...item.svg.matchAll(/<rect x="([^"]+)"/g)].map(m => Number(m[1]));
      const outputSummer = Math.max(...circles.map(c => c.x));
      assert(outputSummer > Math.max(...rects), item.id + ' adds the disturbance before the forward blocks');
    }
  }
  const walk = [...questions, ...banks.flatMap(bank => bank.retired_questions || [])]
    .find(q => q.id === 'block-diagram-r2-q3');
  assert.strictEqual(walk.version, 3);
  assert(svgTexts(walk.figure).some(t => t.t === 'e'));
  assert(svgTexts(walk.figure).some(t => t.t === 'r'));
  for (const id of ['block-diagram-r3-q2', 'block-diagram-r4-q2', 'onoff-pid-intro-r2-q3']) {
    const q = questions.find(item => item.id === id);
    assert(/disturbance/.test(q.figure_alt), id);
    assert.ok(q.version >= 2, id);
  }
  for (const exp of explainers) {
    if (exp.id === 'first-order-sys') continue;
    assert.ok(exp.version >= 3, exp.id + ' explainer figure should be version 3');
  }
});

test('a disturbance wire has one arrowhead, not two', () => {
  const banks = ['block-diagram', 'onoff-pid-intro'].map(id =>
    JSON.parse(fs.readFileSync(path.join(SRC, 'bank', id + '.json'), 'utf8')));
  const questions = banks.flatMap(bank => bank.questions);
  const expected = {
    'block-diagram-r3-q2': 3,
    'block-diagram-r4-q2': 4,
    'onoff-pid-intro-r2-q3': 4,
  };
  for (const [id, version] of Object.entries(expected)) {
    const q = questions.find(item => item.id === id);
    const tips = [...q.figure.matchAll(/<polygon points="([^"]+)"/g)].map(m => {
      const [x, y] = m[1].split(/[\s,]+/).map(Number);
      return { x, y };
    });
    const mainY = tips.map(t => t.y).sort((a, b) => a - b)[Math.floor(tips.length / 2)];
    const horiz = tips.filter(t => Math.abs(t.y - mainY) < 1.5).map(t => t.x).sort((a, b) => a - b);
    for (let i = 1; i < horiz.length; i++) {
      assert(horiz[i] - horiz[i - 1] >= 40, id + ' has arrowheads ' + (horiz[i] - horiz[i - 1]) + 'px apart');
    }
    assert.strictEqual(q.version, version, id);
  }
});

test('PID terms split from one signal and their outputs add', () => {
  const bank = JSON.parse(fs.readFileSync(path.join(SRC, 'bank', 'onoff-pid-intro.json'), 'utf8'));
  const q = bank.questions.find(item => item.id === 'onoff-pid-intro-r4-q3');
  const rects = [...q.figure.matchAll(/<rect x="([^"]+)" y="([^"]+)"/g)].map(m => ({ x: m[1], y: m[2] }));
  assert.strictEqual(new Set(rects.map(r => r.y)).size, 3, 'the three terms should sit on different rows');
  assert.strictEqual(new Set(rects.map(r => r.x)).size, 1, 'the three terms should share a column');
  const left = Math.min(...rects.map(r => Number(r.x)));
  const fan = svgLines(q.figure).some(ln => ln.x1 === ln.x2 && ln.x1 < left && ln.y1 !== ln.y2);
  assert(fan, 'the three terms should split from one signal');
  assert(/add/.test(q.figure_alt));
  assert(!/in a row/.test(q.figure_alt));
  assert(!/>e<\/text>/.test(q.figure), 'the figure should not name the error and give away the choice');
  assert.strictEqual(q.version, 3);
});

const expr = require('../expr.js');

test('symbolic grader accepts equivalent expressions and rejects others', () => {
  const q = {
    answer: 'l^2 - t*l + d',
    tolerance: 1e-3,
    variables: [
      { name: 'l', min: -4, max: 4 },
      { name: 't', min: -5, max: 5 },
      { name: 'd', min: -4, max: 4 }
    ]
  };
  const rng = () => 0.37;
  assert.strictEqual(expr.grade(q, 'l**2 - t*l + d', rng).ok, true);
  assert.strictEqual(expr.grade(q, '(l - t)*l + d', rng).ok, true);
  assert.strictEqual(expr.grade(q, '2*l', rng).ok, false);
  assert.strictEqual(expr.grade(q, 'sin(', rng).invalid, true);
  assert.strictEqual(expr.evaluate(expr.parse('sin(pi/2)', []), {}), 1);
  assert.strictEqual(expr.evaluate(expr.parse('2x^2', ['x']), { x: 3 }), 18);
  assert.strictEqual(expr.evaluate(expr.parse('-2^2', []), {}), -4);
  assert.strictEqual(expr.evaluate(expr.parse('2^3^2', []), {}), 512);
  assert.strictEqual(expr.evaluate(expr.parse('ln(e)', []), {}), 1);
});

test('video card subtitle follows the endorsed flag', () => {
  const src = fs.readFileSync(path.join(PUB, 'skilltree.js'), 'utf8');
  const start = src.indexOf('const YT_ID = /^[A-Za-z0-9_-]{11}$/;');
  const end = src.indexOf('\nfunction renderPanel()');
  assert(start !== -1 && end > start, 'video card source');
  const el = (tag, props, ...kids) => ({ tag, props: props || {}, kids });
  const recommendedVideoCard = new Function('el', src.slice(start, end) + '\nreturn recommendedVideoCard;')(el);
  const kicker = video => {
    const card = recommendedVideoCard(video);
    assert(card, 'expected a card');
    const copy = card.kids.find(node => node.props.class === 'video-copy');
    const span = copy.kids.flat(Infinity).find(node => node.props && node.props.class === 'video-kicker');
    return span.props.text;
  };
  const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  assert.strictEqual(kicker({ url }), 'Relevant 3rd party video (not endorsed)');
  assert.strictEqual(kicker({ url, endorsed: false }), 'Relevant 3rd party video (not endorsed)');
  assert.strictEqual(kicker({ url, endorsed: true }), 'Recommended 3rd party video');
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
