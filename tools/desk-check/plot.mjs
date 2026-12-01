#!/usr/bin/env node
// The checker runs from trusted base code and reads the contribution as data.
// node tools/desk-check/plot.mjs plots/p004.json [--id p004] [--existing plots] [--specs desk/items]
// node base/tools/desk-check/plot.mjs --gate scratch/gate.json --existing base/plots --specs base/desk/items --out scratch
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodeUtf8, finish, isMainModule, readBoundedFile } from './lib/common.mjs';
import { createCopyChecker, rejectLowEffort } from './lib/originality.mjs';
import { parseStrictJson } from './lib/strict-json.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const MAX_BYTES = 4096;
export const LAST_SLOT = 140;
export const ID_RE = /^p(?:00[1-9]|0[1-9][0-9]|1[0-3][0-9]|140)(?![\s\S])/;
const fail = (reason) => {
  throw new Error(reason);
};
const validId = (id) => typeof id === 'string' && ID_RE.test(id);
const isObject = (obj) => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
const exactFields = (obj, fields) =>
  isObject(obj) && Object.keys(obj).length === fields.length && fields.every((k) => Object.hasOwn(obj, k));
const coordinate = (n, size) => Number.isInteger(n) && n >= 0 && n < size;

function validateSpec(spec) {
  const fields = ['x', 'y', 'kind', 'max_height'];
  if (spec?.kind === 'waterside') fields.push('edge');
  if (
    !exactFields(spec, fields) ||
    !coordinate(spec.x, 12) ||
    !coordinate(spec.y, 12) ||
    ([5, 6].includes(spec.x) && [5, 6].includes(spec.y)) ||
    !['meadow', 'grove', 'waterside', 'lantern', 'tall'].includes(spec.kind) ||
    !Number.isInteger(spec.max_height) ||
    spec.max_height < 2 ||
    spec.max_height > (spec.kind === 'tall' ? 8 : 5) ||
    (spec.kind === 'waterside' && !['north', 'south', 'east', 'west'].includes(spec.edge))
  )
    fail('invalid base item spec');
}
export const readPlotBytes = (path) =>
  readBoundedFile(path, MAX_BYTES, { nonExecutable: true, allowEmpty: false });

export function decodePlot(bytes) {
  const { text, reason } = decodeUtf8(bytes);
  if (reason) fail(reason);
  return text;
}

function parseData(text, maxDepth) {
  if (typeof text !== 'string') fail('the file must be text');
  if (text.length > MAX_BYTES || Buffer.byteLength(text) > MAX_BYTES) {
    fail('too large to verify: keep the file at or below 4,096 bytes');
  }
  if (text[0] === '\ufeff') fail('file starts with a byte order mark');
  if (text.includes('\0')) fail('file contains a NUL character');
  try {
    return parseStrictJson(text, { maxDepth, maxLength: MAX_BYTES });
  } catch (error) {
    fail(`invalid JSON: ${error.message}`);
  }
}

export function loadSpec(dir, id) {
  if (!validId(id)) fail('invalid item id: use p001 through p140');
  const label = `desk/items/${id}.json`;
  try {
    const item = parseData(decodePlot(readBoundedFile(join(dir, `${id}.json`), MAX_BYTES)), 4);
    if (!isObject(item) || item.item_id !== id || item.slot_path !== `plots/${id}.json`) {
      fail('item_id and slot_path must match the item file name');
    }
    validateSpec(item.spec);
    return item.spec;
  } catch (error) {
    if (error.code === 'ENOENT') fail(`no item spec found at ${label}`);
    fail(`${label}: ${error.message}`);
  }
}

function validateGrid(rows, label, pattern) {
  if (!Array.isArray(rows) || rows.length !== 16) fail(label + ' must have 16 rows');
  for (const [i, row] of rows.entries()) {
    if (typeof row !== 'string' || row.length !== 16)
      fail(label + ' row ' + (i + 1) + ' needs 16 characters');
    if (!pattern.test(row))
      fail(
        label +
          ' row ' +
          (i + 1) +
          (label === 'cells' ? ' uses a colour outside the palette' : ' must use digits 0 through 8'),
      );
  }
}

