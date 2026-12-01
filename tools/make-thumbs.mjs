// Run from the project root. Pages supplies a fresh output directory after registry validation.
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import palette from '../src/palette.json' with { type: 'json' };

const svg = (title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160" role="img"><title>${title}</title>\n${body}\n</svg>\n`;

// Each reusable column has a diamond top and two shaded faces. Its base vertex
// is the anchor, so changing the height moves both the roof and any light.
function column(height) {
  const lift = height * 4;
  const top = `<path d="M0 ${-lift}l4 2-4 2-4-2z"/>`;
  if (!height) return `<g id="h0">${top}</g>`;
  const left = `M-4 ${2-lift}l4 2v${lift}l-4-2z`;
  const right = `M4 ${2-lift}l-4 2v${lift}l4-2z`;
  return `<g id="h${height}">${top}<path d="${left} ${right}"/><path d="${left}" fill="#000" opacity=".23"/><path d="${right}" fill="#000" opacity=".39"/></g>`;
}

function plotPreview(id, plot) {
  const shapes = Array.from({ length: 9 }, (_, h) => column(h)).join('');
  const lights = new Set((plot.lights ?? []).map(([x, y]) => y * 16 + x));
  const layers = [];
  let highest = 0;
  for (let depth = 0; depth <= 30; depth++) {
    for (let x = Math.max(0, depth - 15); x <= Math.min(depth, 15); x++) {
      const y = depth - x;
      const material = plot.cells[y][x];
      const h = Number(plot.heights[y][x]);
      const left = (x - y) * 4;
      const base = depth * 2;
      const roof = base - h * 4;
      highest = Math.min(highest, roof);
      if (material !== '.') {
        layers.push(`<use href="#h${h}" x="${left}" y="${base}" fill="${palette[material].hex}"/>`);
      }
      if (lights.has(y * 16 + x)) {
        layers.push(`<path d="M${left} ${roof+0.6}l2.8 1.4-2.8 1.4-2.8-1.4z" fill="#f7da82"/>`);
      } else if (material === 'w' && (x * 3 + y * 7) % 17 === 0) {
        layers.push(`<path d="M${left-1.2} ${roof+1.4}l2.5 1.25" stroke="#a3d5cc" stroke-width=".8"/>`);
      }
    }
  }
  const origin = 80 - (highest + 68) * 1.13 / 2;
  return svg(`Common Ground plot ${id}`, `<metadata>Source: plots/${id}.json. Artist credit: plots/index.json. CC BY 4.0.</metadata>
<defs>${shapes}</defs><rect width="160" height="160" fill="#f2efdf"/>
<g transform="translate(80 ${origin.toFixed(2)}) scale(1.13)">
<path d="M-64 32l64 32 64-32v4l-64 32-64-32z" fill="#897653"/>
<path d="M0 0l64 32-64 32-64-32z" fill="${palette['.'].hex}"/>
${layers.join('')}
</g>`);
}

// North-up plans of the five briefs: a garden path and shed, orchard clearing,
// terraced tower, lamp market, and a jetty reaching the specified shore.
const plans = {
  meadow: `<path d="M3 51Q16 37 28 43T60 38" fill="none" stroke="#e4d0a0" stroke-width="8"/>
<path d="M13 13h22v17H13z" fill="#ead4aa"/><path d="M10 16l14-9 14 9z" fill="#b87855"/>
<path d="M22 30v-9h6v9M41 11h12m-12 5h12m-12 5h12" fill="none"/>
<g fill="#93ae7e"><circle cx="13" cy="39" r="4"/><circle cx="49" cy="31" r="5"/><circle cx="45" cy="51" r="4"/></g>`,
  grove: `<path d="M31 59Q15 44 28 33T30 5" fill="none" stroke="#dfcda4" stroke-width="6"/>
<ellipse cx="32" cy="34" rx="11" ry="8" fill="#dfddb0" stroke-dasharray="2 2"/>
${[[12,17,7],[26,12,6],[45,15,8],[50,31,6],[42,47,8],[15,44,7],[11,31,5]].map(([x,y,r]) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#9db98b"/><path d="M${x-3} ${y}h6m-3-3v6" stroke="#557659"/>`).join('')}`,
  tall: `<path d="M10 21l22-12 22 12v24L32 57 10 45z" fill="#d6cbb4"/>
<path d="M15 23l17-9 17 9v18l-17 10-17-10z" fill="#c4c6ba"/>
<path d="M21 24l11-6 11 6v14l-11 6-11-6z" fill="#9baeb0"/>
<path d="M26 24l6-4 6 4v9l-6 4-6-4z" fill="#e4d7b7"/>
<path d="M32 29V8m0 0 8 3-8 3M26 46l6 3 6-3m-12 6 6 3 6-3" fill="none"/>`,
  lantern: `<path d="M5 34h54" stroke="#e5d0a0" stroke-width="9"/>
