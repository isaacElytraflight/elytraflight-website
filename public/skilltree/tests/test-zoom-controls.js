/**
 * Zoom, fit, and home stay visible when the to-do notebook is open.
 * Browser zoom is the CSS viewport (window size / zoom) plus deviceScaleFactor.
 *
 *   cd public && python3 -m http.server 5000
 *   node public/skilltree/tests/test-zoom-controls.js
 */
const puppeteer = require('puppeteer-core');

const BASE = process.env.SKILLTREE_URL || 'http://127.0.0.1:5000/skilltree/';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const ZOOMS = [1, 1.5, 2];
const DESKTOPS = [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 }
];

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function prepare(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#zIn', { timeout: 30000 });
  await page.waitForSelector('#lbToggle', { timeout: 30000 });
  await page.waitForFunction(() => window.__skillgrove && window.__skillgrove.exams, { timeout: 30000 });
  await page.evaluate(() => {
    window.__skillgrove.collections.setSelected(['ee105-ucb']);
    const Sim = window.SkillSim;
    const today = Sim.localISODate(new Date());
    window.__skillgrove.exams.add({
      id: 'ex-zoom',
      date: Sim.addISODays(today, 10),
      label: 'Midterm',
      box: 'ee105-ucb'
    });
    window.__skillgrove.calculatePlan();
    const book = document.getElementById('todoBook');
    if (book.classList.contains('collapsed')) document.getElementById('todoToggle').click();
    const panel = document.getElementById('scopePanel');
    if (panel && !panel.hidden) document.getElementById('scopeToggle').click();
  });
  await sleep(400);
  await page.evaluate(() => {
    const q = window.__skillgrove.todo;
    for (let i = 0; i < 6; i++) q.queueSession();
  });
  await sleep(200);
}

