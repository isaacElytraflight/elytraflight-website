/**
 * Sorted course and box snapshot. run_gates.py rewrites docs/catalog-snapshot.json
 * from the live authoring files. test-content.js checks that file still matches.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..', '..');
const SNAPSHOT_PATH = path.join(REPO, 'docs', 'catalog-snapshot.json');

function topLevel(boxes) {
  const childIds = new Set();
  for (const box of boxes) for (const id of box.children || []) childIds.add(id);
  return boxes.filter(box => !childIds.has(box.id));
}

function byIdSort(rows) {
  return rows.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function buildSnapshot(graph, collections) {
  const skills = graph.skills || [];
  const boxes = collections.boxes || [];
  const playable = skills.filter(skill => skill.status !== 'coming-soon').length;
  const parent = {};
  for (const box of boxes) for (const id of box.children || []) parent[id] = box.id;
  const tops = topLevel(boxes);
  const courses = byIdSort(tops.map(box => ({
    id: box.id,
    kind: box.kind || '',
    chapters: (box.children || []).slice().sort()
  })));
  const boxRows = byIdSort(boxes.map(box => ({
    id: box.id,
    kind: box.kind || '',
    parent: parent[box.id] || null,
    skills: (box.skills || []).length
  })));
  return {
    counts: {
      skills: skills.length,
      playable,
      comingSoon: skills.length - playable,
      retired: Object.keys(graph.retired || {}).length,
      boxes: boxes.length,
      courses: tops.filter(box => box.kind === 'course').length,
      textbooks: tops.filter(box => box.kind === 'textbook').length,
      chapters: boxes.filter(box => box.kind === 'chapter').length
    },
    courses,
    boxes: boxRows
  };
}

function readAuthoring() {
  const graph = JSON.parse(fs.readFileSync(path.join(REPO, 'skilltree', 'ee105_skills_draft.json'), 'utf8'));
  const collections = JSON.parse(fs.readFileSync(path.join(REPO, 'skilltree', 'collections.json'), 'utf8'));
  return { graph, collections };
}

function snapshotText(snapshot) {
  return JSON.stringify(snapshot, null, 2) + '\n';
}

function loadSnapshot() {
  return JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
}

module.exports = {
  REPO,
  SNAPSHOT_PATH,
  topLevel,
  buildSnapshot,
  readAuthoring,
  snapshotText,
  loadSnapshot
};
