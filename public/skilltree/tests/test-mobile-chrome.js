/**
 * Phone toolbar collapse and touch pinch/pan on the Ginkgo tree.
 *
 *   cd public && python3 -m http.server 5000
 *   node public/skilltree/tests/test-mobile-chrome.js
 */
const assert = require('assert');
const puppeteer = require('puppeteer-core');

const BASE = process.env.SKILLTREE_URL || 'http://127.0.0.1:5000/skilltree/';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function openTree(browser, viewport) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page._ctx = context;
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument(() => { window.__skillgroveSkipTour = true; });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#zIn', { timeout: 30000 });
  await page.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.camera, { timeout: 30000 });
  return page;
}

function layoutScript() {
  const bar = document.getElementById('chromeBar').getBoundingClientRect();
  const header = document.getElementById('appHeader').getBoundingClientRect();
  const tree = document.getElementById('treeView').getBoundingClientRect();
  const footer = document.querySelector('footer.site-legal');
  const footerH = footer ? footer.getBoundingClientRect().height : 0;
  const shown = id => {
    const el = document.getElementById(id);
    if (!el) return false;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  };
  return {
    collapsed: document.documentElement.classList.contains('chrome-collapsed'),
    expanded: document.getElementById('chromeToggle').getAttribute('aria-expanded'),
    controls: document.getElementById('chromeToggle').getAttribute('aria-controls'),
    label: document.getElementById('chromeToggleLabel').textContent,
    barDisplay: getComputedStyle(document.getElementById('chromeBar')).display,
    barH: bar.height,
    headerH: header.height,
    scope: shown('treeScopeBtn'),
    treeTop: tree.top,
    treeBottom: tree.bottom,
    treeH: tree.height,
    footerH: footerH,
    vh: window.innerHeight,
    touch: getComputedStyle(document.getElementById('treeView')).touchAction,
    pageTouch: getComputedStyle(document.documentElement).touchAction,
    queue: shown('btnQueue'),
    feedback: shown('btnFeedback'),
    fit: shown('zFit'),
    home: shown('zHome'),
    toggle: shown('chromeToggle'),
    saved: JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null')
  };
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  try {
    const phone = await openTree(browser, { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const collapsed = await phone.evaluate(layoutScript);
    assert.strictEqual(collapsed.collapsed, true, 'first phone visit starts collapsed');
    assert.strictEqual(collapsed.expanded, 'false');
    assert.strictEqual(collapsed.label, 'Show toolbar');
    assert.ok(collapsed.controls.includes('appHeader') && !collapsed.controls.includes('strip'));
    assert.ok(collapsed.barH > 0 && collapsed.barH <= 48, 'collapsed bar ' + collapsed.barH);
    assert.strictEqual(collapsed.headerH, 0);
    assert.strictEqual(collapsed.scope, false);
    assert.ok(collapsed.treeH >= collapsed.vh - 48 - collapsed.footerH, 'tree fills the rest ' + collapsed.treeH);
    assert.ok(Math.abs(collapsed.treeTop - collapsed.barH) < 2, JSON.stringify(collapsed));
    assert.ok(Math.abs(collapsed.treeBottom - (collapsed.vh - collapsed.footerH)) < 2, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.touch, 'none');
    assert.notStrictEqual(collapsed.pageTouch, 'none');
    assert.strictEqual(collapsed.queue, false);
    assert.strictEqual(collapsed.fit, true);
    assert.strictEqual(collapsed.home, true);
    assert.strictEqual(collapsed.toggle, true);
    assert.ok(!collapsed.saved || collapsed.saved.chromeCollapsed == null, 'default collapse is not written until the user chooses');

    await phone.focus('#chromeToggle');
    await phone.keyboard.press('Enter');
    await sleep(50);
    const open = await phone.evaluate(layoutScript);
    assert.strictEqual(open.collapsed, false);
    assert.strictEqual(open.expanded, 'true');
    assert.strictEqual(open.label, 'Hide toolbar');
    assert.strictEqual(open.queue, false);
    assert.strictEqual(open.feedback, true);
    assert.ok(open.headerH > 0 && open.scope && open.feedback);
    assert.ok(open.treeH < collapsed.treeH, 'expanding gives the rows their height back');
    assert.strictEqual(open.saved.chromeCollapsed, false);

    await phone.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await phone.waitForSelector('#chromeToggle');
    const kept = await phone.evaluate(layoutScript);
    assert.strictEqual(kept.collapsed, false, 'expanded choice survives reload');
    assert.strictEqual(kept.saved.chromeCollapsed, false);

    await phone.click('#chromeToggle');
    await phone.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await phone.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.camera);
    const recollapsed = await phone.evaluate(layoutScript);
    assert.strictEqual(recollapsed.collapsed, true);
    assert.strictEqual(recollapsed.saved.chromeCollapsed, true);
    assert.ok(recollapsed.barH <= 48);

    await phone.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    await phone.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    await phone.waitForFunction(() => {
      const a = window.GinkgoLive.camera();
      return new Promise(resolve => setTimeout(() => {
        const b = window.GinkgoLive.camera();
        resolve(Math.abs(a.k - b.k) < 1e-6 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5);
      }, 200));
    }, { timeout: 5000 });
    const gestures = await phone.evaluate(async () => {
      const settle = () => new Promise(resolve => {
        const started = Date.now();
        const tick = () => {
          const a = window.GinkgoLive.camera();
          setTimeout(() => {
            const b = window.GinkgoLive.camera();
            if ((Math.abs(a.k - b.k) < 1e-6 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5) || Date.now() - started > 2000) resolve();
            else tick();
          }, 80);
        };
        tick();
      });
      const svg = document.getElementById('ginkgoTree');
      const cam = () => window.GinkgoLive.camera();
      const fire = (type, id, x, y, target) => {
        (target || svg).dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch',
          clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: id === 1
        }));
      };
      const origin = svg.getBoundingClientRect();
      const cx = origin.left + origin.width / 2, cy = origin.top + origin.height / 2;
      const before = cam();
      fire('pointerdown', 1, cx - 30, cy);
      fire('pointerdown', 2, cx + 30, cy);
      fire('pointermove', 1, cx - 10, cy + 10);
      fire('pointermove', 2, cx + 110, cy + 10);
      const pinched = cam();
      fire('pointerup', 1, cx - 10, cy + 10);
      fire('pointerup', 2, cx + 110, cy + 10);
      const pinchBlockedTap = document.getElementById('panel').classList.contains('open');
      const d0 = 60, d1 = 120;
      const expectK = Math.max(0.05, Math.min(8, before.k * (d1 / d0)));

      const pan0 = cam();
      fire('pointerdown', 1, cx, cy);
      fire('pointermove', 1, cx + 30, cy + 16);
      const panned = cam();
      fire('pointerup', 1, cx + 30, cy + 16);

      const tap0 = cam();
      fire('pointerdown', 1, cx, cy);
      fire('pointermove', 1, cx + 6, cy + 2);
      fire('pointerup', 1, cx + 6, cy + 2);
      const tapMid = cam();

      const leaf = document.querySelector('#ginkgoTree .leaf[data-skill]');
      const skillId = leaf ? leaf.getAttribute('data-skill') : ((window.SkillgroveApp.skills || [])[0] || {}).id || '';
      if (skillId) window.SkillgroveApp.selectSkill(skillId, true);
      const opened = document.getElementById('panel').classList.contains('open');
      const openedId = skillId;
      const close = document.querySelector('#panel .close');
      if (close) close.click();
      const closed = !document.getElementById('panel').classList.contains('open');
      await settle();
      const panClose0 = cam();
      fire('pointerdown', 1, cx, cy);
      fire('pointermove', 1, cx + 20, cy - 4);
      fire('pointerup', 1, cx + 20, cy - 4);
      const panBlocked = !document.getElementById('panel').classList.contains('open');
      const panEnd = cam();

      const zoom0 = cam();
      const z = document.getElementById('zIn');
      const zr = z.getBoundingClientRect();
      fire('pointerdown', 1, zr.left + zr.width / 2, zr.top + zr.height / 2, z);
      fire('pointermove', 1, zr.left + 40, zr.top + 20);
      fire('pointerup', 1, zr.left + 40, zr.top + 20);
      const zoomEnd = cam();

      window.GinkgoLive.zoomAt(20, origin.width / 2, origin.height / 2);
      const clamp0 = cam();
      fire('pointerdown', 1, cx - 20, cy);
      fire('pointerdown', 2, cx + 20, cy);
      fire('pointermove', 1, cx - 80, cy);
      fire('pointermove', 2, cx + 80, cy);
      const clamped = cam();
      fire('pointerup', 1, cx - 80, cy);
      fire('pointerup', 2, cx + 80, cy);

      const down = new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch',
        clientX: cx, clientY: cy, button: 0, buttons: 1, isPrimary: true
      });
      svg.dispatchEvent(down);

      return {
        before, pinched, expectK, pinchBlockedTap,
        pan0, panned,
        tap0, tapMid, opened, openedId, closed, panBlocked, panClose0, panEnd,
        zoom0, zoomEnd, clamp0, clamped,
        touchCanceled: down.defaultPrevented
      };
    });

    assert.ok(Math.abs(gestures.pinched.k - gestures.expectK) < 0.05, JSON.stringify(gestures.pinched) + ' vs ' + gestures.expectK);
    assert.strictEqual(gestures.pinchBlockedTap, false, 'a pinch must not open a skill');
    assert.ok(Math.abs(gestures.panned.k - gestures.pan0.k) < 0.001, 'a one-finger drag keeps scale');
    assert.ok(Math.abs((gestures.panned.x - gestures.pan0.x) - 30) < 1.5, 'pan x ' + (gestures.panned.x - gestures.pan0.x));
    assert.ok(Math.abs((gestures.panned.y - gestures.pan0.y) - 16) < 1.5, 'pan y ' + (gestures.panned.y - gestures.pan0.y));
    assert.ok(Math.abs(gestures.tapMid.x - gestures.tap0.x) < 0.01 && Math.abs(gestures.tapMid.y - gestures.tap0.y) < 0.01, '6px is still a tap');
    assert.strictEqual(gestures.opened, true, 'tap opens ' + gestures.openedId);
    assert.strictEqual(gestures.closed, true);
    assert.strictEqual(gestures.panBlocked, true, 'a pan past 8px does not open the skill');
    assert.ok(Math.abs((gestures.panEnd.x - gestures.panClose0.x) - 20) < 1.5, 'pan dx ' + (gestures.panEnd.x - gestures.panClose0.x));
    assert.ok(Math.abs(gestures.zoomEnd.x - gestures.zoom0.x) < 0.01 && Math.abs(gestures.zoomEnd.k - gestures.zoom0.k) < 0.001, 'zoom buttons are not a pan');
    assert.ok(Math.abs(gestures.clamped.k - 8) < 0.05, 'pinch clamps at 8, got ' + gestures.clamped.k);
    assert.strictEqual(gestures.touchCanceled, true, 'a pan pointerdown is canceled so the page does not scroll');

    await phone.evaluate(() => { document.getElementById('zHome').click(); document.getElementById('zFit').click(); });
    await sleep(700);
    const framed = await phone.evaluate(() => {
      const c = window.GinkgoLive.camera();
      return { k: c.k, finite: Number.isFinite(c.k) && Number.isFinite(c.x) && Number.isFinite(c.y), h: document.getElementById('treeView').clientHeight };
    });
    assert.strictEqual(framed.finite, true);
    assert.ok(framed.k >= 0.05 && framed.k <= 8);
    assert.ok(framed.h >= 844 - 48 - 40);

    const desk = await openTree(browser, { width: 1280, height: 800, hasTouch: false, deviceScaleFactor: 1 });
    const wide = await desk.evaluate(layoutScript);
    assert.strictEqual(wide.collapsed, false);
    assert.strictEqual(wide.barDisplay, 'none', 'desktop does not show the phone bar');
    assert.ok(wide.headerH > 48 && wide.scope && wide.feedback);
    assert.strictEqual(wide.queue, false);
    assert.strictEqual(wide.toggle, false);

    await desk.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ chromeCollapsed: true, view: 'tree' })));
    await desk.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await desk.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.camera);
    const wideSaved = await desk.evaluate(layoutScript);
    assert.strictEqual(wideSaved.barDisplay, 'none');
    assert.ok(wideSaved.headerH > 48, 'a phone collapse does not hide the desktop toolbar');
    assert.strictEqual(wideSaved.queue, false);
    assert.strictEqual(wideSaved.touch, 'none');

    const mouse = await desk.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const cam = () => window.GinkgoLive.camera();
      const fire = (type, x, y) => svg.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse',
        clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1
      }));
      const r = svg.getBoundingClientRect();
      const x = r.left + 200, y = r.top + 200;
      const a = cam();
      fire('pointerdown', x, y);
      fire('pointermove', x + 3, y + 1);
      const small = cam();
      fire('pointermove', x + 12, y - 6);
      const dragged = cam();
      fire('pointerup', x + 12, y - 6);
      const b = cam();
      svg.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, deltaY: -100, ctrlKey: true, clientX: x, clientY: y
      }));
      const wheeled = cam();
      return { a, small, dragged, b, wheeled };
    });
    assert.ok(Math.abs(mouse.small.x - mouse.a.x) < 0.01, 'mouse moves under 5px stay a click');
    assert.ok(Math.abs((mouse.dragged.x - mouse.a.x) - 12) < 0.01, 'mouse pan dx');
    assert.ok(Math.abs((mouse.dragged.y - mouse.a.y) - (-6)) < 0.01, 'mouse pan dy');
    assert.ok(mouse.wheeled.k > mouse.b.k, 'ctrl-wheel still zooms');

    const short = await openTree(browser, { width: 900, height: 400, hasTouch: false, deviceScaleFactor: 1 });
    const shortLay = await short.evaluate(layoutScript);
    assert.strictEqual(shortLay.barDisplay, 'none', 'a short fine-pointer window keeps the desktop toolbar');
    assert.strictEqual(shortLay.collapsed, false);

    await phone._ctx.close();
    await desk._ctx.close();
    await short._ctx.close();
    console.log('mobile chrome tests passed');
  } finally {
    await browser.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
