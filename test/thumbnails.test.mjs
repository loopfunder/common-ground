import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const tool = join(root, 'tools/make-thumbs.mjs');
const workflow = readFileSync(join(root, '.github/workflows/main.yml'), 'utf8');
function fixture(t) {
  const cwd = mkdtempSync(join(root, 'scratch-thumbnails-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const dir of ['desk/items', 'plots', 'src', 'tools']) mkdirSync(join(cwd, dir), { recursive: true });
  return cwd;
}
const json = (cwd, file, data) => writeFileSync(join(cwd, file), JSON.stringify(data));
function item(cwd, id, kind, changes = {}, detail, points = 1) {
  json(cwd, 'desk/items/' + id + '.json', {
    item_id: id, spec: { kind, x: 2, y: 3, max_height: 5, ...changes }, detail, points,
  });
}
const read = (cwd, file) => readFileSync(join(cwd, 'thumbs', file), 'utf8');
function generate(cwd) {
  assert.ok(existsSync(tool), 'the thumbnail generator must exist');
  const result = spawnSync(process.execPath, [tool], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}
function singleCell(x, y, material, height) {
  const cells = Array(16).fill('.'.repeat(16));
  const heights = Array(16).fill('0'.repeat(16));
  cells[y] = cells[y].slice(0, x) + material + cells[y].slice(x + 1);
  heights[y] = heights[y].slice(0, x) + height + heights[y].slice(x + 1);
  return { format: 1, id: 'p001', cells, heights };
}
const graphics = svg => svg.replace(/<(title|desc|metadata|text)\b[^>]*>[\s\S]*?<\/\1>/g, '');

test('placed art responds to the cell material, position, elevation and light', t => {
  const cwd = fixture(t);
  item(cwd, 'p001', 'tall');
  function render(plot) {
    json(cwd, 'plots/p001.json', plot);
    generate(cwd);
    return read(cwd, 'p001.svg');
  }
  const plot = singleCell(4, 6, 'r', 3);
  const svg = render(plot);
  assert.match(svg, /width="160" height="160"/);
  assert.match(svg, /#c25c43/i);
  assert.equal(render(plot), svg);
  for (const change of [singleCell(4, 6, 'w', 3), singleCell(6, 4, 'r', 3),
    singleCell(4, 6, 'r', 7), { ...plot, lights: [[4, 6]] }]) {
    assert.notEqual(graphics(render(change)), graphics(svg));
  }
  const dense = { ...plot, cells: Array(16).fill('wtsbgfmlrcypnaiw'),
    heights: Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => (x + y) % 9).join('')) };
  assert.ok(Buffer.byteLength(render(dense)) < 20000);
});

test('open briefs draw distinct kinds, locate the lot, orient the shore and show its tier', t => {
  const cwd = fixture(t);
  function render(kind, changes, detail, points) {
    item(cwd, 'p002', kind, changes, detail, points);
    generate(cwd);
    return read(cwd, 'slot-p002.svg');
  }
  const kinds = ['grove', 'tall', 'meadow', 'lantern', 'waterside'];
  assert.equal(new Set(kinds.map(kind => graphics(render(kind, { edge: 'north' })))).size, 5);
  const bank = render('waterside', { edge: 'north' });
  for (const edge of ['east', 'south', 'west']) {
    assert.notEqual(graphics(render('waterside', { edge })), graphics(bank));
  }
  assert.notEqual(graphics(render('waterside', { edge: 'north', x: 4 })), graphics(bank));
  assert.match(bank, /<text[^>]*>Starter<\/text>/i);
  assert.match(render('tall', {}, { tier: 'showcase' }), /<text[^>]*>Showcase<\/text>/i);
  assert.match(render('meadow', {}, undefined, 3), /<text[^>]*>Standard<\/text>/i);
});

test('regenerating the local previews follows acceptance and reopening', t => {
  const cwd = fixture(t);
  item(cwd, 'p001', 'tall');
  const files = () => readdirSync(join(cwd, 'thumbs')).sort();
  generate(cwd);
  assert.deepEqual(files(), ['slot-p001.svg']);
  json(cwd, 'plots/p001.json', singleCell(3, 4, 's', 5));
  generate(cwd);
  assert.deepEqual(files(), ['p001.svg']);
  rmSync(join(cwd, 'plots/p001.json'));
  generate(cwd);
  assert.deepEqual(files(), ['slot-p001.svg']);
});

test('the Pages assembly publishes a newly placed piece and drops its previous open brief', t => {
  const cwd = fixture(t);
  for (const path of ['index.html', 'LICENSE', 'LICENSE-PLOTS', 'NOTICE']) writeFileSync(join(cwd, path), '');
  if (existsSync(tool)) symlinkSync(tool, join(cwd, 'tools/make-thumbs.mjs'));
  mkdirSync(join(cwd, 'thumbs'));
  writeFileSync(join(cwd, 'thumbs/slot-p001.svg'), 'old brief');
  item(cwd, 'p001', 'tall');
  item(cwd, 'p002', 'meadow');
  json(cwd, 'plots/p001.json', singleCell(3, 4, 's', 5));
  const step = workflow.match(/- name: Assemble the static site[\s\S]*?run: \|\n((?:          [^\n]*\n)+)/)[1];
  const result = spawnSync('bash', ['-c', step], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(join(cwd, '_site/thumbs')).sort(), ['p001.svg', 'slot-p002.svg']);
});
