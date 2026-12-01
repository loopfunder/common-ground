import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { busyScene, generator } from './plot-fixtures.mjs';
import { independentOriginality, similar } from './originality-oracle.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
function workspace(t) {
  const dir = mkdtempSync(join(root, 'scratch-adversary-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('the gate rejects an over-budget change list before repository lookup', t => {
  const dir = workspace(t);
  const list = join(dir, 'changes');
  writeFileSync(list, '');
  truncateSync(list, 8 * 1024 * 1024);
  const run = spawnSync(process.execPath, ['tools/desk-check/gate.mjs', '--project', 'desk/project.json',
    '--name-status', list, '--repo', dir, '--out', dir], { timeout: 20_000, encoding: 'utf8' });
  assert.ifError(run.error);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /^REJECTED: .*too large to verify/);
  assert.equal(JSON.parse(readFileSync(join(dir, 'verdict.json'))).accepted, false);
});

// The oracle uses a coordinate matrix and full distances in explicit geometric
// orientations. It has no dependency on the checker, its parser or its fixtures.
const palette = '.wtsbgfmlrcypnai';
const meadow = { x: 0, y: 0, kind: 'meadow', max_height: 5 };
const seed = (n) => JSON.parse(readFileSync(join(root, 'plots', slotId(n) + '.json'), 'utf8'));
const slotId = (n) => 'p' + String(n).padStart(3, '0');
const seeds = [1, 2, 3].map(seed);
const indices = [...Array(16).keys()];
const board = (plot) => plot.cells.map((row, y) =>
  [...row].map((colour, x) => ({ colour, height: Number(plot.heights[y][x]), x, y })),
);
function rotate(grid) {
  return indices.map((y) => indices.map((x) => grid[15 - x][y]));
}
function orientations(grid) {
  const result = [];
  for (let turn = 0; turn < 4; turn++) {
    result.push(grid, grid.map((row) => row.toReversed()));
    grid = rotate(grid);
  }
  return result;
}
function oracle(json, id, spec, previous) {
  const plot = JSON.parse(json);
  const { format, id: namedId, cells, heights, lights = [], ...extra } = plot;
  if (format !== 1 || namedId !== id || Object.keys(extra).length || Buffer.byteLength(json) > 4096)
    return false;
  if (![cells, heights].every((grid) => Array.isArray(grid) && grid.length === 16 &&
    grid.every((row) => typeof row === 'string' && row.length === 16))) return false;
  if (!Array.isArray(lights) || lights.length > 8 ||
    !lights.every((pair) => Array.isArray(pair) && pair.length === 2 &&
      pair.every((v) => indices.includes(v))) ||
    new Set(lights.map(([x, y]) => x + 16 * y)).size !== lights.length) return false;

  const grid = board(plot);
  const tiles = grid.flat();
  const occupied = tiles.filter(({ colour }) => colour !== '.');
  const used = new Set(occupied.map(({ colour }) => colour));
  const levels = new Set(occupied.map(({ height }) => height));
  if (tiles.some(({ colour, height, x, y }) => !palette.includes(colour) ||
    !Number.isInteger(height) || !'012345678'.includes(heights[y][x]) ||
    height > spec.max_height || (colour === '.' && height !== 0) ||
    ((x === 0 || y === 0 || x === 15 || y === 15) && height > 1))) return false;
  if (occupied.length < 48 || used.size < 5 || levels.size < 3 ||
    occupied.reduce((sum, { height }) => sum + height, 0) > 700 ||
    [...used].some((c) => occupied.filter(({ colour }) => colour === c).length / occupied.length > 0.7))
    return false;

  const distanceFromEdge = ({ x, y }) =>
    ({ north: y, west: x, south: 15 - y, east: 15 - x })[spec.edge];
  if (spec.kind === 'waterside' &&
    occupied.filter((tile) => tile.colour === 'w' && distanceFromEdge(tile) < 2).length < 20)
    return false;
  if (spec.kind === 'grove' && occupied.filter(({ colour }) => colour === 'f' || colour === 'm').length < 24)
    return false;
  if (spec.kind === 'lantern' && lights.length < 3) return false;

  return independentOriginality(plot) && previous.length <= 140 &&
    previous.every((other) => !similar(plot, other));
}
function makeScene(id, tile) {
  const rows = indices.map((y) => indices.map((x) => tile(x, y)));
  return {
    format: 1, id,
    cells: rows.map((row) => row.map(([colour]) => colour).join('')),
    heights: rows.map((row) => row.map(([, height]) => height).join('')),
  };
}
function edit(plot, x, y, colour, height) {
  for (const [field, value] of [['cells', colour], ['heights', height]]) {
    const row = plot[field][y];
    plot[field][y] = row.slice(0, x) + value + row.slice(x + 1);
  }
}
function gridScene(grid, id) {
  return makeScene(id, (x, y) => [grid[y][x].colour, grid[y][x].height]);
}
function lodge(occupied = 48, dominant = 0, colours = 5) {
  // A rectangular footprint with one asymmetric outbuilding.
  return makeScene('p006', (x, y) => {
    const i = x === 12 && y === 12 ? occupied - 1 : (y - 3) * 7 + x - 3;
    const inside = x >= 3 && x < 10 && y >= 3 && i < occupied - 1;
    const materials = 'bgslc'.slice(0, colours);
    if (!inside && !(x === 12 && y === 12)) return ['.', 0];
    const material = i < dominant ? 'b' : i === occupied - 1 ? materials.at(-1) :
      x < 6 ? 's' : x < 9 ? 'b' : materials[[1, 3, colours - 1][(y - 3) % 3]];
    return [materials.includes(material) ? material : 'g', i % 3];
  });
}
function copyVariants(plot, changes) {
  // Modify both channels at each changed coordinate where possible. A coordinate
  // must count once, and choosing only occupied interior tiles preserves geometry.
  const variants = orientations(board(plot));
  return variants.map((grid) => {
    const candidate = gridScene(grid, 'p006');
    const places = grid.flatMap((row, y) => row.map((tile, x) => ({ ...tile, x, y })));
    const interior = places.filter(({ colour, x, y }) =>
      colour !== '.' && x > 0 && x < 15 && y > 0 && y < 15);
    for (const { x, y, colour, height } of interior.slice(0, changes)) {
      edit(candidate, x, y, colour === 'i' ? 's' : 'i', height === 0 ? 1 : 0);
    }
    return candidate;
  });
}
const { checkPlot } = await import('../tools/desk-check/plot.mjs');
const actual = (plot, spec = meadow, existing = []) =>
  checkPlot(JSON.stringify(plot), { expectedId: plot.id, spec, existing });
