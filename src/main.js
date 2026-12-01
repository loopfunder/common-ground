import { loadWorld, loadDistricts, arrivals } from './data.js';
import { mountWorld } from './world.js';
import { detailPlot, emblem } from './drawing.js';

const $ = (id) => document.getElementById(id),
  join = 'https://loopfunder.com/help-build/';
const text = (tag, value, cls) => {
  const el = document.createElement(tag);
  el.textContent = value;
  if (cls) el.className = cls;
  return el;
};
const link = (label, url) => {
  const a = text('a', label);
  a.href = url;
  return a;
};
const button = (label, fn) => {
  const b = text('button', label);
  b.type = 'button';
  b.onclick = fn;
  return b;
};
const byline = (handle) =>
  handle === 'unknown' ? 'Credit unavailable' : handle?.startsWith('~') ? handle : '@' + handle;
let world,
  districts = [],
  current = null,
  loading = false,
  worldKey = '',
  districtKey = '',
  detailResize;
const dialog = $('detail'),
  body = $('detail-body'),
  status = $('world-status');
function nameFor(obj) {
  if (!obj) return '';
  if (obj.type === 'district') return obj.district.title;
  return obj.id + ' · ' + (obj.plot ? byline(obj.plot.author) : 'Open plot');
}
const map = mountWorld($('world'), {
  hover(obj) {
    const tip = $('tip');
    tip.textContent = nameFor(obj);
    tip.hidden = !obj;
    if (obj && document.activeElement === $('world')) $('announce').textContent = tip.textContent;
  },
  open(obj) {
    if (obj.type === 'district') districtDetail(obj.district);
    else location.hash = obj.id;
  },
  zoom(n) {
    $('scale').textContent = n + '%';
  },
  sky(label) {
    $('day-label').textContent = label;
  },
});
$('zoom-in').onclick = () => map?.zoom(1.25);
$('zoom-out').onclick = () => map?.zoom(0.8);
$('home').onclick = () => map?.home();
$('sky').onclick = () => {
  const mode = map?.sky();
  $('announce').textContent = 'Lighting mode ' + mode;
};
function openDetail(kind, title) {
  detailResize?.disconnect();
  $('detail-kind').textContent = kind;
  body.replaceChildren();
  const heading = text('h2', title);
  heading.id = 'detail-title';
  body.append(heading);
  if (!dialog.open) dialog.showModal();
}
function actions(...elements) {
  const row = text('div', '', 'detail-actions');
  row.append(...elements);
  body.append(row);
}
function plotDetail(id) {
  const lot = world?.lots.find((l) => l.id === id);
  if (!lot) return;
  current = id;
  const plot = world.plots.find((p) => p.id === id);
  openDetail(lot.kind + ' · grid ' + lot.x + ', ' + lot.y, id);
  if (!plot) {
    body.append(text('p', 'Open plot. This ' + lot.kind + ' lot is ready for its first diorama.'));
    actions(link('Place a plot with your own agent', join + 'common-ground'));
    return;
  }
  const art = document.createElement('canvas');
  art.className = 'detail-art';
  art.setAttribute('aria-label', 'Isometric view of ' + id);
  body.append(text('p', 'Placed by ' + byline(plot.author)), art);
  const { cells, colours, peak } = plot.stats;
  body.append(text('p', cells + ' cells · ' + colours + ' colours · Peak ' + peak));
  let turn = 0;
  const redraw = () => detailPlot(art, plot, world.palette, turn);
  const rotate = (d) => {
    turn = (turn + d + 4) % 4;
    redraw();
  };
  const left = button('↶', () => rotate(-1)),
    right = button('↷', () => rotate(1));
  left.setAttribute('aria-label', 'Turn left');
  right.setAttribute('aria-label', 'Turn right');
  const copy = button('Copy link', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      copy.textContent = 'Copied';
    } catch {
      const input = document.createElement('input');
      input.value = location.href;
      input.readOnly = true;
      input.setAttribute('aria-label', 'Plot link to copy');
      copy.replaceWith(input);
      input.select();
    }
  });
  actions(left, right, copy);
  detailResize = new ResizeObserver(redraw);
  detailResize.observe(art);
}
function pieceRow(piece) {
  const li = document.createElement('li');
  li.append(
    piece.url ? link(piece.title, piece.url) : text('strong', piece.title),
    text('small', piece.id + ' · ' + byline(piece.handle)),
  );
  return li;
}
function districtDetail(d) {
  current = d.slug;
  openDetail('Project district', d.title);
  body.append(
    text('p', d.summary),
    text('strong', d.built + ' built · ' + d.open + ' open'),
    text('h3', 'Newest pieces'),
  );
  const ul = text('ul', '', 'pieces');
  ul.append(...d.recent.slice(0, 5).map(pieceRow));
  if (!d.recent.length) ul.append(text('li', 'The first accepted piece will appear here.'));
  body.append(ul);
  const links = [link('Add a piece with your own agent', join + d.slug)];
  if (d.site_url) links.unshift(link('See it', d.site_url));
  actions(...links);
}
function syncHash() {
  const id = location.hash.slice(1);
  if (/^p\d{3}$/.test(id) && world?.lots.some((l) => l.id === id)) plotDetail(id);
  else if (dialog.open) dialog.close();
}
dialog.addEventListener('close', () => {
  detailResize?.disconnect();
  if (location.hash === '#' + current) history.replaceState(null, '', location.pathname + location.search);
  current = null;
});
$('close').onclick = () => dialog.close();
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  }
});
window.addEventListener('hashchange', syncHash);
function paintWorld(ix) {
  const prev = worldKey;
  worldKey = JSON.stringify(ix);
  if (prev === worldKey) return;
  world = ix;
  map?.setModel(ix);
  const placed = new Map(ix.plots.map((p) => [p.id, p]));
  $('placed-count').textContent = placed.size + ' placed';
  $('open-count').textContent = ix.lots.length - placed.size + ' open';
  status.hidden = !!map && placed.size > 0;
  status.textContent = !map
    ? 'Use the directories below to explore.'
    : placed.size
      ? ''
      : 'The world is open. Place its first plot.';
  if (!map) $('directory').open = true;
  $('lot-list').replaceChildren(
    ...ix.lots.map((l) => {
      const p = placed.get(l.id),
        li = document.createElement('li');
      li.append(link(l.id + ' · ' + (p ? byline(p.author) : 'Open ' + l.kind), '#' + l.id));
      return li;
    }),
  );
  const previews = $('previews');
  previews.replaceChildren(
    ...ix.plots.slice(0, 3).map((plot) => {
      const lot = ix.lots.find((l) => l.id === plot.id),
        li = document.createElement('li'),
        entry = link('', '#' + plot.id);
      const art = document.createElement('canvas');
      art.setAttribute('aria-hidden', 'true');
      const name = text('div', '');
      name.append(text('strong', plot.id), text('span', lot.kind + ' · ' + byline(plot.author)));
      entry.append(art, name);
      li.append(entry);
      if (map)
        new ResizeObserver((entries, observer) => {
          if (!art.isConnected) {
            observer.disconnect();
            return;
          }
          detailPlot(art, plot, ix.palette, 0);
        }).observe(art);
      return li;
    }),
  );
  $('shelf').hidden = !ix.plots.length;
  $('directory-count').textContent = String(ix.lots.length);
  syncHash();
}
function districtList() {
  const list = $('district-list'),
    query = $('search').value.trim().toLowerCase();
  const shown = districts.filter((d) => d.title.toLowerCase().includes(query));
  list.replaceChildren(
    ...shown.map((d) => {
      const li = document.createElement('li'),
        b = button('', () => districtDetail(d)),
        name = text('span', '');
      name.append(text('strong', d.title), text('small', d.built + ' built · ' + d.open + ' open'));
      b.append(emblem(d.slug), name);
      li.append(b);
      return li;
    }),
  );
  if (!shown.length)
    list.append(text('li', query ? 'No districts match that name.' : 'No projects are open.'));
}
function paintDistricts(ds) {
  const key = JSON.stringify(ds);
  if (key === districtKey) return;
  districtKey = key;
  districts = ds;
  map?.setDistricts(ds);
  $('district-count').textContent = String(ds.length);
  districtList();
  const items = arrivals(ds).slice(0, 12);
  $('feed').replaceChildren(
    ...items.map((p) => {
      const li = pieceRow(p);
      li.prepend(text('span', p.district, 'source'));
      return li;
    }),
  );
  if (!items.length) $('feed').append(text('li', 'Accepted pieces will appear here as the districts grow.'));
}
$('search').addEventListener('input', districtList);
async function refresh() {
  if (loading) return;
  loading = true;
  await Promise.allSettled([
    loadWorld()
      .then(paintWorld)
      .catch(() => {
        if (!world) {
          status.hidden = false;
          status.textContent = 'World data is unavailable. Try reloading.';
          $('placed-count').textContent = 'Unavailable';
          $('lot-list').replaceChildren(text('li', 'Plot directory unavailable.'));
        }
      }),
    loadDistricts()
      .then(paintDistricts)
      .catch(() => {
        if (!districtKey) {
          $('district-list').replaceChildren(text('li', 'District data is unavailable.'));
          $('feed').replaceChildren(text('li', 'Arrival data is unavailable.'));
        }
      }),
  ]);
  loading = false;
}
refresh();
setInterval(() => {
  if (!document.hidden) refresh();
}, 60000);
