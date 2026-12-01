import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, mkdtempSync, cpSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
const read = (path) => JSON.parse(readFileSync(path));
test(
  'all seeds and private witnesses pass together, covering every kind',
  { skip: !existsSync('witnesses') },
  async () => {
    const { checkPlot } = await import('../tools/desk-check/plot.mjs');
    assert.ok(readdirSync('witnesses').length >= 6);
    const seen = [],
      kinds = new Set();
    for (const dir of ['plots', 'witnesses']) {
      for (const file of readdirSync(dir).filter((f) => /^p\d{3}\.json$/.test(f))) {
        const p = read(dir + '/' + file),
          { spec } = read('desk/items/' + file);
        if (dir === 'witnesses') {
          kinds.add(spec.kind);
          if (existsSync('plots/' + file)) continue;
        }
        const result = checkPlot(JSON.stringify(p), { expectedId: file.slice(0, -5), spec, existing: seen });
        assert.ok(result.ok, p.id + ' ' + result.reason);
        seen.push(p);
      }
    }
    assert.equal(kinds.size, 5);
  },
);
test('sketch helper writes an open slot, runs its local check and preserves existing files', (t) => {
  const root = mkdtempSync('scratch-helper-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const path of ['tools', 'desk', 'plots', 'src', 'package.json'])
    cpSync(path, join(root, path), { recursive: true });
  const p = read('plots/p001.json');
  const sketch = p.cells
    .map((r, y) =>
      [...r]
        .map((c, x) => c + p.heights[y][x] + (p.lights?.some(([a, b]) => a === x && b === y) ? '*' : ''))
        .join(' '),
    )
    .join('\n');
  writeFileSync(join(root, 'sketch'), sketch);
  rmSync(join(root, 'plots/p001.json'));
  const run = () =>
    spawnSync(process.execPath, ['tools/make-plot.mjs', 'p001', 'sketch'], { cwd: root, encoding: 'utf8' });
  const first = run();
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.match(first.stdout, /ACCEPTED: p001/);
  assert.deepEqual(read(join(root, 'plots/p001.json')).cells, p.cells);
  assert.notEqual(run().status, 0);
  assert.deepEqual(read(join(root, 'plots/p001.json')).cells, p.cells);
  rmSync(join(root, 'plots/p001.json'));
  writeFileSync(join(root, 'sketch'), Array(16).fill(Array(16).fill('.0').join(' ')).join('\n'));
  const invalid = run();
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stdout, /REJECTED/);
  assert.equal(existsSync(join(root, 'plots/p001.json')), false);
});