const loadSlot = (id) => JSON.parse(readFileSync(join(root, 'desk/items', id + '.json'))).spec;

function slotScene(id, spec, rand) {
  const plot = makeScene(id, (x, y) => {
    const band = { north: y, west: x, south: 15 - y, east: 15 - x }[spec.edge] < 2;
    const tree = spec.kind === 'grove' && x >= 3 && x < 9 && y >= 3 && y < 7;
    const colour = band ? 'w' : tree ? (x % 2 ? 'f' : 'm') : palette[1 + rand(15)];
    const border = [x, y].some((i) => i === 0 || i === 15);
    return [colour, border ? rand(2) : rand(4)];
  });
  if (spec.kind === 'lantern') plot.lights = [[0, 0], [7, 4], [15, 15]];
  return plot;
}

test('independent judge agrees on 1,024 generated plot and copy cases', (t) => {
  const rand = generator(0x8fbdd120);
  const items = [4, 5, 6, 7, 8, 9].map((n) => {
    const id = slotId(n);
    const spec = loadSlot(id);
    return [busyScene(id, spec, rand), spec];
  });
  const cases = [];
  for (let i = 0; i < 512; i++) {
    const density = 40 + rand(61);
    const count = 3 + rand(13);
    const max = rand(9);
    const line = rand(9);
    const plot = makeScene('p006', (x, y) => {
      if (rand(100) >= density) return ['.', 0];
      return [
        palette[1 + rand(count)],
        Math.min(rand(max + 1), [x, y].every((v) => v > 0 && v < 15) ? max : line),
      ];
    });
    cases.push({ plot, spec: meadow, previous: seeds });
  }
  for (let i = 0; i < 256; i++) {
    const [design, spec] = items[i % items.length];
    const plot = structuredClone(design);
    if (i % 7 === 0) plot.lights = [[0, 0], [0, 0]];
    for (let j = 0; j < rand(16); j++) edit(plot, rand(16), rand(16), palette[rand(16)], rand(6));
    cases.push({ plot, spec, previous: seeds });
  }
  for (let changes = 28; changes < 60; changes++) {
    for (const plot of copyVariants(seeds[0], changes)) cases.push({ plot, spec: meadow, previous: seeds });
  }
  assert.equal(cases.length, 1024);
  let passed = 0;
  for (const [i, { plot, spec, previous }] of cases.entries()) {
    const wire = JSON.stringify(plot);
    const expected = oracle(wire, plot.id, spec, previous);
    const result = checkPlot(wire, { expectedId: plot.id, spec, existing: previous });
    assert.equal(result.ok, expected, JSON.stringify({ i, result: result.reason, plot, spec }));
    passed += Number(expected);
  }
  assert.ok(passed >= 80 && cases.length - passed >= 80, { passed, total: cases.length });
  t.diagnostic(passed + ' accepted, ' + (cases.length - passed) + ' rejected');
});

