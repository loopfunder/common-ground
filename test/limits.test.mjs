import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { busyScene, generator, grid, sample, spec } from './plot-fixtures.mjs';
import { checkPlot } from '../tools/desk-check/plot.mjs';

test('exact occupancy, colour dominance, volume and lighting boundaries', () => {
  const p = sample(),
    ok = (delta) => checkPlot(JSON.stringify({ ...p, ...delta }), { expectedId: p.id, spec });
  const sparse = (n) => ({
    cells: grid((x, y) => {
      const i = (y - 3) * 8 + x - 2;
      if (x < 2 || x >= 10 || y < 3 || i >= n) return '.';
      return x < 5 + Number(y >= 6) ? 'w' : y < 7 && x < 9 ? 't' : x === 8 ? 's' : y < 6 ? 'r' : 'c';
    }),
    heights: grid((x, y) => {
      const i = (y - 3) * 8 + x - 2;
      return x >= 2 && x < 10 && y >= 3 && i < n ? (x + y) % 3 : 0;
    }),
  });
  assert.ok(ok(sparse(48)).ok, ok(sparse(48)).reason);
  assert.match(ok(sparse(47)).reason, /48/);
  const ceiling = (n) => ({
    cells: grid((x, y) => {
      const j = y * 10 + x;
      if (x >= 10 || j >= 100) return '.';
      if (x >= 4 && y >= 2 && y <= 5) return n === 71 && j === 24 ? 'w' : 's';
      return [11, 72, 95, 89, 63, 13].includes(j) ? 'cfg'[j % 3] : 'w';
    }),
    heights: grid((x, y) => (x < 10 && y < 10 ? p.heights[y][x] : 0)),
  });
  assert.ok(ok(ceiling(70)).ok, ok(ceiling(70)).reason);
  assert.match(ok(ceiling(71)).reason, /70%/);
  const volume = (n) => ({
    heights: grid((x, y) => {
      if (!x || !y || x === 15 || y === 15) return 0;
      return (y - 1) * 14 + x - 1 < n ? 4 : 3;
    }),
  });
  assert.ok(ok(volume(112)).ok);
  assert.match(ok(volume(113)).reason, /volume/);
  assert.ok(ok({ lights: Array.from({ length: 8 }, (_, i) => [i, 15]) }).ok);
});
test('every named shoreline counts exactly its two-cell band, including rotated edges', () => {
  const p = sample();
  for (const edge of ['north', 'east', 'south', 'west']) {
    const cells = (n) =>
      grid((x, y) => {
        const [across, down] = { north: [x, y], south: [x, 15 - y], west: [y, x], east: [y, 15 - x] }[edge];
        return down < 2 && across + 16 * down < n ? 'w' : p.cells[y][x].replace('w', 'g');
      });
    const run = (n) =>
      checkPlot(JSON.stringify({ ...p, cells: cells(n) }), {
        expectedId: p.id,
        spec: { ...spec, kind: 'waterside', edge },
      });
    assert.ok(run(20).ok, edge);
    assert.match(run(19).reason, /20 water/);
  }
});
test('height-only edits and moved lights do not change a copy', () => {
  const base = sample('p001'),
    p = sample(),
    run = (n) =>
      checkPlot(
        JSON.stringify({
          ...p,
          heights: grid((x, y) =>
            ((x + y * 16) * 73) % 256 < n
              ? x * y && x < 15 && y < 15
                ? (+p.heights[y][x] + 1) % 3
                : 1
              : p.heights[y][x],
          ),
          lights: [[2, 3]],
        }),
        { expectedId: p.id, spec, existing: [base] },
      );
  assert.match(run(0).reason, /copy/);
  assert.match(run(51).reason, /copy/);
  assert.match(run(52).reason, /same material layout/);
});
test('a 4096-byte contribution against 139 maximum-sized valid peers finishes inside the work budget', (t) => {
  const dir = mkdtempSync('scratch-budget-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const random = generator(82523);
  for (let n = 1; n <= 140; n++) {
    const id = 'p' + String(n).padStart(3, '0');
    const { spec: slot } = JSON.parse(readFileSync('desk/items/' + id + '.json'));
    const p = busyScene(id, slot, random);
    writeFileSync(join(dir, id + '.json'), JSON.stringify(p).padEnd(4096));
  }
  const start = performance.now();
  const run = spawnSync(
    process.execPath,
    ['tools/desk-check/plot.mjs', join(dir, 'p140.json'), '--existing', dir, '--specs', 'desk/items'],
    { timeout: 20000, encoding: 'utf8' },
  );
  t.diagnostic('Largest-file CLI including startup: ' + Math.round(performance.now() - start) + ' ms');
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /ACCEPTED: p140/);
});
