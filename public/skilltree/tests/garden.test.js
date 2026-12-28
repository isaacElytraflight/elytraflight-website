/**
 * Bliss Garden preview: isolated route, camera fly-overs, astronomical
 * lighting, plot planting, and Professor Ginkgo's catalog sapling builder.
 * Loaded by test.js. Uses the fixture catalog unless a check needs the live tree.
 */

async function preview(ctx) {
  const {
    assert,
    sleep,
    BASE_URL,
    KEY,
    routeRequest,
    newPage,
    waitForAppReady,
    test,
    browser,
  } = ctx;

  const gardenUrl = BASE_URL.replace(/\/skilltree\/?$/, '/skilltree/garden/');
  const gardenNoSlash = BASE_URL.replace(/\/skilltree\/?$/, '/skilltree/garden');

  async function openGarden(opts = {}) {
    const ctxBrowser = await browser.createBrowserContext();
    const p = await ctxBrowser.newPage();
    await p.setViewport(opts.viewport || { width: 1280, height: 800 });
    await p.setRequestInterception(true);
    p.on('request', (req) => routeRequest(req, p, opts));
    if (!opts.noStorage) {
      await p.evaluateOnNewDocument((key, seedVal, gardenVal, locationVal) => {
        try {
          if (seedVal && localStorage.getItem(key) == null) {
            localStorage.setItem(key, JSON.stringify(seedVal));
          }
          if (gardenVal && localStorage.getItem('skilltree.garden.preview.v1') == null) {
            localStorage.setItem('skilltree.garden.preview.v1', JSON.stringify(gardenVal));
          }
          if (locationVal && localStorage.getItem('skilltree.sky.location.v1') == null) {
            localStorage.setItem('skilltree.sky.location.v1', JSON.stringify(locationVal));
          }
        } catch (e) { }
      }, KEY, opts.seed || null, opts.garden || null, opts.location || null);
    }
    if (opts.noWebgl) {
      await p.evaluateOnNewDocument(() => {
        const orig = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, attrs) {
          if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
          return orig.call(this, type, attrs);
        };
      });
    }
    const url = opts.noSlash ? gardenNoSlash : gardenUrl;
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.__blissGarden && window.__blissGarden.ready, { timeout: 20000 });
    p._ctx = ctxBrowser;
    return p;
  }

  async function waitIdle(p) {
    await p.waitForFunction(() => window.__blissGarden && window.__blissGarden.idle(), { timeout: 8000 });
    await sleep(50);
  }

  await test('garden preview route loads cleanly', async () => {
    const p = await openGarden();
    const state = await p.evaluate(() => ({
      title: document.title,
      canvas: !!document.getElementById('gardenCanvas'),
      overlook: !!document.getElementById('flyOverlook'),
      ready: window.__blissGarden.ready,
      webgl: window.__blissGarden.webgl,
      liveTree: !!document.getElementById('ginkgoTree'),
      skilltreeBoot: !!window.__skillgrove
    }));
    assert.strictEqual(state.ready, true);
    assert.strictEqual(state.canvas, true);
    assert.strictEqual(state.overlook, true);
    assert.strictEqual(state.liveTree, false, 'preview must not boot the live tree');
    assert.strictEqual(state.skilltreeBoot, false);
    assert.match(state.title, /Bliss Garden/);
    await p._ctx.close();
  });

  await test('garden slashless URL still serves the preview', async () => {
    const p = await openGarden({ noSlash: true });
    const path = await p.evaluate(() => location.pathname);
    assert.ok(/\/skilltree\/garden\/?$/.test(path), path);
    assert.strictEqual(await p.evaluate(() => window.__blissGarden.ready), true);
    await p._ctx.close();
  });

  await test('live skilltree stays untouched by the garden preview', async () => {
    const p = await newPage();
    await waitForAppReady(p);
    const live = await p.evaluate(() => ({
      gardenCanvas: !!document.getElementById('gardenCanvas'),
      bliss: !!window.__blissGarden,
      tree: !!(document.getElementById('ginkgoTree') || document.getElementById('treeView')),
      href: location.pathname
    }));
    assert.strictEqual(live.gardenCanvas, false);
    assert.strictEqual(live.bliss, false);
    assert.strictEqual(live.tree, true);
    await p._ctx.close();
  });

  await test('garden stays idle with zero animation frames when stationary', async () => {
    const p = await openGarden();
    await waitIdle(p);
    const before = await p.evaluate(() => window.__blissGarden.rafFrames);
    await sleep(400);
    const after = await p.evaluate(() => ({
      frames: window.__blissGarden.rafFrames,
      active: window.__blissGarden.rafActive,
      idle: window.__blissGarden.idle()
    }));
    assert.strictEqual(after.idle, true);
    assert.strictEqual(after.active, false);
    assert.strictEqual(after.frames, before, 'stationary preview must not keep a rAF loop');
    await p._ctx.close();
  });

  await test('camera flies between overlook, garden, greenhouse, and a sapling', async () => {
    const p = await openGarden();
    await waitIdle(p);
    const start = await p.evaluate(() => window.__blissGarden.snapshot().pose);

    await p.click('#flyGarden');
    await p.waitForFunction(() => window.__blissGarden.snapshot().pose.flying === true, { timeout: 2000 }).catch(() => {});
    await waitIdle(p);
    const garden = await p.evaluate(() => window.__blissGarden.snapshot());
    assert.strictEqual(garden.view, 'garden');
    assert.notDeepStrictEqual(garden.pose.position, start.position);

    await p.click('#flyGreenhouse');
    await waitIdle(p);
    const house = await p.evaluate(() => window.__blissGarden.snapshot());
    assert.strictEqual(house.view, 'greenhouse');
    assert.strictEqual(await p.evaluate(() => document.getElementById('ginkgoChat').hidden), false);

    await p.click('#flyOverlook');
    await waitIdle(p);
    assert.strictEqual(await p.evaluate(() => window.__blissGarden.snapshot().view), 'overlook');

    const plotId = await p.evaluate(() => {
      const planted = window.__blissGarden.snapshot().garden.plots.find((plot) => plot.sapling);
      return planted ? planted.id : null;
    });
    assert.ok(plotId, 'starter sapling should be planted');
    await p.evaluate((id) => window.__blissGarden.focusPlot(id), plotId);
    await waitIdle(p);
    const focused = await p.evaluate(() => window.__blissGarden.snapshot());
    assert.strictEqual(focused.view, 'sapling');
    assert.strictEqual(await p.evaluate(() => document.getElementById('gardenPanel').hidden), false);
    await p._ctx.close();
  });

  await test('astronomical time-of-day presets move the sun and sky phase', async () => {
    const p = await openGarden({ location: { lat: 37.87, lon: -122.27 } });
    await waitIdle(p);
    await p.click('#presetNoon');
    await waitIdle(p);
    const noon = await p.evaluate(() => window.__blissGarden.snapshot().sky);
    await p.click('#presetSunset');
    const sunset = await p.evaluate(() => window.__blissGarden.snapshot().sky);
    await p.click('#presetNight');
    const night = await p.evaluate(() => window.__blissGarden.snapshot().sky);
    assert.ok(noon.sun.alt > sunset.sun.alt, 'noon sun should stand higher than sunset');
    assert.ok(sunset.sun.alt > night.sun.alt, 'sunset sun should stand higher than night');
    assert.ok(night.sun.alt < 0, 'night sun should be below the horizon');
    assert.strictEqual(night.phase, 'night');
    assert.strictEqual(noon.observer.lat, 37.87);
    await p.click('#timeLive');
    const live = await p.evaluate(() => document.getElementById('timeReadout').textContent);
    assert.match(live, /Live/);
    await p._ctx.close();
  });

  await test('learner can plant and switch saplings without writing live progress', async () => {
    const seed = { version: 1, skills: { 'fix-c01': { tier: 4, lastPracticed: 1, history: [] } } };
    const p = await openGarden({
      seed: seed,
      garden: { version: 1, plots: [], selectedPlotId: null }
    });
    const before = await p.evaluate((key) => localStorage.getItem(key), KEY);
    await p.evaluate(() => window.__blissGarden.focusPlot('plot-3'));
    await waitIdle(p);
    await p.click('#panelReplant');
    await waitIdle(p);
    const planted = await p.evaluate(() => window.__blissGarden.snapshot().garden);
    const plot3 = planted.plots.find((plot) => plot.id === 'plot-3');
    assert.ok(plot3 && plot3.sapling, 'empty plot should accept a starter sapling');
    await p.evaluate(() => window.__blissGarden.focusPlot('plot-1'));
    await waitIdle(p);
    const switched = await p.evaluate(() => ({
      selected: window.__blissGarden.snapshot().garden.selectedPlotId,
      title: document.getElementById('panelTitle').textContent
    }));
    assert.strictEqual(switched.selected, 'plot-1');
    assert.ok(switched.title);
    const after = await p.evaluate((key) => localStorage.getItem(key), KEY);
    assert.strictEqual(after, before, 'garden preview must not mutate skilltree.progress.v1');
    const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.garden.preview.v1')));
    assert.ok(stored.plots.some((plot) => plot.id === 'plot-3' && plot.sapling));
    await p._ctx.close();
  });

  await test('Professor Ginkgo builds and plants a custom sapling', async () => {
    const p = await openGarden();
    await p.click('#flyGreenhouse');
    await waitIdle(p);
    const who = await p.evaluate(() => ({
      heading: document.querySelector('#ginkgoChat h2').textContent,
      kind: window.__blissGarden.snapshot().professor.kind,
      label: document.querySelector('#ginkgoChat .who').textContent
    }));
    assert.strictEqual(who.heading, 'Professor Ginkgo');
    assert.strictEqual(who.kind, 'human-professor');
    assert.match(who.label, /Human professor/);
    await p.type('#chatInput', 'microelectronic devices');
    await p.click('#chatSend');
    await p.waitForFunction(() => {
      const box = document.getElementById('proposal');
      return box && box.hidden === false && window.__blissGarden.snapshot().proposal;
    }, { timeout: 8000 });
    const proposal = await p.evaluate(() => window.__blissGarden.snapshot().proposal);
    assert.ok(proposal.skillIds.length > 0);
    assert.ok(proposal.skillIds.every((id) => typeof id === 'string' && id.indexOf('fix-') === 0));
    await p.click('#plantProposal');
    await waitIdle(p);
    const garden = await p.evaluate(() => window.__blissGarden.snapshot().garden);
    const custom = garden.plots.find((plot) => plot.sapling && plot.sapling.title === proposal.title);
    assert.ok(custom, 'custom sapling should land in a garden plot');
    await p._ctx.close();
  });

  await test('garden falls back cleanly when WebGL is unavailable', async () => {
    const p = await openGarden({ noWebgl: true });
    const state = await p.evaluate(() => ({
      webgl: window.__blissGarden.webgl,
      fallback: document.getElementById('gardenFallback').hidden === false,
      canvasHidden: document.getElementById('gardenCanvas').hidden
    }));
    assert.strictEqual(state.webgl, false);
    assert.strictEqual(state.fallback, true);
    await p.click('#flyGreenhouse');
    assert.strictEqual(await p.evaluate(() => document.getElementById('ginkgoChat').hidden), false);
    await p._ctx.close();
  });

  await test('hidden tab resumes an unfinished camera flight', async () => {
    const p = await openGarden();
    await waitIdle(p);
    await p.evaluate(() => window.__blissGarden.flyTo('garden'));
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(200);
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitIdle(p);
    const pose = await p.evaluate(() => window.__blissGarden.snapshot());
    assert.strictEqual(pose.view, 'garden');
    assert.strictEqual(pose.pose.flying, false);
    await p._ctx.close();
  });

  await test('a full garden replants the selected bed instead of plot one', async () => {
    const plots = [];
    for (let i = 1; i <= 6; i++) {
      plots.push({
        id: 'plot-' + i,
        sapling: { id: 's' + i, title: 'Bed ' + i, skillIds: ['fix-c01'], plantedAt: 1 }
      });
    }
    const p = await openGarden({ garden: { version: 1, plots: plots, selectedPlotId: 'plot-4' } });
    await p.evaluate(() => window.__blissGarden.focusPlot('plot-4'));
    await waitIdle(p);
    await p.click('#flyGreenhouse');
    await waitIdle(p);
    await p.type('#chatInput', 'microelectronic devices');
    await p.click('#chatSend');
    await p.waitForFunction(() => window.__blissGarden.snapshot().proposal, { timeout: 8000 });
    await p.click('#plantProposal');
    await waitIdle(p);
    const garden = await p.evaluate(() => window.__blissGarden.snapshot().garden);
    const plot1 = garden.plots.find((plot) => plot.id === 'plot-1');
    const plot4 = garden.plots.find((plot) => plot.id === 'plot-4');
    assert.strictEqual(plot1.sapling.title, 'Bed 1');
    assert.notStrictEqual(plot4.sapling.title, 'Bed 4');
    await p._ctx.close();
  });

  await test('focusing a sapling closes the greenhouse chat', async () => {
    const p = await openGarden();
    await p.click('#flyGreenhouse');
    await waitIdle(p);
    assert.strictEqual(await p.evaluate(() => document.getElementById('ginkgoChat').hidden), false);
    await p.evaluate(() => window.__blissGarden.focusPlot('plot-1'));
    await waitIdle(p);
    const ui = await p.evaluate(() => ({
      chat: document.getElementById('ginkgoChat').hidden,
      panel: document.getElementById('gardenPanel').hidden
    }));
    assert.strictEqual(ui.chat, true);
    assert.strictEqual(ui.panel, false);
    await p._ctx.close();
  });

  await test('catalog failure still draws the garden world', async () => {
    const ctxBrowser = await browser.createBrowserContext();
    const p = await ctxBrowser.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    await p.setRequestInterception(true);
    p.on('request', (req) => {
      if (/\/manifest\.json(?:\?|$)/.test(req.url())) {
        req.respond({ status: 500, contentType: 'text/plain', body: 'nope' });
        return;
      }
      routeRequest(req, p, {});
    });
    await p.goto(gardenUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.__blissGarden && window.__blissGarden.ready, { timeout: 20000 });
    const state = await p.evaluate(() => ({
      webgl: window.__blissGarden.webgl,
      canvasHidden: document.getElementById('gardenCanvas').hidden,
      fallback: document.getElementById('gardenFallback').hidden === false,
      status: document.getElementById('gardenStatus').textContent
    }));
    assert.match(state.status, /catalog/i);
    assert.ok(state.webgl ? state.canvasHidden === false : state.fallback);
    await ctxBrowser.close();
  });

  await test('back-forward restore rebuilds a disposed garden scene', async () => {
    const p = await openGarden();
    await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await p.evaluate(() => {
      const event = new Event('pageshow');
      Object.defineProperty(event, 'persisted', { value: true });
      window.dispatchEvent(event);
    });
    await p.waitForFunction(() => window.__blissGarden.snapshot().pose, { timeout: 8000 });
    await p.click('#flyGarden');
    await waitIdle(p);
    assert.strictEqual(await p.evaluate(() => window.__blissGarden.snapshot().view), 'garden');
    await p._ctx.close();
  });

  await test('an empty catalog proposal does not clear a planted bed', async () => {
    const plots = [];
    for (let i = 1; i <= 6; i++) {
      plots.push({
        id: 'plot-' + i,
        sapling: { id: 's' + i, title: 'Bed ' + i, skillIds: ['fix-c01'], plantedAt: 1 }
      });
    }
    const ctxBrowser = await browser.createBrowserContext();
    const p = await ctxBrowser.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    await p.setRequestInterception(true);
    p.on('request', (req) => {
      if (/\/manifest\.json(?:\?|$)/.test(req.url())) {
        req.respond({ status: 500, contentType: 'text/plain', body: 'nope' });
        return;
      }
      routeRequest(req, p, {});
    });
    await p.evaluateOnNewDocument((gardenVal) => {
      localStorage.setItem('skilltree.garden.preview.v1', JSON.stringify(gardenVal));
    }, { version: 1, plots: plots, selectedPlotId: 'plot-4' });
    await p.goto(gardenUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.__blissGarden && window.__blissGarden.ready, { timeout: 20000 });
    await p.click('#flyGreenhouse');
    await p.type('#chatInput', 'microelectronic devices');
    await p.click('#chatSend');
    await sleep(300);
    const proposalHidden = await p.evaluate(() => document.getElementById('proposal').hidden);
    assert.strictEqual(proposalHidden, true);
    const plot4 = await p.evaluate(() => window.__blissGarden.snapshot().garden.plots.find((plot) => plot.id === 'plot-4'));
    assert.strictEqual(plot4.sapling.title, 'Bed 4');
    await ctxBrowser.close();
  });

  await test('back-forward restore resets HUD to overlook', async () => {
    const p = await openGarden();
    await p.click('#flyGreenhouse');
    await waitIdle(p);
    await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await p.evaluate(() => {
      const event = new Event('pageshow');
      Object.defineProperty(event, 'persisted', { value: true });
      window.dispatchEvent(event);
    });
    await p.waitForFunction(() => window.__blissGarden.snapshot().pose, { timeout: 8000 });
    const ui = await p.evaluate(() => ({
      view: window.__blissGarden.snapshot().view,
      chat: document.getElementById('ginkgoChat').hidden,
      greenhouseOn: document.getElementById('flyGreenhouse').classList.contains('is-on'),
      overlookOn: document.getElementById('flyOverlook').classList.contains('is-on')
    }));
    assert.strictEqual(ui.view, 'overlook');
    assert.strictEqual(ui.chat, true);
    assert.strictEqual(ui.greenhouseOn, false);
    assert.strictEqual(ui.overlookOn, true);
    await p._ctx.close();
  });

  await test('a second greenhouse fly-over still opens Professor Ginkgo', async () => {
    const p = await openGarden();
    await p.click('#flyGreenhouse');
    await waitIdle(p);
    await p.click('#flyOverlook');
    await waitIdle(p);
    await p.click('#flyGreenhouse');
    await waitIdle(p);
    assert.strictEqual(await p.evaluate(() => document.getElementById('ginkgoChat').hidden), false);
    assert.strictEqual(await p.evaluate(() => window.__blissGarden.snapshot().view), 'greenhouse');
    await p._ctx.close();
  });
}

module.exports = { preview };
