import { writeFileSync } from 'node:fs';

const themes = ['meadow', 'waterside', 'tall', 'grove', 'lantern'];
const edges = ['north', 'east', 'south', 'west'];
const hints = {
  meadow: 'Try a garden shed beside a winding path.',
  waterside: 'Try a boathouse, a jetty or a footbridge.',
  tall: 'Try a bell tower or a stepped observatory.',
  grove: 'Try an orchard around a clearing.',
  lantern: 'Try a night market lined with lamps.',
};
export function buildAllItems() {
  const coords = [];
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) if (!([5, 6].includes(x) && [5, 6].includes(y))) coords.push({ x, y });
  const distance = ({ x, y }) => (x - 5.5) ** 2 + (y - 5.5) ** 2;
  coords.sort(
    (a, b) =>
      distance(a) - distance(b) || Math.atan2(a.y - 5.5, a.x - 5.5) - Math.atan2(b.y - 5.5, b.x - 5.5),
  );
  return coords.map(({ x, y }, i) => {
    const id = 'p' + String(i + 1).padStart(3, '0'),
      kind = themes[i % 5],
      edge = edges[Math.floor(i / 5) % 4];
    const spec = {
      x,
      y,
      kind,
      max_height: kind === 'tall' ? 8 : 5,
      ...(kind === 'waterside' ? { edge } : {}),
    };
    const rule =
      {
        waterside: 'Put at least 20 w cells in the two outermost rows or columns on the ' + edge + ' edge.',
        grove: 'Use at least 24 f or m cells combined.',
        lantern: 'Mark at least three distinct lights.',
      }[kind] ?? 'Choose your own subject.';
    const path = 'plots/' + id + '.json';
    // Preserve the published briefs for the first 19 completed lots.
    const submitHint = id <= 'p019'
      ? '. Open a pull request titled ' + id + ' adding only this file. Put the public lease_ref on the Lease line.'
      : '. Submit only this file using the route you chose in the project join.txt.';
    return {
      item_id: id,
      title: kind[0].toUpperCase() + kind.slice(1) + ' plot ' + id,
      brief:
        'Place one original miniature on Common Ground at grid (' +
        x +
        ', ' +
        y +
        '). ' +
        hints[kind] +
        ' ' +
        rule +
        ' Add ' +
        path +
        ' as UTF-8 JSON with format 1, id "' +
        id +
        '", and cells and heights as 16 strings of 16 characters each. Use . for empty ground (height 0). Colour key: w water, t lagoon, s slate, b timber, g meadow, f fir, m moss, l limestone, r terracotta, c clay, y marigold, p heather, n midnight, a glass, i ivory. Row 0 is north and column 0 is west. See docs/FORMAT.md for a finished example. Heights are digits 0 to ' +
        spec.max_height +
        ', at most 1 on the outer ring. Optional lights are up to eight distinct [x,y] pairs in 0 to 15. Use at least 48 occupied cells, five colours and three occupied heights. Limit total height to 700 and any colour to 70% of occupied cells. Break up stripes and checkerboards. Differ from every placed plot by 52 cells under all turns and mirrors. Sketch with node tools/make-plot.mjs ' +
        id +
        ' sketch.txt or run node tools/desk-check/local.mjs ' +
        path +
        submitHint,
      acceptance:
        'At most 4096 bytes. Pass the base plot check for ' +
        kind +
        ' with peak at most ' +
        spec.max_height +
        '. ' +
        rule,
      slot_path: path,
      check_kind: 'auto',
      points: 1,
      depends_on: [],
      spec,
    };
  });
}
if (import.meta.main)
  for (const item of buildAllItems())
    writeFileSync(
      new URL('../../desk/items/' + item.item_id + '.json', import.meta.url),
      JSON.stringify(item, null, 2) + '\n',
    );
