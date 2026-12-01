import test from 'node:test';
import assert from 'node:assert/strict';
import { sample, spec, grid } from './plot-fixtures.mjs';
const p = sample();
const candidates = [
  ['format', { format: '1' }, /format/],
  ['id', { id: 'p005' }, /id/],
  ['shape', { cells: p.cells.slice(1) }, /16/],
  ['row', { cells: [null, ...p.cells.slice(1)] }, /row/],
  ['width', { heights: [p.heights[0] + '0', ...p.heights.slice(1)] }, /16/],
  ['colour', { cells: grid(() => '?') }, /palette/],
  ['height', { heights: grid(() => 9) }, /0.*8/],
  ['empty raised', { cells: grid(() => '.'), heights: grid(() => 1) }, /empty/],
  ['minimum cells', { cells: grid((x, y) => (y < 2 ? p.cells[y][x] : '.')), heights: grid(() => 0) }, /48/],
  ['five colours', { cells: p.cells.map((row) => row.replaceAll('t', 'w')) }, /five|5 colours/],
  ['three heights', { heights: grid(() => 1) }, /three|3 distinct/],
  ['volume', { heights: grid((x, y) => (x * y && x < 15 && y < 15 ? 5 : (x + y) % 2)) }, /volume/],
  ['dominance', { cells: grid((x, y) => (y === 0 && x < 4 ? 'trsc'[x] : 'w')) }, /70%/],
  ['repeated rows', { cells: grid((x) => 'wtrcs'[x % 5]) }, /rows|stripe/],
  ['repeated columns', { cells: grid((x, y) => 'wtrcs'[y % 5]) }, /columns|stripe/],
  ['checker pattern', { cells: grid((x, y) => 'wtrcs'[(x + y) % 5]) }, /checker|diagonal/],
  ['outer ring', { heights: grid((x, y) => (x === 0 && y === 3 ? 2 : p.heights[y][x])) }, /ring/],
  ['height limit', { heights: grid((x, y) => (x === 8 && y === 8 ? 8 : p.heights[y][x])) }, /height|peak/],
  ['light object', { lights: {} }, /lights/],
  ['light budget', { lights: Array(9).fill([1, 1]) }, /8/],
  ['light bounds', { lights: [[16, 0]] }, /light/],
  ['light integer', { lights: [[0.2, 2]] }, /light/],
  ['light arity', { lights: [[1, 1, 1]] }, /light/],
  [
    'light repeated',
    {
      lights: [
        [2, 3],
        [2, 3],
      ],
    },
    /light/,
  ],
];
for (const [name, delta, reason] of candidates)
  test('rejects ' + name, async () => {
    const { checkPlot } = await import('../tools/desk-check/plot.mjs');
    const result = checkPlot(JSON.stringify({ ...p, ...delta }), { expectedId: p.id, spec });
    assert.equal(result.ok, false);
    assert.match(result.reason, reason);
  });
test('slot kinds enforce and accept their particular limits', async () => {
  const { checkPlot } = await import('../tools/desk-check/plot.mjs');
  const run = (kind, delta = {}, extra = {}) =>
    checkPlot(JSON.stringify({ ...p, ...delta }), { expectedId: p.id, spec: { ...spec, kind, ...extra } });
  assert.ok(run('meadow').ok);
  assert.ok(
    run('tall', { heights: grid((x, y) => (x === 8 && y === 8 ? 8 : p.heights[y][x])) }, { max_height: 8 })
      .ok,
  );
  for (const [kind, delta, extra] of [
    ['waterside', { cells: grid((x, y) => (y < 2 ? 'w' : p.cells[y][x])) }, { edge: 'north' }],
    ['grove', { cells: grid((x, y) => (y >= 7 && y < 11 && x >= 9 && x < 15 ? 'f' : p.cells[y][x])) }, {}],
    [
      'lantern',
      {
        lights: [
          [1, 2],
          [2, 3],
          [4, 5],
        ],
      },
      {},
    ],
  ]) {
    assert.equal(run(kind, {}, extra).ok, false);
    assert.ok(run(kind, delta, extra).ok);
  }
});