test('bounded geometry accepts exact minima, maxima and a complete palette', () => {
  assert.deepEqual(actual(lodge()).stats, { cells: 48, colours: 5, peak: 2, volume: 48, lights: 0 });
  assert.match(actual(lodge(47)).reason, /48 non-empty/);
  assert.match(actual(lodge(48, 0, 4)).reason, /5 colours/);
  const shape = lodge();
  const first = [3, 3];
  edit(shape, ...first, 'b', 2);
  edit(shape, ...first, '.', 2);
  assert.match(actual(shape).reason, /empty ground/);
  shape.heights = shape.heights.map((row) => row.replaceAll('2', '1'));
  edit(shape, ...first, '.', 0);
  edit(shape, 11, 12, 'b', 0);
  assert.match(actual(shape).reason, /3 distinct heights/);

  const colourLimit = makeScene('p006', (x, y) => {
    const i = y * 10 + x;
    if (x >= 10 || y >= 5) return ['.', 0];
    const colour = x < 3 && y >= 1 ? 'g' : ({ 4: 's', 24: 'f', 36: 'l' }[i] ?? 'b');
    return [colour, y === 0 || x === 0 ? i % 2 : i % 3];
  });
  assert.equal(actual(colourLimit).ok, true, actual(colourLimit).reason);
  edit(colourLimit, 1, 2, 'b', 2);
  assert.match(actual(colourLimit).reason, /70%/);

  const volume = makeScene('p006', (x, y) => {
    const ring = [x, y].includes(0) || [x, y].includes(15);
    const height = ring ? 1 : (y - 1) * 14 + x - 1 < 52 ? 4 : 3;
    const color = y < 9 && x < 6 ? 'w' : x >= 9 && y >= 7 ? 'b' :
      palette[1 + (y * 16 + x + Number(x === 1 && y === 0)) % 15];
    return [color, height];
  });
  assert.equal(actual(volume).stats?.volume, 700);
  assert.equal(actual(volume).stats?.colours, 15);
  edit(volume, 1, 1, 'b', 5);
  assert.match(actual(volume).reason, /volume/);
});

