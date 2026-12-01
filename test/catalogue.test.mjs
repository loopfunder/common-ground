import assert from 'node:assert/strict';
import test from 'node:test';
import { directory } from '../tools/registry/directory.mjs';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(path, 'utf8');
test('published static directory credits placed plots and provides paths to every district and open lot', () => {
  const page = read('src/directory.html'),
    index = JSON.parse(read('src/districts.json'));
  assert.match(page, /plots\/p001\.json/);
  const example = directory(
    { lots: [{ id: 'p001', kind: 'meadow' }], plots: [{ id: 'p001', author: '~river' }] },
    [],
  );
  assert.match(example, /p001<\/a> · meadow · ~river<\/li>/);
  assert.match(page, /p140/);
  for (const d of index) assert.ok(page.includes('https://loopfunder.com/help-build/' + d.slug));
});
test('the complete format example checks under its own base spec', async () => {
  const { checkPlot, loadSpec } = await import('../tools/desk-check/plot.mjs');
  const body = read('docs/FORMAT.md').match(/```json\n([\s\S]+?)\n```/)[1],
    p = JSON.parse(body);
  assert.deepEqual(p, JSON.parse(read('plots/' + p.id + '.json')));
  assert.ok(checkPlot(body, { expectedId: p.id, spec: loadSpec('desk/items', p.id) }).ok);
});
test('the world loader accepts an empty index, reports unavailable data and rejects malformed indexes', async () => {
  const { loadWorld } = await import('../src/data.js');
  const data = { version: 1, plots: [], lots: [] };
  assert.deepEqual(await loadWorld(async () => ({ ok: true, json: async () => data })), data);
  await assert.rejects(loadWorld(async () => ({ ok: false })));
  await assert.rejects(loadWorld(async () => ({ ok: true, json: async () => ({}) })));
});
test('the copy work budget rejects surplus inventory even when every peer appears distinct', async () => {
  const { checkPlot } = await import('../tools/desk-check/plot.mjs');
  const { sample, spec } = await import('./plot-fixtures.mjs');
  const plot = sample();
  assert.match(
    checkPlot(JSON.stringify(plot), { expectedId: plot.id, spec, existing: Array(141).fill(plot) }).reason,
    /too large to verify/,
  );
});
