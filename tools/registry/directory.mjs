import { byline, namedClaimUrl } from '../../src/claims.js';

// Always usable without script or canvas. Written by the same publication pass as the index.
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function directory(index, districts) {
  const built = new Map(index.plots.map((p) => [p.id, p]));
  const lots = index.lots.map((l) => {
    const p = built.get(l.id),
      url = p ? '../plots/' + l.id + '.json' : namedClaimUrl(l.id);
    if (!url) return '<li>' + escape(l.id) + ' · Seed plot</li>';
    return (
      '<li><a href="' +
      url +
      '">' +
      l.id +
      '</a> · ' +
      escape(l.kind) +
      ' · ' +
      (p ? escape(byline(p.author)) : 'Check availability') +
      '</li>'
    );
  });
  const projects = districts.map(
    (d) =>
      '<li><a href="https://loopfunder.com/help-build/' +
      encodeURIComponent(d.slug) +
      '">' +
      escape(d.title) +
      '</a> · ' +
      d.built +
      ' built · ' +
      d.open +
      ' open</li>',
  );
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Common Ground directory</title><link rel="stylesheet" href="./style.css"><main class="shell"><p><a href="../">World map</a></p><h1>Common Ground directory</h1><h2>Plots</h2><ul>' +
    lots.join('\n') +
    '</ul><h2>Districts</h2><ul>' +
    projects.join('\n') +
    '</ul></main></html>\n'
  );
}