test('outer ring and trusted slot requirements are inclusive in each direction', () => {
  for (const [x, y] of [[0, 8], [15, 8], [8, 0], [8, 15], [0, 0], [15, 15]]) {
    const plot = lodge();
    edit(plot, x, y, 'b', 1);
    assert.equal(actual(plot).ok, true);
    edit(plot, x, y, 'b', 2);
    assert.match(actual(plot).reason, /outer ring/);
  }
  const roof = lodge();
  edit(roof, 3, 3, 'b', 5);
  assert.equal(actual(roof).stats?.peak, 5);
  edit(roof, 3, 3, 'b', 6);
  assert.match(actual(roof).reason, /maximum of 5/);
  edit(roof, 3, 3, 'b', 8);
  assert.equal(actual(roof, { ...meadow, kind: 'tall', max_height: 8 }).stats?.peak, 8);
  edit(roof, 3, 3, 'b', 9);
  assert.match(actual(roof, { ...meadow, kind: 'tall', max_height: 8 }).reason, /digits 0 through 8/);

  for (const edge of ['north', 'south', 'east', 'west']) {
    const plot = lodge();
    const sides = { north: (i) => [i % 16, i >> 4], south: (i) => [i % 16, 15 - (i >> 4)],
      east: (i) => [15 - (i >> 4), i % 16], west: (i) => [i >> 4, i % 16] };
    const spec = { ...meadow, kind: 'waterside', edge };
    for (let i = 0; i < 20; i++) edit(plot, ...sides[edge](i), 'w', 0);
    assert.equal(actual(plot, spec).ok, true, edge);
    edit(plot, ...sides[edge](19), 't', 0);
    assert.match(actual(plot, spec).reason, /20 water cells/, edge);
  }
  const grove = lodge();
  for (let i = 0; i < 24; i++) edit(grove, 3 + i % 6, 3 + Math.floor(i / 6), i % 6 < 3 ? 'f' : 'm', i % 3);
  const groveSpec = { ...meadow, kind: 'grove' };
  assert.equal(actual(grove, groveSpec).ok, true);
  edit(grove, 3, 3, 'g', 0);
  assert.match(actual(grove, groveSpec).reason, /24 fir or moss/);

  const lantern = lodge();
  const lanternSpec = { ...meadow, kind: 'lantern' };
  for (const count of [0, 2, 3, 8, 9]) {
    lantern.lights = Array.from({ length: count }, (_, i) => [i === 0 ? 15 : i, i === 0 ? 15 : 0]);
    assert.equal(actual(lantern, lanternSpec).ok, count >= 3 && count <= 8, String(count));
  }
});

test('flat fills, identical lines, checkerboards and both diagonal slopes fail', () => {
  const edgeHeight = (x, y) => [x, y].some((i) => i === 0 || i === 15) ? 1 : (x + y) % 3;
  for (const [label, colourAt] of [
    ['flat', () => 'g'], ['identical rows', (x) => palette[1 + x % 5]],
    ['identical columns', (_, y) => palette[1 + y % 5]],
    ['checkerboard', (x, y) => (x + y) % 2 ? 'g' : 'b'],
    ['diagonal +', (x, y) => palette[1 + (x + y) % 5]],
    ['diagonal -', (x, y) => palette[1 + (16 + x - y) % 5]],
  ]) {
    const plot = makeScene('p006', (x, y) => [colourAt(x, y), edgeHeight(x, y)]);
    assert.equal(actual(plot).ok, false, label);
  }
});

test('the 51/52 distance boundary holds in all eight orientations', () => {
  for (const [changes, expected] of [[0, false], [51, false], [52, true]]) {
    for (const plot of copyVariants(seeds[0], changes)) {
      plot.lights = [[0, 0], [15, 15]];
      assert.equal(actual(plot, meadow, seeds).ok, expected, 'changed coordinates: ' + changes);
    }
  }
});

