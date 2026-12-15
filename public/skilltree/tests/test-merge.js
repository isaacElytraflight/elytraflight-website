/**
 * Unit tests for Elytraflight's Skill Tree merge functions.
 * 
 * Run: node test-merge.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { mergeSkillRecords: mergeSkill, mergeProgress, appendTodo, sessionTodoItems, normalizeScope, mergeScope, normalizeExam, mergeExams, normalizeSavedPlan, migrateRetiredProgress } = require('../migrate.js');
const Sim = require('../simcore.js');

const mergeTiming = (local, remote) => {
  if (!local) return remote;
  if (!remote) return local;
  
  const merged = {};
  for (const key of ['practice', 'challenge']) {
    const lArr = Array.isArray(local[key]) ? local[key] : [];
    const rArr = Array.isArray(remote[key]) ? remote[key] : [];
    const seen = new Set(lArr.map(s => s.t));
    merged[key] = [...lArr, ...rArr.filter(s => !seen.has(s.t))].sort((a, b) => a.t - b.t).slice(-50);
  }
  return merged;
};

const now = Date.now();
const DAY = 86400000;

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

console.log('\n=== Merge Function Unit Tests ===\n');

test('mergeSkill: null + null = null', () => {
  assert.strictEqual(mergeSkill(null, null), null);
});

test('mergeSkill: local only returns local', () => {
  const local = { tier: 2, lastPracticed: now, history: [] };
  const result = mergeSkill(local, null);
  assert.deepStrictEqual(result, local);
});

test('mergeSkill: remote only returns remote', () => {
  const remote = { tier: 3, lastPracticed: now, history: [] };
  const result = mergeSkill(null, remote);
  assert.deepStrictEqual(result, remote);
});

test('mergeSkill: keeps higher tier', () => {
  const local = { tier: 2, lastPracticed: now - DAY, history: [] };
  const remote = { tier: 4, lastPracticed: now - 2 * DAY, history: [] };
  const result = mergeSkill(local, remote);
  assert.strictEqual(result.tier, 4);
});

test('mergeSkill: keeps latest lastPracticed', () => {
  const local = { tier: 2, lastPracticed: now - DAY, history: [] };
  const remote = { tier: 1, lastPracticed: now, history: [] };
  const result = mergeSkill(local, remote);
  assert.strictEqual(result.lastPracticed, now);
});

test('mergeSkill: merges and dedupes history by timestamp', () => {
  const local = { tier: 2, lastPracticed: now, history: [
    { t: now - 3 * DAY, passed: true },
    { t: now - DAY, passed: false }
  ]};
  const remote = { tier: 2, lastPracticed: now, history: [
    { t: now - 2 * DAY, passed: true },
    { t: now - DAY, passed: false }
  ]};
  const result = mergeSkill(local, remote);
  assert.strictEqual(result.history.length, 3);
  assert.deepStrictEqual(result.history.map(h => h.t), [now - 3 * DAY, now - 2 * DAY, now - DAY]);
});

test('mergeSkill: limits history to 60 entries', () => {
  const makeHistory = (start, count) => Array.from({ length: count }, (_, i) => ({ t: start + i * 1000, passed: true }));
  const local = { tier: 2, lastPracticed: now, history: makeHistory(0, 40) };
  const remote = { tier: 2, lastPracticed: now, history: makeHistory(40000, 40) };
  const result = mergeSkill(local, remote);
  assert.strictEqual(result.history.length, 60);
});

test('mergeProgress: null local returns remote', () => {
  const remote = { version: 1, skills: { bode: { tier: 2, lastPracticed: now, history: [] } } };
  const result = mergeProgress(null, remote);
  assert.deepStrictEqual(result, remote);
});

test('mergeProgress: null remote returns local', () => {
  const local = { version: 1, skills: { bode: { tier: 2, lastPracticed: now, history: [] } } };
  const result = mergeProgress(local, null);
  assert.deepStrictEqual(result, local);
});

test('mergeProgress: merges skills from both', () => {
  const local = { version: 1, skills: { 
    bode: { tier: 2, lastPracticed: now - DAY, history: [] },
    tf: { tier: 1, lastPracticed: now, history: [] }
  }};
  const remote = { version: 1, skills: { 
    bode: { tier: 3, lastPracticed: now, history: [] },
    phasors: { tier: 4, lastPracticed: now, history: [] }
  }};
  const result = mergeProgress(local, remote);
  assert.strictEqual(Object.keys(result.skills).length, 3);
  assert.strictEqual(result.skills.bode.tier, 3);
  assert.strictEqual(result.skills.tf.tier, 1);
  assert.strictEqual(result.skills.phasors.tier, 4);
});

test('mergeTiming: null local returns remote', () => {
  const remote = { practice: [{ t: now, d: 10 }], challenge: [] };
  const result = mergeTiming(null, remote);
  assert.deepStrictEqual(result, remote);
});

test('mergeTiming: null remote returns local', () => {
  const local = { practice: [{ t: now, d: 10 }], challenge: [] };
  const result = mergeTiming(local, null);
  assert.deepStrictEqual(result, local);
});

test('mergeTiming: dedupes by timestamp', () => {
  const local = { practice: [{ t: 1000, d: 10 }, { t: 2000, d: 15 }], challenge: [] };
  const remote = { practice: [{ t: 2000, d: 15 }, { t: 3000, d: 20 }], challenge: [] };
  const result = mergeTiming(local, remote);
  assert.strictEqual(result.practice.length, 3);
  assert.deepStrictEqual(result.practice.map(s => s.t), [1000, 2000, 3000]);
});

test('mergeProgress: keeps an older save that has no todo or scope', () => {
  const local = { version: 1, skills: { bode: { tier: 1, lastPracticed: now, history: [] } } };
  const remote = { version: 1, skills: { tf: { tier: 2, lastPracticed: now, history: [] } } };
  const result = mergeProgress(local, remote);
  assert.strictEqual(result.todo, undefined);
  assert.strictEqual(result.scope, undefined);
  assert.strictEqual(result.exams, undefined);
  assert.strictEqual(result.skills.bode.tier, 1);
  assert.strictEqual(result.skills.tf.tier, 2);
});

test('mergeProgress: concatenates todo lists, local order first, and dedupes', () => {
  const local = { version: 1, savedAt: now - DAY, skills: { bode: { tier: 1, lastPracticed: now, history: [] } },
    todo: [{ type: 'skill', id: 'bode' }, { type: 'challenge', id: 'tf' }] };
  const remote = { version: 1, savedAt: now, skills: { bode: { tier: 2, lastPracticed: now, history: [] } },
    todo: [{ type: 'challenge', id: 'tf' }, { type: 'skill', id: 'phasors' }] };
  const result = mergeProgress(local, remote);
  assert.deepStrictEqual(result.todo, [
    { type: 'skill', id: 'bode' },
    { type: 'challenge', id: 'tf' },
    { type: 'skill', id: 'phasors' }
  ]);
  assert.strictEqual(result.skills.bode.tier, 2);
});

test('mergeProgress: newer savedAt wins the scope, and a missing scope does not wipe one', () => {
  const older = { version: 1, savedAt: now - DAY, scope: { v: 2, boxes: ['ee105-ch2'] }, skills: { bode: { tier: 1, lastPracticed: now, history: [] } } };
  const newer = { version: 1, savedAt: now, scope: { v: 2, all: true }, skills: { bode: { tier: 1, lastPracticed: now, history: [] } } };
  assert.deepStrictEqual(mergeProgress(older, newer).scope, { v: 2, all: true });
  assert.deepStrictEqual(mergeProgress(newer, older).scope, { v: 2, all: true });
  const noScope = { version: 1, savedAt: now + DAY, skills: { bode: { tier: 1, lastPracticed: now, history: [] } } };
  assert.deepStrictEqual(mergeProgress(older, noScope).scope, { v: 2, boxes: ['ee105-ch2'] });
  assert.deepStrictEqual(normalizeScope('ee105-ch2'), { v: 2, boxes: ['ee105-ch2'] });
  assert.strictEqual(mergeScope(null, null), null);
});

test('session queue: skills before challenges, skip ids, append dedupes without mutating', () => {
  const row = {
    practiced: ['soon', 'alpha', 'beta'],
    challenges: [{ id: 'gamma', from: 1, to: 2 }, { id: 'soon' }, 'beta']
  };
  const items = sessionTodoItems(row, new Set(['soon']));
  assert.deepStrictEqual(items, [
    { type: 'skill', id: 'alpha' },
    { type: 'skill', id: 'beta' },
    { type: 'challenge', id: 'gamma' },
    { type: 'challenge', id: 'beta' }
  ]);
  const existing = [{ type: 'skill', id: 'alpha' }];
  const snapshot = JSON.parse(JSON.stringify(existing));
  const { todo, added } = appendTodo(existing, items);
  assert.strictEqual(added, 3);
  assert.deepStrictEqual(existing, snapshot);
  assert.deepStrictEqual(todo, [
    { type: 'skill', id: 'alpha' },
    { type: 'skill', id: 'beta' },
    { type: 'challenge', id: 'gamma' },
    { type: 'challenge', id: 'beta' }
  ]);
  assert.strictEqual(appendTodo(todo, items).added, 0);
});

test('appendTodo keeps the higher starting tier when the same line is merged', () => {
  const low = [{ type: 'challenge', id: 'bode', from: 1 }];
  const high = [{ type: 'challenge', id: 'bode', from: 2 }];
  const up = appendTodo(low, high);
  assert.strictEqual(up.added, 0);
  assert.deepStrictEqual(up.todo, [{ type: 'challenge', id: 'bode', from: 2 }]);
  assert.deepStrictEqual(appendTodo(high, low).todo, [{ type: 'challenge', id: 'bode', from: 2 }]);
  assert.deepStrictEqual(appendTodo([{ type: 'skill', id: 'bode' }], [{ type: 'skill', id: 'bode', from: 0 }]).todo, [
    { type: 'skill', id: 'bode', from: 0 }
  ]);
  const junk = [{ type: 'skill', id: 'bode', from: 1.5, extra: true }];
  assert.deepStrictEqual(appendTodo([], junk).todo, [{ type: 'skill', id: 'bode' }]);
});

test('mergeExams keeps both devices and lets the later save win the same id', () => {
  const local = [{ id: 'a', date: '2026-12-01', box: 'me132' }, { id: 'b', date: '2026-12-02', skills: ['bode'] }];
  const remote = [{ id: 'a', date: '2026-12-15', label: 'Final', skills: ['tf'] }, { id: 'c', date: '2026-11-20', skills: ['tf', 'tf'] }];
  const merged = mergeExams(local, remote, 1, 2);
  assert.deepStrictEqual(merged, [
    { id: 'a', date: '2026-12-15', label: 'Final', skills: ['tf'] },
    { id: 'b', date: '2026-12-02', skills: ['bode'] },
    { id: 'c', date: '2026-11-20', skills: ['tf'] }
  ]);
  assert.deepStrictEqual(mergeExams(local, remote, 5, 2)[0], { id: 'a', date: '2026-12-01', box: 'me132' });
  const withSkills = { version: 1, savedAt: 2, skills: { bode: { tier: 1, lastPracticed: now, history: [] } }, exams: remote };
  const kept = mergeProgress(
    { version: 1, savedAt: 1, skills: { bode: { tier: 1, lastPracticed: now, history: [] } }, exams: local },
    withSkills
  );
  assert.strictEqual(kept.exams[0].date, '2026-12-15');
  assert.strictEqual(mergeProgress(
    { version: 1, skills: { bode: { tier: 1, lastPracticed: now, history: [] } }, exams: local },
    { version: 1, skills: { bode: { tier: 1, lastPracticed: now, history: [] } } }
  ).exams.length, 2);
  assert.strictEqual(normalizeExam({ id: 'x', date: '2026-02-31', box: 'me132' }), null);
  assert.strictEqual(mergeExams(null, null, 0, 0), null);
});

test('study days stop before the exam and sessions spread across them', () => {
  assert.deepStrictEqual(Sim.studyDates('2026-11-12', '2026-11-19'), [
    '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18'
  ]);
  assert.deepStrictEqual(Sim.studyDates('2026-11-12', '2026-11-13'), ['2026-11-12']);
  assert.deepStrictEqual(Sim.studyDates('2026-11-12', '2026-11-12'), ['2026-11-12']);
  assert.deepStrictEqual(Sim.studyDates('2026-11-12', '2026-11-10'), ['2026-11-12']);
  assert.strictEqual(Sim.studyDayCount('2026-01-01', '2040-01-01'), Sim.MAX_STUDY_DAYS);
  assert.strictEqual(Sim.examCountdown('2026-11-12', '2026-11-18').text, 'Exam in 6 days');
  assert.strictEqual(Sim.examCountdown('2026-11-12', '2026-11-13').text, 'Exam tomorrow');
  assert.strictEqual(Sim.examCountdown('2026-11-12', '2026-11-12').text, 'Exam today');
  assert.strictEqual(Sim.examCountdown('2026-11-12', '2026-11-11').text, 'Exam was yesterday');
  assert.strictEqual(Sim.examCountdown('2026-11-12', '2026-11-10').text, 'Exam was 2 days ago');
  assert.deepStrictEqual(Sim.spreadSessionIndexes(3, 7), [[0], [], [], [1], [], [], [2]]);
  assert.deepStrictEqual(Sim.spreadSessionIndexes(4, 2), [[0, 1], [2, 3]]);
  assert.deepStrictEqual(Sim.spreadSessionIndexes(1, 5), [[0], [], [], [], []]);
  assert.deepStrictEqual(Sim.spreadSessionIndexes(0, 3), [[], [], []]);
  assert.strictEqual(Sim.nextSessionDay(3, 7, 0), 3);
  const items = [
    { type: 'skill', id: 'a' },
    { type: 'challenge', id: 'c' },
    { type: 'challenge', id: 'b' },
    { type: 'skill', id: 'd' }
  ];
  assert.deepStrictEqual(Sim.orderSessionItems(items, { b: 10, c: 50 }), [
    { type: 'skill', id: 'a' },
    { type: 'skill', id: 'd' },
    { type: 'challenge', id: 'b' },
    { type: 'challenge', id: 'c' }
  ]);
  assert.deepStrictEqual(Sim.orderSessionItems(items, {}).filter(it => it.type === 'challenge').map(it => it.id), ['c', 'b']);
});

test('blended exam plans interleave and never pass an exam date', () => {
  const today = '2026-11-20';
  const eeDate = '2026-11-27';
  const meDate = '2026-12-04';
  const eeRows = [0, 1, 2, 3].map(i => ({ practiced: ['shared', 'ee' + i], challenges: [{ id: 'eeC' + i, from: 1 }] }));
  const meRows = [0, 1, 2, 3].map(i => ({ practiced: ['shared', 'me' + i], challenges: [{ id: 'meC' + i, from: 1 }] }));
  const sessions = Sim.mergeExamSessionPlans([
    { examId: 'early', examDate: eeDate, savedIndex: 0, today, rows: eeRows },
    { examId: 'later', examDate: meDate, savedIndex: 1, today, rows: meRows }
  ]);
  const ee = sessions.filter(s => s.examId === 'early');
  const me = sessions.filter(s => s.examId === 'later');
  assert(ee.length > 0 && me.length > 0);
  assert(ee.every(s => s.date < eeDate), 'an early-exam session lands on or after its exam');
  assert(me.every(s => s.date < meDate), 'a later-exam session lands on or after its exam');
  assert(me.some(s => s.date <= ee[ee.length - 1].date), 'the later exam should appear before the earlier one is finished');
  assert.strictEqual(me[0].date, ee[0].date, 'both exams start on the early study days');
  const shared = sessions.filter(s => s.items.some(it => it.type === 'skill' && it.id === 'shared'));
  assert.strictEqual(shared.length, 1);
  assert.strictEqual(shared[0].examId, 'early');
  const dates = sessions.map(s => s.date);
  const sorted = dates.slice().sort();
  assert.deepStrictEqual(dates, sorted, 'sessions are ordered by date');
});

test('plan pace covers behind, today, caught up, and ahead', () => {
  const today = '2026-11-20';
  assert.deepStrictEqual(Sim.planPaceStatus([{ date: '2026-11-19', complete: false }, { date: '2026-11-18', complete: false }], today), {
    kind: 'behind', n: 2, text: '2 sessions behind'
  });
  assert.strictEqual(Sim.planPaceStatus([{ date: '2026-11-19', complete: false }], today).text, '1 session behind');
  assert.deepStrictEqual(Sim.planPaceStatus([{ date: today, complete: false }, { date: today, complete: false }], today), {
    kind: 'today', n: 2, text: '2 sessions left to complete today'
  });
  assert.strictEqual(Sim.planPaceStatus([{ date: today, complete: false }], today).text, '1 session left to complete today');
  assert.deepStrictEqual(Sim.planPaceStatus([{ date: '2026-11-19', complete: true }, { date: today, complete: true }], today), {
    kind: 'caught', n: 0, text: '✓ all caught up!'
  });
  assert.deepStrictEqual(Sim.planPaceStatus([{ date: '2026-11-21', complete: true }, { date: '2026-11-22', complete: true }], today), {
    kind: 'ahead', n: 2, text: '⭐ 2 sessions ahead'
  });
  assert.strictEqual(Sim.planPaceStatus([{ date: '2026-11-21', complete: true }], today).text, '⭐ 1 session ahead');
  assert.strictEqual(Sim.planPaceStatus([
    { date: '2026-11-19', complete: false },
    { date: today, complete: false },
    { date: '2026-11-21', complete: true }
  ], today).kind, 'behind', 'behind wins over today and ahead');
});

test('a saved plan stays fresh when an exam date simply passes', () => {
  const saved = [
    { id: 'ee', date: '2026-11-27', box: 'ee105-ucb' },
    { id: 'me', date: '2026-12-04', box: 'me132', label: 'Final' }
  ];
  const later = '2026-11-28';
  assert.strictEqual(Sim.savedExamPlanStale(saved, [
    { id: 'ee', date: '2026-11-27', box: 'ee105-ucb' },
    { id: 'me', date: '2026-12-04', box: 'me132', label: 'Midterm' }
  ], later), false, 'the passed exam drops out, and a label change does not stale the plan');
  assert.strictEqual(Sim.savedExamPlanStale(saved, [
    { id: 'me', date: '2026-12-04', skills: ['bode'] }
  ], later), true, 'editing the remaining exam still stales the plan');
  assert.strictEqual(Sim.savedExamPlanStale(saved, [
    { id: 'me', date: '2026-12-04', box: 'me132' },
    { id: 'quiz', date: '2026-12-01', box: 'me132' }
  ], later), true, 'adding an exam still stales the plan');
  assert.strictEqual(Sim.savedExamPlanStale(saved, saved, '2026-11-20'), false);
});

test('merge keeps the newer saved plan and does not drop a plan source', () => {
  const older = {
    version: 1, savedAt: 1,
    skills: { bode: { tier: 1, lastPracticed: now, history: [] } },
    todo: [{ type: 'skill', id: 'bode', source: 'plan', from: 0 }],
    savedPlan: { createdAt: 10, exams: [{ id: 'a', date: '2026-12-01', box: 'me132' }], sessions: [] }
  };
  const newer = {
    version: 1, savedAt: 2,
    skills: { bode: { tier: 1, lastPracticed: now, history: [] } },
    todo: [{ type: 'challenge', id: 'tf' }],
    savedPlan: {
      createdAt: 20,
      exams: [{ id: 'b', date: '2026-12-15', skills: ['tf'] }],
      sessions: [{ n: 1, date: '2026-12-01', examId: 'b', items: [{ type: 'challenge', id: 'tf', from: 1 }] }]
    }
  };
  const merged = mergeProgress(older, newer);
  assert.strictEqual(merged.savedPlan.createdAt, 20);
  assert.strictEqual(merged.savedPlan.exams[0].id, 'b');
  assert.strictEqual(merged.savedPlan.sessions[0].items[0].from, 1);
  assert.deepStrictEqual(merged.todo, [
    { type: 'skill', id: 'bode', from: 0, source: 'plan' },
    { type: 'challenge', id: 'tf' }
  ]);
  assert.strictEqual(mergeProgress(newer, older).savedPlan.createdAt, 20);
  const kept = appendTodo([{ type: 'skill', id: 'bode' }], [{ type: 'skill', id: 'bode', source: 'plan', from: 0 }]);
  assert.deepStrictEqual(kept.todo, [{ type: 'skill', id: 'bode', from: 0, source: 'plan' }]);
  assert.strictEqual(kept.added, 0);
});

test('row layers let the next row into a session and hold the row after that', () => {
  const graph = {
    ids: ['low', 'next', 'high', 'child'],
    prereqs: { low: [], next: [], high: [], child: ['low'] },
    maxTier: { low: 1, next: 1, high: 1, child: 1 }
  };
  const open = Sim.simulate(graph, {}, { practiceMin: 1, challengeMin: 1 });
  assert.deepStrictEqual(open.rows[0].practiced.slice().sort(), ['high', 'low', 'next']);
  const planned = Sim.simulate(graph, {}, {
    practiceMin: 1, challengeMin: 1,
    rowLayers: { low: 0, next: 1, high: 4, child: 1 }
  });
  assert.deepStrictEqual(planned.rows[0].practiced.slice().sort(), ['low', 'next']);
  assert.strictEqual(planned.rows[0].practiced.indexOf('high'), -1);
  const rowOf = id => planned.rows.find(r => r.practiced.indexOf(id) >= 0);
  const lowRow = rowOf('low'), childRow = rowOf('child'), highRow = rowOf('high');
  assert(lowRow && childRow && highRow);
  assert(lowRow.n < childRow.n, 'the child waits until its prerequisite has been practiced');
  assert(childRow.n < highRow.n, 'a skill two rows up waits for the lower unfinished rows');
  const waited = Sim.simulate({
    ids: ['root', 'filler', 'child'],
    prereqs: { root: [], filler: [], child: ['root'] },
    maxTier: { root: 1, filler: 1, child: 1 }
  }, {}, { practiceMin: 1, challengeMin: 1, rowLayers: { root: 0, filler: 1, child: 5 } });
  assert.deepStrictEqual(waited.rows[0].practiced.slice().sort(), ['filler', 'root']);
  assert.deepStrictEqual(waited.critical.chain, ['root', 'child']);
  const openChain = Sim.simulate({
    ids: ['a', 'b'],
    prereqs: { a: [], b: ['a'] },
    maxTier: { a: 1, b: 1 }
  }, {}, { practiceMin: 1, challengeMin: 1 });
  assert.deepStrictEqual(openChain.critical.chain, ['a', 'b']);
  const held = Sim.simulate({
    ids: ['hold', 'high'],
    prereqs: { hold: [], high: [] },
    maxTier: { hold: 4, high: 1 }
  }, { hold: 1 }, { practiceMin: 1, challengeMin: 1, rowLayers: { hold: 0, high: 2 } });
  assert.deepStrictEqual(held.rows[0].practiced, []);
  assert.strictEqual(held.rows[0].challenges[0].id, 'hold');
  assert.strictEqual(held.rows.find(r => r.practiced.indexOf('high') >= 0).n, 4);
});

test('balanced, adventurous, and methodical rows on a small fixture', () => {
  const ids = ['base', 'mid', 'tip', 'side', 'gap', 'marker', 'solo'];
  const prereqs = {
    base: [],
    mid: ['base'],
    tip: ['mid'],
    side: ['base'],
    gap: [],
    marker: ['mid', 'gap'],
    solo: []
  };
  const edges = [];
  ids.forEach(id => prereqs[id].forEach(p => edges.push([p, id])));
  assert.deepStrictEqual(Sim.assignRowLayers(ids, edges, 'adventurous'), {
    base: 0, gap: 0, solo: 0, mid: 1, side: 1, tip: 2, marker: 2
  });
  assert.deepStrictEqual(Sim.assignRowLayers(ids, edges, 'balanced'), {
    base: 0, solo: 0, mid: 1, side: 1, gap: 1, tip: 2, marker: 2
  });
  assert.deepStrictEqual(Sim.assignRowLayers(ids, edges, 'structured'), Sim.assignRowLayers(ids, edges, 'balanced'));
  const methodical = Sim.assignRowLayers(ids, edges, 'methodical');
  assert.deepStrictEqual(methodical, {
    base: 0, mid: 1, gap: 1, tip: 2, marker: 2, side: 2, solo: 2
  });
  const top = Math.max(...ids.map(id => methodical[id]));
  ids.forEach(id => {
    const follows = ids.filter(other => prereqs[other].indexOf(id) >= 0);
    if (!follows.length) assert.strictEqual(methodical[id], top, id);
  });
  assert.strictEqual(methodical.mid, top - 1);
  assert.strictEqual(methodical.gap, top - 1);
  assert.strictEqual(methodical.base, top - 2);
});

test('planner lookahead allows row+1 and holds row+2 in every mode', () => {
  const ids = ['base', 'mid', 'tip', 'side', 'gap', 'marker', 'solo'];
  const prereqs = {
    base: [],
    mid: ['base'],
    tip: ['mid'],
    side: ['base'],
    gap: [],
    marker: ['mid', 'gap'],
    solo: []
  };
  const graph = {
    ids,
    prereqs,
    maxTier: { base: 4, mid: 4, tip: 1, side: 1, gap: 1, marker: 1, solo: 1 }
  };
  const edges = [];
  ids.forEach(id => prereqs[id].forEach(p => edges.push([p, id])));
  const opts = mode => ({
    practiceMin: 1,
    challengeMin: 1,
    rowLayers: Sim.assignRowLayers(ids, edges, mode)
  });
  const first = plan => plan.rows[0].practiced.slice().sort();
  const raised = { base: 3, mid: 3 };
  const adventurous = Sim.simulate(graph, raised, opts('adventurous'));
  assert.deepStrictEqual(first(adventurous), ['gap', 'side', 'solo']);
  assert.strictEqual(adventurous.rows[0].practiced.indexOf('tip'), -1);
  const balanced = Sim.simulate(graph, raised, opts('balanced'));
  assert.deepStrictEqual(first(balanced), ['gap', 'side', 'solo']);
  assert.strictEqual(balanced.rows[0].practiced.indexOf('tip'), -1);
  const methodical = Sim.simulate(graph, {}, opts('methodical'));
  assert.deepStrictEqual(first(methodical), ['base', 'gap']);
  assert.strictEqual(methodical.rows[0].practiced.indexOf('solo'), -1);
  assert.ok(methodical.rows.some(row => row.n > 1 && row.practiced.indexOf('solo') >= 0));
  assert.ok(adventurous.rows.some(row => row.n > 1 && row.practiced.indexOf('tip') >= 0));
  assert.ok(balanced.rows.some(row => row.n > 1 && row.practiced.indexOf('tip') >= 0));
});

test('outside prerequisite choice merges by later save, and unknown does not wipe one', () => {
  const skill = { bode: { tier: 1, lastPracticed: now, history: [] } };
  const older = { version: 1, savedAt: 1, skills: skill, outsidePrereqs: 'ignore' };
  const newer = { version: 1, savedAt: 2, skills: skill, outsidePrereqs: 'master' };
  assert.strictEqual(mergeProgress(older, newer).outsidePrereqs, 'master');
  assert.strictEqual(mergeProgress(newer, older).outsidePrereqs, 'master');
  const missing = { version: 1, savedAt: 3, skills: skill };
  assert.strictEqual(mergeProgress(newer, missing).outsidePrereqs, 'master');
  assert.strictEqual(mergeProgress(missing, older).outsidePrereqs, 'ignore');
  const junk = { version: 1, savedAt: 9, skills: skill, outsidePrereqs: 'sideways' };
  assert.strictEqual(mergeProgress(older, junk).outsidePrereqs, 'ignore');
  assert.strictEqual(mergeProgress(
    { version: 1, skills: skill },
    { version: 1, skills: skill }
  ).outsidePrereqs, undefined);
});

test('a saved plan keeps the outside-prerequisite option used to calculate it', () => {
  const plan = normalizeSavedPlan({
    createdAt: 5,
    exams: [{ id: 'a', date: '2026-12-14', box: 'me132' }],
    sessions: [],
    outsidePrereqs: 'master',
    outsideLevel2: 4
  });
  assert.strictEqual(plan.outsidePrereqs, 'master');
  assert.strictEqual(plan.outsideLevel2, 4);
  const dropped = normalizeSavedPlan({
    createdAt: 5,
    exams: [],
    sessions: [],
    outsidePrereqs: 'nope',
    outsideLevel2: -1
  });
  assert.strictEqual(dropped.outsidePrereqs, undefined);
  assert.strictEqual(dropped.outsideLevel2, undefined);
  const merged = mergeProgress(
    { version: 1, savedAt: 1, skills: { bode: { tier: 1, lastPracticed: now, history: [] } },
      savedPlan: { createdAt: 1, exams: [], sessions: [], outsidePrereqs: 'ignore' } },
    { version: 1, savedAt: 2, skills: { bode: { tier: 1, lastPracticed: now, history: [] } },
      savedPlan: { createdAt: 2, exams: [], sessions: [], outsidePrereqs: 'level2', outsideLevel2: 4 } }
  );
  assert.strictEqual(merged.savedPlan.outsidePrereqs, 'level2');
  assert.strictEqual(merged.savedPlan.outsideLevel2, 4);
  const retired = migrateRetiredProgress({
    version: 1,
    skills: { old: { tier: 1, lastPracticed: now, history: [] } },
    outsidePrereqs: 'ignore',
    savedPlan: {
      createdAt: 3,
      outsidePrereqs: 'ignore',
      exams: [{ id: 'a', date: '2026-12-01', skills: ['old'] }],
      sessions: [{ n: 1, date: '2026-11-01', items: [{ type: 'skill', id: 'old', from: 0 }] }]
    }
  }, { old: 'bode' }, ['bode']);
  assert.strictEqual(retired.progress.outsidePrereqs, 'ignore');
  assert.strictEqual(retired.progress.savedPlan.outsidePrereqs, 'ignore');
  assert.strictEqual(retired.progress.savedPlan.sessions[0].items[0].id, 'bode');
});

test('the same saved plan keeps today’s daily count from either copy', () => {
  const skill = id => ({ type: 'skill', id, from: 0 });
  const exams = [{ id: 'a', date: '2026-12-14', skills: ['bode', 'keep', 'gone', 'tail'] }];
  const plan = (createdAt, sessions, dailyDone) => ({ createdAt, exams, sessions, dailyDone });
  const progress = savedPlan => ({ version: 1, savedAt: 1, skills: {}, savedPlan });
  const one = [
    { n: 1, date: '2026-12-01', items: [skill('bode')] },
    { n: 2, date: '2026-12-02', items: [skill('keep')] }
  ];
  const yesterday = { date: '2026-12-01', ids: ['1'], seen: ['1'] };
  const today = { date: '2026-12-10', ids: ['2'], seen: ['2'] };
  const rolled = mergeProgress(progress(plan(5, one, today)), progress(plan(5, one, yesterday)));
  assert.strictEqual(rolled.savedPlan.dailyDone.date, '2026-12-10');
  assert.deepStrictEqual(rolled.savedPlan.dailyDone.ids, ['2']);
  assert.deepStrictEqual(rolled.savedPlan.dailyDone.seen, ['2', '1']);
  const other = { date: '2026-12-10', ids: ['1'], seen: ['1', '2'] };
  const both = mergeProgress(progress(plan(5, one, today)), progress(plan(5, one, other)));
  assert.deepStrictEqual(both.savedPlan.dailyDone.ids, ['2', '1']);
  assert.deepStrictEqual(both.savedPlan.dailyDone.seen, ['2', '1']);
  const replaced = mergeProgress(progress(plan(5, one, today)), progress(plan(6, one, yesterday)));
  assert.strictEqual(replaced.savedPlan.createdAt, 6);
  assert.deepStrictEqual(replaced.savedPlan.dailyDone.ids, ['1']);

  const part = (n, date, id) => ({ n, date, items: [skill(id)] });
  const localSessions = [{
    n: 1, date: '2026-11-01', items: [skill('keep'), skill('tail')],
    parts: [part(1, '2026-11-01', 'keep'), part(2, '2026-11-03', 'tail')]
  }];
  const remoteSessions = [{
    n: 1, date: '2026-11-01', items: [skill('keep'), skill('gone'), skill('tail')],
    parts: [part(1, '2026-11-01', 'keep'), part(2, '2026-11-02', 'gone'), part(3, '2026-11-03', 'tail')]
  }];
  const renumbered = mergeProgress(
    progress(plan(5, localSessions, { date: '2026-12-10', ids: ['1.2'], seen: ['1.1', '1.2'] })),
    progress(plan(5, remoteSessions, { date: '2026-12-10', ids: ['1.2', '1.3'], seen: ['1.1', '1.2', '1.3'] }))
  );
  assert.strictEqual(renumbered.savedPlan.sessions[0].parts.length, 2);
  assert.deepStrictEqual(renumbered.savedPlan.dailyDone.ids, ['1.2']);
  assert.deepStrictEqual(renumbered.savedPlan.dailyDone.seen, ['1.1', '1.2']);
  const onlyGone = mergeProgress(
    progress(plan(5, localSessions, { date: '2026-12-10', ids: [], seen: ['1.1'] })),
    progress(plan(5, remoteSessions, { date: '2026-12-10', ids: ['1.2'], seen: ['1.1', '1.2'] }))
  );
  assert.deepStrictEqual(onlyGone.savedPlan.dailyDone.ids, []);
  assert.deepStrictEqual(onlyGone.savedPlan.dailyDone.seen, ['1.1']);
  const again = migrateRetiredProgress(renumbered, {}, ['bode', 'keep', 'gone', 'tail']);
  assert.deepStrictEqual(again.progress.savedPlan.dailyDone.ids, ['1.2']);
  assert.strictEqual(again.progress.savedPlan.dailyDone.seen.indexOf('1.3'), -1);
});

test('dropping a part renumbers today’s daily block ids', () => {
  const savedPlan = {
    createdAt: 3,
    exams: [{ id: 'a', date: '2026-12-01', skills: ['keep', 'gone'] }],
    sessions: [{
      n: 1,
      date: '2026-11-01',
      items: [
        { type: 'skill', id: 'keep', from: 0 },
        { type: 'skill', id: 'gone', from: 0 }
      ],
      parts: [
        { n: 1, date: '2026-11-01', items: [{ type: 'skill', id: 'keep', from: 0 }] },
        { n: 2, date: '2026-11-02', items: [{ type: 'skill', id: 'gone', from: 0 }] },
        { n: 3, date: '2026-11-03', items: [{ type: 'skill', id: 'keep', from: 0 }] }
      ]
    }],
    dailyDone: { date: '2026-12-10', ids: ['1.2', '1.3'], seen: ['1.1', '1.2', '1.3'] }
  };
  const retired = migrateRetiredProgress({ version: 1, skills: {}, savedPlan }, {}, ['keep']);
  const parts = retired.progress.savedPlan.sessions[0].parts;
  assert.strictEqual(parts.length, 2);
  assert.strictEqual(parts[1].n, 2);
  assert.deepStrictEqual(retired.progress.savedPlan.dailyDone.ids, ['1.2']);
  assert.deepStrictEqual(retired.progress.savedPlan.dailyDone.seen, ['1.1', '1.2']);
  const again = migrateRetiredProgress(retired.progress, {}, ['keep']);
  assert.strictEqual(again.changed, false);
});

function graphProblems(prereqs) {
  const ids = new Set(Object.keys(prereqs));
  const problems = [];
  const visiting = new Set();
  const visited = new Set();
  function walk(id, stack) {
    if (!ids.has(id)) {
      problems.push('missing ' + id);
      return;
    }
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      problems.push('cycle ' + stack.concat(id).join(' -> '));
      return;
    }
    visiting.add(id);
    for (const pre of prereqs[id] || []) walk(pre, stack.concat(id));
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of ids) walk(id, []);
  return problems;
}

function outsidePlayable(prereqOf, playable, targets) {
  const target = new Set(targets);
  const out = [];
  const seen = new Set();
  const stack = targets.slice();
  while (stack.length) {
    const id = stack.pop();
    for (const pre of prereqOf(id) || []) {
      if (!playable(pre) || target.has(pre) || seen.has(pre)) continue;
      seen.add(pre);
      out.push(pre);
      stack.push(pre);
    }
  }
  return out.sort();
}

function planModeFaults(mode, targets, lookup, graph) {
  const faults = [];
  const target = new Set(targets);
  const prereqOf = lookup.prereqs;
  const playable = lookup.playable || (() => true);
  const topOf = lookup.top || (() => 4);
  const closure = new Set(outsidePlayable(prereqOf, playable, targets));
  if (mode === 'ignore') {
    if ((graph.extras || []).length) faults.push('ignore listed an extra');
    (graph.ids || []).forEach(id => {
      if (!target.has(id)) faults.push('ignore scheduled ' + id);
    });
  }
  if (mode === 'level2' || mode === 'master') {
    (graph.extras || []).forEach(id => {
      if (target.has(id) || !closure.has(id)) faults.push(id + ' is not an outside prerequisite');
    });
    closure.forEach(id => {
      if ((graph.extras || []).indexOf(id) < 0) faults.push('missing outside prerequisite ' + id);
    });
  }
  if (mode === 'master') {
    (graph.ids || []).forEach(id => {
      const top = topOf(id);
      if (top > Sim.READY_TIER && graph.maxTier[id] === Sim.READY_TIER) faults.push(id + ' left at Level 2');
    });
  }
  if (mode === 'level2') {
    (graph.extras || []).forEach(id => {
      const cap = Math.min(Sim.READY_TIER, topOf(id));
      if (graph.maxTier[id] !== cap) faults.push(id + ' Level 2 cap is ' + graph.maxTier[id]);
    });
  }
  return faults;
}

function fixtureLookup(prereqs) {
  return {
    prereqs: id => prereqs[id] || [],
    playable: id => Object.prototype.hasOwnProperty.call(prereqs, id),
    top: () => 4
  };
}

test('outside prerequisites on a synthetic two-course graph', () => {
  const prereqs = {
    alpha: ['out'],
    beta: ['deep'],
    shared: [],
    out: ['deep'],
    deep: [],
    solo: ['out']
  };
  const lookup = fixtureLookup(prereqs);
  const courseA = ['alpha', 'shared'];
  const courseB = ['beta', 'shared'];
  const targets = [...new Set([...courseA, ...courseB])];
  const finish = mode => {
    const first = Sim.planSkillGraph(targets, lookup, mode);
    const second = Sim.planSkillGraph(targets, lookup, mode);
    assert.deepStrictEqual(second, first, mode + ' second call');
    const start = {};
    first.ids.forEach(id => { start[id] = 0; });
    const result = Sim.simulate(first, start, { practiceMin: 1, challengeMin: 1 });
    const again = Sim.simulate(first, start, { practiceMin: 1, challengeMin: 1 });
    assert.deepStrictEqual(again.endCounts, result.endCounts, mode + ' simulate second call');
    return { graph: first, result, faults: planModeFaults(mode, targets, lookup, first) };
  };
  const ignore = finish('ignore');
  assert.deepStrictEqual(ignore.faults, []);
  assert.deepStrictEqual(ignore.graph.extras, []);
  assert.deepStrictEqual(ignore.graph.ids.slice().sort(), ['alpha', 'beta', 'shared']);
  assert.strictEqual(ignore.result.endCounts[3], 0);
  const level2 = finish('level2');
  assert.deepStrictEqual(level2.faults, []);
  assert.deepStrictEqual(level2.graph.extras.slice().sort(), ['deep', 'out']);
  assert.strictEqual(level2.graph.ids.indexOf('solo'), -1);
  assert.strictEqual(level2.result.endCounts[3], level2.graph.extras.length);
  assert.strictEqual(level2.result.endCounts[4], targets.length);
  const master = finish('master');
  assert.deepStrictEqual(master.faults, []);
  assert.strictEqual(master.result.endCounts[3], 0, 'master leaves 0 at Level 2');
  assert.strictEqual(master.result.endCounts[4], master.graph.ids.length);
  assert.deepStrictEqual(
    Sim.planSkillGraph(targets, lookup, 'nope').extras,
    Sim.planSkillGraph(targets, lookup, 'level2').extras
  );
});

test('structural plan checks catch a missing prerequisite, a cycle, and a bad mode', () => {
  const missing = graphProblems({ alpha: ['ghost'] });
  assert(missing.some(item => item.indexOf('missing ghost') === 0), missing.join('; '));
  const cycle = graphProblems({ alpha: ['beta'], beta: ['alpha'] });
  assert(cycle.some(item => item.indexOf('cycle ') === 0), cycle.join('; '));
  const prereqs = { core: ['out'], out: [] };
  const lookup = fixtureLookup(prereqs);
  const capped = {
    ids: ['core', 'out'],
    extras: ['out'],
    maxTier: { core: 4, out: Sim.READY_TIER }
  };
  const left = planModeFaults('master', ['core'], lookup, capped);
  assert(left.some(item => item.indexOf('out left at Level 2') === 0), left.join('; '));
  const stray = {
    ids: ['core', 'stray'],
    extras: ['stray'],
    maxTier: { core: 4, stray: Sim.READY_TIER }
  };
  const invented = planModeFaults('level2', ['core'], lookup, stray);
  assert(invented.some(item => item.indexOf('stray is not an outside prerequisite') === 0), invented.join('; '));
  assert.deepStrictEqual(graphProblems(prereqs), []);
  assert.deepStrictEqual(planModeFaults('master', ['core'], lookup, Sim.planSkillGraph(['core'], lookup, 'master')), []);
  assert.deepStrictEqual(planModeFaults('level2', ['core'], lookup, Sim.planSkillGraph(['core'], lookup, 'level2')), []);
});

test('authoring graph modes stay structural, including a second call', () => {
  const src = path.join(__dirname, '..', '..', '..', 'skilltree');
  const data = JSON.parse(fs.readFileSync(path.join(src, 'skills.json'), 'utf8'));
  const collections = JSON.parse(fs.readFileSync(path.join(src, 'collections.json'), 'utf8'));
  const prereqs = {};
  const playableOf = {};
  data.skills.forEach(skill => {
    prereqs[skill.id] = skill.prereqs || [];
    playableOf[skill.id] = skill.status !== 'coming-soon';
  });
  assert.deepStrictEqual(graphProblems(prereqs), []);
  const lookup = {
    prereqs: id => prereqs[id] || [],
    playable: id => !!playableOf[id],
    top: () => 4
  };
  const byId = {};
  (collections.boxes || []).forEach(box => { byId[box.id] = box; });
  const childIds = new Set();
  (collections.boxes || []).forEach(box => (box.children || []).forEach(id => childIds.add(id)));
  function skillsInBox(box) {
    const out = [];
    const seen = new Set();
    function add(id) {
      if (seen.has(id)) return;
      seen.add(id);
      out.push(id);
    }
    (box.skills || []).forEach(add);
    (box.children || []).forEach(id => {
      assert(byId[id], 'missing child box ' + id);
      skillsInBox(byId[id]).forEach(add);
    });
    return out;
  }
  let checked = 0;
  (collections.boxes || []).filter(box => !childIds.has(box.id)).forEach(box => {
    const targets = skillsInBox(box).filter(id => playableOf[id]);
    if (!targets.length) return;
    checked++;
    ['ignore', 'level2', 'master'].forEach(mode => {
      const first = Sim.planSkillGraph(targets, lookup, mode);
      const second = Sim.planSkillGraph(targets, lookup, mode);
      assert.deepStrictEqual(second.extras, first.extras, mode + ' second call');
      assert.deepStrictEqual(planModeFaults(mode, targets, lookup, first), []);
      const start = {};
      first.ids.forEach(id => { start[id] = 0; });
      const result = Sim.simulate(first, start, { practiceMin: 1, challengeMin: 1 });
      assert.strictEqual(result.ok, true, mode + ' plan stuck');
      if (mode === 'master') assert.strictEqual(result.endCounts[3], 0, 'master leaves 0 at Level 2');
      if (mode === 'level2') {
        assert.strictEqual(result.endCounts[3], first.extras.length, 'Level 2 holds exactly the outside prerequisites');
        first.extras.forEach(id => {
          assert.strictEqual(targets.indexOf(id), -1);
          assert(playableOf[id]);
        });
      }
    });
  });
  assert(checked > 0, 'no course box to check');
});

test('an earlier exam extra that a later exam targets is not left at Level 2', () => {
  const prereqs = { core: ['bridge'], bridge: ['root'], root: [], later: ['bridge'] };
  const lookup = {
    prereqs: id => prereqs[id] || [],
    playable: () => true,
    top: () => 4
  };
  const finish = mode => {
    const exams = [
      { id: 'early', targets: ['core'], date: '2026-12-14' },
      { id: 'later', targets: ['bridge', 'later'], date: '2026-12-18' }
    ];
    const graphs = exams.map(exam => Sim.planSkillGraph(exam.targets, lookup, mode));
    const plans = exams.map((exam, index) => {
      const g = graphs[index];
      const start = {};
      g.ids.forEach(id => { start[id] = 0; });
      const result = Sim.simulate(g, start, { practiceMin: 1, challengeMin: 1 });
      return { examId: exam.id, examDate: exam.date, savedIndex: index, today: '2026-12-07', rows: result.rows };
    });
    const merged = Sim.mergeExamSessionPlans(plans);
    const tier = {};
    graphs.forEach(g => g.ids.forEach(id => { tier[id] = 0; }));
    merged.forEach(s => s.items.forEach(it => {
      tier[it.id] = Math.max(tier[it.id] || 0, it.type === 'skill' ? 1 : (it.from || 0) + 1);
    }));
    return { extras: Sim.untargetedExtras(graphs), tier, merged };
  };
  const level2 = finish('level2');
  assert.deepStrictEqual(level2.extras, ['root']);
  assert.strictEqual(level2.tier.bridge, 4, 'the later exam masters the skill the earlier exam capped');
  assert.strictEqual(level2.tier.root, 3);
  assert.strictEqual(level2.tier.core, 4);
  const master = finish('master');
  assert.deepStrictEqual(master.extras, ['root']);
  assert.strictEqual(master.tier.root, 4);
  assert.strictEqual(master.tier.bridge, 4);
  const ignore = finish('ignore');
  assert.deepStrictEqual(ignore.extras, []);
  const seen = new Set();
  ignore.merged.forEach(s => s.items.forEach(it => seen.add(it.id)));
  assert.strictEqual(seen.has('root'), false, 'ignore does not schedule the outside prerequisite');
  assert.strictEqual(seen.has('bridge'), true, 'the later exam still schedules its own skill');
  assert.strictEqual(ignore.tier.bridge, 4);
});

test('mergeTiming: limits to 50 entries per category', () => {
  const makeSamples = (start, count) => Array.from({ length: count }, (_, i) => ({ t: start + i, d: 10 }));
  const local = { practice: makeSamples(0, 30), challenge: makeSamples(0, 30) };
  const remote = { practice: makeSamples(30, 30), challenge: makeSamples(30, 30) };
  const result = mergeTiming(local, remote);
  assert.strictEqual(result.practice.length, 50);
  assert.strictEqual(result.challenge.length, 50);
});

test('mergeProgress: playableOnly follows the later save and a missing flag does not wipe one', () => {
  const skills = {};
  const local = {
    version: 1, savedAt: 10, skills,
    playableOnly: false, nightMode: 'dark', scope: { v: 2, boxes: ['me132'] }
  };
  const remote = { version: 1, savedAt: 30, skills, nightMode: 'light' };
  const kept = mergeProgress(local, remote);
  assert.strictEqual(kept.playableOnly, false);
  assert.strictEqual(kept.nightMode, 'light');
  assert.deepStrictEqual(kept.scope, { v: 2, boxes: ['me132'] });
  const on = mergeProgress(local, { version: 1, savedAt: 40, skills, playableOnly: true, nightMode: 'auto' });
  assert.strictEqual(on.playableOnly, true);
  assert.strictEqual(on.nightMode, 'auto');
  assert.deepStrictEqual(on.scope, { v: 2, boxes: ['me132'] });
  const junk = mergeProgress(local, { version: 1, savedAt: 50, skills, playableOnly: 'yes' });
  assert.strictEqual(junk.playableOnly, false);
  assert.strictEqual(junk.nightMode, 'dark');
  const legacy = mergeProgress(
    { version: 1, savedAt: 1, skills, nightMode: 'dark', scope: { v: 2, all: true } },
    { version: 1, savedAt: 2, skills }
  );
  assert.strictEqual(Object.prototype.hasOwnProperty.call(legacy, 'playableOnly'), false);
  assert.strictEqual(legacy.nightMode, 'dark');
  assert.deepStrictEqual(legacy.scope, { v: 2, all: true });
});

test('mergeProgress: a fresh profile does not clobber a remote scope or playableOnly', () => {
  const skills = {};
  const fresh = { version: 1, skills };
  const remote = {
    version: 1, savedAt: 20, skills,
    scope: { v: 2, boxes: ['ee105-ucb'] }, playableOnly: false, nightMode: 'dark'
  };
  const merged = mergeProgress(fresh, remote);
  assert.deepStrictEqual(merged.scope, { v: 2, boxes: ['ee105-ucb'] });
  assert.strictEqual(merged.playableOnly, false);
  assert.strictEqual(merged.nightMode, 'dark');
  const untouched = mergeProgress(null, remote);
  assert.strictEqual(untouched, remote);
  const noStamp = mergeProgress(
    { version: 1, skills, savedAt: 1 },
    { version: 1, skills, savedAt: 5, scope: { v: 2, all: true }, playableOnly: true }
  );
  assert.deepStrictEqual(noStamp.scope, { v: 2, all: true });
  assert.strictEqual(noStamp.playableOnly, true);
});

test('mergeProgress: groupCourses follows the later save and a missing flag does not wipe one', () => {
  const skills = {};
  const local = {
    version: 1, savedAt: 10, skills,
    groupCourses: true, nightMode: 'dark', musicOn: false, university: 'generic'
  };
  const remote = { version: 1, savedAt: 30, skills, nightMode: 'light' };
  const kept = mergeProgress(local, remote);
  assert.strictEqual(kept.groupCourses, true);
  assert.strictEqual(kept.nightMode, 'light');
  assert.strictEqual(kept.musicOn, false);
  assert.strictEqual(kept.university, 'generic');
  const off = mergeProgress(local, { version: 1, savedAt: 40, skills, groupCourses: false, nightMode: 'auto' });
  assert.strictEqual(off.groupCourses, false);
  assert.strictEqual(off.nightMode, 'auto');
  assert.strictEqual(off.musicOn, false);
  const junk = mergeProgress(local, { version: 1, savedAt: 50, skills, groupCourses: 'yes' });
  assert.strictEqual(junk.groupCourses, true);
  assert.strictEqual(junk.nightMode, 'dark');
  const blank = mergeProgress(
    { version: 1, savedAt: 1, skills, nightMode: 'dark', musicOn: false },
    { version: 1, savedAt: 2, skills }
  );
  assert.strictEqual(Object.prototype.hasOwnProperty.call(blank, 'groupCourses'), false);
  assert.strictEqual(blank.nightMode, 'dark');
  assert.strictEqual(blank.musicOn, false);
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
