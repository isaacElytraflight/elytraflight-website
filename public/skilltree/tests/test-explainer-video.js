/**
 * YouTube URL parsing and explainer video shape. Fixture samples only;
 * no live skill id.
 *
 * Run: node public/skilltree/tests/test-explainer-video.js
 */
const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');
const {
  parseYouTubeUrl,
  parseExplainerVideo,
  embedSrc
} = require('../explainer-video.js');

const REPO = path.join(__dirname, '..', '..', '..');
const GATE = path.join(REPO, 'tools', 'skilltree-content', 'video_gate.py');

let passed = 0, failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('✓ ' + name);
    passed++;
  } catch (e) {
    console.log('✗ ' + name);
    console.error('  ', e.message);
    failed++;
  }
}

function explainerGate(sample) {
  const run = spawnSync('python3', [GATE, '--explainer-sample', JSON.stringify(sample)], {
    cwd: REPO,
    encoding: 'utf8'
  });
  return { code: run.status, out: ((run.stdout || '') + (run.stderr || '')).trim() };
}

console.log('\n=== Explainer video ===\n');

test('parseYouTubeUrl accepts watch and youtu.be hosts', () => {
  assert.strictEqual(parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.strictEqual(parseYouTubeUrl('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.strictEqual(parseYouTubeUrl('https://www.youtube.com/embed/dQw4w9WgXcQ'), null);
  assert.strictEqual(parseYouTubeUrl('https://vimeo.com/123456789'), null);
});

test('parseExplainerVideo accepts chapters and tier starts', () => {
  const chapters = parseExplainerVideo({
    url: 'https://youtu.be/dQw4w9WgXcQ',
    title: 'Fixture lesson',
    chapters: [
      { label: 'Overview', start: 0, end: 40 },
      { label: 'Level 1', start: 40 },
      { label: 'Mastered', start: 90 }
    ]
  });
  assert.ok(chapters);
  assert.strictEqual(chapters.chapters[1].end, 90);
  const starts = parseExplainerVideo({
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    starts: { overview: 0, level1: 30, level2: 30, mastered: 80 }
  });
  assert.ok(starts);
  assert.deepStrictEqual(starts.chapters.map(ch => ch.label), ['Overview', 'Level 1', 'Level 2', 'Mastered']);
  assert.strictEqual(starts.chapters[0].end, 30);
});

test('parseExplainerVideo ignores malformed fixture data', () => {
  assert.strictEqual(parseExplainerVideo({ url: 'https://vimeo.com/1' }), null);
  assert.strictEqual(parseExplainerVideo({
    url: 'https://youtu.be/dQw4w9WgXcQ',
    chapters: [{ label: 'Later', start: 20 }, { label: 'Earlier', start: 10 }]
  }), null);
  assert.strictEqual(parseExplainerVideo({
    url: 'https://youtu.be/dQw4w9WgXcQ',
    starts: { overview: 12, level1: 4 }
  }), null);
  assert.strictEqual(parseExplainerVideo({
    url: 'https://youtu.be/dQw4w9WgXcQ',
    start: -1
  }), null);
});

test('embedSrc includes start and end only when given', () => {
  assert.strictEqual(
    embedSrc('dQw4w9WgXcQ', 12, 40),
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1&playsinline=1&start=12&end=40'
  );
  assert.ok(!embedSrc('dQw4w9WgXcQ', 0, null).includes('end='));
});

test('explainer video gate accepts ordered fixture samples and rejects bad ones', () => {
  const good = [
    { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'A lesson', start: 0 },
    {
      url: 'https://youtu.be/dQw4w9WgXcQ',
      chapters: [{ label: 'Overview', start: 0 }, { label: 'Level 1', start: 45, end: 90 }]
    },
    { url: 'https://youtu.be/dQw4w9WgXcQ', starts: { overview: 0, mastered: 120 } }
  ];
  for (const sample of good) {
    const got = explainerGate(sample);
    assert.strictEqual(got.code, 0, JSON.stringify(sample) + ' ' + got.out);
  }
  const bad = [
    { url: 'https://vimeo.com/123456789' },
    { url: 'https://youtu.be/dQw4w9WgXcQ', start: 1.5 },
    { url: 'https://youtu.be/dQw4w9WgXcQ', chapters: [{ label: 'B', start: 9 }, { label: 'A', start: 3 }] },
    { url: 'https://youtu.be/dQw4w9WgXcQ', starts: { overview: 10, level1: 2 } },
    { url: 'https://youtu.be/dQw4w9WgXcQ', extra: true }
  ];
  for (const sample of bad) {
    const got = explainerGate(sample);
    assert.strictEqual(got.code, 1, 'should reject ' + JSON.stringify(sample) + ' ' + got.out);
  }
});

console.log('\n' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
