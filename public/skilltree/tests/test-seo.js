/**
 * Search-indexing metadata: sitemap.xml, robots.txt, canonical tags, and
 * noindex on internal tools.
 *
 * Run from the repo root:
 *   node public/skilltree/tests/test-seo.js
 *   node public/skilltree/tests/test-seo.js --build
 *
 * `--build` runs `npm run build` and checks that Vite copies the SEO files
 * into `build/` at the site root.
 */
const assert = require('assert');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..', '..');
const SITE = 'https://www.elytraflight.com';
const SITEMAP_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';

/** Public pages and the canonical URL each one must declare. */
const PUBLIC_PAGES = [
  { file: 'index.html', url: `${SITE}/` },
  { file: 'public/skilltree/index.html', url: `${SITE}/skilltree/` },
  { file: 'public/privacy.html', url: `${SITE}/privacy.html` },
  { file: 'public/terms.html', url: `${SITE}/terms.html` },
  { file: 'public/CS180Proj0/index.html', url: `${SITE}/CS180Proj0/` },
  { file: 'public/CS180Proj1/index.html', url: `${SITE}/CS180Proj1/` },
  { file: 'public/CS180Proj2/index.html', url: `${SITE}/CS180Proj2/` },
  { file: 'public/CS180Proj3/index.html', url: `${SITE}/CS180Proj3/` },
  { file: 'public/CS180Proj4/index.html', url: `${SITE}/CS180Proj4/` },
  { file: 'public/CS180Proj4A/index.html', url: `${SITE}/CS180Proj4A/` },
];

const INTERNAL_PAGES = [
  'public/skilltree/admin.html',
  'public/skilltree/tree-editor/index.html',
  'public/skilltree/garden/index.html',
];

const SKIP_HTML_DIRS = new Set([
  'node_modules',
  'tests',
  'banks',
  'explainers',
  'vendor',
]);

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
    passed++;
  } catch (err) {
    console.log(`✗ ${name}`);
    console.error('  ', err && err.stack ? err.stack : err);
    failed++;
  }
}

function readRepo(rel) {
  return fs.readFileSync(path.join(REPO, rel), 'utf8');
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'));
  return match ? match[1] : '';
}

/** Return every `<link rel="canonical">` href in document order. */
function canonicalHrefs(html) {
  const tags = html.match(/<link\b[^>]*>/gi) || [];
  return tags
    .filter((tag) => attr(tag, 'rel').toLowerCase() === 'canonical')
    .map((tag) => attr(tag, 'href'));
}

function robotsContent(html) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const robots = tags.find((tag) => attr(tag, 'name').toLowerCase() === 'robots');
  return robots ? attr(robots, 'content') : '';
}

function sitemapLocs(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((match) => match[1]);
}

function walkHtml(dir, files) {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_HTML_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walkHtml(full, files);
    else if (stat.isFile() && name.endsWith('.html')) files.push(full);
  }
}

function assertWellFormedSitemap(filePath) {
  const xmllint = spawnSync('xmllint', ['--noout', filePath], { encoding: 'utf8' });
  if (xmllint.error && xmllint.error.code === 'ENOENT') {
    execFileSync(
      'python3',
      ['-c', 'import xml.etree.ElementTree as ET, sys; ET.parse(sys.argv[1])', filePath],
      { encoding: 'utf8' }
    );
    return;
  }
  assert.strictEqual(xmllint.status, 0, xmllint.stderr || 'xmllint failed');
}

function parseRobots(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return {
    lines,
    has(line) {
      return lines.includes(line);
    },
  };
}

console.log('\n=== SEO sitemap, robots, and canonical tags ===\n');

