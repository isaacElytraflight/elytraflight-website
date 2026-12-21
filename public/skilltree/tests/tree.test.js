/**
 * Row layout, collections, grouping, edges, and the published tree.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function rows(ctx) {
  const {
    path,
    assert,
    SHOTS_DIR,
    sleep,
    openTreeScope,
    newPage,
    store,
    now,
    showAll,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('group by course is off by default and a saved layout choice sticks', async () => {
    const p = await openClassic();
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#btnGroup .t', e => e.textContent), 'Group by course');
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree');
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.layout.v1')), null, 'a new profile has no saved layout');
    const freshFlag = await p.evaluate(() => {
      const raw = localStorage.getItem('skilltree.progress.v1');
      if (!raw) return false;
      return Object.prototype.hasOwnProperty.call(JSON.parse(raw), 'groupCourses');
    });
    assert.strictEqual(freshFlag, false, 'a new profile does not store a group courses override');
    await p.screenshot({ path: path.join(SHOTS_DIR, '07_grouped.png') });

    await openTreeScope(p);
    await p.click('#btnGroup');
    await sleep(700);
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#btnGroup .t', e => e.textContent), 'Ungroup');
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.layout.v1')), 'grouped');
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'grouped');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).groupCourses), true);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'grouped', 'an explicit grouped choice stays grouped');
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'true');

    await p.evaluate(() => {
      localStorage.setItem('skilltree.layout.v1', 'tree');
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.groupCourses = false;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree', 'an explicit tree choice stays tree');
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'false');

    await p.evaluate(() => {
      localStorage.removeItem('skilltree.layout.v1');
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      delete cur.groupCourses;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree', 'clearing the choice leaves group courses off');
    await p._ctx.close();
  });

  await test('every row mode keeps prerequisite order', async () => {
    const p = await openClassic();
    assert.strictEqual(await p.$('#rowStructured'), null);
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.textContent), 'Balanced');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.textContent), 'Methodical');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}');
      return ui.rows || '';
    }), '', 'a new profile stays on the default without an explicit row choice');

    await showAll(p);
    await p.evaluate(() => window.__skillgrove.setRows('balanced'));
    const measure = () => p.evaluate(() => {
      const sg = window.__skillgrove;
      const tree = sg.layout().tree;
      const grouped = sg.layout().grouped;
      const layer = tree.layerOf || {};
      const badLayer = [];
      const badY = [];
      (tree.edges || []).forEach(e => {
        const a = layer[e.from], b = layer[e.to];
        if (typeof a !== 'number' || typeof b !== 'number' || !(a < b)) badLayer.push(e.from + '->' + e.to);
        const na = tree.nodes[e.from], nb = tree.nodes[e.to];
        if (na && nb && !(na.y > nb.y)) badY.push(e.from + '->' + e.to);
      });
      const groupedBad = [];
      (grouped.edges || []).forEach(e => {
        const a = grouped.nodes[e.fromKey], b = grouped.nodes[e.toKey];
        if (a && b && !(a.y > b.y)) groupedBad.push(e.fromKey + '->' + e.toKey);
      });
      let shift = null, rowMismatch = 0, places = 0;
      (grouped.places || []).forEach(pl => {
        const gy = grouped.nodes[pl.key] && grouped.nodes[pl.key].y;
        const ty = tree.nodes[pl.skillId] && tree.nodes[pl.skillId].y;
        if (gy == null || ty == null) { rowMismatch++; return; }
        places++;
        if (shift == null) shift = gy - ty;
        else if (Math.abs(gy - ty - shift) > 0.01) rowMismatch++;
      });
      return {
        badLayer, badY, groupedBad, rowMismatch, places,
        mode: sg.rows(),
        layers: tree.layers,
        layer,
        edges: (tree.edges || []).map(e => [e.from, e.to]),
        fhs: layer['finite-horizon-sequence'],
        traj: layer['trajectory-optimization']
      };
    });

    const balanced = await measure();
    assert.strictEqual(balanced.mode, 'balanced');
    assert.strictEqual(balanced.badLayer.length, 0, 'balanced prerequisite row is not above its follow-up: ' + balanced.badLayer.slice(0, 4).join(','));
    assert.strictEqual(balanced.badY.length, 0, 'balanced prerequisite is not below its follow-up: ' + balanced.badY.slice(0, 4).join(','));
    assert.strictEqual(balanced.groupedBad.length, 0, 'grouped balanced edge runs downward: ' + balanced.groupedBad.slice(0, 4).join(','));
    assert.strictEqual(balanced.rowMismatch, 0, 'grouped balanced rows left the ungrouped rows');
    assert(balanced.places > 0, 'grouped view has skills to compare');
    assert.strictEqual(balanced.fhs + 1, balanced.traj, 'finite-horizon-sequence sits on the row just under trajectory-optimization');

    await p.evaluate(() => window.__skillgrove.setRows('adventurous'));
    const adventurous = await measure();
    assert.strictEqual(adventurous.mode, 'adventurous');
    assert.strictEqual(adventurous.badLayer.length, 0, 'adventurous prerequisite row is not above its follow-up: ' + adventurous.badLayer.slice(0, 4).join(','));
    assert.strictEqual(adventurous.badY.length, 0, 'adventurous prerequisite is not below its follow-up: ' + adventurous.badY.slice(0, 4).join(','));
    assert.strictEqual(adventurous.groupedBad.length, 0, 'grouped adventurous edge runs downward: ' + adventurous.groupedBad.slice(0, 4).join(','));
    assert.strictEqual(adventurous.rowMismatch, 0, 'grouped adventurous rows left the ungrouped rows');
    assert.strictEqual(adventurous.layers, balanced.layers, 'balanced keeps the same number of rows as adventurous');

    const kids = {};
    balanced.edges.forEach(([parent, child]) => { (kids[parent] || (kids[parent] = [])).push(child); });
    const dropped = [];
    const leavesMoved = [];
    const notTight = [];
    Object.keys(balanced.layer).forEach(id => {
      const before = adventurous.layer[id];
      const now = balanced.layer[id];
      if (typeof before !== 'number' || now < before) dropped.push(id);
      const ch = kids[id] || [];
      if (!ch.length) {
        if (now !== before) leavesMoved.push(id);
        return;
      }
      const expect = Math.max(before, Math.min(...ch.map(c => balanced.layer[c])) - 1);
      if (now !== expect) notTight.push(id + ' ' + now + '!=' + expect);
    });
    assert.strictEqual(dropped.length, 0, 'balanced moved a skill below its longest path: ' + dropped.slice(0, 4).join(','));
    assert.strictEqual(leavesMoved.length, 0, 'a skill with no follow-ups left its longest-path row: ' + leavesMoved.slice(0, 4).join(','));
    assert.strictEqual(notTight.length, 0, 'a skill with follow-ups is not just under the nearest one: ' + notTight.slice(0, 4).join(','));
    assert(balanced.layer.electrostatics > adventurous.layer.electrostatics, 'electrostatics closes the gap under its follow-ups');

    await p.evaluate(() => window.__skillgrove.setRows('methodical'));
    const methodical = await measure();
    assert.strictEqual(methodical.mode, 'methodical');
    assert.strictEqual(methodical.badLayer.length, 0, 'methodical prerequisite row is not above its follow-up: ' + methodical.badLayer.slice(0, 4).join(','));
    assert.strictEqual(methodical.badY.length, 0, 'methodical prerequisite is not below its follow-up: ' + methodical.badY.slice(0, 4).join(','));
    assert.strictEqual(methodical.groupedBad.length, 0, 'grouped methodical edge runs downward: ' + methodical.groupedBad.slice(0, 4).join(','));
    assert.strictEqual(methodical.rowMismatch, 0, 'grouped methodical rows left the ungrouped rows');
    assert.strictEqual(methodical.layers, balanced.layers, 'methodical keeps the same number of rows');
    const top = Math.max.apply(null, Object.keys(methodical.layer).map(id => methodical.layer[id]));
    const leavesOff = [];
    const parentsTop = [];
    Object.keys(methodical.layer).forEach(id => {
      const ch = kids[id] || [];
      if (!ch.length) {
        if (methodical.layer[id] !== top) leavesOff.push(id);
      } else if (methodical.layer[id] === top) parentsTop.push(id);
    });
    assert.strictEqual(leavesOff.length, 0, 'a skill with no follow-ups left the top row: ' + leavesOff.slice(0, 4).join(','));
    assert.strictEqual(parentsTop.length, 0, 'a skill with follow-ups sat on the top row: ' + parentsTop.slice(0, 4).join(','));

    const plans = await p.evaluate(() => {
      const sg = window.__skillgrove;
      sg.setRows('balanced');
      const layers = sg.planLayers(null);
      const balancedPlan = sg.plan(true, null);
      const first = balancedPlan.rows[0].practiced;
      const min = Math.min.apply(null, first.map(id => layers[id]));
      const off = first.filter(id => layers[id] > min + 1);
      const earlier = [];
      balancedPlan.rows.forEach(row => row.practiced.forEach(id => { if (layers[id] < min) earlier.push(id); }));
      const order = sg.readyOrder();
      const tree = sg.layout().tree.layerOf;
      let inversions = 0;
      const known = order.filter(id => typeof tree[id] === 'number');
      for (let i = 1; i < known.length; i++) if (tree[known[i - 1]] > tree[known[i]]) inversions++;
      sg.setRows('adventurous');
      const advPlan = sg.plan(true, null);
      sg.setRows('balanced');
      return {
        off, earlier, inversions,
        electroStr: first.includes('electrostatics'),
        electroAdv: advPlan.rows[0].practiced.includes('electrostatics'),
        electroReady: order.includes('electrostatics'),
        first: order[0],
        firstLayer: tree[order[0]],
        electroLayer: tree.electrostatics
      };
    });
    assert.strictEqual(plans.off.length, 0, 'balanced session 1 included a skill more than one row up: ' + plans.off.join(','));
    assert.strictEqual(plans.earlier.length, 0, 'a deeper ready skill was planned before a shallower one');
    assert.strictEqual(plans.inversions, 0, 'ready suggestions are not in balanced row order');
    assert.strictEqual(plans.electroStr, false, 'electrostatics is ready immediately but waits behind shallower rows');
    assert.strictEqual(plans.electroAdv, true, 'adventurous practices every ready skill in the first session');
    assert(plans.electroReady, 'electrostatics is ready on a fresh profile');
    assert(plans.electroLayer > plans.firstLayer, 'the first suggestion is a shallower ready skill');

    await openTreeScope(p);
    await p.click('#rowAdventurous');
    await p.click('#vGrid');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')));
    assert.strictEqual(saved.rows, 'adventurous');
    assert.strictEqual(saved.view, 'grid');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'true', 'the row choice survives a reload');
    assert.strictEqual(await p.$eval('#vGrid', e => e.getAttribute('aria-pressed')), 'true', 'the view choice survives beside the row choice');
    await openTreeScope(p);
    await p.click('#vTree');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')).rows), 'adventurous', 'changing the view keeps the row choice');
    await p.click('#rowMethodical');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')).rows), 'methodical');
    await p._ctx.close();
  });

  await test('saved structured rows migrate to balanced', async () => {
    const p = await openClassic();
    await p.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ rows: 'structured', view: 'tree' })));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'balanced');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')));
    assert.strictEqual(saved.rows, 'balanced');
    assert.strictEqual(saved.view, 'tree');
    await p._ctx.close();
  });

  await test('methodical rows are the default and saved row choices persist', async () => {
    const p = await openClassic();
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'methodical');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}');
      return Object.prototype.hasOwnProperty.call(ui, 'rows') ? ui.rows : '';
    }), '', 'a fresh load does not store a row choice');

    await openTreeScope(p);
    await p.click('#rowBalanced');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'balanced');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')).rows), 'balanced');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'balanced', 'a saved balanced choice survives reload');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');

    await openTreeScope(p);
    await p.click('#rowAdventurous');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')).rows), 'adventurous');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'adventurous', 'a saved adventurous choice survives reload');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');

    await p.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ rows: 'sideways', view: 'grid' })));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'methodical', 'an unknown row choice falls back to methodical');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'false');
    const repaired = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')));
    assert.strictEqual(repaired.rows, 'methodical');
    assert.strictEqual(repaired.view, 'grid', 'repairing an unknown row choice keeps the saved view');
    await p._ctx.close();
  });
}

async function collections(ctx) {
  const {
    path,
    assert,
    SHOTS_DIR,
    COLLECTIONS,
    NBOX,
    NCHAPTER,
    NCOURSE,
    NTEXTBOOK,
    sleep,
    openTreeScope,
    closeTreeScope,
    expandScopeCourse,
    showGrouped,
    pickBoxes,
    newPage,
    T,
    now,
    DAY,
    showAll,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('collections: the EE105 course box loads with its chapters', async () => {
    const p = await openClassic();
    
    const collections = await p.evaluate(() => {
      const sg = window.__skillgrove;
      if (!sg || !sg.collections) return null;
      return {
        boxCount: Object.keys(sg.collections.boxById()).length,
        courseBox: sg.collections.boxById()['ee105-ucb'],
        chapterBoxes: Object.values(sg.collections.boxById()).filter(b => b.kind === 'chapter'),
        skillMappings: sg.collections.skillToBoxes()
      };
    });
    
    assert(collections, 'collections should be loaded');
    assert.strictEqual(collections.boxCount, NBOX, 'should have every course, textbook, and chapter box');
    
    assert(collections.courseBox, 'EE105 course box should exist');
    assert.strictEqual(collections.courseBox.kind, 'course');
    assert.strictEqual(collections.courseBox.title, 'Microelectronic devices and circuits');
    assert.strictEqual(collections.courseBox.tab_title, 'Microelectronic Devices and Circuits (Berkeley EE 105)');
    assert.strictEqual(collections.courseBox.children.length, COLLECTIONS.boxes.find(b => b.id === 'ee105-ucb').children.length, 'course should list every EE105 chapter');
    
    assert.strictEqual(collections.chapterBoxes.length, NCHAPTER, 'should have a chapter box for every chapter');
    
    const bodeBoxes = collections.skillMappings['bode'];
    assert(bodeBoxes, 'bode skill should be mapped to boxes');
    assert(bodeBoxes.includes('ee105-ch2'), 'bode should be in chapter 2');
    
    await p._ctx.close();
  });

  await test('collections: getSkillColorIndex returns box color_index', async () => {
    const p = await openClassic();
    
    const colorTests = await p.evaluate(() => {
      const sg = window.__skillgrove;
      if (!sg || !sg.collections) return null;
      
      return {
        bodeColor: sg.collections.getSkillColorIndex('bode'),
        phasorsColor: sg.collections.getSkillColorIndex('phasors'),
        ch2Box: sg.collections.boxById()['ee105-ch2'],
        ltiColor: sg.collections.getSkillColorIndex('lti-def'),
        ch1Box: sg.collections.boxById()['ee105-ch1']
      };
    });
    
    assert(colorTests, 'color tests should run');
    assert.strictEqual(colorTests.bodeColor, 2, 'bode should get color_index 2 from chapter 2');
    assert.strictEqual(colorTests.phasorsColor, 2, 'phasors should get color_index 2 from chapter 2');
    assert.strictEqual(colorTests.ch2Box.color_index, 2, 'chapter 2 box should have color_index 2');
    assert.strictEqual(colorTests.ltiColor, 1, 'lti-def should get color_index 1 from chapter 1');
    assert.strictEqual(colorTests.ch1Box.color_index, 1, 'chapter 1 box should have color_index 1');
    
    await p._ctx.close();
  });

  await test("rebranded header shows Elytraflight's Skill Tree and the STEM tagline", async () => {
    const p = await openClassic();
    
    const header = await p.evaluate(() => ({
      h1: document.querySelector('h1').textContent,
      sub: document.querySelector('.sub').textContent,
      title: document.title,
      metaDesc: document.querySelector('meta[name="description"]').content,
      btnGroup: document.querySelector('#btnGroup .t').textContent
    }));
    
    assert.strictEqual(header.h1, "Elytraflight's Skill Tree", 'h1 should say Elytraflight\'s Skill Tree');
    assert(/Master STEM skills/i.test(header.sub), 'subtitle should mention STEM skills');
    assert(/one node at a time/i.test(header.sub), 'subtitle should have tagline');
    assert(/Elytraflight's Skill Tree/i.test(header.title), 'page title should use the product name');
    assert(/STEM/i.test(header.metaDesc), 'meta description should mention STEM');
    assert.strictEqual(header.btnGroup, 'Group by course', 'group by course is off by default');
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '13_rebranded_header.png') });
    await p._ctx.close();
  });

  await test('grouped view nests chapters in their course', async () => {
    const p = await openClassic();
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await showGrouped(p);

    const layout = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const grouped = sg.layout().grouped;
      const tree = sg.layout().tree;
      const blobs = Object.values(grouped.blobs);
      const parent = {};
      (sg.collections.data().boxes || []).forEach(b => (b.children || []).forEach(id => { parent[id] = b.id; }));
      const inside = (poly, x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) c = !c;
        }
        return c;
      };
      const uncontained = [];
      Object.keys(grouped.blobs).forEach(id => {
        const outer = parent[id] && grouped.blobs[parent[id]];
        if (!outer) return;
        const pts = grouped.blobs[id].points || [];
        if (!pts.every(([x, y]) => inside(outer.points, x, y))) uncontained.push(id);
      });
      const badY = [];
      (grouped.edges || []).forEach(e => {
        const a = grouped.nodes[e.fromKey], b = grouped.nodes[e.toKey];
        if (a && b && a.y <= b.y) badY.push(e.fromKey + '->' + e.toKey);
      });
      let shift = null, rowMismatch = 0;
      (grouped.places || []).forEach(pl => {
        const gy = grouped.nodes[pl.key] && grouped.nodes[pl.key].y;
        const ty = tree.nodes[pl.skillId] && tree.nodes[pl.skillId].y;
        if (gy == null || ty == null) { rowMismatch++; return; }
        if (shift == null) shift = gy - ty;
        else if (Math.abs(gy - ty - shift) > 0.01) rowMismatch++;
      });
      const project = (poly, ax, ay) => {
        let min = Infinity, max = -Infinity;
        poly.forEach(pt => { const d = pt[0] * ax + pt[1] * ay; if (d < min) min = d; if (d > max) max = d; });
        return [min, max];
      };
      const convexHit = (a, b) => {
        if (!a || a.length < 3 || !b || b.length < 3) return false;
        const axes = [];
        [a, b].forEach(poly => {
          for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], q = poly[(i + 1) % poly.length];
            const len = Math.hypot(q[0] - p0[0], q[1] - p0[1]) || 1;
            axes.push([(p0[1] - q[1]) / len, (q[0] - p0[0]) / len]);
          }
        });
        return axes.every(([ax, ay]) => {
          const pa = project(a, ax, ay), pb = project(b, ax, ay);
          return pa[1] >= pb[0] - 0.05 && pb[1] >= pa[0] - 0.05;
        });
      };
      const overlaps = [];
      const ids = Object.keys(grouped.blobs);
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const A = grouped.blobs[ids[i]].points, B = grouped.blobs[ids[j]].points;
        if (!convexHit(A, B)) continue;
        const AInB = A.every(([x, y]) => inside(B, x, y));
        const BInA = B.every(([x, y]) => inside(A, x, y));
        if (!AInB && !BInA) overlaps.push(ids[i] + ' ∩ ' + ids[j]);
      }
      return {
        hasNested: grouped.useNested,
        courseBlob: !!grouped.blobs['ee105-ucb'],
        ch1Blob: !!grouped.blobs['ee105-ch1'],
        ch2Blob: !!grouped.blobs['ee105-ch2'],
        domCourseBlob: !!document.querySelector('.blob.course[data-box="ee105-ucb"]'),
        domChapterBlobs: document.querySelectorAll('.blob.chapter').length,
        courseBlobs: blobs.filter(b => b.kind === 'course' || b.kind === 'textbook').length,
        uncontained: uncontained.slice(0, 6),
        uncontainedCount: uncontained.length,
        overlaps: overlaps.slice(0, 6),
        overlapCount: overlaps.length,
        badY: badY.slice(0, 4),
        badYCount: badY.length,
        rowMismatch
      };
    });

    assert.strictEqual(layout.hasNested, true, 'chapters nest inside their course');
    assert.strictEqual(layout.courseBlob, true, 'the course box wraps its chapters');
    assert(layout.ch1Blob, 'chapter 1 blob should exist');
    assert(layout.ch2Blob, 'chapter 2 blob should exist');
    assert.strictEqual(layout.domCourseBlob, true, 'DOM draws the course around its chapters');
    assert.strictEqual(layout.domChapterBlobs, NCHAPTER, 'DOM should have a chapter blob for every chapter');
    assert.strictEqual(layout.courseBlobs, NCOURSE + NTEXTBOOK);
    assert.strictEqual(layout.uncontainedCount, 0, 'chapter outside its course: ' + layout.uncontained.join(', '));
    assert.strictEqual(layout.overlapCount, 0, 'boxes overlap: ' + layout.overlaps.join(', '));
    assert.strictEqual(layout.badYCount, 0, 'prerequisite above its follow-up: ' + layout.badY.join(', '));
    assert.strictEqual(layout.rowMismatch, 0, 'a grouped skill left its ungrouped row');

    await pickBoxes(p, ['ee105-ucb']);
    const courseOnly = await p.evaluate(() => {
      const L = window.__skillgrove.layout().grouped;
      const blobs = Object.values(L.blobs);
      return {
        course: blobs.filter(b => b.kind === 'course').map(b => b.boxId),
        chapters: blobs.filter(b => b.kind === 'chapter').length,
        nested: L.useNested
      };
    });
    assert.deepStrictEqual(courseOnly.course, ['ee105-ucb']);
    assert.strictEqual(courseOnly.chapters, 0, 'a course selection is one band, not its chapters');
    assert.strictEqual(courseOnly.nested, false);

    await p.screenshot({ path: path.join(SHOTS_DIR, '14_nested_grouped.png') });
    await p._ctx.close();
  });

  await test('scope selector filters the tree and the learning plan', async () => {
    const p = await openClassic();
    await openTreeScope(p);

    const controls = await p.evaluate(() => ({
      selects: [...document.querySelectorAll('#hctl select')].map(e => e.id),
      picker: document.getElementById('scopePicker') && document.getElementById('scopePicker').tagName,
      oldChapter: !!document.getElementById('chSel'),
      oldBox: !!document.getElementById('boxPicker'),
      oldPlan: !!document.getElementById('planScopePicker'),
      all: !!document.getElementById('scopeAll'),
      none: !!document.getElementById('scopeNone')
    }));
    assert.deepStrictEqual(controls.selects, ['universitySelect'], 'the university selector is the only course-bar select');
    assert.strictEqual(controls.picker, 'DIV');
    assert.strictEqual(controls.oldChapter, false, 'the old chapter filter should be gone');
    assert.strictEqual(controls.oldBox, false, 'the old box filter should be gone');
    assert.strictEqual(controls.oldPlan, false);
    assert(controls.all && controls.none, 'All and None shortcuts should be present');

    await p.evaluate(() => document.getElementById('scopeAll').click());
    await sleep(150);
    await p.evaluate(() => {
      document.querySelectorAll('#scopePicker .scope-expand').forEach(btn => {
        if (btn.getAttribute('aria-expanded') !== 'true') btn.click();
      });
    });

    const options = await p.$$eval('#scopePicker .scope-row', rows => rows.map(row => ({
      value: row.querySelector('input').value,
      text: row.querySelector('span').textContent,
      depth: row.classList.contains('depth')
    })));
    const courseAt = options.findIndex(o => o.value === 'ee105-ucb');
    const ch1At = options.findIndex(o => o.value === 'ee105-ch1');
    const ch2At = options.findIndex(o => o.value === 'ee105-ch2');
    assert(courseAt >= 0, 'picker should list the course from collections');
    assert(ch1At > courseAt && ch2At > ch1At, 'chapters should be nested under their course');
    assert(options[ch1At].depth && options[ch2At].depth);
    assert(!options[courseAt].depth);
    assert.strictEqual(options[courseAt].text, 'Microelectronic Devices and Circuits (Berkeley EE 105)');
    assert(/AC Circuits and AC Analysis/.test(options[ch2At].text), options[ch2At].text);
    assert.strictEqual(options.length, NBOX);

    await closeTreeScope(p);
    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'highlighted courses do not build a learning plan');
    assert.strictEqual(await p.$eval('#planEmpty', e => e.textContent), 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(await p.$('#planScopePicker'), null, 'the plan should not grow a second scope selector');
    assert.deepStrictEqual(await p.$$eval('#modal select', els => els.map(e => e.id)), ['planOutside']);
    await p.keyboard.press('Escape');
    await sleep(200);

    await pickBoxes(p, ['ee105-ch2']);
    await closeTreeScope(p);
    const filterResult = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const dimmedTiles = document.querySelectorAll('#world .tile.boxdim').length;
      const visibleTiles = document.querySelectorAll('#world .tile:not(.boxdim)').length;
      const ch2Skills = sg.collections.getBoxDescendantSkills('ee105-ch2');
      const drawn = [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box);
      return {
        filterActive: JSON.stringify(sg.collections.filter()) === JSON.stringify(['ee105-ch2']),
        planScope: sg.collections.scope(),
        stored: localStorage.getItem('skilltree.planscope.v1'),
        dimmedTiles,
        visibleTiles,
        ch2SkillCount: ch2Skills.length,
        drawn,
        tileCount: document.querySelectorAll('#world .tile').length
      };
    });
    assert(filterResult.filterActive, 'tree filter should follow the scope');
    assert.deepStrictEqual(filterResult.planScope, ['ee105-ch2'], 'plan scope should follow the same selection');
    assert.deepStrictEqual(JSON.parse(filterResult.stored), { v: 2, boxes: ['ee105-ch2'] });
    assert.strictEqual(filterResult.dimmedTiles, 0, 'skills outside the chapter are hidden, not dimmed');
    assert.strictEqual(filterResult.visibleTiles, filterResult.ch2SkillCount, 'drawn tiles match the chapter');
    assert.strictEqual(filterResult.tileCount, filterResult.ch2SkillCount, 'out-of-scope skills are not laid out');
    assert.deepStrictEqual(filterResult.drawn, ['ee105-ch2']);

    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'a chapter highlight still does not build a plan');
    assert.strictEqual(await p.$eval('#planEmpty', e => e.textContent), 'Add an exam, then Calculate and save new plan.');
    await p.keyboard.press('Escape');
    await sleep(200);

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    await openTreeScope(p);
    await expandScopeCourse(p, 'ee105-ucb');
    const kept = await p.evaluate(() => ({
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      scope: window.__skillgrove.collections.scope(),
      bode: !!document.querySelector('#world .tile[data-id="bode"]'),
      lti: !!document.querySelector('#world .tile[data-id="lti-def"]')
    }));
    assert.deepStrictEqual(kept.checked, ['ee105-ch2'], 'scope should survive reload');
    assert.deepStrictEqual(kept.scope, ['ee105-ch2']);
    assert.strictEqual(kept.dimmed, 0, 'a reloaded chapter focus still hides the other skills');
    assert.strictEqual(kept.bode, true, 'a chapter skill stays on the tree');
    assert.strictEqual(kept.lti, false, 'a skill outside the chapter is not laid out');

    await pickBoxes(p, ['ee105-ucb']);
    const course = await p.evaluate(() => ({
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      bright: document.querySelectorAll('#world .tile:not(.boxdim)').length,
      scope: window.__skillgrove.collections.scope(),
      members: window.__skillgrove.collections.getBoxDescendantSkills('ee105-ucb').length,
      drawn: [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box)
    }));
    assert.deepStrictEqual(course.scope, ['ee105-ucb']);
    assert.strictEqual(course.bright, course.members, 'every EE 105 skill is drawn');
    assert.strictEqual(course.dimmed, 0, 'skills outside EE 105 are hidden');
    assert.deepStrictEqual(course.drawn, ['ee105-ucb']);

    await openTreeScope(p);
    await p.click('#scopeAll');
    await sleep(150);
    await closeTreeScope(p);
    const cleared = await p.evaluate(() => ({
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      stored: JSON.parse(localStorage.getItem('skilltree.planscope.v1')),
      scope: window.__skillgrove.collections.scope(),
      blobs: document.querySelectorAll('.blob').length
    }));
    assert.strictEqual(cleared.dimmed, 0, 'All should show every skill');
    assert.deepStrictEqual(cleared.stored, { v: 2, all: true });
    assert.strictEqual(cleared.scope, null);
    assert.strictEqual(cleared.blobs, NBOX, 'All draws every course around its chapters');
    await p.screenshot({ path: path.join(SHOTS_DIR, '16_scope_selector.png') });
    await p._ctx.close();
  });

  await test('multi-box skills: skill in multiple boxes handled correctly', async () => {
    const p = await openClassic();
    
    const multiBoxTest = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ltiDef = sg.collections.skillToBoxes()['lti-def'];
      const bode = sg.collections.skillToBoxes()['bode'];
      
      const inCh1 = sg.collections.skillInBox('lti-def', 'ee105-ch1');
      const inCourse = sg.collections.skillInBox('lti-def', 'ee105-ucb');
      const notInCh2 = !sg.collections.skillInBox('lti-def', 'ee105-ch2');
      
      return {
        ltiDefBoxes: ltiDef,
        bodeBoxes: bode,
        inCh1,
        inCourse,
        notInCh2
      };
    });
    
    assert(Array.isArray(multiBoxTest.ltiDefBoxes), 'lti-def should have box array');
    assert(multiBoxTest.ltiDefBoxes.includes('ee105-ch1'), 'lti-def should be in ch1');
    assert(multiBoxTest.bodeBoxes.includes('ee105-ch2'), 'bode should be in ch2');
    assert(multiBoxTest.inCh1, 'skillInBox should return true for direct membership');
    assert(multiBoxTest.inCourse, 'skillInBox should return true for parent course');
    assert(multiBoxTest.notInCh2, 'skillInBox should return false for wrong chapter');
    
    await p._ctx.close();
  });

  await test('lights mode works with nested boxes', async () => {
    const p = await openClassic(T({
      'bode': { tier: 4, lastPracticed: now - DAY, history: [] },
      'phasors': { tier: 4, lastPracticed: now - 2 * DAY, history: [] }
    }));
    
    await showAll(p);
    await showGrouped(p);
    
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.25));
    await sleep(100);
    
    const lightsResult = await p.evaluate(() => ({
      lightsOn: window.__skillgrove.lights.mode(),
      worldHasClass: document.querySelector('#world').classList.contains('lights-view'),
      lightModeCount: document.querySelectorAll('#world .tile.light-mode').length,
      tileCount: document.querySelectorAll('#world .tile').length,
      masteredHasShimmer: document.querySelector('.tile[data-id="bode"].t4 .light-dot') !== null
    }));
    
    assert(lightsResult.lightsOn, 'lights mode should be on');
    assert(lightsResult.worldHasClass, 'world should have lights-view class');
    assert.strictEqual(lightsResult.lightModeCount, lightsResult.tileCount, 'all tiles should have light-mode');
    assert(lightsResult.masteredHasShimmer, 'mastered tile should have light-dot');
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '17_lights_nested.png') });
    await p._ctx.close();
  });
}

async function edges(ctx) {
  const {
    path,
    assert,
    NSKILL,
    EDGES,
    sleep,
    openTreeScope,
    closeTreeScope,
    showGrouped,
    showTree,
    pickBoxes,
    newPage,
    showAll,
    openSkill,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('each clone draws edges to the copy in its own box', async () => {
    const p = await openClassic();
    await pickBoxes(p, ['ee105-ucb', 'me132']);
    const report = await p.evaluate(() => {
      const L = window.__skillgrove.layout().grouped;
      const inside = (poly, x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) c = !c;
        }
        return c;
      };
      const project = (poly, ax, ay) => {
        let min = Infinity, max = -Infinity;
        poly.forEach(pt => { const d = pt[0] * ax + pt[1] * ay; if (d < min) min = d; if (d > max) max = d; });
        return [min, max];
      };
      const convexHit = (a, b) => {
        const axes = [];
        [a, b].forEach(poly => {
          for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], q = poly[(i + 1) % poly.length];
            const len = Math.hypot(q[0] - p0[0], q[1] - p0[1]) || 1;
            axes.push([(p0[1] - q[1]) / len, (q[0] - p0[0]) / len]);
          }
        });
        return axes.every(([ax, ay]) => {
          const pa = project(a, ax, ay), pb = project(b, ax, ay);
          return pa[1] >= pb[0] - 0.05 && pb[1] >= pa[0] - 0.05;
        });
      };
      const placesOf = id => L.places.filter(p => p.skillId === id).map(p => p.boxId).sort();
      const edge = (a, b) => L.edges.some(e => e.fromKey === a && e.toKey === b);
      const outside = [];
      ['bode', 'lti-def', 'pole-zero'].forEach(id => {
        L.places.filter(p => p.skillId === id).forEach(p => {
          const n = L.nodes[p.key];
          const blob = L.blobs[p.boxId];
          if (!n || !blob || !inside(blob.points, n.x + 84, n.y + 36)) outside.push(p.key);
        });
      });
      const order = [];
      L.edges.forEach(e => {
        const at = e.fromKey.indexOf('@');
        const fromBox = e.fromKey.slice(at + 1);
        const toBox = e.toKey.slice(e.toKey.indexOf('@') + 1);
        if (fromBox !== toBox) return;
        const a = L.nodes[e.fromKey], b = L.nodes[e.toKey];
        if (!a || !b || a.y <= b.y + 4) order.push(e.fromKey + '->' + e.toKey);
      });
      const hits = [];
      const keys = Object.keys(L.nodes);
      keys.forEach((k, i) => {
        const n = L.nodes[k];
        for (let j = i + 1; j < keys.length; j++) {
          const o = L.nodes[keys[j]];
          if (n.x < o.x + 167 && o.x < n.x + 167 && n.y < o.y + 71 && o.y < n.y + 71) hits.push(k + ' over ' + keys[j]);
        }
      });
      return {
        bode: placesOf('bode'),
        lti: placesOf('lti-def'),
        outside,
        overlap: convexHit(L.blobs['ee105-ucb'].points, L.blobs['me132'].points),
        ghosts: document.querySelectorAll('.tile.ghost, #ghostLinks').length,
        sameEe: edge('pole-zero@ee105-ucb', 'bode@ee105-ucb'),
        sameMe: edge('pole-zero@me132', 'bode@me132'),
        crossA: edge('pole-zero@ee105-ucb', 'bode@me132'),
        crossB: edge('pole-zero@me132', 'bode@ee105-ucb'),
        followSame: edge('bode@ee105-ucb', 'bode-circuits@ee105-ucb'),
        followNear: edge('bode@me132', 'bode-circuits@ee105-ucb'),
        order: order.slice(0, 6),
        orderCount: order.length,
        hits: hits.slice(0, 6),
        hitCount: hits.length,
        blobs: Object.keys(L.blobs).sort()
      };
    });
    assert.deepStrictEqual(report.blobs, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(report.bode, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(report.lti, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(report.outside, [], 'clone outside its course: ' + report.outside.join(', '));
    assert.strictEqual(report.overlap, false, 'course boxes overlap');
    assert.strictEqual(report.ghosts, 0, 'ghosts and dotted ghost links are gone');
    assert.strictEqual(report.sameEe, true, 'EE bode uses the EE pole-zero clone');
    assert.strictEqual(report.sameMe, true, 'ME bode uses the ME pole-zero clone');
    assert.strictEqual(report.crossA, false);
    assert.strictEqual(report.crossB, false);
    assert.strictEqual(report.followSame, true, 'bode-circuits links to bode in its own box');
    assert.strictEqual(report.followNear, false, 'ee105 already has a bode clone, so the me132 copy does not link across');
    assert.strictEqual(report.orderCount, 0, 'prerequisite below its follow-up: ' + report.order.join(', '));
    assert.strictEqual(report.hitCount, 0, 'tiles overlap: ' + report.hits.join(', '));
    await p._ctx.close();
  });

  await test('unselected skills are omitted in both layouts', async () => {
    const p = await openClassic();
    await pickBoxes(p, ['ee105-ch2']);
    const grouped = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const want = sg.collections.getBoxDescendantSkills('ee105-ch2').slice().sort();
      const idsOf = L => [...new Set(L.places.map(p => p.skillId))].sort();
      const tree = sg.layout().tree;
      const group = sg.layout().grouped;
      return {
        want,
        ids: idsOf(group),
        treeIds: idsOf(tree),
        tiles: [...document.querySelectorAll('#world .tile')].map(t => t.dataset.id).sort(),
        dimmed: document.querySelectorAll('#world .tile.boxdim').length,
        ghosts: document.querySelectorAll('.tile.ghost').length,
        lti: !!document.querySelector('#world .tile[data-id="lti-def"]'),
        treeNodes: Object.keys(tree.nodes).length,
        groupedNodes: Object.keys(group.nodes).length
      };
    });
    assert.deepStrictEqual(grouped.ids, grouped.want);
    assert.deepStrictEqual(grouped.treeIds, grouped.want);
    assert.deepStrictEqual(grouped.tiles, grouped.want);
    assert.strictEqual(grouped.dimmed, 0);
    assert.strictEqual(grouped.ghosts, 0);
    assert.strictEqual(grouped.lti, false, 'a skill outside the chapter is not laid out');
    assert.strictEqual(grouped.groupedNodes, grouped.want.length);
    assert.strictEqual(grouped.treeNodes, grouped.want.length);

    if (await p.$eval('#btnGroup', b => b.getAttribute('aria-pressed') === 'true')) {
      await openTreeScope(p);
      await p.click('#btnGroup');
      await sleep(500);
      await closeTreeScope(p);
    }
    const treeMode = await p.evaluate(() => ({
      mode: document.getElementById('world').dataset.layout,
      tiles: [...document.querySelectorAll('#world .tile')].map(t => t.dataset.id).sort(),
      want: window.__skillgrove.collections.getBoxDescendantSkills('ee105-ch2').slice().sort()
    }));
    assert.strictEqual(treeMode.mode, 'tree');
    assert.deepStrictEqual(treeMode.tiles, treeMode.want, 'grouping off is the same skills in one tree');

    await p.evaluate(() => document.getElementById('scopeNone').click());
    await sleep(150);
    const none = await p.evaluate(() => ({
      tree: Object.keys(window.__skillgrove.layout().tree.nodes).length,
      grouped: Object.keys(window.__skillgrove.layout().grouped.nodes).length,
      tiles: document.querySelectorAll('#world .tile').length
    }));
    assert.strictEqual(none.tree, 0);
    assert.strictEqual(none.grouped, 0);
    assert.strictEqual(none.tiles, 0);

    await showAll(p);
    const all = await p.evaluate((n, edges) => {
      const tree = window.__skillgrove.layout().tree;
      const groupedIds = new Set(window.__skillgrove.layout().grouped.places.map(p => p.skillId));
      return {
        places: tree.places.length,
        edgeCount: tree.edges.length,
        stubs: tree.stubs.length,
        paths: document.querySelectorAll('#edges path').length,
        mode: document.getElementById('world').dataset.layout,
        groupedSkills: groupedIds.size
      };
    }, NSKILL, EDGES);
    assert.strictEqual(all.mode, 'tree');
    assert.strictEqual(all.places, NSKILL, 'select all restores every skill');
    assert.strictEqual(all.groupedSkills, NSKILL, 'grouped select-all still places every skill');
    assert.strictEqual(all.edgeCount, EDGES);
    assert.strictEqual(all.stubs, 0, 'nothing is hidden when every skill is selected');
    assert.strictEqual(all.paths, EDGES);
    await p._ctx.close();
  });

  await test('a hidden prerequisite is a small needs stub', async () => {
    const p = await openClassic();
    await pickBoxes(p, ['ee105-ch2']);
    const ch2 = await p.evaluate(() => {
      const stub = document.querySelector('.need-stub[data-id="phasors"]');
      const tile = document.querySelector('#world .tile[data-id="phasors"]');
      const L = window.__skillgrove.layout();
      const hidden = (layout, id) => (layout.stubs.find(s => s.skillId === id) || {}).hidden;
      return {
        text: stub && stub.textContent,
        title: stub && stub.title,
        isTile: !!(stub && stub.classList.contains('tile')),
        near: !!(stub && tile) && Math.abs(parseFloat(stub.style.top) - (parseFloat(tile.style.top) + tile.offsetHeight)) < 20,
        grouped: hidden(L.grouped, 'phasors'),
        tree: hidden(L.tree, 'phasors')
      };
    });
    assert.strictEqual(ch2.text, 'needs Sinusoidal steady state\u2026');
    assert(ch2.title.includes('Sinusoidal steady state using complex exponentials'), ch2.title);
    assert.strictEqual(ch2.isTile, false, 'a stub is not a skill tile');
    assert.strictEqual(ch2.near, true, 'the stub sits against its skill');
    assert.deepStrictEqual(ch2.grouped, ['sinusoid-resp']);
    assert.deepStrictEqual(ch2.tree, ['sinusoid-resp']);

    await pickBoxes(p, ['ee105-ch17']);
    const ch17 = await p.evaluate(() => {
      const stub = document.querySelector('.need-stub[data-id="stability"]');
      const L = window.__skillgrove.layout();
      const hidden = layout => ((layout.stubs.find(s => s.skillId === 'stability') || {}).hidden || []).slice().sort();
      return { text: stub && stub.textContent, title: stub && stub.title, grouped: hidden(L.grouped), tree: hidden(L.tree) };
    });
    assert.strictEqual(ch17.text, 'needs 2 more');
    assert(ch17.title.includes('Poles and zeros of a transfer function'), ch17.title);
    assert(ch17.title.includes('Bode plots: magnitude and phase'), ch17.title);
    assert.deepStrictEqual(ch17.grouped, ['bode', 'pole-zero']);
    assert.deepStrictEqual(ch17.tree, ['bode', 'pole-zero']);

    if (await p.$eval('#btnGroup', b => b.getAttribute('aria-pressed') === 'true')) {
      await openTreeScope(p);
      await p.click('#btnGroup');
      await sleep(400);
      await closeTreeScope(p);
    }
    const treeDom = await p.evaluate(() => {
      const stub = document.querySelector('.need-stub[data-id="stability"]');
      return { mode: document.getElementById('world').dataset.layout, text: stub && stub.textContent, tile: !!(stub && stub.classList.contains('tile')) };
    });
    assert.strictEqual(treeDom.mode, 'tree');
    assert.strictEqual(treeDom.text, 'needs 2 more');
    assert.strictEqual(treeDom.tile, false);
    await p._ctx.close();
  });

  await test('three selected courses stay in separate boxes', async () => {
    const p = await openClassic();
    await pickBoxes(p, ['ee105-ucb', 'me132', 'nlo-tugraz']);
    const report = await p.evaluate(() => {
      const L = window.__skillgrove.layout().grouped;
      const project = (poly, ax, ay) => {
        let min = Infinity, max = -Infinity;
        poly.forEach(pt => { const d = pt[0] * ax + pt[1] * ay; if (d < min) min = d; if (d > max) max = d; });
        return [min, max];
      };
      const convexHit = (a, b) => {
        const axes = [];
        [a, b].forEach(poly => {
          for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], q = poly[(i + 1) % poly.length];
            const len = Math.hypot(q[0] - p0[0], q[1] - p0[1]) || 1;
            axes.push([(p0[1] - q[1]) / len, (q[0] - p0[0]) / len]);
          }
        });
        return axes.every(([ax, ay]) => {
          const pa = project(a, ax, ay), pb = project(b, ax, ay);
          return pa[1] >= pb[0] - 0.05 && pb[1] >= pa[0] - 0.05;
        });
      };
      const ids = Object.keys(L.blobs);
      const overlaps = [];
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        if (convexHit(L.blobs[ids[i]].points, L.blobs[ids[j]].points)) overlaps.push(ids[i] + ' ∩ ' + ids[j]);
      }
      return {
        blobs: ids.sort(),
        kinds: ids.map(id => L.blobs[id].kind).sort(),
        overlaps,
        ghosts: document.querySelectorAll('.tile.ghost').length,
        bode: L.places.filter(p => p.skillId === 'bode').map(p => p.boxId).sort(),
        nested: L.useNested
      };
    });
    assert.deepStrictEqual(report.blobs, ['ee105-ucb', 'me132', 'nlo-tugraz']);
    assert.deepStrictEqual(report.kinds, ['course', 'course', 'course']);
    assert.deepStrictEqual(report.overlaps, [], report.overlaps.join(', '));
    assert.strictEqual(report.ghosts, 0);
    assert.deepStrictEqual(report.bode, ['ee105-ucb', 'me132']);
    assert.strictEqual(report.nested, false);
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await sleep(200);
    const phone = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.strictEqual(phone, true, 'three courses do not widen a phone page');
    await p._ctx.close();
  });

  await test('grouping keeps the open skill in view without a clone outline', async () => {
    const p = await openClassic();
    await showAll(p);
    await showTree(p);
    await openSkill(p, 'bode');
    await openTreeScope(p);
    await p.click('#btnGroup');
    await closeTreeScope(p);
    await sleep(1200);
    const after = await p.evaluate(() => {
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const panel = document.getElementById('panel').getBoundingClientRect();
      const right = panel.width > 20 ? Math.min(tv.right, panel.left) : tv.right;
      const cx0 = (tv.left + right) / 2, cy0 = (tv.top + tv.bottom) / 2;
      const tiles = [...document.querySelectorAll('#world .tile[data-id="bode"]')];
      let best = Infinity;
      tiles.forEach(t => {
        const r = t.getBoundingClientRect();
        best = Math.min(best, Math.hypot(r.left + r.width / 2 - cx0, r.top + r.height / 2 - cy0));
      });
      return {
        mode: document.getElementById('world').dataset.layout,
        hot: document.querySelectorAll('#world .tile.clone-hot').length,
        best,
        tiles: tiles.length
      };
    });
    assert.strictEqual(after.mode, 'grouped');
    assert(after.tiles > 1, 'select all clones bode into each chapter that contains it');
    assert.strictEqual(after.hot, 0, 'focusing a skill does not leave the clone outline');
    assert(after.best < 100, 'the open skill is centered after grouping, distance ' + after.best);
    await p._ctx.close();
  });

  await test('group toggle animates tiles from the old skill position and keeps focus', async () => {
    const p = await openClassic();
    await p.setViewport({ width: 1440, height: 900 });
    await showAll(p);
    await showTree(p);
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel && !panel.hidden) document.getElementById('scopeToggle').click();
    });
    const bring = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile[data-id="bode"]');
      const box = tile.getBoundingClientRect();
      const tv = document.getElementById('treeView').getBoundingClientRect();
      return {
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
        vx: tv.left + tv.width / 2,
        vy: tv.top + tv.height / 2
      };
    });
    await p.mouse.move(bring.vx, bring.vy);
    await p.mouse.down();
    await p.mouse.move(bring.vx + (bring.vx - bring.x), bring.vy + (bring.vy - bring.y), { steps: 8 });
    await p.mouse.up();
    for (let i = 0; i < 5; i++) await p.click('#zIn');
    await sleep(50);
    const spot = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile[data-id="bode"]');
      const r = tile.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await p.mouse.move(spot.x, spot.y);
    const mid = await p.evaluate(() => new Promise(resolve => {
      const tile = document.querySelector('#world .tile[data-id="bode"]');
      tile.focus();
      tile.dataset.mark = 'kept';
      const start = { x: parseFloat(tile.style.left), y: parseFloat(tile.style.top), hover: tile.matches(':hover') };
      window.__skillgrove.toggleGroup();
      const keptNow = document.querySelector('#world .tile[data-mark="kept"]');
      const hover = !!(keptNow && keptNow.matches(':hover'));
      requestAnimationFrame(() => {
        const kept = document.querySelector('#world .tile[data-mark="kept"]');
        const L = window.__skillgrove.layout().grouped;
        const tiles = [...document.querySelectorAll('#world .tile[data-id="bode"]')].map(t => {
          const n = L.nodes[t.dataset.place];
          return { place: t.dataset.place, x: parseFloat(t.style.left), y: parseFloat(t.style.top), dx: n.x, dy: n.y };
        });
        resolve({
          start,
          hover,
          kept: !!kept,
          focus: !!(kept && document.activeElement === kept),
          morphing: document.getElementById('world').classList.contains('morphing'),
          tiles
        });
      });
    }));
    assert.strictEqual(mid.start.hover, true, 'the pointer is over the tree tile');
    assert.strictEqual(mid.kept, true, 'the tree tile is reused instead of rebuilt');
    assert.strictEqual(mid.focus, true, 'focus stays on the reused tile');
    assert.strictEqual(mid.hover, true, 'hover stays on the reused tile');
    assert.strictEqual(mid.morphing, true, 'the group toggle is still morphing');
    assert(mid.tiles.length > 1, 'grouped bode has a clone');
    mid.tiles.forEach(t => {
      const fromStart = Math.hypot(t.x - mid.start.x, t.y - mid.start.y);
      const fromDest = Math.hypot(t.x - t.dx, t.y - t.dy);
      const travel = Math.hypot(mid.start.x - t.dx, mid.start.y - t.dy);
      assert(travel > 40, t.place + ' destination is ' + travel + 'px from the tree tile');
      assert(fromStart + 8 < fromDest, t.place + ' jumped to its destination');
    });
    await p._ctx.close();
  });

  await test('canvas lights view culls a pan at 2x and 10x skill count', async () => {
    const p = await openClassic();
    await showAll(p);
    await showGrouped(p);
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.1));
    await sleep(250);
    const live = await p.evaluate(() => window.__skillgrove.canvas.stats());
    assert(live.dots > 0, 'the live zoomed-out tree drew dots, got ' + live.dots);
    assert(live.regions > 0, 'course rectangles were drawn');
    const baseCount = await p.evaluate(() => document.querySelectorAll('#world .tile').length);
    const twice = await p.evaluate(n => window.__skillgrove.canvas.bench(n * 2), baseCount);
    const ten = await p.evaluate(n => window.__skillgrove.canvas.bench(n * 10), baseCount);
    assert(twice.midDots > 0, '2x sweep drew nothing mid-pan');
    assert(ten.midDots > 0, '10x sweep drew nothing mid-pan');
    assert(twice.median < 20, '2x median frame ' + twice.median.toFixed(2) + 'ms p95 ' + twice.p95.toFixed(2) + ' max ' + twice.max.toFixed(2));
    console.log('canvas bench 2x median ' + twice.median.toFixed(2) + 'ms; 10x median ' + ten.median.toFixed(2) + 'ms p95 ' + ten.p95.toFixed(2) + ' max ' + ten.max.toFixed(2));
    const base = await p.evaluate(() => document.querySelectorAll('#world .tile').length);
    const z2 = await p.evaluate(n => window.__skillgrove.canvas.benchZoomed(n * 2), base);
    const z10 = await p.evaluate(n => window.__skillgrove.canvas.benchZoomed(n * 10), base);
    const zoomLine = (label, row) => label + ' median ' + row.median.toFixed(2) + 'ms p95 ' + row.p95.toFixed(2) + ' max ' + row.max.toFixed(2) + ' painted ' + row.painted + ' in view ' + row.viewCards + ' of ' + row.count;
    assert.strictEqual(z2.missing, 0, '2x pan hid a card that was inside the viewport');
    assert.strictEqual(z10.missing, 0, '10x pan hid a card that was inside the viewport');
    assert(z2.painted > 0 && z2.painted < z2.count, '2x should paint a subset, got ' + z2.painted + ' of ' + z2.count);
    assert(z10.painted > 0 && z10.painted < z10.count, '10x should paint a subset, got ' + z10.painted + ' of ' + z10.count);
    assert(z2.viewCards > 0 && z2.painted >= z2.viewCards, '2x viewport cards were not all painted');
    assert(z10.viewCards > 0 && z10.painted >= z10.viewCards, '10x viewport cards were not all painted');
    assert.strictEqual(z2.focus, true, 'focusing an off-screen card failed at 2x');
    assert.strictEqual(z10.focus, true, 'focusing an off-screen card failed at 10x');
    assert(z2.median < 20, zoomLine('zoomed 2x', z2));
    assert(z10.median < 20, zoomLine('zoomed 10x', z10));
    assert(z10.p95 < 34, zoomLine('zoomed 10x', z10));
    console.log('zoomed bench base ' + base + '; ' + zoomLine('2x', z2) + '; ' + zoomLine('10x', z10));
    await p._ctx.close();
  });
}

async function published(ctx) {
  const {
    assert,
    newPage,
    showAll,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('the published tree loads and renders', async () => {
    const p = await openClassic(null, { realTree: true });
    await showAll(p);
    const report = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#world .tile').length,
      note: document.getElementById('playableNote').textContent
    }));
    assert(report.tiles > 100, 'published tree rendered ' + report.tiles + ' tiles');
    assert(/\d+ of \d+ skills ready/.test(report.note), report.note);
    await p._ctx.close();
  });
}

async function groupedEdges(ctx) {
  const {
    assert,
    sleep,
    openTreeScope,
    showGrouped,
    pickBoxes,
    newPage,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('tree scope popup restores a saved layout after a second group toggle', async () => {
    const p = await openClassic();
    await p.evaluate(() => localStorage.setItem('skilltree.layout.v1', 'grouped'));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.72));
    const before = await p.evaluate(() => ({
      layout: document.getElementById('world').dataset.layout,
      saved: localStorage.getItem('skilltree.layout.v1'),
      camera: window.__skillgrove.camera(),
      panel: document.getElementById('panel').getAttribute('aria-hidden'),
      popup: document.getElementById('treeScopeBack').hidden,
      tree: document.getElementById('treeView').hidden,
      inHeader: document.getElementById('appHeader').contains(document.getElementById('btnGroup')),
      label: document.getElementById('treeScopeBtn').textContent
    }));
    assert.strictEqual(before.layout, 'grouped');
    assert.strictEqual(before.saved, 'grouped');
    assert.strictEqual(before.popup, true, 'the popup starts closed');
    assert.strictEqual(before.tree, false);
    assert.strictEqual(before.inHeader, false, 'group stays in the popup');
    assert.strictEqual(before.label, 'Tree scope');

    await openTreeScope(p);
    await p.evaluate(() => { document.getElementById('btnGroup').dataset.mark = 'once'; });
    await openTreeScope(p);
    const opened = await p.evaluate(() => ({
      popup: document.getElementById('treeScopeBack').hidden,
      groups: document.querySelectorAll('#btnGroup').length,
      mark: document.getElementById('btnGroup').dataset.mark,
      camera: window.__skillgrove.camera(),
      panel: document.getElementById('panel').getAttribute('aria-hidden'),
      uni: document.getElementById('hctl').firstElementChild.className
    }));
    assert.strictEqual(opened.popup, false);
    assert.strictEqual(opened.groups, 1, 'opening twice does not build a second group button');
    assert.strictEqual(opened.mark, 'once', 'opening twice keeps the same control node');
    assert.strictEqual(opened.camera.s, before.camera.s, 'opening does not move the tree camera');
    assert.strictEqual(opened.panel, before.panel, 'opening does not change the skill panel');
    assert.strictEqual(opened.uni, 'scope-university', 'university stays at the top of the popup');

    await p.click('#btnGroup');
    await sleep(700);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree');
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.layout.v1')), 'tree');
    await p.click('#btnGroup');
    await sleep(700);
    const toggled = await p.evaluate(() => ({
      layout: document.getElementById('world').dataset.layout,
      saved: localStorage.getItem('skilltree.layout.v1'),
      mark: document.getElementById('btnGroup').dataset.mark
    }));
    assert.strictEqual(toggled.layout, 'grouped', 'a second group toggle returns the original layout');
    assert.strictEqual(toggled.saved, 'grouped', 'a second group toggle returns the original saved value');
    assert.strictEqual(toggled.mark, 'once');
    const parked = await p.evaluate(() => window.__skillgrove.camera());

    await p.click('#treeScopeClose');
    const closed = await p.evaluate(() => ({
      popup: document.getElementById('treeScopeBack').hidden,
      expanded: document.getElementById('treeScopeBtn').getAttribute('aria-expanded'),
      mark: document.getElementById('btnGroup').dataset.mark,
      camera: window.__skillgrove.camera(),
      layout: document.getElementById('world').dataset.layout
    }));
    assert.strictEqual(closed.popup, true);
    assert.strictEqual(closed.expanded, 'false');
    assert.strictEqual(closed.mark, 'once', 'closing does not tear down the controls');
    assert.strictEqual(closed.camera.s, parked.s, 'closing does not move the tree camera');
    assert.strictEqual(closed.layout, 'grouped');

    await openTreeScope(p);
    await p.click('#vGrid');
    const grid = await p.evaluate(() => ({
      tree: document.getElementById('treeView').hidden,
      grid: document.getElementById('gridView').hidden,
      group: document.getElementById('btnGroup').hidden,
      view: JSON.parse(localStorage.getItem('skilltree.ui.v1')).view
    }));
    assert.strictEqual(grid.tree, true, 'the popup still opens with the tree hidden');
    assert.strictEqual(grid.grid, false);
    assert.strictEqual(grid.group, true, 'group stays hidden in grid view');
    assert.strictEqual(grid.view, 'grid');
    await p.click('#onlyPlay');
    await p.click('#onlyPlay');
    assert.strictEqual(await p.$eval('#onlyPlay', el => el.checked), true, 'playable toggles back on');
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#treeScopeBack', el => el.hidden), true, 'Escape closes the popup');

    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await sleep(300);
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
      await sleep(100);
    }
    await openTreeScope(p);
    const phone = await p.evaluate(() => {
      const dialog = document.getElementById('treeScope').getBoundingClientRect();
      const close = document.getElementById('treeScopeClose').getBoundingClientRect();
      const body = document.getElementById('treeScopeBody');
      return {
        top: dialog.top, bottom: dialog.bottom, left: dialog.left, right: dialog.right,
        ct: close.top, cb: close.bottom, cl: close.left, cr: close.right, cw: close.width, ch: close.height,
        scrolls: body.scrollHeight > body.clientHeight + 1,
        vw: innerWidth, vh: innerHeight
      };
    });
    assert.ok(phone.ch > 10 && phone.cw > 40, 'the close button is on screen ' + JSON.stringify(phone));
    assert.ok(phone.top >= -1 && phone.bottom <= phone.vh + 1, 'the popup fits the phone ' + JSON.stringify(phone));
    assert.ok(phone.left >= -1 && phone.right <= phone.vw + 1, JSON.stringify(phone));
    assert.ok(phone.ct >= -1 && phone.cb <= phone.vh + 1, 'close stays inside the phone viewport ' + JSON.stringify(phone));
    await p.click('#treeScopeClose');
    assert.strictEqual(await p.$eval('#treeScopeBack', el => el.hidden), true);

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    const again = await p.evaluate(() => ({
      popup: document.getElementById('treeScopeBack').hidden,
      layout: document.getElementById('world').dataset.layout,
      saved: localStorage.getItem('skilltree.layout.v1'),
      view: JSON.parse(localStorage.getItem('skilltree.ui.v1')).view,
      play: document.getElementById('onlyPlay').checked,
      gridPressed: document.getElementById('vGrid').getAttribute('aria-pressed')
    }));
    assert.strictEqual(again.popup, true, 'reload starts with the popup closed');
    assert.strictEqual(again.layout, 'grouped');
    assert.strictEqual(again.saved, 'grouped');
    assert.strictEqual(again.view, 'grid');
    assert.strictEqual(again.gridPressed, 'true');
    assert.strictEqual(again.play, true, 'playable only stays on after toggling back');
    await p._ctx.close();
  });

  await test('grouped prerequisite edges prefer the in-course copy', async () => {
    const p = await openClassic();
    await pickBoxes(p, ['ee105-ucb', 'me132', 'nlo-tugraz']);
    await showGrouped(p);
    const report = await p.evaluate(() => {
      const L = window.__skillgrove.layout().grouped;
      const edge = (a, b) => L.edges.some(e => e.fromKey === a && e.toKey === b);
      const boxes = id => L.places.filter(pl => pl.skillId === id).map(pl => pl.boxId).sort();
      return {
        mode: document.getElementById('world').dataset.layout,
        sameCourse: edge('pole-zero@ee105-ucb', 'bode@ee105-ucb'),
        crossNoClone: edge('optimization-problem-formulation@nlo-tugraz', 'finite-horizon-sequence@me132'),
        optBoxes: boxes('optimization-problem-formulation'),
        fhsBoxes: boxes('finite-horizon-sequence'),
        localClone: edge('bode@ee105-ucb', 'bode-circuits@ee105-ucb'),
        otherCourse: edge('bode@me132', 'bode-circuits@ee105-ucb')
      };
    });
    assert.strictEqual(report.mode, 'grouped');
    assert.strictEqual(report.sameCourse, true, 'a prerequisite in the same course is drawn');
    assert.deepStrictEqual(report.optBoxes, ['nlo-tugraz']);
    assert.deepStrictEqual(report.fhsBoxes, ['me132']);
    assert.strictEqual(report.crossNoClone, true, 'a cross-course prerequisite with no local clone is drawn');
    assert.strictEqual(report.localClone, true, 'a cloned prerequisite is drawn from the copy inside the course');
    assert.strictEqual(report.otherCourse, false, 'the other course copy is not also linked');
    await p._ctx.close();
  });
}

async function legend(ctx) {
  const {
    assert,
    sleep,
    showTree,
    newPage,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('topic colors legend filters visible skills and keeps the collapse button in view', async () => {
    const installProbe = () => {
      window.__legendProbe = () => {
        const legend = document.getElementById('chLegend');
        const summary = legend.querySelector('summary');
        const grid = legend.querySelector('.lgrid');
        const ids = [...legend.querySelectorAll('.lg')].map(b => b.dataset.box);
        const visibleBottom = el => {
          if (!el || getComputedStyle(el).display === 'none') return 0;
          return el.getBoundingClientRect().bottom;
        };
        const topLimit = Math.max(
          visibleBottom(document.getElementById('chromeBar')),
          visibleBottom(document.getElementById('appHeader')),
          visibleBottom(document.getElementById('strip'))
        );
        const lr = legend.getBoundingClientRect();
        const sr = summary.getBoundingClientRect();
        const before = sr.top;
        if (grid && legend.open) grid.scrollTop = grid.scrollHeight;
        const after = summary.getBoundingClientRect().top;
        const hit = document.elementFromPoint(sr.left + sr.width / 2, sr.top + Math.min(sr.height / 2, 8));
        return {
          open: legend.open,
          ids,
          count: ids.length,
          summaries: legend.querySelectorAll('summary').length,
          grids: legend.querySelectorAll('.lgrid').length,
          legendTop: lr.top,
          legendBottom: lr.bottom,
          legendH: lr.height,
          summaryTop: after,
          summaryBottom: summary.getBoundingClientRect().bottom,
          summaryLeft: sr.left,
          summaryRight: sr.right,
          topLimit,
          vh: innerHeight,
          vw: innerWidth,
          overflowY: grid ? getComputedStyle(grid).overflowY : '',
          scrollH: grid ? grid.scrollHeight : 0,
          clientH: grid ? grid.clientHeight : 0,
          scrollTop: grid ? grid.scrollTop : 0,
          pinned: Math.abs(before - after) < 1,
          hit: hit && hit.closest ? (hit.closest('summary') ? 'summary' : (hit.id || hit.className || hit.tagName)) : 'none',
          display: getComputedStyle(legend).display,
          chromeCollapsed: document.documentElement.classList.contains('chrome-collapsed'),
          headerDisplay: getComputedStyle(document.getElementById('appHeader')).display
        };
      };
    };
    const addChapter = (id, parentId, skillId, title) => {
      const sg = window.__skillgrove.collections;
      const data = sg.data();
      const boxes = sg.boxById();
      const box = { id, kind: 'chapter', title, color_index: 4, skills: [skillId], children: [] };
      data.boxes.push(box);
      boxes[id] = box;
      const parent = boxes[parentId];
      parent.children = (parent.children || []).concat(id);
      const map = sg.skillToBoxes();
      map[skillId] = (map[skillId] || []).concat(id);
    };

    const p = await openClassic(null, { viewport: { width: 1280, height: 800 } });
    await showTree(p);
    await p.evaluate(installProbe);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const ee = await p.evaluate(() => window.__legendProbe().ids);
    assert.ok(ee.includes('ee105-ch1') && ee.includes('ee105-ch17'), ee.join(','));
    assert.ok(ee.every(id => id.startsWith('ee105-')), ee.join(','));
    assert.ok(!ee.includes('me132/m3') && !ee.includes('am08/ch8'), ee.join(','));

    await p.evaluate(() => window.__skillgrove.collections.setSelected(['me132']));
    const me = await p.evaluate(() => window.__legendProbe().ids);
    assert.ok(me.includes('me132/m1') && me.every(id => id.startsWith('me132/')), me.join(','));
    assert.ok(!me.includes('ee105-ch1') && !me.includes('am08/ch8'), me.join(','));

    await p.evaluate(addChapter, 'me132/soon-only', 'me132', 'soon-skill', 'Soon only topic');
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['me132', 'me132/soon-only']));
    await p.evaluate(() => {
      const chk = document.getElementById('onlyPlay');
      if (chk.checked) {
        chk.checked = false;
        chk.dispatchEvent(new Event('change'));
      }
      document.getElementById('chLegend').open = true;
    });
    const withSoon = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(withSoon.open, true);
    assert.ok(withSoon.ids.includes('me132/soon-only'), withSoon.ids.join(','));
    assert.ok(!withSoon.ids.includes('ee105-ch1'), withSoon.ids.join(','));
    const soonPlayable = await p.evaluate(() => window.__skillgrove.playableIds().includes('soon-skill'));
    assert.strictEqual(soonPlayable, false);

    await p.evaluate(() => {
      const chk = document.getElementById('onlyPlay');
      chk.checked = true;
      chk.dispatchEvent(new Event('change'));
    });
    const played = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(played.open, true, 'playable filter keeps the legend open');
    assert.ok(!played.ids.includes('me132/soon-only'), played.ids.join(','));
    assert.ok(played.ids.includes('me132/m1') && played.ids.every(id => id.startsWith('me132/')), played.ids.join(','));
    assert.strictEqual(played.summaries, 1);
    assert.strictEqual(played.grids, 1);

    await p.evaluate(() => {
      const chk = document.getElementById('onlyPlay');
      chk.checked = false;
      chk.dispatchEvent(new Event('change'));
    });
    const playedOff = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(playedOff.open, true, 'turning playable off keeps the legend open');
    assert.ok(playedOff.ids.includes('me132/soon-only'), playedOff.ids.join(','));
    assert.ok(!playedOff.ids.includes('nlo-tugraz/l1'), playedOff.ids.join(','));

    await p.evaluate(() => {
      const sg = window.__skillgrove.collections;
      const skill = sg.boxById()['ee105-ch1'].skills[0];
      for (let i = 0; i < 40; i++) {
        const id = 'ee105-extra-' + i;
        const data = sg.data();
        const boxes = sg.boxById();
        const box = { id, kind: 'chapter', title: 'Extra topic ' + i, color_index: (i % 8) + 1, skills: [skill], children: [] };
        data.boxes.push(box);
        boxes[id] = box;
        const course = boxes['ee105-ucb'];
        course.children = (course.children || []).concat(id);
        const map = sg.skillToBoxes();
        map[skill] = (map[skill] || []).concat(id);
      }
      sg.setSelected(null);
      document.getElementById('chLegend').open = true;
    });
    const desk = await p.evaluate(() => window.__legendProbe());
    assert.ok(desk.count >= 50, 'all courses plus extra topics ' + desk.count);
    assert.ok(desk.ids.includes('ee105-ch1') && desk.ids.includes('me132/m1') && desk.ids.includes('ee105-extra-0'), desk.ids.slice(0, 8).join(','));
    assert.ok(desk.legendH > 160 && desk.legendH <= 361, JSON.stringify(desk));
    assert.ok(desk.legendTop >= desk.topLimit - 1, JSON.stringify(desk));
    assert.ok(desk.legendBottom <= desk.vh + 1, JSON.stringify(desk));
    assert.ok(desk.summaryTop >= desk.topLimit - 1 && desk.summaryBottom <= desk.vh + 1, JSON.stringify(desk));
    assert.ok(desk.summaryLeft >= -1 && desk.summaryRight <= desk.vw + 1, JSON.stringify(desk));
    assert.strictEqual(desk.overflowY, 'auto');
    assert.ok(desk.scrollH > desk.clientH + 8, JSON.stringify(desk));
    assert.ok(desk.scrollTop > 0, JSON.stringify(desk));
    assert.strictEqual(desk.pinned, true, JSON.stringify(desk));
    assert.strictEqual(desk.hit, 'summary', JSON.stringify(desk));
    assert.strictEqual(desk.display, 'flex');

    const wheeledFrom = await p.evaluate(() => {
      const grid = document.querySelector('#chLegend .lgrid');
      grid.scrollTop = 0;
      const cam = window.__skillgrove.camera();
      return { x: cam.x, y: cam.y };
    });
    const gridBox = await (await p.$('#chLegend .lgrid')).boundingBox();
    await p.mouse.move(gridBox.x + 24, gridBox.y + 16);
    await p.mouse.wheel({ deltaY: 240 });
    await sleep(40);
    const wheeled = await p.evaluate(start => {
      const grid = document.querySelector('#chLegend .lgrid');
      const cam = window.__skillgrove.camera();
      return { scroll: grid.scrollTop, dx: cam.x - start.x, dy: cam.y - start.y };
    }, wheeledFrom);
    assert.ok(wheeled.scroll > 20, 'wheel scrolls the topic list ' + JSON.stringify(wheeled));
    assert.ok(Math.abs(wheeled.dx) < 2 && Math.abs(wheeled.dy) < 2, 'wheel over the list does not pan the tree ' + JSON.stringify(wheeled));

    const atEnd = await p.evaluate(() => {
      const grid = document.querySelector('#chLegend .lgrid');
      grid.scrollTop = grid.scrollHeight;
      const cam = window.__skillgrove.camera();
      return { scroll: grid.scrollTop, x: cam.x, y: cam.y, s: cam.s };
    });
    await p.mouse.move(gridBox.x + 24, gridBox.y + 16);
    await p.mouse.wheel({ deltaY: 180 });
    await sleep(40);
    const panned = await p.evaluate(start => {
      const grid = document.querySelector('#chLegend .lgrid');
      const cam = window.__skillgrove.camera();
      return { scroll: grid.scrollTop, dy: cam.y - start.y, ds: cam.s - start.s };
    }, atEnd);
    assert.ok(Math.abs(panned.scroll - atEnd.scroll) < 2, 'the list stays at the end ' + JSON.stringify(panned));
    assert.ok(Math.abs(panned.dy) > 2, 'a wheel at the end pans the tree ' + JSON.stringify(panned));

    await p.keyboard.down('Control');
    await p.mouse.wheel({ deltaY: -80 });
    await p.keyboard.up('Control');
    await sleep(40);
    const zoomed = await p.evaluate(start => {
      const grid = document.querySelector('#chLegend .lgrid');
      const cam = window.__skillgrove.camera();
      return { scroll: grid.scrollTop, ds: cam.s - start.s };
    }, atEnd);
    assert.ok(Math.abs(zoomed.ds) > 0.001, 'ctrl+wheel over the list zooms the tree ' + JSON.stringify(zoomed));
    assert.ok(Math.abs(zoomed.scroll - atEnd.scroll) < 2, 'ctrl+wheel does not scroll the list ' + JSON.stringify(zoomed));

    const rebuilt = await p.evaluate(() => {
      window.__skillgrove.collections.setSelected(null);
      return window.__legendProbe();
    });
    assert.strictEqual(rebuilt.open, true, 'a second rebuild keeps the legend open');
    assert.strictEqual(rebuilt.summaries, 1);
    assert.strictEqual(rebuilt.grids, 1);
    assert.ok(rebuilt.count >= 50, rebuilt.count);
    assert.strictEqual(rebuilt.hit, 'summary', JSON.stringify(rebuilt));

    const cycle = async () => {
      const open = () => p.$eval('#chLegend', el => el.open);
      assert.strictEqual(await open(), true);
      await p.click('#chLegend summary');
      assert.strictEqual(await open(), false, 'collapse');
      const closedGap = await p.evaluate(() => {
        const legend = document.getElementById('chLegend');
        const summary = legend.querySelector('summary');
        return legend.getBoundingClientRect().height - summary.getBoundingClientRect().height;
      });
      assert.ok(closedGap < 8, 'closed legend hides the list ' + closedGap);
      await p.click('#chLegend summary');
      assert.strictEqual(await open(), true, 'expand');
      await p.click('#chLegend summary');
      assert.strictEqual(await open(), false, 'collapse again');
      await p.evaluate(() => { document.getElementById('chLegend').open = true; });
    };
    await cycle();
    await cycle();
    const afterCycle = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(afterCycle.open, true);
    assert.strictEqual(afterCycle.summaries, 1);
    assert.strictEqual(afterCycle.hit, 'summary', JSON.stringify(afterCycle));
    assert.ok(afterCycle.ids.includes('me132/m1') && afterCycle.ids.includes('ee105-extra-39'), afterCycle.count);

    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const narrowed = await p.evaluate(() => window.__legendProbe().ids);
    assert.ok(narrowed.includes('ee105-ch1') && narrowed.every(id => id.startsWith('ee105-')), narrowed.join(','));
    assert.ok(!narrowed.includes('me132/m1') && !narrowed.includes('me132/soon-only'), narrowed.join(','));

    const grouped = await p.evaluate(() => {
      const legend = document.getElementById('chLegend');
      const before = legend.querySelectorAll('.lg').length;
      window.__skillgrove.toggleGroup();
      const hidden = getComputedStyle(legend).display === 'none';
      const kept = legend.querySelectorAll('.lg').length;
      window.__skillgrove.toggleGroup();
      const shown = getComputedStyle(legend).display === 'flex';
      return { hidden, shown, before, kept };
    });
    assert.strictEqual(grouped.hidden, true);
    assert.strictEqual(grouped.shown, true);
    assert.strictEqual(grouped.kept, grouped.before);

    await p.evaluate(() => {
      window.__skillgrove.collections.setSelected(null);
      document.getElementById('chLegend').open = true;
    });
    await p.setViewport({ width: 390, height: 844 });
    await sleep(80);
    await p.evaluate(installProbe);
    await p.evaluate(() => { document.getElementById('chLegend').open = true; });
    const phoneOpen = await p.evaluate(() => window.__legendProbe());
    assert.ok(phoneOpen.count >= 50, 'phone still has every course ' + phoneOpen.count);
    assert.strictEqual(phoneOpen.chromeCollapsed, false);
    assert.notStrictEqual(phoneOpen.headerDisplay, 'none');
    assert.ok(phoneOpen.legendH > 120 && phoneOpen.legendH <= 281, JSON.stringify(phoneOpen));
    assert.ok(phoneOpen.legendTop >= phoneOpen.topLimit - 1 && phoneOpen.legendBottom <= phoneOpen.vh + 1, JSON.stringify(phoneOpen));
    assert.ok(phoneOpen.summaryTop >= phoneOpen.topLimit - 1 && phoneOpen.summaryBottom <= phoneOpen.vh + 1, JSON.stringify(phoneOpen));
    assert.strictEqual(phoneOpen.overflowY, 'auto');
    assert.ok(phoneOpen.scrollH > phoneOpen.clientH + 8, JSON.stringify(phoneOpen));
    assert.strictEqual(phoneOpen.pinned, true, JSON.stringify(phoneOpen));
    assert.strictEqual(phoneOpen.hit, 'summary', JSON.stringify(phoneOpen));

    await p.click('#chromeToggle');
    await sleep(50);
    const phoneCollapsed = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(phoneCollapsed.chromeCollapsed, true);
    assert.strictEqual(phoneCollapsed.headerDisplay, 'none');
    assert.ok(phoneCollapsed.legendTop >= phoneCollapsed.topLimit - 1, JSON.stringify(phoneCollapsed));
    assert.ok(phoneCollapsed.summaryBottom <= phoneCollapsed.vh + 1, JSON.stringify(phoneCollapsed));
    assert.strictEqual(phoneCollapsed.hit, 'summary', JSON.stringify(phoneCollapsed));
    assert.ok(phoneCollapsed.legendH <= 281, JSON.stringify(phoneCollapsed));
    await p.click('#chLegend summary');
    assert.strictEqual(await p.$eval('#chLegend', el => el.open), false);
    await p.click('#chLegend summary');
    assert.strictEqual(await p.$eval('#chLegend', el => el.open), true);
    await p.click('#chLegend summary');
    assert.strictEqual(await p.$eval('#chLegend', el => el.open), false);
    await p.click('#chromeToggle');
    await sleep(50);
    const phoneShown = await p.evaluate(() => {
      document.getElementById('chLegend').open = true;
      return window.__legendProbe();
    });
    assert.strictEqual(phoneShown.chromeCollapsed, false);
    assert.notStrictEqual(phoneShown.headerDisplay, 'none');
    assert.ok(phoneShown.legendTop >= phoneShown.topLimit - 1, JSON.stringify(phoneShown));
    assert.strictEqual(phoneShown.hit, 'summary', JSON.stringify(phoneShown));

    await p.setViewport({ width: 1280, height: 420 });
    await sleep(80);
    await p.evaluate(installProbe);
    const short = await p.evaluate(() => {
      window.__skillgrove.collections.setSelected(null);
      const legend = document.getElementById('chLegend');
      legend.open = true;
      const grid = legend.querySelector('.lgrid');
      const last = grid.querySelector('.lg:last-child');
      grid.scrollTop = 0;
      const before = last.getBoundingClientRect().bottom > grid.getBoundingClientRect().bottom + 2;
      grid.scrollTop = grid.scrollHeight;
      const gr = grid.getBoundingClientRect();
      const lastR = last.getBoundingClientRect();
      const probe = window.__legendProbe();
      return {
        before,
        lastVisible: lastR.bottom <= gr.bottom + 2 && lastR.top < gr.bottom && lastR.bottom > gr.top,
        scrolls: grid.scrollHeight > grid.clientHeight + 8,
        legendTop: probe.legendTop,
        topLimit: probe.topLimit,
        legendBottom: probe.legendBottom,
        vh: probe.vh,
        hit: probe.hit,
        count: probe.count
      };
    });
    assert.ok(short.count >= 50, 'short tree still lists every course ' + short.count);
    assert.strictEqual(short.scrolls, true, JSON.stringify(short));
    assert.strictEqual(short.before, true, JSON.stringify(short));
    assert.strictEqual(short.lastVisible, true, JSON.stringify(short));
    assert.ok(short.legendTop >= short.topLimit - 1 && short.legendBottom <= short.vh + 1, JSON.stringify(short));
    assert.strictEqual(short.hit, 'summary', JSON.stringify(short));
    await p._ctx.close();
  });
}

async function courseSort(ctx) {
  const {
    assert,
    sleep,
    openTreeScope,
    closeTreeScope,
    expandScopeCourse,
    newPage,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('completed courses sort above incomplete courses in tree scope', async () => {
    const p = await openClassic(null, { unplayable: ['fix-c01'] });
    const courseOrder = () => p.evaluate(() => {
      const sg = window.__skillgrove;
      const boxes = sg.collections.data().boxes || [];
      const child = new Set();
      boxes.forEach(b => (b.children || []).forEach(id => child.add(id)));
      const tops = boxes.filter(b => !child.has(b.id));
      const playable = new Set(sg.playableIds());
      const done = box => {
        const ids = sg.collections.getBoxDescendantSkills(box.id);
        return ids.length > 0 && ids.every(id => playable.has(id));
      };
      const expected = tops.filter(done).map(b => b.id).concat(tops.filter(b => !done(b)).map(b => b.id));
      const catalog = tops.map(b => b.id);
      const shown = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth'))
        .map(row => row.querySelector('input').value);
      const btn = document.getElementById('btnGroup');
      return {
        expected, catalog, shown,
        pressed: btn.getAttribute('aria-pressed'),
        label: btn.querySelector('.t').textContent,
        layout: document.getElementById('world').dataset.layout
      };
    });

    await openTreeScope(p);
    const first = await courseOrder();
    assert.deepStrictEqual(first.shown, first.expected, 'completed courses stay above incomplete ones');
    assert.notDeepStrictEqual(first.shown, first.catalog, 'playability actually moves a course');
    assert.strictEqual(first.pressed, 'false');
    assert.strictEqual(first.label, 'Group by course');
    assert.strictEqual(first.layout, 'tree');
    await expandScopeCourse(p, 'ee105-ucb');
    const eeKids = await p.evaluate(() => {
      const boxes = window.__skillgrove.collections.data().boxes;
      const ee = boxes.find(b => b.id === 'ee105-ucb');
      const rows = [...document.querySelectorAll('#scopeChapters-ee105-ucb .scope-row input')].map(inp => inp.value);
      return { want: ee.children || [], rows };
    });
    assert.deepStrictEqual(eeKids.rows, eeKids.want, 'chapters keep their original order under a moved course');

    await closeTreeScope(p);
    await openTreeScope(p);
    const second = await courseOrder();
    assert.deepStrictEqual(second.shown, first.shown, 'opening tree scope again keeps the course order');
    assert.strictEqual(second.pressed, 'false');
    assert.strictEqual(second.layout, 'tree');

    await p.click('#btnGroup');
    await sleep(700);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'grouped');
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'true');
    await p.click('#btnGroup');
    await sleep(700);
    await p.evaluate(() => { window.__skillgrove.refreshAll(); window.__skillgrove.refreshAll(); });
    const after = await courseOrder();
    assert.deepStrictEqual(after.shown, first.expected);
    assert.strictEqual(after.pressed, 'false', 'refreshAll leaves group courses off');
    assert.strictEqual(after.label, 'Group by course');
    assert.strictEqual(after.layout, 'tree', 'refreshAll leaves the canvas ungrouped');

    await p.click('#btnGroup');
    await sleep(700);
    await p.evaluate(() => window.__skillgrove.refreshAll());
    const groupedOn = await courseOrder();
    assert.strictEqual(groupedOn.pressed, 'true');
    assert.strictEqual(groupedOn.layout, 'grouped');
    assert.deepStrictEqual(groupedOn.shown, first.expected, 'turning group courses on does not reshuffle courses');

    await p.setViewport({ width: 390, height: 600, isMobile: true, hasTouch: true });
    await sleep(300);
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
      await sleep(100);
    }
    await closeTreeScope(p);
    await openTreeScope(p);
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel && panel.hidden) document.getElementById('scopeToggle').click();
    });
    const phone = await p.evaluate(() => {
      const dialog = document.getElementById('treeScope').getBoundingClientRect();
      const close = document.getElementById('treeScopeClose').getBoundingClientRect();
      const btn = document.getElementById('btnGroup').getBoundingClientRect();
      const rows = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth') && !row.hidden);
      const firstRow = rows[0] ? rows[0].getBoundingClientRect() : null;
      return {
        vw: innerWidth, vh: innerHeight,
        scrollW: document.documentElement.scrollWidth,
        top: dialog.top, bottom: dialog.bottom, left: dialog.left, right: dialog.right,
        ct: close.top, cb: close.bottom, cr: close.right, cw: close.width, ch: close.height,
        bt: btn.top, bb: btn.bottom,
        rowTop: firstRow && firstRow.top,
        rowLeft: firstRow && firstRow.left, rowRight: firstRow && firstRow.right,
        n: rows.length
      };
    });
    assert.strictEqual(phone.vw, 390);
    assert.strictEqual(phone.vh, 600);
    assert.ok(phone.scrollW <= phone.vw + 2, 'phone page does not scroll sideways ' + JSON.stringify(phone));
    assert.ok(phone.top >= -1 && phone.bottom <= phone.vh + 1 && phone.left >= -1 && phone.right <= phone.vw + 1, 'tree scope fits 390x600 ' + JSON.stringify(phone));
    assert.ok(phone.ch > 10 && phone.cw > 40 && phone.ct >= -1 && phone.cb <= phone.vh + 1 && phone.cr <= phone.vw + 1, 'close stays on screen ' + JSON.stringify(phone));
    assert.ok(phone.bb <= phone.bottom + 1 && phone.bt >= phone.top - 1, 'group courses stays inside the dialog ' + JSON.stringify(phone));
    assert.ok(phone.n > 0 && phone.rowTop >= phone.bb - 1, 'the course list starts below the group control ' + JSON.stringify(phone));
    assert.ok(phone.rowLeft >= phone.left - 1 && phone.rowRight <= phone.right + 1, 'course rows stay inside the dialog ' + JSON.stringify(phone));
    const phoneOrder = await courseOrder();
    assert.deepStrictEqual(phoneOrder.shown, first.expected, 'phone course order matches the desktop order');
    await p._ctx.close();
  });
}

module.exports = { rows, collections, edges, published, groupedEdges, legend, courseSort };
