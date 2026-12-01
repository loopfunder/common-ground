import test from 'node:test';
import assert from 'node:assert/strict';
import { sample, spec, grid, generator } from './plot-fixtures.mjs';
import { independentOriginality, similar } from './originality-oracle.mjs';
import { checkPlot } from '../tools/desk-check/plot.mjs';

test('480 generated neighbourhoods agree with an independent shifted-matrix palette search', () => {
  const p = sample();
  const base = {
    ...p, id: 'p001',
    cells: grid((x, y) => x > 1 && y > 1 && x < 14 && y < 14 ? p.cells[y][x] : '.'),
    heights: grid((x, y) => x > 1 && y > 1 && x < 14 && y < 14 ? p.heights[y][x] : 0),
  };
  const palette = 'wtrcs', rand = generator(12995);
  let passes = 0;
  for (let i = 0; i < 480; i++) {
    const frame = (x, y) => {
      if (i & 1) [x, y] = [y, x];
      if (i & 2) x = 15 - x;
      if (i & 4) y = 15 - y;
      return [x, y];
    };
    const shiftX = i % 3 - 1, shiftY = (i >> 4) % 3 - 1;
    const tiles = grid((x, y) => {
      const [u, v] = frame(x - shiftX, y - shiftY);
      const c = base.cells[v]?.[u] ?? '.';
      if (c === '.') return '.0';
      const change = x > 0 && y > 0 && x < 15 && y < 15 && rand(100) < i % 100;
      const h = Number(base.heights[v][u]);
      return change ? 'fl'[rand(2)] + ((h + 1) % 3) : palette[(palette.indexOf(c) + i) % 5] + h;
    });
    const proposal = {
      ...p,
      cells: tiles.map((row) => row.replace(/\d/g, '')),
      heights: tiles.map((row) => row.replace(/\D/g, '')),
    };
    const counts = Object.values(Object.groupBy([...proposal.cells.join('').replaceAll('.', '')], (c) => c));
    const expected = counts.length >= 5 && counts.every((group) => group.length / 144 <= 0.7) &&
      independentOriginality(proposal) && !similar(proposal, base);
    const result = checkPlot(JSON.stringify(proposal), { expectedId: p.id, spec, existing: [base] });
    assert.equal(result.ok, expected, 'case ' + i + ': ' + result.reason);
    passes += Number(result.ok);
  }
  assert.ok(passes > 30 && passes < 450, { passes });
});

test('400 generated plots agree with independent geometry and pattern checks', () => {
  const p = sample(), rand = generator(9053);
  let passes = 0;
  for (let i = 0; i < 400; i++) {
    const colours = 'gwftsc'.slice(0, 3 + i % 4);
    const cells = grid((x, y) => {
      if (i % 2 === 0 && rand(100) < 95) return p.cells[y][x];
      return rand(100) < i * 7 % 86 ? '.' : colours[rand(colours.length)];
    });
    const heights = grid((x, y) => {
      if (cells[y][x] === '.') return 0;
      return x * y && x < 15 && y < 15 ? rand(2 + i % 6) : rand(2);
    });
    const land = [...cells.join('')].flatMap((c, j) => c === '.' ? [] : [{ c, h: Number(heights[j >> 4][j % 16]) }]);
    const histogram = Object.groupBy(land, ({ c }) => c);
    const levels = new Set(land.map(({ h }) => h));
    const plot = { ...p, cells, heights };
    const expected = land.length >= 48 && Object.keys(histogram).length >= 5 && levels.size >= 3 &&
      Object.values(histogram).every((tiles) => tiles.length * 10 <= land.length * 7) &&
      land.every(({ h }) => h <= 5) && land.reduce((sum, { h }) => sum + h, 0) <= 700 &&
      independentOriginality(plot);
    const result = checkPlot(JSON.stringify(plot), { expectedId: p.id, spec });
    assert.equal(result.ok, expected, 'case ' + i + ': ' + result.reason);
    passes += Number(result.ok);
  }
  assert.ok(passes > 10 && passes < 390, { passes });
});
