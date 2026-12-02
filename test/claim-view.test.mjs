import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { directory } from '../tools/registry/directory.mjs';
import { buildIndex } from '../tools/registry/registry-format.mjs';
import * as claims from '../src/data.js';

const board = { project: { slug: 'common-ground', state: 'open' }, items: [
  { item_id: 'p020', state: 'open', points: 1, title: 'Lantern plot p020', live_agents: 0 },
  { item_id: 'p021', state: 'open', detail: { tier: 'showcase', effort: { minutes: 35 } } },
  { item_id: 'p022', state: 'open', blocked: true },
  { item_id: 'p023', state: 'open', live_agents: 1 },
  { item_id: 'p024', state: 'merged' },
  { item_id: 'p025', state: 'submitted' },
] };
const read = value => claims.readClaimBoard(async (url, options) => {
  assert.equal(url, 'https://loopfunder.com/api/desk?action=board&project=common-ground');
  assert.equal(options.credentials, 'omit');
  return Response.json(value);
});

test('claim cards use the named public board row and honest effort metadata', async () => {
  const { rows: data, contributed, open } = await read(board);
  assert.equal(contributed, 1);
  assert.equal(open, 1);
  assert.deepEqual(data.p020, { open: true, title: 'Lantern plot p020', tier: 'starter', minutes: null });
  assert.equal(data.p021.tier, 'showcase');
  assert.equal(data.p021.minutes, 35);
  for (const id of ['p022', 'p023', 'p024', 'p025']) assert.equal(data[id].open, false);
  assert.equal(data.p026, undefined);
  assert.equal((await read({ ...board, project: { ...board.project, state: 'paused' } })).rows.p020.open, false);
  await assert.rejects(read({ ...board, project: { slug: 'other' } }));
  await assert.rejects(read({ ...board, items: Array(141).fill(board.items[0]) }));
});

test('the static directory gives each unbuilt desk lot its own availability link', () => {
  const index = buildIndex({ local: true });
  const districts = JSON.parse(readFileSync('src/districts.json'));
  const html = directory(index, districts);
  assert.ok(!directory({ lots: [{ id: 'p001', kind: 'meadow' }], plots: [] }, []).includes('?claim='));
  const placed = new Set(index.plots.map(p => p.id));
  for (const { id } of index.lots) {
    const href = placed.has(id) ? '../plots/' + id + '.json'
      : 'https://loopfunder.com/help-build/common-ground?claim=' + id;
    assert.ok(html.includes('<a href="' + href + '">' + id + '</a>'), id);
  }
  assert.equal((html.match(/\?claim=/g) || []).length, index.lots.length - placed.size);
});

test('the static plot list distinguishes GitHub credit, desk handles and studio attribution', () => {
  const html = directory({
    lots: ['p001', 'p002', 'p003'].map(id => ({ id, kind: 'meadow' })),
    plots: [{ id: 'p001', author: 'lin' }, { id: 'p002', author: '~bea' }, { id: 'p003', author: 'Loopfunder' }],
  }, []);
  assert.match(html, /meadow · @lin</);
  assert.match(html, /meadow · ~bea</);
  assert.match(html, /meadow · Loopfunder</);
});