<g fill="#b39480"><path d="M8 12h17v11H8zM35 12h17v11H35zM22 44h18v10H22z"/></g>
<path d="M6 16l4-8h13l4 8zM33 16l4-8h13l4 8zM20 47l4-8h14l4 8z" fill="#efd6a4"/>
<path d="M8 29q20 14 47 0" fill="none"/>
<g fill="#f2c36b"><circle cx="12" cy="31" r="3"/><circle cx="31" cy="36" r="3"/><circle cx="51" cy="31" r="3"/></g>`,
};

function shore(edge) {
  const angle = { north: 0, east: 90, south: 180, west: 270 }[edge];
  if (angle === undefined) throw Error('Unknown shoreline edge');
  return `<g transform="rotate(${angle} 32 32)"><path d="M1 1h62v18q-11 6-24 1t-38 2z" fill="#93c4c1"/>
<path d="M6 9q4-2 8 0t8 0m21 2q4-2 8 0t8 0" fill="none" stroke="#598d92"/>
<path d="M25 10h7v29h-7zM22 9h13v4H22z" fill="#d3b187"/>
<path d="M16 35h23v17H16z" fill="#e1ccaa"/><path d="M13 36l15-9 14 9z" fill="#a4adb1"/></g>`;
}

const titleCase = word => word[0].toUpperCase() + word.slice(1);
function slotPreview(id, { spec, detail, points }) {
  const { kind, x, y, edge } = spec;
  const plan = kind === 'waterside' ? shore(edge) : plans[kind];
  const tier = detail?.tier ?? spec.tier ?? ({ 1: 'starter', 2: 'standard', 3: 'standard',
    5: 'showcase', 6: 'showcase', 7: 'showcase', 8: 'showcase' })[points];
  if (!plan || !['starter', 'standard', 'showcase'].includes(tier)) throw Error('Unknown kind or tier in ' + id);
  const label = titleCase(kind);
  return svg(`${label} brief for ${id}, grid ${x}, ${y}, ${tier}`, `<defs>
<pattern id="grid" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8V0h8" fill="none" stroke="#b9c6b3" stroke-width=".65"/></pattern>
<pattern id="map" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 3V0h3" fill="none" stroke="#879a8a" stroke-width=".55"/></pattern></defs>
<rect width="160" height="160" fill="#f2efdf"/>
<g transform="translate(9 19) scale(1.43)" stroke="#53675a" stroke-linejoin="round">
<rect width="64" height="64" fill="#e4ead9" stroke-dasharray="3 2"/>
<rect width="64" height="64" fill="url(#grid)" stroke="none"/>${plan}</g>
<g transform="translate(111 54)"><rect width="36" height="36" fill="#d7dfd0"/>
<rect width="36" height="36" fill="url(#map)" stroke="#879a8a"/><rect x="15" y="15" width="6" height="6" fill="#a18c72"/>
<circle cx="${x*3+1.5}" cy="${y*3+1.5}" r="3.4" fill="#ad5135" stroke="#fff" stroke-width="1.2"/></g>
<g font-family="system-ui,sans-serif" fill="#324939">
<text x="129" y="45" text-anchor="middle" font-size="11">Map</text>
<text x="129" y="105" text-anchor="middle" font-size="11">${x}, ${y}</text>
<text x="10" y="135" font-size="18" font-weight="650">${label}</text>
<text x="11" y="151" font-size="12">${titleCase(tier)}</text></g>`);
}

function generate(output) {
  mkdirSync(output, { recursive: true });
  if (!lstatSync(output).isDirectory()) throw Error('Expected a thumbnail directory');
  for (const file of readdirSync('desk/items').sort()) {
    if (!/^p\d{3}\.json$/.test(file)) throw Error('Unexpected lot file ' + file);
    const id = file.slice(0, -5);
    const actual = join('plots', file);
    const placed = lstatSync(actual, { throwIfNoEntry: false });
    if (placed && !placed.isFile()) throw Error('Expected a plot file for ' + id);
    const image = placed ? plotPreview(id, JSON.parse(readFileSync(actual, 'utf8')))
      : slotPreview(id, JSON.parse(readFileSync(join('desk/items', file), 'utf8')));
    if (Buffer.byteLength(image) >= 20000) throw Error('Oversized thumbnail for ' + id);
    const name = join(output, (placed ? '' : 'slot-') + id + '.svg');
    const temp = name + '.' + process.pid + '.tmp';
    writeFileSync(temp, image, { flag: 'wx' });
    try {
      renameSync(temp, name);
    } finally {
      rmSync(temp, { force: true });
    }
    rmSync(join(output, (placed ? 'slot-' : '') + id + '.svg'), { force: true });
  }
}

generate(process.argv[2] ?? 'thumbs');