function judge(text, id, spec) {
  const plot = parseData(text, 3);
  if (!isObject(plot)) fail('use one JSON object');
  const fields = ['format', 'id', 'cells', 'heights'];
  if (Object.hasOwn(plot, 'lights')) fields.push('lights');
  if (!exactFields(plot, fields))
    fail('use only the required fields format, id, cells, heights and optional lights');
  // JSON numbers can round a fractional coordinate to an integer. Inspect the
  // bounded, already-parsed input outside string literals before accepting it.
  const numbers = text.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  if (/-|\d[.eE]/.test(numbers)) fail('format and light coordinates require unsigned integer literals');
  if (plot.format !== 1) fail('format must be the number 1');
  if (plot.id !== id) fail('id must be ' + id);
  validateGrid(plot.cells, 'cells', /^[.wtsbgfmlrcypnai]{16}$/);
  validateGrid(plot.heights, 'heights', /^[0-8]{16}$/);
  const lights = Object.hasOwn(plot, 'lights') ? plot.lights : [];
  if (!Array.isArray(lights) || lights.length > 8) fail('lights must be an array of at most 8 cells');
  const points = new Set();
  for (const point of lights) {
    if (!Array.isArray(point) || point.length !== 2 || !point.every((n) => coordinate(n, 16)))
      fail('each light needs an integer [x,y] pair in 0 through 15');
    points.add(point.join(','));
  }
  if (points.size !== lights.length) fail('use distinct light coordinates');
  const counts = new Map(),
    levels = new Map();
  let cells = 0,
    volume = 0,
    water = 0;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const c = plot.cells[y][x],
        h = Number(plot.heights[y][x]);
      if (c === '.' && h !== 0) fail('empty ground needs height 0 at ' + [x, y]);
      if ((x === 0 || y === 0 || x === 15 || y === 15) && h > 1)
        fail('outer ring height must be 0 or 1 at ' + [x, y]);
      if (h > spec.max_height)
        fail('height exceeds the slot maximum of ' + spec.max_height + ' at ' + [x, y]);
      if (c === '.') continue;
      levels.set(h, (levels.get(h) ?? 0) + 1);
      volume += h;
      cells++;
      counts.set(c, (counts.get(c) ?? 0) + 1);
      if (c === 'w' && { north: y < 2, south: y > 13, east: x > 13, west: x < 2 }[spec.edge]) water++;
    }
  if (cells < 48) fail('draw at least 48 non-empty cells');
  if (counts.size < 5) fail('use at least 5 colours besides empty ground');
  if (levels.size < 3) fail('use 3 distinct heights on non-empty cells');
  if (volume > 700) fail('reduce total column volume to 700 or less');
  if (Math.max(...counts.values()) * 10 > cells * 7)
    fail('keep each colour at or below 70% of occupied cells');
  if (spec.kind === 'grove' && (counts.get('f') ?? 0) + (counts.get('m') ?? 0) < 24)
    fail('use 24 fir or moss cells in a grove');
  if (spec.kind === 'waterside' && water < 20)
    fail('use 20 water cells across the outer two lines on the ' + spec.edge + ' edge');
  if (spec.kind === 'lantern' && lights.length < 3) fail('place at least 3 lights in a lantern slot');
  rejectLowEffort(plot.cells, cells, levels.values());
  return {
    plot,
    stats: { cells, colours: counts.size, peak: Math.max(...levels.keys()), volume, lights: lights.length },
  };
}

export function checkPlot(text, options) {
  return checkWithCopyBudget(text, options, createCopyChecker());
}

function checkWithCopyBudget(text, { expectedId, spec, existing = [] }, rejectCopy) {
  try {
    if (!validId(expectedId)) fail('invalid item id');
    validateSpec(spec);
    const result = judge(text, expectedId, spec);
    rejectCopy(result.plot, existing);
    return { ok: true, ...result };
  } catch (error) {
    return { ok: false, reason: error.message };
  }
}

export function loadExisting(dir, options) {
  return loadInventory(dir, options, createCopyChecker());
}

