import { countLine } from './count-line.js';
import { COUNT_WORDS, PROJECT, SEED_IDS } from './count-words.js';
import { byline, namedClaimUrl } from './claims.js';
import { LiveWorld, pollWorld, pollInterval } from './live.js';
import { mountPlayer } from './player.js';
import { loadDistricts, arrivals, readClaimBoard } from './data.js';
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
const live = new LiveWorld();
let markers = new Map();
let world,
  districts = [],
  current = null,
  loading = false,
  worldKey = '',
  districtKey = '',
  detailResize,
  claimBoard = null,
  nextBoardRead = 0,
  detailKey = '';
const dialog = $('detail'),
  body = $('detail-body'),
  status = $('world-status');
function nameFor(obj) {
  if (!obj) return '';
  if (obj.type === 'district') return obj.district.title;
  return obj.id + ' · ' + lotLabel(obj.plot, obj.marker, obj.id);
}
const availabilityLabels = {
  replay: 'Open at this point in the replay.',
  seed: 'Seed plot',
  accepted: 'Accepted · awaiting publication',
  unknown: 'Availability unconfirmed',
  open: 'Open plot',
  unavailable: 'Currently unavailable',
};
function availability(id) {
  if (player.active) return 'replay';
  if (!namedClaimUrl(id)) return 'seed';
  if (live.accepted.has(id)) return 'accepted';
  if (!claimBoard) return 'unknown';
  return claimBoard.rows[id]?.open ? 'open' : 'unavailable';
}
function lotLabel(plot, marker, id) {
  if (plot) return 'Placed by ' + byline(plot.author);
  if (!marker) return availabilityLabels[availability(id)];
  if (marker.state === 'historical')
    return 'Historical plot · artwork unavailable · ' + byline(marker.handle);
  return (marker.state === 'claimed' ? 'Claimed by ' : 'Being checked · ') + byline(marker.handle);
}
const map = mountWorld($('world'), {
  hover(obj) {
    const tip = $('tip');
    tip.textContent = nameFor(obj);
    tip.hidden = !obj;
    if (obj && document.activeElement === $('world') && $('announce').textContent !== tip.textContent)
      $('announce').textContent = tip.textContent;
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
  const marker = markers.get(id);
  const row = claimBoard?.rows[id];
  const label = lotLabel(plot, marker, id);
  const key = JSON.stringify([id, lot, plot, label, row]);
  if (dialog.open && detailKey === key) return;
  detailKey = key;
  // If a poll replaces a focused action, keep focus inside the dialog.
  const restoreAction = body.contains(document.activeElement);
  const title = !plot && !marker && !player.active
    ? row?.title || lot.kind[0].toUpperCase() + lot.kind.slice(1) + ' plot ' + id : id;
  openDetail(lot.kind + ' · grid ' + lot.x + ', ' + lot.y, title);
  if (restoreAction) $('close').focus();
  if (!plot) {
    if (marker || !['open', 'unknown'].includes(availability(id))) {
      body.append(text('p', label));
      return;
    }
    const preview = document.createElement('img');
    preview.width = preview.height = 160;
    preview.alt = 'Plan for ' + title;
    preview.onerror = () => preview.replaceWith(text('p', 'Plot preview unavailable.'));
    preview.src = './thumbs/slot-' + id + '.svg';
    const tier = row?.tier ? 'Tier · ' + row.tier : 'Tier unavailable';
    const effort = row?.minutes ? 'Estimated effort · ' + row.minutes + ' min' : 'Effort estimate unavailable.';
    body.append(
      preview,
      text('p', tier + ' · ' + effort),
      text('p', 'Reserve this plot on the board, then give your agent the instructions to build it.'),
    );
    const claim = link(row?.open ? 'Claim this spot' : 'Check availability', namedClaimUrl(id));
    actions(claim);
    if (restoreAction) claim.focus();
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
function districtCounts(d) {
  return Number.isInteger(d.built) && Number.isInteger(d.open)
    ? d.built + ' built · ' + d.open + ' open'
    : 'Project district';
}
function districtDetail(d) {
  detailKey = '';
  current = d.slug;
  openDetail('Project district', d.title);
  body.append(text('p', d.summary), text('strong', districtCounts(d)), text('h3', 'Newest pieces'));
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
function paintWorld(ix, nextMarkers, landings = []) {
  const prev = worldKey;
  markers = nextMarkers;
  worldKey = JSON.stringify([ix, [...markers], player.active, claimBoard, [...live.accepted.keys()]]);
  if (prev === worldKey) return;
  world = ix;
  map?.setModel(ix, markers, landings);
  const placed = new Map(ix.plots.map((p) => [p.id, p]));
  const occupied = new Set([...placed.keys(), ...markers.keys()]);
  const historic = [...markers.values()].filter((m) => m.state === 'historical').length;
  if (player.active) {
    $('placed-count').textContent = (placed.size + historic) + ' placed';
    $('open-count').textContent = ix.lots.filter(lot => !occupied.has(lot.id)).length + ' unbuilt';
  } else if (claimBoard) {
    const line = countLine(ix.plots.map((p) => p.id), claimBoard.board, COUNT_WORDS, SEED_IDS, PROJECT);
    $('placed-count').textContent = line.contributors + ' contributed';
    $('open-count').textContent = line.open + ' open';
  } else {
    $('placed-count').textContent = placed.size + ' on map';
    $('open-count').textContent = 'Availability unknown';
  }
  if (!player.active) {
    const line = countLine(ix.plots.map((p) => p.id), claimBoard?.board, COUNT_WORDS, SEED_IDS, PROJECT).text;
    if ($('count-line').textContent !== line) $('count-line').textContent = line;
  }
  status.hidden = !!map && (occupied.size > 0 || player.active);
  status.textContent = !map
    ? 'Use the directories below to explore.'
    : placed.size
      ? ''
      : 'The world is open. Place its first plot.';
  if (!map) $('directory').open = true;
  const list = $('lot-list');
  if (list.firstElementChild?.dataset.id !== ix.lots[0]?.id) {
    list.replaceChildren(
      ...ix.lots.map((l) => {
        const li = text('li', '');
        li.dataset.id = l.id;
        li.append(link(l.id, '#' + l.id));
        return li;
      }),
    );
  }
  for (const li of list.children) {
    const id = li.dataset.id;
    const label = id + ' · ' + lotLabel(placed.get(id), markers.get(id), id);
    if (li.firstChild.textContent !== label) li.firstChild.textContent = label;
  }
  const previews = $('previews');
  previews.replaceChildren(
    ...(player.active ? [] : ix.plots.slice(0, 3)).map((plot) => {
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
  $('shelf').hidden = player.active || !ix.plots.length;
  $('directory-count').textContent = String(ix.lots.length);
  if (/^#p\d{3}$/.test(location.hash)) syncHash();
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
      name.append(text('strong', d.title), text('small', districtCounts(d)));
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
  if (dialog.open && ds.some((d) => d.slug === current)) districtDetail(ds.find((d) => d.slug === current));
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
function relative(iso) {
  const mins = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + 'm ago';
  if (mins < 1440) return Math.floor(mins / 60) + 'h ago';
  return Math.floor(mins / 1440) + 'd ago';
}

function paintStrip(ix) {
  const placed = new Set(ix.plots.map((p) => p.id));
  const rows = [...live.live.values()]
    .filter((r) => !placed.has(r.item_id))
    .map((r) => ({
      id: r.item_id,
      label: r.state === 'claimed' ? 'Claimed' : 'Being checked',
      state: r.state === 'claimed' ? 'claimed' : 'checking',
      handle: r.handle,
      at: r.since,
    }));
  const latest = new Map();
  // Removals stay out of the public feed: a removed plot simply leaves, and its refill arrives as a placement.
  for (const e of live.events) {
    if (e.kind === 'removed') latest.delete(e.item_id);
    else if (['accepted', 'released', 'rejected'].includes(e.kind)) latest.set(e.item_id, e);
  }
  for (const [id, e] of live.withdrawals) {
    if (e.kind !== 'removed' && !placed.has(id)) latest.set(id, e);
  }
  for (const id of live.observed.keys()) {
    if (placed.has(id) && latest.get(id)?.kind !== 'accepted') latest.delete(id);
  }
  const history = [...latest.values()]
    .filter((e) => !live.live.has(e.item_id))
    .map((e) => ({
      id: e.item_id,
      state: e.kind,
      handle: e.handle,
      at: e.at,
      label:
        e.kind === 'accepted'
          ? placed.has(e.item_id)
            ? 'Placed by'
            : 'Awaiting publication'
          : 'Reopened',
    }));
  for (const p of ix.plots)
    if (!latest.has(p.id))
      history.push({
        id: p.id,
        label: 'Placed by',
        handle: p.author,
        state: 'accepted',
        at: live.observed.get(p.id),
      });
  history.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  rows.push(...history.slice(0, 6));
  const list = $('now-list');
  // Keep existing nodes on an unchanged poll. Relative time updates are silent.
  if (!rows.length) {
    if (!list.querySelector('[data-empty]')) {
      const empty = text('li', 'The first placement will appear here.');
      empty.dataset.empty = 'true';
      list.replaceChildren(empty);
    }
    return;
  }
  const old = new Map([...list.children].map((li) => [li.dataset.key, li]));
  for (const [i, row] of rows.entries()) {
    const key = JSON.stringify(row);
    let li = old.get(key);
    if (!li) {
      li = text('li', '');
      li.dataset.key = key;
      li.dataset.state = row.state;
      const title =
        row.label === 'Placed by'
          ? row.id + ' · Placed by ' + byline(row.handle)
          : row.id + ' · ' + row.label;
      li.append(link(title, '#' + row.id), text('small', ''));
    }
    const subtitle = [
      row.label === 'Placed by' ? '' : byline(row.handle),
      row.at ? relative(row.at) : 'Published plot',
    ]
      .filter(Boolean)
      .join(' · ');
    li.lastChild.setAttribute('aria-live', 'off');
    if (li.lastChild.textContent !== subtitle) li.lastChild.textContent = subtitle;
    if (list.children[i] !== li) list.insertBefore(li, list.children[i] ?? null);
    old.delete(key);
  }
  for (const li of old.values()) li.remove();
}

let lastLiveIds;
function showLive(animate = true) {
  const ix = live.world();
  if (!ix) return;
  const plots = ix.plots.map((p) => (live.credit(p.id) ? { ...p, author: live.credit(p.id) } : p));
  const landing = animate && lastLiveIds ? plots.filter((p) => !lastLiveIds.has(p.id)) : [];
  lastLiveIds = new Set(plots.map((p) => p.id));
  const visibleMarkers = new Map([...live.live].filter(([id]) => !lastLiveIds.has(id)));
  paintWorld(
    { ...ix, plots },
    visibleMarkers,
    landing.map((p) => ({ id: p.id, label: 'Placed by ' + byline(p.author) })),
  );
  paintStrip(ix);
}

const player = mountPlayer({
  getWorld: () => live.world(),
  restore() {
    map?.clearLandings();
    showLive(false);
  },
  render(frame, end, animate) {
    const ix = live.world();
    if (!ix) return;
    const plots = end
      ? ix.plots.map((p) => (live.credit(p.id) ? { ...p, author: live.credit(p.id) } : p))
      : frame.plots;
    const occupied = new Set(plots.map((p) => p.id));
    const footprints = end
      ? new Map([...live.live].filter(([id]) => !occupied.has(id)))
      : new Map(frame.footprints.map((r) => [r.item_id, { ...r, state: 'historical' }]));
    const landings =
      animate && frame.last && !frame.last.remove
        ? [{ id: frame.last.item.item_id, label: 'Placed by ' + byline(frame.last.item.handle) }]
        : [];
    if (!animate) map?.clearLandings();
    paintWorld({ ...ix, plots }, footprints, landings);
  },
});
player.sync();
let timer,
  districtRefresh = 0;
async function refreshClaimBoard(start) {
  if (start < nextBoardRead) return;
  nextBoardRead = start + pollInterval;
  try {
    claimBoard = await readClaimBoard();
  } catch {
    claimBoard = null;
    nextBoardRead = start + 60000;
  }
  if (world && !player.active) paintWorld(world, markers);
}
async function refresh() {
  clearTimeout(timer);
  if (document.hidden || loading) return;
  loading = true;
  const start = Date.now();
  if (start >= districtRefresh) {
    districtRefresh = start + 60000;
    loadDistricts(fetch, districts)
      .then(paintDistricts)
      .catch(() => {});
  }
  try {
    refreshClaimBoard(start);
    await pollWorld(live, fetch, start, () => {
      if (world) return;
      if (player.active) player.update();
      else showLive(false);
    });
    if (player.active) player.update();
    else showLive();
    if (!live.index) {
      status.hidden = false;
      status.textContent = 'World data is unavailable. Try reloading.';
      $('placed-count').textContent = 'Unavailable';
    }
  } finally {
    loading = false;
    if (!document.hidden) timer = setTimeout(refresh, Math.max(0, pollInterval - (Date.now() - start)));
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(timer);
  else refresh();
});
refresh();
