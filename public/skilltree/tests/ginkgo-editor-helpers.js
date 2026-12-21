/**
 * Shared Ginkgo editor page helpers for the split editor test files.
 * editorHelpers(ctx) closes over the harness browser, page errors, and BASE_URL.
 * A second call returns a fresh helper set for that ctx; it does not keep pages.
 */
function editorHelpers(ctx) {
  const { browser, errs, BASE_URL, assert } = ctx;
  async function openGinkgoEditor() {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    try {
      const client = await p.createCDPSession();
      await client.send('Page.setDownloadBehavior', {
        behavior: 'allow',
        downloadPath: '/tmp/ginkgo-downloads'
      });
    } catch (e) {}
    await p.goto(BASE_URL + 'tree-editor/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1', { timeout: 15000 });
    p._ctx = ctx;
    return p;
  }

  async function loadEditorShape(p, shape) {
    const ok = await p.evaluate(data => {
      const editor = window.__ginkgoEditor;
      return editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
    }, shape);
    assert.strictEqual(ok, true, 'fixture was rejected');
  }

  function smallGinkgoShape() {
    return {
      version: 1,
      leaf_scale: 8,
      trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
      limbs: [{ id: 'limb', discipline: 'Pure Math', base_t: 0.62, side: 'left', angle: 42, length: 240, bend: -20 }],
      shoots: [{ id: 's', limb: 'limb', t: 0.9, angle: 8, length: 70, course: 'me132' }]
    };
  }

  async function labelClientPoint(p, kind, id) {
    const point = await p.evaluate((kind, id) => {
      const text = document.querySelector('[data-label-kind="' + kind + '"][data-label-id="' + id + '"]');
      if (!text || !text.getScreenCTM || !text.getCharNumAtPosition) return null;
      const box = text.getBoundingClientRect();
      const svg = document.getElementById('tree');
      const pt = svg.createSVGPoint();
      for (let y = box.top + 1; y < box.bottom - 1; y += 2) {
        for (let x = box.left + 1; x < box.right - 1; x += 2) {
          pt.x = x;
          pt.y = y;
          const local = pt.matrixTransform(text.getScreenCTM().inverse());
          if (text.getCharNumAtPosition(local) >= 0) return { x: x, y: y };
        }
      }
      return null;
    }, kind, id);
    assert.ok(point, 'no glyph on the ' + kind + ' label');
    return point;
  }

  async function dragLabelBy(p, kind, id, dx, dy) {
    const from = await labelClientPoint(p, kind, id);
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    await p.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
    await p.mouse.up();
    return from;
  }

  async function editorLabel(p, kind, id) {
    return p.evaluate((kind, id) => {
      const shape = window.__ginkgoEditor.shape();
      const row = (kind === 'limb' ? shape.limbs : shape.shoots).find(item => item.id === id);
      return row && row.label ? { x: row.label.x, y: row.label.y } : null;
    }, kind, id);
  }

  function coursesOn(shape, limb) {
    return shape.shoots.filter(s => s.limb === limb).sort((a, b) => a.t - b.t).map(s => s.course);
  }

  async function setGinkgoLeafScale(p, scale) {
    await p.evaluate(scale => {
      const input = document.getElementById('leafScale');
      const min = Number(input.dataset.scaleMin);
      const max = Number(input.dataset.scaleMax);
      const steps = Number(input.max);
      const t = Math.log(scale / min) / Math.log(max / min);
      input.value = String(Math.round(Math.max(0, Math.min(1, t)) * steps));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, scale);
  }

  return {
    openGinkgoEditor,
    loadEditorShape,
    smallGinkgoShape,
    labelClientPoint,
    dragLabelBy,
    editorLabel,
    coursesOn,
    setGinkgoLeafScale,
  };
}

module.exports = { editorHelpers };