function loadInventory(dir, { skipId, specs = join(ROOT, 'desk', 'items') } = {}, rejectCopy) {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) fail('could not open merged plots');
  const existing = [];
  for (let n = 1; n <= LAST_SLOT; n++) {
    const id = 'p' + String(n).padStart(3, '0');
    if (id === skipId) continue;
    let bytes;
    try {
      bytes = readPlotBytes(join(dir, id + '.json'));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      fail('invalid merged file plots/' + id + '.json: ' + error.message);
    }
    try {
      const { plot } = judge(decodePlot(bytes), id, loadSpec(specs, id));
      rejectCopy(plot, existing);
      existing.push(plot);
    } catch (error) {
      fail('invalid merged file plots/' + id + '.json: ' + error.message);
    }
  }
  return existing;
}
export function checkAgainstBase({ text, itemId, existing, specs, skipId }) {
  const rejectCopy = createCopyChecker();
  const result = checkWithCopyBudget(text, {
    expectedId: itemId,
    spec: loadSpec(specs, itemId),
    existing: loadInventory(existing, { specs, skipId }, rejectCopy),
  }, rejectCopy);
  if (!result.ok) fail(result.reason);
  return result;
}
export const statsSummary = (id, { cells, colours, peak }) =>
  id + ' (' + cells + ' cells, ' + colours + ' colours, peak ' + peak + ')';

function main() {
  let out;
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: Object.fromEntries(
        ['gate', 'out', 'id', 'existing', 'specs'].map((name) => [name, { type: 'string' }]),
      ),
    });
    out = values.out ? resolve(values.out) : null;
    let itemId;
    let file;
    let metadata;
    let skipId;
    if (values.gate) {
      if (!out || positionals.length || values.id)
        fail('use --gate and --out without a positional file or --id');
      metadata = parseData(decodePlot(readBoundedFile(values.gate, MAX_BYTES)), 4);
      itemId = metadata?.item_id;
      if (!validId(itemId) || metadata.path !== `plots/${itemId}.json`)
        fail('gate.json needs a valid matching item id and slot path');
      if (metadata.kind === 'remove') {
        // The gate verified desk identity and the deletion. No contribution is read.
        return finish(out, {
          stage: 'plot',
          kind: 'remove',
          accepted: true,
          item_id: itemId,
          summary: `removal of plots/${itemId}.json by the desk`,
        });
      }
      if (metadata.kind !== 'add') fail('gate.json has an unknown kind');
      if (metadata.file !== 'submission.json') fail('gate.json must name the fixed submission.json file');
      if (!values.existing || !values.specs) fail('CI needs --existing and --specs from the base checkout');
      file = join(dirname(values.gate), 'submission.json');
    } else {
      if (positionals.length !== 1) {
        console.log(
          'usage: node tools/desk-check/plot.mjs <plot.json> [--id p004] [--existing plots] [--specs desk/items]',
        );
        return 2;
      }
      [file] = positionals;
      itemId = values.id ?? basename(file, '.json');
      if (!validId(itemId) || basename(file) !== itemId + '.json')
        fail('the file name must be the slot ID followed by .json');
    }

    const existing = resolve(values.existing ?? join(ROOT, 'plots'));
    if (!metadata && validId(itemId) && resolve(file) === join(existing, `${itemId}.json`)) skipId = itemId;
    const bytes = readPlotBytes(file);
    if (
      metadata &&
      (metadata.bytes !== bytes.length ||
        metadata.sha256 !== createHash('sha256').update(bytes).digest('hex'))
    ) {
      fail('submission.json does not match the size and digest recorded by the gate');
    }
    const { stats } = checkAgainstBase({
      text: decodePlot(bytes),
      itemId,
      existing,
      skipId,
      specs: resolve(values.specs ?? join(ROOT, 'desk', 'items')),
    });
    return finish(out, {
      stage: 'plot',
      accepted: true,
      item_id: itemId,
      summary: statsSummary(itemId, stats),
    });
  } catch (error) {
    return finish(out, {
      stage: 'plot',
      accepted: false,
      reason: error.code === 'ENOENT' ? 'the gate or plot file was not found' : error.message,
    });
  }
}

if (isMainModule(import.meta)) process.exitCode = main();
