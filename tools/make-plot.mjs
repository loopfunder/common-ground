import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { ID_RE } from './desk-check/plot.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
try {
  const [id, file, ...extra] = process.argv.slice(2);
  if (!ID_RE.test(id) || !file || extra.length)
    throw Error('Usage: node tools/make-plot.mjs p004 sketch.txt');
  const rows = readFileSync(file, 'utf8').trim().split(/\r?\n/);
  if (rows.length !== 16) throw Error('Sketch needs 16 rows');
  const plot = { format: 1, id, cells: [], heights: [] },
    lights = [];
  rows.forEach((row, y) => {
    const marks = row.trim().split(/\s+/);
    if (marks.length !== 16) throw Error('Row ' + (y + 1) + ' needs 16 marks');
    for (const [x, mark] of marks.entries()) {
      if (!/^[.wtsbgfmlrcypnai][0-8]\*?$/.test(mark))
        throw Error('Use a colour and height, optionally followed by * at ' + [x, y]);
      if (mark.endsWith('*')) lights.push([x, y]);
    }
    plot.cells.push(marks.map((m) => m[0]).join(''));
    plot.heights.push(marks.map((m) => m[1]).join(''));
  });
  if (lights.length) plot.lights = lights;
  const path = join(root, 'plots', id + '.json');
  writeFileSync(path, JSON.stringify(plot, null, 2) + '\n', { flag: 'wx' });
  const r = spawnSync(process.execPath, [join(root, 'tools/desk-check/local.mjs'), path], {
    stdio: 'inherit',
  });
  if (r.status !== 0) {
    unlinkSync(path);
    process.exitCode = 1;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
