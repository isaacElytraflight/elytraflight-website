#!/usr/bin/env node
/**
 * Rewrite docs/catalog-snapshot.json from the authoring graph and collections.
 * run_gates.py runs this before the other gates. Content batches commit the file
 * and do not edit tests.
 */
const fs = require('fs');
const { buildSnapshot, readAuthoring, snapshotText, SNAPSHOT_PATH } = require('./catalog-snapshot.js');

const { graph, collections } = readAuthoring();
const text = snapshotText(buildSnapshot(graph, collections));
fs.mkdirSync(require('path').dirname(SNAPSHOT_PATH), { recursive: true });
fs.writeFileSync(SNAPSHOT_PATH, text);
const counts = JSON.parse(text).counts;
console.log(
  'catalog snapshot: ' + counts.skills + ' skills, ' +
  counts.courses + ' courses, ' + counts.boxes + ' boxes'
);
