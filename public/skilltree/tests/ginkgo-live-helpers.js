/**
 * Shared live Ginkgo page helpers for the split live, controls, and search tests.
 * liveHelpers(ctx) closes over newPage and BASE_URL. A second call is independent.
 */
function liveHelpers(ctx) {
  const { newPage, BASE_URL } = ctx;
  async function openGinkgoLive(opts) {
    const p = await newPage(null, Object.assign({ virtual: true, viewport: { width: 1280, height: 800 } }, opts || {}));
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8, { timeout: 20000 });
    return p;
  }

  async function showCourseBadge(p) {
    return p.evaluate(async () => {
      const Live = window.GinkgoLive;
      const svg = document.getElementById('ginkgoTree');
      for (let i = 0; i < 10; i++) {
        const badge = svg.querySelector('[data-kind="course"]');
        if (badge) {
          return {
            shootId: badge.getAttribute('data-id'),
            courseId: Live.courseForShoot(badge.getAttribute('data-id')),
            label: badge.getAttribute('aria-label') || badge.textContent
          };
        }
        const layer = svg.querySelector('.label-layer');
        const level = layer ? layer.getAttribute('data-level') : '0';
        Live.zoomAt(level < 1 ? 1.4 : 0.72, svg.clientWidth / 2, svg.clientHeight / 2);
        await new Promise(resolve => setTimeout(resolve, 160));
      }
      return null;
    });
  }

  async function searchRowCount(p) {
    return p.evaluate(() => document.querySelectorAll('.ginkgo-search-row').length);
  }

  async function searchIsOpen(p) {
    return p.evaluate(() => {
      const back = document.getElementById('ginkgoSearchBack');
      return !!(back && !back.hidden);
    });
  }

  async function cameraMoved(p, before) {
    await p.waitForFunction(prev => {
      const cam = window.GinkgoLive.camera();
      return Math.abs(cam.k - prev.k) > 0.01 || Math.abs(cam.x - prev.x) > 2 || Math.abs(cam.y - prev.y) > 2;
    }, { timeout: 2000 }, before);
  }

  async function fadedLeafCount(p) {
    return p.evaluate(() => [...document.querySelectorAll('#ginkgoTree .leaf')].filter(el => {
      const op = Number(el.getAttribute('opacity') || getComputedStyle(el).opacity || '1');
      return op < 0.99;
    }).length);
  }

  return {
    openGinkgoLive,
    showCourseBadge,
    searchRowCount,
    searchIsOpen,
    cameraMoved,
    fadedLeafCount,
  };
}

module.exports = { liveHelpers };
