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

function catalogLabels(collectionsDoc) {
  const labels = new Set();
  for (const box of collectionsDoc.boxes || []) {
    if (box.tab_title) labels.add(box.tab_title);
  }
  return labels;
}

function rootSkillIds(graphDoc) {
  return new Set((graphDoc.skills || []).filter(skill => skill.root === true).map(skill => skill.id));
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
  const roots = rootSkillIds(graphDoc);
  for (const id of ids) {
    if (roots.has(id)) continue;
    assert(seen.has(id), 'skill missing from every box: ' + id);
  }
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


const graph = JSON.parse(fs.readFileSync(path.join(SRC, 'skills.json'), 'utf8'));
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
  assert.strictEqual(typeof graph.version, 'number');
  assert(graph.version >= 1, 'graph version');
  assert.strictEqual(new Set(skills.map(s => s.id)).size, skills.length, 'skill ids are unique');
  const playable = playableSkills(skills);
  assert.strictEqual(playable.length + skills.filter(s => s.status === 'coming-soon').length, skills.length);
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
  const roots = rootSkillIds(graph);
  for (const id of skillIds) {
    if (roots.has(id)) continue;
    assert(seen.has(id), 'live skill missing from collections: ' + id);
  }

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

test('retired progress merges into the survivor and ids outside the save stay unset', () => {
  const live = skills.find(skill => skill.status !== 'coming-soon').id;
  const retiredMap = { old: 'kept' };
  const input = {
    version: 1,
    savedAt: 5,
    skills: {
      old: { tier: 3, lastPracticed: 20, history: [{ t: 4, passed: true }] },
      kept: { tier: 1, lastPracticed: 10, history: [{ t: 2, passed: false }] },
      [live]: { tier: 2, lastPracticed: 8, history: [] }
    }
  };
  const { progress, changed } = migrateRetiredProgress(input, retiredMap);
  assert.strictEqual(changed, true);
  assert.strictEqual(progress.skills.old, undefined);
  assert.strictEqual(progress.skills.kept.tier, 3);
  assert.strictEqual(progress.skills.kept.lastPracticed, 20);
  assert.deepStrictEqual(progress.skills.kept.history.map(h => h.t), [2, 4]);
  assert.strictEqual(progress.skills[live].tier, 2);
  const untouched = skills.map(s => s.id).filter(id => !input.skills[id]).slice(0, 4);
  for (const id of untouched) {
    assert.strictEqual(progress.skills[id], undefined, id + ' starts with no progress record');
  }
  const again = migrateRetiredProgress(progress, retiredMap);
  assert.strictEqual(again.changed, false);
});

test('feedback-domain closures contain no EE-only skill', () => {
  const byId = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  const feedbackBoxes = collections.boxes.filter(box => box.domain === 'feedback');
  const eeBoxes = collections.boxes.filter(box => box.domain === 'ee-devices');
  assert(feedbackBoxes.length > 0, 'a box is marked domain feedback');
  assert(eeBoxes.length > 0, 'a box is marked domain ee-devices');
  const feedback = new Set();
  for (const box of feedbackBoxes) for (const id of skillsInBox(box, byId)) feedback.add(id);
  const ee = new Set();
  for (const box of eeBoxes) for (const id of skillsInBox(box, byId)) ee.add(id);
  const eeOnly = new Set([...ee].filter(id => !feedback.has(id)));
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
  for (const id of feedback) {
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
  const roots = rootSkillIds(graph);
  for (const id of builtIds) {
    if (roots.has(id)) continue;
    assert(covered.has(id), 'built skill missing from top-level boxes: ' + id);
  }
  for (const box of builtCollections.boxes) {
    for (const sid of box.skills || []) {
      assert(builtIds.includes(sid), 'built collection lists unknown ' + sid);
      assert(!retiredIds.has(sid), 'built collection lists retired ' + sid);
    }
  }
});

test('course selector labels follow the pattern and the catalog', () => {
  const allow = catalogLabels(collections);
  const byId = Object.fromEntries(collections.boxes.map(box => [box.id, box]));
  const shellDir = path.join(REPO, 'public', 'skilltree');
  const shell = fs.readdirSync(shellDir)
    .filter(name => name === 'skilltree.js' || /^skilltree-.+\.js$/.test(name))
    .map(name => fs.readFileSync(path.join(shellDir, name), 'utf8'))
    .join('\n');
  assert(shell.includes('function init'), 'the course-label scan must cover the app shell');
  assert(!shell.includes('EECS 127'), 'the course label lives on the box, not in the app shell');
  const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.json'), 'utf8'));
  const built = JSON.parse(fs.readFileSync(path.join(PUB, manifest.collections.file), 'utf8'));
  const builtById = Object.fromEntries(built.boxes.map(box => [box.id, box]));
  for (const box of topLevelBoxes(collections.boxes)) {
    assert(LABEL_RE.test(box.tab_title), box.id + ' ' + box.tab_title);
    assert(allow.has(box.tab_title), 'catalog missing ' + box.tab_title);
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

function blockCountFaults(figure, alt) {
  const boxes = (String(figure || '').match(/<rect\b/g) || []).length;
  const saysTwo = /\bTwo blocks\b/.test(alt || '');
  const saysThree = /\bThree blocks\b/.test(alt || '');
  if (!boxes || (!saysTwo && !saysThree)) return [];
  if (saysTwo && saysThree) return ['alt says both Two blocks and Three blocks'];
  if (saysTwo && boxes !== 2) return ['alt says Two blocks but draws ' + boxes];
  if (saysThree && boxes !== 3) return ['alt says Three blocks but draws ' + boxes];
  return [];
}

test('a block-count checker flags a synthetic figure and ignores prose', () => {
  const broken = blockCountFaults('<svg><rect x="0" y="0"/></svg>', 'Two blocks in a row');
  assert.deepStrictEqual(broken, ['alt says Two blocks but draws 1']);
  assert.deepStrictEqual(blockCountFaults('<svg><rect/><rect/></svg>', 'Two blocks'), []);
  assert.deepStrictEqual(blockCountFaults('<svg></svg>', 'Three marks on a number line'), []);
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

function feedbackFaults(svg, alt) {
  const texts = svgTexts(svg);
  const circles = svgCircles(svg);
  const label = name => texts.find(t => t.t === name);
  const faults = [];
  if (label('r') && label('e') && circles.length) {
    const junction = circles.reduce((a, b) => (a.x < b.x ? a : b));
    if (!(label('r').x < junction.x)) faults.push('r is not left of the summer');
    if (!(label('e').x > junction.x)) faults.push('e is not right of the summer');
    const returnSign = texts.find(t => (t.t === '−' || t.t === '+') && t.y > junction.y + 8 && Math.abs(t.x - junction.x) < 40);
    const referenceSign = texts.find(t => t.t === '+' && t.y < junction.y - 4 && Math.abs(t.x - junction.x) < 40);
    if (!referenceSign) faults.push('reference input has no plus');
    const upward = svgLines(svg).some(ln =>
      Math.abs(ln.x1 - junction.x) < 1.5 && Math.abs(ln.x2 - junction.x) < 1.5 && ln.y1 > ln.y2);
    if (!upward) faults.push('return arrow does not enter the summer');
    if (/subtract/.test(alt || '') && !(returnSign && returnSign.t === '−')) faults.push('return is not marked minus');
    if (/added at the input/.test(alt || '')) {
      if (!(returnSign && returnSign.t === '+')) faults.push('return is not marked plus');
      if (texts.some(t => t.t === '−')) faults.push('positive loop still shows a minus');
    }
  }
  if (/disturbance/.test(alt || '') && label('d') && circles.length >= 2) {
    const rects = [...String(svg).matchAll(/<rect x="([^"]+)"/g)].map(m => Number(m[1]));
    const outputSummer = Math.max(...circles.map(c => c.x));
    if (rects.length && !(outputSummer > Math.max(...rects))) faults.push('disturbance is before the forward blocks');
    arrowGaps(svg).forEach(gap => {
      if (gap < 40) faults.push('arrowheads ' + gap + 'px apart');
    });
  }
  return faults;
}

function arrowGaps(svg) {
  const tips = [...String(svg || '').matchAll(/<polygon points="([^"]+)"/g)].map(m => {
    const [x, y] = m[1].split(/[\s,]+/).map(Number);
    return { x, y };
  });
  if (tips.length < 2) return [];
  const mainY = tips.map(t => t.y).sort((a, b) => a - b)[Math.floor(tips.length / 2)];
  const horiz = tips.filter(t => Math.abs(t.y - mainY) < 1.5).map(t => t.x).sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < horiz.length; i++) gaps.push(horiz[i] - horiz[i - 1]);
  return gaps;
}

test('feedback figures keep signs, sides, and disturbance order', () => {
  const swapped = '<svg><circle cx="40" cy="20" r="4"/><text x="50" y="20">r</text><text x="10" y="20">e</text><text x="40" y="10">+</text><text x="40" y="36">−</text><line x1="40" y1="40" x2="40" y2="24"/></svg>';
  assert(feedbackFaults(swapped, 'subtract').some(item => item.indexOf('r is not') === 0));
  const banks = readJsonDir(path.join(SRC, 'bank'));
  const explainers = readJsonDir(path.join(SRC, 'explainers'));
  const figures = [];
  for (const bank of Object.values(banks)) {
    for (const q of bank.questions || []) {
      if (q.figure) figures.push({ id: q.id, svg: q.figure, alt: q.figure_alt || '' });
    }
  }
  for (const exp of Object.values(explainers)) {
    for (const section of exp.sections || []) {
      if (section.figure_svg) figures.push({ id: exp.id, svg: section.figure_svg, alt: section.figure_alt || '' });
    }
  }
  for (const item of figures) {
    assert.deepStrictEqual(feedbackFaults(item.svg, item.alt), [], item.id);
  }
  const crowded = '<svg><text x="1" y="1">d</text><circle cx="10" cy="10" r="2"/><circle cx="80" cy="10" r="2"/><rect x="20" y="0"/><polygon points="10,10 12,12"/><polygon points="20,10 22,12"/></svg>';
  assert(feedbackFaults(crowded, 'a disturbance at the output').some(item => item.indexOf('arrowheads ') === 0));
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
  require('../explainer-video.js');
  const src = fs.readFileSync(path.join(PUB, 'skilltree-panel.js'), 'utf8');
  const start = src.indexOf('function recommendedVideoCard(video)');
  const end = src.indexOf('\nfunction togglePanelDetails()');
  assert(start !== -1 && end > start, 'video card source');
  const el = (tag, props, ...kids) => ({ tag, props: props || {}, kids });
  const recommendedVideoCard = new Function('app', 'window', src.slice(start, end) + '\nreturn recommendedVideoCard;')({ el }, globalThis);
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
