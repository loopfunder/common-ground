import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { directory } from './directory.mjs';
import { addedCredit, credit } from './history.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
import { loadSpec, checkPlot, readPlotBytes, decodePlot, ID_RE } from '../desk-check/plot.mjs';
import palette from '../../src/palette.json' with { type: 'json' };
const root = fileURLToPath(new URL('../../', import.meta.url));
const bot = loadProject(join(root, 'desk/project.json')).desk_bot_id;
export const authorFrom = (record) => credit(record, bot);
export const addedBy = (file, cwd = root) => addedCredit('plots/' + file, cwd);
export function buildIndex({ local = false } = {}) {
  const lots = [],
    plots = [];
  for (const file of readdirSync(join(root, 'desk/items')).sort()) {
    const id = file.slice(0, -5);
    if (!ID_RE.test(id)) throw Error('Unknown lot ' + file);
    const spec = loadSpec(join(root, 'desk/items'), id);
    lots.push({ id, ...spec });
    let bytes;
    try {
      bytes = readPlotBytes(join(root, 'plots', file));
    } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw e;
    }
    const result = checkPlot(decodePlot(bytes), { expectedId: id, spec, existing: plots });
    if (!result.ok) throw Error(file + ': ' + result.reason);
    const author =
      (!local && authorFrom(addedBy(file))) ||
      (['p001', 'p002', 'p003'].includes(id) ? 'Loopfunder' : 'unknown');
    plots.push({ ...result.plot, author, stats: result.stats });
  }
  return { version: 1, palette, lots, plots };
}
export function main() {
  const index = buildIndex({ local: process.argv.includes('--local') });
  const path = join(root, 'plots/index.json'),
    text = JSON.stringify(index, null, 2) + '\n';
  const directoryPath = join(root, 'src/directory.html');
  const html = directory(index, JSON.parse(readFileSync(join(root, 'src/districts.json'))));
  if (process.argv.includes('--check')) {
    if (readFileSync(path, 'utf8') !== text) throw Error('plots/index.json is stale');
    if (readFileSync(directoryPath, 'utf8') !== html) throw Error('Static directory is stale');
  } else {
    writeFileSync(path, text);
    writeFileSync(directoryPath, html);
  }
  console.log('plots/index.json · ' + index.plots.length + ' placed');
}