test('sitemap.xml is well-formed XML with the sitemap 0.9 urlset', () => {
  const sitemapPath = path.join(REPO, 'public', 'sitemap.xml');
  assert.ok(fs.existsSync(sitemapPath), 'public/sitemap.xml exists');
  assertWellFormedSitemap(sitemapPath);
  const xml = fs.readFileSync(sitemapPath, 'utf8');
  assert.match(xml, /<urlset\b[^>]*xmlns=["']http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9["']/);
  assert.ok(xml.includes(SITEMAP_NS));
});

test('sitemap.xml lists every public page on https://www.elytraflight.com/', () => {
  const xml = readRepo('public/sitemap.xml');
  const locs = sitemapLocs(xml);
  const expected = PUBLIC_PAGES.map((page) => page.url);
  assert.deepStrictEqual(locs, expected);
  for (const loc of locs) {
    assert.ok(loc.startsWith(`${SITE}/`), loc);
    const pathname = new URL(loc).pathname;
    if (!pathname.endsWith('.html')) {
      assert.ok(pathname.endsWith('/'), `${loc} directory URL needs a trailing slash`);
    }
  }
});

test('sitemap.xml excludes admin.html and the tree editor', () => {
  const xml = readRepo('public/sitemap.xml');
  assert.doesNotMatch(xml, /admin\.html/);
  assert.doesNotMatch(xml, /tree-editor/);
  assert.doesNotMatch(xml, /garden/);
});

test('every public HTML page is listed, and no extra public page was missed', () => {
  const found = [];
  walkHtml(path.join(REPO, 'public'), found);
  const rels = found.map((file) => path.relative(REPO, file).split(path.sep).join('/'));
  rels.push('index.html');
  const expected = new Set([
    ...PUBLIC_PAGES.map((page) => page.file),
    ...INTERNAL_PAGES,
  ]);
  assert.deepStrictEqual(rels.sort(), [...expected].sort());
});

test('robots.txt allows public crawling, hides internal tools, and names the sitemap', () => {
  const robotsPath = path.join(REPO, 'public', 'robots.txt');
  assert.ok(fs.existsSync(robotsPath), 'public/robots.txt exists');
  const robots = parseRobots(fs.readFileSync(robotsPath, 'utf8'));
  assert.ok(robots.has('User-agent: *'));
  assert.ok(robots.has('Allow: /'));
  assert.ok(robots.has('Disallow: /skilltree/admin.html'));
  assert.ok(robots.has('Disallow: /skilltree/tree-editor/'));
  assert.ok(robots.has('Disallow: /skilltree/garden/'));
  assert.ok(robots.has(`Sitemap: ${SITE}/sitemap.xml`));
});

test('each public page has one canonical tag matching its sitemap URL', () => {
  for (const page of PUBLIC_PAGES) {
    const html = readRepo(page.file);
    const hrefs = canonicalHrefs(html);
    assert.deepStrictEqual(hrefs, [page.url], page.file);
  }
});

test('internal pages keep noindex and are not given a public canonical', () => {
  for (const file of INTERNAL_PAGES) {
    const html = readRepo(file);
    assert.match(robotsContent(html), /\bnoindex\b/i, file);
    assert.deepStrictEqual(canonicalHrefs(html), [], file);
  }
});

/** Map a source HTML path onto the file Vite writes under `build/`. */
function builtHtmlPath(sourceFile) {
  if (sourceFile === 'index.html') return path.join(REPO, 'build', 'index.html');
  return path.join(REPO, 'build', sourceFile.replace(/^public\//, ''));
}

function assertBuildOutputs() {
  const buildDir = path.join(REPO, 'build');
  for (const name of ['sitemap.xml', 'robots.txt', 'index.html']) {
    const file = path.join(buildDir, name);
    assert.ok(fs.existsSync(file), `build/${name} exists`);
  }
  assert.strictEqual(
    fs.readFileSync(path.join(buildDir, 'sitemap.xml'), 'utf8'),
    readRepo('public/sitemap.xml')
  );
  assert.strictEqual(
    fs.readFileSync(path.join(buildDir, 'robots.txt'), 'utf8'),
    readRepo('public/robots.txt')
  );
  for (const page of PUBLIC_PAGES) {
    const html = fs.readFileSync(builtHtmlPath(page.file), 'utf8');
    assert.deepStrictEqual(canonicalHrefs(html), [page.url], `build copy of ${page.file}`);
  }
  for (const file of INTERNAL_PAGES) {
    const html = fs.readFileSync(builtHtmlPath(file), 'utf8');
    assert.match(robotsContent(html), /\bnoindex\b/i, `build copy of ${file}`);
  }
}

if (process.argv.includes('--build')) {
  test('npm run build writes sitemap.xml, robots.txt, and the homepage canonical', () => {
    const result = spawnSync('npm', ['run', 'build'], {
      cwd: REPO,
      encoding: 'utf8',
      stdio: 'pipe',
    });
    assert.strictEqual(result.status, 0, result.stderr || result.stdout);
    assertBuildOutputs();
  });
} else if (fs.existsSync(path.join(REPO, 'build', 'index.html'))) {
  test('existing build/ has sitemap.xml, robots.txt, and the homepage canonical', () => {
    assertBuildOutputs();
  });
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
