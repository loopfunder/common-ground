import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createCopyChecker } from '../tools/desk-check/lib/originality.mjs';
import { checkPlot, loadSpec } from '../tools/desk-check/plot.mjs';
import { generator, grid, sample } from './plot-fixtures.mjs';

const read = (path) => JSON.parse(readFileSync(path));
const inn = read('plots/p001.json');
const meadow = loadSpec('desk/items', 'p006');
const palette = 'wtsbgfmlrcypnai';
const rotatePalette = (c) => palette[(palette.indexOf(c) + 1) % 15];
const materialCopy = /near copy of plots\/p001\.json: same material layout/;
const reliefCopy = /near copy of plots\/p001\.json: same footprint and relief/;
const distanceCopy = /near copy of plots\/p001\.json: fewer than 52 cell differences/;
const repeating = /break up repeating stripes, checkerboards or bands/;
const heightRelief = /add relief: at least 5 occupied cells/;
const grouping = /group at least two colours into shapes/;
const shifted = (rows, dx, dy, fill) => grid((x, y) => rows[y - dy]?.[x - dx] ?? fill);
const check = (plot, existing = [], spec = meadow) =>
  checkPlot(JSON.stringify(plot), { expectedId: plot.id, spec, existing });

const stripe = {
  format: 1,
  cells: Array(16).fill('bgflrbgflrbgflrb'),
  heights: grid((x, y) => y === 8 && x === 7 ? 1 : y === 8 && x === 8 ? 2 : 0),
};
const thinPatch = grid((x, y) => {
  if (x >= 3 && x < 13 && y >= 4 && y < 7) return 'bslfry'[((y - 4) * 10 + x - 3) % 6];
  return x > 1 && x < 12 && y > 2 && y < 12 ? 'g' : '.';
});
let changedHeights = 0;

// These are the exact JSON objects serialized by the audit. The CLI is
// exercised with real base files and the assigned p006 item spec.
const replays = [
  ['audit one-column shift', {
    format: 1,
    cells: shifted(inn.cells, 1, 0, '.'),
    heights: shifted(inn.heights, 1, 0, '0'),
  }, materialCopy],
  ['audit one-to-one palette swap', {
    ...inn, cells: inn.cells.map((row) => row.replace(/[^.]/g, rotatePalette)),
  }, materialCopy],
  ['audit 52 flat height edits', {
    ...inn, heights: inn.heights.map((row, y) => [...row].map((h, x) =>
      h === '0' && inn.cells[y][x] !== '.' && changedHeights++ < 52 ? '1' : h).join('')),
  }, materialCopy],
  ['audit one-tile edit to a five-colour stripe', {
    ...stripe, cells: stripe.cells.map((row, y) => y === 5 ? 's' + row.slice(1) : row),
  }, repeating],
  ['audit 93-cell patch with only two raised tiles', { ...stripe, cells: thinPatch }, heightRelief],
];
for (const [name, original, reason] of replays) {
  test(name + ' is rejected by the standalone verifier', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'common-ground-originality-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const file = join(dir, 'p006.json');
    writeFileSync(file, JSON.stringify({ ...original, id: 'p006' }));
    const run = spawnSync(process.execPath, ['tools/desk-check/plot.mjs', file], {
      encoding: 'utf8', timeout: 20_000,
    });
    assert.ifError(run.error);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /^REJECTED: /);
    assert.match(run.stdout, reason);
  });
}

test('the audit synthetic inventory fails even with its exact assigned slot features', () => {
  const rand = generator(0x29e53db1);
  for (let n = 1; n <= 140; n++) {
    const id = 'p' + String(n).padStart(3, '0'), spec = loadSpec('desk/items', id);
    const tiles = grid((x, y) => {
      const band = { north: y, west: x, south: 15 - y, east: 15 - x }[spec.edge] < 2;
      const tree = spec.kind === 'grove' && x >= 3 && x < 9 && y >= 3 && y < 7;
      const colour = band ? 'w' : tree ? (x % 2 ? 'f' : 'm') : palette[rand(15)];
      const border = [x, y].some((i) => i === 0 || i === 15);
      return colour + (border ? rand(2) : rand(4));
    });
    const plot = { format: 1, id, cells: tiles.map((row) => row.replace(/\d/g, '')),
      heights: tiles.map((row) => row.replace(/\D/g, '')) };
    if (spec.kind === 'lantern') plot.lights = [[0, 0], [7, 4], [15, 15]];
    assert.match(checkPlot(JSON.stringify(plot).padEnd(4096), { expectedId: id, spec }).reason, grouping, id);
  }
});

