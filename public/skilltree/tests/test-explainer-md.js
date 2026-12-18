/**
 * Explainer bold. Math stays on the \( \) / \[ \] split; ** is strong only
 * on a text segment, after HTML escaping.
 *
 * Run: node public/skilltree/tests/test-explainer-md.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { MATH_RE, boldHtml, decodeHtml, pieces } = require('../explainer-md.js');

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

function textHtml(src) {
  const parts = pieces(src);
  assert.strictEqual(parts.length, 1, 'expected one text segment');
  assert.strictEqual(parts[0].type, 'text');
  return parts[0].html;
}

console.log('\n=== Explainer markdown ===\n');

test('explainer math split matches setMath', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'skilltree-helpers.js'), 'utf8');
  const line = src.split('\n').find(l => l.includes('const MATH_RE'));
  assert.ok(line, 'MATH_RE in skilltree-helpers.js');
  const literal = line.slice(line.indexOf('=') + 1).trim().replace(/;$/, '');
  assert.strictEqual(literal, MATH_RE.toString());
});

test('basic bold, several bolds on one line, unbalanced and lone asterisks', () => {
  assert.strictEqual(textHtml('**bold**'), '<strong>bold</strong>');
  assert.strictEqual(boldHtml('**one** and **two**'), '<strong>one</strong> and <strong>two</strong>');
  assert.strictEqual(textHtml('**only open'), '**only open');
  assert.strictEqual(textHtml('close** only'), 'close** only');
  assert.strictEqual(textHtml('**one** then **'), '<strong>one</strong> then **');
  assert.strictEqual(textHtml('a**b'), 'a**b');
  assert.strictEqual(textHtml('*lone* and a * b'), '*lone* and a * b');
  assert.strictEqual(textHtml('****'), '****');
});

test('bold next to inline math; asterisks inside math stay literal', () => {
  const parts = pieces('**gain** is \\(A\\) and \\(a**b\\) plus \\(x^*\\) then **phase**');
  assert.deepStrictEqual(parts.map(p => p.type), ['text', 'math', 'text', 'math', 'text', 'math', 'text']);
  assert.strictEqual(parts[0].html, '<strong>gain</strong> is ');
  assert.deepStrictEqual(parts[1], { type: 'math', tex: 'A', display: false });
  assert.strictEqual(parts[2].html, ' and ');
  assert.deepStrictEqual(parts[3], { type: 'math', tex: 'a**b', display: false });
  assert.strictEqual(parts[4].html, ' plus ');
  assert.deepStrictEqual(parts[5], { type: 'math', tex: 'x^*', display: false });
  assert.strictEqual(parts[6].html, ' then <strong>phase</strong>');
  assert.ok(parts.every(p => p.type !== 'math' || !p.tex.includes('<strong>')));
});

test('a ** pair does not cross a math span, and $ is not a math delimiter', () => {
  const crossed = pieces('**before \\(a**b\\) after**');
  assert.strictEqual(crossed.find(p => p.type === 'math').tex, 'a**b');
  assert.ok(crossed.filter(p => p.type === 'text').every(p => !p.html.includes('<strong>')));
  assert.strictEqual(crossed[0].html, '**before ');
  assert.strictEqual(crossed[2].html, ' after**');

  const display = pieces('\\[x^*\\]');
  assert.deepStrictEqual(display, [{ type: 'math', tex: 'x^*', display: true }]);

  // $ is not a math delimiter, so it does not hide or protect asterisks.
  assert.strictEqual(textHtml('$a**b$'), '$a**b$');
  assert.strictEqual(textHtml('$**word**$'), '$<strong>word</strong>$');
});

test('HTML inside bold stays escaped', () => {
  const html = boldHtml('**<script>alert(1)</script>**');
  assert.strictEqual(html, '<strong>&lt;script&gt;alert(1)&lt;/script&gt;</strong>');
  assert.ok(!html.includes('<script'));
  assert.strictEqual(
    decodeHtml(html.slice('<strong>'.length, html.length - '</strong>'.length)),
    '<script>alert(1)</script>'
  );
  assert.strictEqual(
    textHtml('**a & b < c "d\'">**'),
    '<strong>a &amp; b &lt; c &quot;d&#39;&quot;&gt;</strong>'
  );
  const img = pieces('**<img src=x onerror=alert(1)>** \\(a**b\\)');
  assert.strictEqual(img[0].html, '<strong>&lt;img src=x onerror=alert(1)&gt;</strong> ');
  assert.strictEqual(img[1].tex, 'a**b');
  assert.ok(!img[0].html.includes('<img'));
});

console.log('\n' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed > 0 ? 1 : 0);