function readLayout() {
  const book = document.getElementById('todoBook');
  const open = book && !book.classList.contains('collapsed');
  const rings = [...document.querySelectorAll('.todo-spiral i')].map(el => el.getBoundingClientRect());
  const ringBottom = rings.reduce((m, r) => Math.max(m, r.bottom), 0);
  const today = document.getElementById('todoDailyGoal');
  const todayBox = today ? today.getBoundingClientRect() : null;
  const queue = document.getElementById('todoQueueSession');
  const range = document.createRange();
  range.selectNodeContents(queue);
  const queueRects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
  const buttons = ['zIn', 'zOut', 'zFit', 'zHome'].map(id => {
    const node = document.getElementById(id);
    const r = node.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return {
      id,
      x: r.x, y: r.y, w: r.width, h: r.height,
      right: r.right, bottom: r.bottom,
      hitId: hit && hit.id,
      hitClass: hit && hit.className,
      self: !!(hit && (hit === node || node.contains(hit)))
    };
  });
  const ctl = getComputedStyle(document.querySelector('.zoomctl'));
  const zoomBox = document.querySelector('.zoomctl').getBoundingClientRect();
  const bookBox = book.getBoundingClientRect();
  const overlap = Math.min(zoomBox.right, bookBox.right) - Math.max(zoomBox.left, bookBox.left) > 0
    && Math.min(zoomBox.bottom, bookBox.bottom) - Math.max(zoomBox.top, bookBox.top) > 0;
  function topAt(node) {
    const r = node.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      id: node.id || node.className,
      x: r.x, y: r.y, w: r.width, h: r.height,
      right: r.right, bottom: r.bottom,
      self: !!(hit && (hit === node || node.contains(hit))),
      hitId: hit && (hit.id || hit.className)
    };
  }
  const headerHits = {
    toggle: topAt(document.getElementById('todoToggle')),
    title: topAt(document.querySelector('.todo-title'))
  };
  const lb = document.getElementById('lbToggle');
  const lbBox = lb ? lb.getBoundingClientRect() : null;
  const lbOverlap = !!(lbBox && bookBox.width > 0
    && Math.min(lbBox.right, bookBox.right) - Math.max(lbBox.left, bookBox.left) > 1
    && Math.min(lbBox.bottom, bookBox.bottom) - Math.max(lbBox.top, bookBox.top) > 1);
  queue.scrollIntoView({ block: 'center', inline: 'nearest' });
  const qr = queue.getBoundingClientRect();
  const qHit = document.elementFromPoint(qr.left + qr.width / 2, qr.top + qr.height / 2);
  const queueHit = !!(qHit && (qHit === queue || queue.contains(qHit)));
  return {
    vw: window.innerWidth,
    vh: window.innerHeight,
    open,
    overlap,
    flex: ctl.flexDirection,
    ringBottom,
    todayTop: todayBox ? todayBox.top : null,
    todayText: today ? today.innerText.replace(/\s+/g, ' ') : '',
    queueText: queue.textContent,
    queueLines: queueRects.length,
    queueFits: queue.scrollWidth <= queue.clientWidth + 1,
    bookWidth: Math.round(book.getBoundingClientRect().width),
    buttons,
    headerHits,
    queueHit,
    lbOverlap,
    lbMissing: !lb
  };
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  const failures = [];
  try {
    for (const desk of DESKTOPS) {
      for (const zoom of ZOOMS) {
        const label = desk.width + ' @ ' + zoom * 100 + '%';
        await page.setViewport({
          width: Math.round(desk.width / zoom),
          height: Math.round(desk.height / zoom),
          deviceScaleFactor: zoom
        });
        await prepare(page);
        const layout = await page.evaluate(readLayout);
        const where = label + ' ' + JSON.stringify({
          vw: layout.vw, book: layout.bookWidth, flex: layout.flex,
          todayGap: layout.todayTop == null ? null : Math.round(layout.todayTop - layout.ringBottom),
          queueLines: layout.queueLines, queueFits: layout.queueFits
        });
        if (!layout.open) failures.push(label + ' notebook is collapsed');
        if (layout.flex !== 'row') failures.push(label + ' zoom controls are ' + layout.flex);
        if (!layout.todayText.startsWith('TODAY')) failures.push(label + ' missing TODAY: ' + layout.todayText);
        if (layout.todayTop == null || layout.todayTop < layout.ringBottom + 2) {
          failures.push(label + ' TODAY overlaps the rings (top ' + layout.todayTop + ', rings ' + layout.ringBottom + ')');
        }
        if (layout.queueText !== 'Queue up learning session from exam plan') {
          failures.push(label + ' queue wording changed: ' + layout.queueText);
        }
        if (layout.queueLines !== 1 || !layout.queueFits) {
          failures.push(label + ' queue button is not one line (' + layout.queueLines + ', fits ' + layout.queueFits + ')');
        }
        let prevX = -1;
        const ys = [];
        for (const b of layout.buttons) {
          ys.push(b.y);
          if (!(b.w > 20 && b.h > 20)) failures.push(label + ' ' + b.id + ' has no box');
          if (b.x < -1 || b.y < -1 || b.right > layout.vw + 1 || b.bottom > layout.vh + 1) {
            failures.push(label + ' ' + b.id + ' is outside the viewport');
          }
          if (!b.self) failures.push(label + ' ' + b.id + ' is covered by ' + (b.hitId || b.hitClass || 'nothing'));
          if (!(b.x > prevX)) failures.push(label + ' ' + b.id + ' is not to the right of the previous zoom button');
          prevX = b.x;
        }
        if (Math.max(...ys) - Math.min(...ys) > 2) failures.push(label + ' zoom buttons are not in one horizontal row');
        if (layout.overlap) failures.push(label + ' zoom row overlaps the to-do panel');
        if (!layout.queueHit) failures.push(label + ' queue button is not clickable');
        if (layout.lbMissing) failures.push(label + ' leaderboard button is missing');
        if (layout.lbOverlap) failures.push(label + ' leaderboard overlaps the to-do panel');
        for (const part of ['toggle', 'title']) {
          const hit = layout.headerHits[part];
          if (hit.x < -1 || hit.y < -1 || hit.right > layout.vw + 1 || hit.bottom > layout.vh + 1) {
            failures.push(label + ' to-do ' + part + ' is outside the viewport');
          }
          if (!hit.self) failures.push(label + ' to-do ' + part + ' is covered by ' + (hit.hitId || 'nothing'));
        }
        console.log((failures.length ? 'FAIL' : 'ok') + '  ' + where);
        if (failures.length) break;
      }
      if (failures.length) break;
    }
  } finally {
    await browser.close();
  }
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log('zoom controls visible at 100%, 150%, and 200% on 1280 and 1920');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