test('uniform offsets and substantial colour-only changes preserve the footprint and relief', () => {
  const p = sample('p001');
  const compact = {
    ...p,
    cells: grid((x, y) => x >= 2 && x <= 12 && y >= 2 && y <= 13 ? p.cells[y][x] : '.'),
    heights: grid((x, y) => x >= 2 && x <= 12 && y >= 2 && y <= 13 ? p.heights[y][x] : 0),
  };
  const proposal = {
    ...compact, id: 'p006',
    cells: shifted(grid((x, y) => y <= 6 && x > 4 && compact.cells[y][x] !== '.' ?
      rotatePalette(compact.cells[y][x]) : compact.cells[y][x]), 2, -1, '.'),
    heights: shifted(grid((x, y) => Number(compact.heights[y][x]) + Number(compact.cells[y][x] !== '.')), 2, -1, '0'),
  };
  assert.ok(check(proposal).ok, check(proposal).reason);
  assert.match(check(proposal, [compact]).reason, reliefCopy);
  assert.match(check({ ...proposal, heights: shifted(compact.heights, 2, -1, '0') }, [compact]).reason, reliefCopy);
  const nicked = structuredClone(proposal);
  nicked.heights[8] = nicked.heights[8].slice(0, 8) + '4' + nicked.heights[8].slice(9);
  assert.match(check(nicked, [compact]).reason, distanceCopy);
});

test('near-periodic fills are caught along rows, columns, both diagonal slopes and oblique shifts', () => {
  for (const [label, pattern] of [
    ['rows', (x) => x % 5],
    ['columns', (_, y) => y % 5],
    ['diagonal rising', (x, y) => (x + y) % 5],
    ['diagonal falling', (x, y) => (16 + x - y) % 5],
    ['3 by 2 checker', (x, y) => x % 3 + (y % 2) * 3],
    ['oblique', (x, y) => (x + 2 * y) % 7],
    ['eight-cell repeat', (x, y) => ((x % 8) ** 2 + x % 8 * y + y ** 2) % 13],
  ]) {
    const proposal = { ...sample('p006'), cells: grid((x, y) =>
      x === 6 && y === 7 ? 'i' : palette[pattern(x, y)]) };
    assert.match(check(proposal).reason, repeating, label);
  }
});

test('a patterned path in an original compact courtyard passes', () => {
  const roof = (x, y) => x >= 4 && x <= 7 && y >= 4 && y <= 6;
  const garden = (x, y) => x >= 9 && x <= 12 && y <= 7 || x >= 10 && y >= 8;
  const plot = {
    format: 1, id: 'p006',
    cells: grid((x, y) => {
      if (x < 3 || x > 12 || y < 4 || y > 10 || (y === 10 && x < 6)) return '.';
      if (roof(x, y)) return 'r';
      if (garden(x, y)) return 'm';
      if (y === 7 || (y === 8 && x < 9)) return (x + y) % 2 ? 's' : 'i';
      return 'b';
    }),
    heights: grid((x, y) => roof(x, y) ? (y === 5 ? 3 : 2) : 0),
  };
  const result = check(plot, [inn, read('plots/p002.json'), read('plots/p003.json')]);
  assert.ok(result.ok, result.reason);
  assert.equal(result.stats.cells, 67);
});

test('copy work exhaustion rejects a distinct peer comparison', () => {
  const peers = [inn];
  assert.doesNotThrow(() => createCopyChecker()(sample('p006'), peers));
  assert.throws(() => createCopyChecker(0)(sample('p006'), peers), /copy comparison work budget exhausted/);
});