test('wire format rejects extra fields, ambiguous keys, wrong values and malformed JSON', () => {
  const plot = { ...lodge(), lights: [[0, 15]] };
  const wire = JSON.stringify(plot);
  const expectedId = plot.id;
  const check = (source) => checkPlot(source, { expectedId, spec: meadow });
  assert.equal(check(wire).ok, true);
  for (const [value, reason] of [
    [null, /JSON object/], [[], /JSON object/], [true, /JSON object/],
    [{ ...plot, format: '1' }, /number 1/], [{ ...plot, format: 0 }, /number 1/],
    [{ ...plot, format: 2 }, /number 1/], [{ ...plot, id: 'p007' }, /id must be p006/],
    [{ ...plot, id: 'p006\n' }, /id must be p006/],
    [{ ...plot, title: 'unrelated' }, /required fields/],
    [{ ...plot, spec: { kind: 'tall', max_height: 8 } }, /required fields/],
    [{ ...plot, heights: undefined }, /required fields/],
    [{ ...plot, cells: plot.cells.slice(1) }, /16 rows/],
    [{ ...plot, heights: [...plot.heights, '0'.repeat(16)] }, /16 rows/],
    [{ ...plot, cells: ['.'.repeat(15), ...plot.cells.slice(1)] }, /16 characters/],
    [{ ...plot, heights: ['0'.repeat(17), ...plot.heights.slice(1)] }, /16 characters/],
    [{ ...plot, cells: ['.'.repeat(15) + '\u200b', ...plot.cells.slice(1)] }, /outside the palette/],
    [{ ...plot, heights: ['0'.repeat(15) + '\n', ...plot.heights.slice(1)] }, /digits 0 through 8/],
    [{ ...plot, cells: [null, ...plot.cells.slice(1)] }, /16 characters/],
    [{ ...plot, lights: [[0, 0], [0, 0]] }, /distinct light/],
    [{ ...plot, lights: [[16, 0]] }, /integer \[x,y\]/],
    [{ ...plot, lights: [[0, 16]] }, /integer \[x,y\]/],
    [{ ...plot, lights: [[0]] }, /integer \[x,y\]/],
    [{ ...plot, lights: [[0, 0, 0]] }, /integer \[x,y\]/],
    [{ ...plot, lights: [['0', 0]] }, /integer \[x,y\]/],
    [{ ...plot, lights: [[false, 0]] }, /integer \[x,y\]/],
    [{ ...plot, lights: null }, /lights must be an array/],
  ]) assert.match(check(JSON.stringify(value)).reason, reason);
  for (const [source, reason] of [
    [wire.replace('"format":1', '"format":1,"f\\u006frmat":1'), /duplicate object key/],
    [wire.replace('"format":1', '"\\u005f_proto__":1,"format":1'), /forbidden key/],
    [wire.replace('"format":1', '"constructor":1,"format":1'), /forbidden key/],
    [wire.replace('"format":1', '"prototype":1,"format":1'), /forbidden key/],
    [wire.replace('"format":1', '"format":1.00000000000000001'), /unsigned integer literals/],
    [wire.replace('"format":1', '"format":1E+0'), /unsigned integer literals/],
    [wire.replace('"format":1', '"format":1e999'), /number out of range/],
    [wire.replace('[[0,15]]', '[[-0,15]]'), /unsigned integer literals/],
    [wire.replace('[[0,15]]', '[[-1,15]]'), /unsigned integer literals/],
    [wire.replace('[[0,15]]', '[[0,15.0]]'), /unsigned integer literals/],
    [wire.replace('[[0,15]]', '[[00,15]]'), /invalid JSON/],
    [wire.replace('[[0,15]]', '[[[0],15]]'), /nesting deeper than 3/],
    [wire.replace('[[0,15]]', '[[' + '['.repeat(1850) + '0'), /nesting deeper than 3/],
    [wire.replace('"p006"', '"p\\u00006"'), /id must be p006/],
    [wire.replace('"p006"', '"p\\uXY006"'), /bad \\u escape/],
    [wire.replace('"p006"', '"p\\q006"'), /bad escape/],
    [wire + ',', /trailing characters/], [wire + ' {}', /trailing characters/],
    [wire.slice(0, -1) + ',}', /expected a key/], ['// comment\n' + wire, /invalid JSON/],
    ['\ufeff' + wire, /byte order mark/], [wire + '\0', /NUL character/],
    [' ', /invalid JSON/], ['', /invalid JSON/],
  ]) assert.match(check(source).reason, reason);

  // Escape every plot character and use all four legal kinds of JSON whitespace.
  const escaped = wire.replace(/"([.wtsbgfmlrcypnai0-8]{16})"/g, (_, row) =>
    '"' + [...row].map((char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '"');
  const padded = ' \r\t\n' + escaped.padEnd(4092, ' ');
  assert.equal(Buffer.byteLength(padded), 4096);
  assert.equal(check(padded).ok, true);
  assert.match(check(padded + ' ').reason, /too large to verify/);
  assert.equal(check(wire.replace('"p006"', '"\\u0070006"')).ok, true);
  assert.equal(checkPlot(wire.replaceAll('p006', 'p140'), { expectedId: 'p140', spec: meadow }).ok, true);
  for (const id of ['p000', 'p141', 'P006', 'p006\n'])
    assert.match(checkPlot(wire, { expectedId: id, spec: meadow }).reason, /invalid item id/);
});

const cliPlot = (args, options) => spawnSync(process.execPath, [
  'tools/desk-check/plot.mjs', ...args,
], { cwd: root, timeout: 20_000, encoding: 'utf8', ...options });
function expectRejected(run, reason) {
  assert.ifError(run.error);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.equal(run.stderr, '');
  assert.match(run.stdout, /^REJECTED: /);
  assert.match(run.stdout, reason);
}
test('standalone check rejects an executable plot under the same wire rules as the gate', (t) => {
  const dir = workspace(t);
  const file = join(dir, 'p006.json');
  writeFileSync(file, JSON.stringify(lodge()));
  chmodSync(file, 0o755);
  expectRejected(cliPlot([file]), /non-executable/);
});
test('standalone check rejects invalid command-line arguments without a stack trace', () => {
  expectRejected(cliPlot(['--unknown-option']), /unknown option/i);
});
test('standalone check runs when the executable is invoked through a symlink', (t) => {
  const dir = workspace(t);
  const alias = join(dir, 'check.mjs');
  symlinkSync(join(root, 'tools/desk-check/plot.mjs'), alias);
  const file = join(dir, 'p006.json');
  writeFileSync(file, '{wrong');
  expectRejected(spawnSync(process.execPath, [alias, file], { encoding: 'utf8', timeout: 20_000 }), /invalid JSON/);
});
test('desk check stages run when the runtime has no import.meta.main', (t) => {
  const dir = workspace(t);
  const preload = join(dir, 'without-main.mjs');
  writeFileSync(preload, `
import { registerHooks } from 'node:module';
registerHooks({
  load(url, context, next) {
    const result = next(url, context);
    if (url.includes('/tools/desk-check/'))
      result.source = 'delete import.meta.main;\\n' + result.source.toString();
    return result;
  }
});
`);
  const injection = nodeModule.registerHooks ? ['--import', preload] : [];
  const cases = [
    ['local', ['plots/p000.json'], /not a slot path/],
    ['gate', [], /gate requires/],
    ['receipt', [], /receipt verification requires/],
    ['final', [], /explicit --stage are required/],
  ];
  for (const [stage, args, reason] of cases) {
    const run = spawnSync(process.execPath, [...injection, 'tools/desk-check/' + stage + '.mjs', ...args],
      { cwd: root, encoding: 'utf8', timeout: 20_000 });
    expectRejected(run, reason);
  }
});
test('standalone check fails closed when the verdict cannot be written', (t) => {
  const dir = workspace(t);
  const file = join(dir, 'p006.json');
  writeFileSync(file, JSON.stringify(lodge()));
  expectRejected(cliPlot([file, '--out', file]), /could not write verdict/);
});
test('a plot cannot borrow a taller slot by claiming its ID', (t) => {
  const dir = workspace(t);
  const plot = lodge();
  edit(plot, 3, 3, 'b', 8);
  const meadowFile = join(dir, 'p006.json');
  const tallFile = join(dir, 'p008.json');
  writeFileSync(meadowFile, JSON.stringify(plot));
  expectRejected(cliPlot([meadowFile]), /height exceeds the slot maximum of 5/);
  expectRejected(cliPlot([meadowFile, '--id', 'p008']), /file name must be the slot ID/);
  writeFileSync(meadowFile, JSON.stringify({ ...plot, id: 'p008' }));
  expectRejected(cliPlot([meadowFile]), /id must be p006/);
  writeFileSync(tallFile, JSON.stringify({ ...plot, id: 'p008' }));
  const honest = cliPlot([tallFile]);
  assert.ifError(honest.error);
  assert.equal(honest.status, 0, honest.stdout + honest.stderr);
  assert.match(honest.stdout, /^ACCEPTED: p008 \(48 cells, 5 colours, peak 8\)/);
});
test('byte and file-kind attacks reject within the verifier budget', (t) => {
  const dir = workspace(t);
  const file = join(dir, 'p006.json');
  const wire = JSON.stringify(lodge());
  for (const [bytes, reason] of [
    [Buffer.alloc(0), /file is empty/],
    [Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(wire)]), /byte order mark/],
    [Buffer.concat([Buffer.from(wire), Buffer.from([0xc0, 0xaf])]), /invalid UTF-8|not valid UTF-8/],
    [Buffer.concat([Buffer.from(wire), Buffer.from([0xed, 0xa0, 0x80])]), /not valid UTF-8/],
    [Buffer.concat([Buffer.from(wire), Buffer.from([0xff])]), /not valid UTF-8/],
    [Buffer.from(wire + '\0'), /NUL character/],
    [Buffer.from(wire.padEnd(4097)), /too large to verify/],
  ]) {
    writeFileSync(file, bytes);
    expectRejected(cliPlot([file]), reason);
  }
  truncateSync(file, 1024 ** 3);
  expectRejected(cliPlot([file]), /too large to verify/);
  rmSync(file);
  symlinkSync(join(root, 'plots/p001.json'), file);
  expectRejected(cliPlot([file]), /symlink/);
  rmSync(file);
  mkdirSync(file);
  expectRejected(cliPlot([file]), /regular file/);
  rmSync(file, { recursive: true });
  const fifo = spawnSync('mkfifo', [file], { encoding: 'utf8', timeout: 2000 });
  assert.equal(fifo.status, 0, fifo.stderr);
  expectRejected(cliPlot([file]), /regular file/);
});

test('a full catalogue and maximum-size files stay inside the 20-second CLI budget', (t) => {
  const dir = workspace(t);
  const base = join(dir, 'base');
  mkdirSync(base);
  const rand = generator(0x29e53db1);
  for (let n = 1; n <= 140; n++) {
    const id = slotId(n);
    const plot = busyScene(id, loadSlot(id), rand);
    const file = join(n === 140 ? dir : base, id + '.json');
    writeFileSync(file, JSON.stringify(plot).padEnd(4096));
  }
  const start = performance.now();
  const run = cliPlot([join(dir, 'p140.json'), '--existing', base]);
  const elapsed = Math.round(performance.now() - start);
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /^ACCEPTED: p140 \(256 cells, 15 colours, peak 3\)/);
  t.diagnostic('139 base plots and one contribution, each 4096 bytes, in ' + elapsed + ' ms');
  const tooMany = checkPlot(JSON.stringify(lodge()), {
    expectedId: 'p006', spec: meadow, existing: new Array(141).fill(seeds[0]),
  });
  assert.match(tooMany.reason, /too large to verify/);
});
