import { namedClaimUrl } from './claims.js';

const worldSlug = 'common-ground';
const UNLISTED_DISTRICTS = new Set(['city-of-towers', 'orchard-corner', 'prop-kit', 'sound-bank', 'glass-garden']);
const api = 'https://loopfunder.com/api/desk';
async function json(url, fetcher) {
  const r = await fetcher(url, { signal: AbortSignal.timeout(8000), credentials: 'omit', cache: 'no-cache' });
  if (!r.ok) throw Error('Data unavailable');
  return r.json();
}
function safeUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}
function pieceUrl(project, piece) {
  if (typeof project.item_url === 'string' && project.item_url.includes('{item}')) {
    const url = safeUrl(project.item_url.replace('{item}', encodeURIComponent(piece.item_id)));
    if (url) return url;
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(project.repo) && Number.isSafeInteger(piece.pr) && piece.pr > 0)
    return 'https://github.com/' + project.repo + '/pull/' + piece.pr;
  return null;
}
export function readActivity(cursor, fetcher = fetch, project = worldSlug) {
  const query = new URLSearchParams({ action: 'activity' });
  if (project) query.set('project', project);
  if (cursor) query.set('since', cursor);
  return json(api + '?' + query, fetcher).then((reply) => {
    if (!Array.isArray(reply?.events) || !Array.isArray(reply.live) || typeof reply.cursor !== 'string')
      throw Error('Missing activity');
    return reply;
  });
}

// The activity feed covers work in flight. The board also knows about prerequisites
// and paused projects. Keep only the card fields used by this world.
export async function readClaimBoard(fetcher = fetch) {
  const board = await json(api + '?action=board&project=' + worldSlug, fetcher);
  if (board.project?.slug !== worldSlug || !Array.isArray(board.items) || board.items.length > 140)
    throw Error('Missing claim board');
  const rows = Object.create(null);
  let contributed = 0, open = 0;
  for (const item of board.items) {
    if (!namedClaimUrl(item?.item_id)) continue;
    const tier = item.detail?.tier ?? ({ 1: 'starter', 2: 'standard', 3: 'standard',
      5: 'showcase', 6: 'showcase', 7: 'showcase', 8: 'showcase' })[item.points];
    const minutes = item.detail?.effort?.minutes;
    rows[item.item_id] = {
      open: board.project.state === 'open' && item.state === 'open' && !item.blocked && item.live_agents === 0,
      title: typeof item.title === 'string' ? item.title.trim().slice(0, 120) : '',
      tier: ['starter', 'standard', 'showcase'].includes(tier) ? tier : null,
      minutes: Number.isInteger(minutes) && minutes > 0 && minutes <= 600 ? minutes : null,
    };
    if (item.state === 'merged') contributed++;
    if (rows[item.item_id].open) open++;
  }
  return { rows, contributed, open, board };
}

export async function readTimeline(fetcher = fetch) {
  const reply = await json(api + '?action=timeline&project=common-ground', fetcher);
  if (reply?.project !== 'common-ground' || !Array.isArray(reply.items)) throw Error('Missing history');
  return reply;
}

function districtPieces(project, recent, events) {
  const pieces = new Map(recent.map((p) => [p.id, p]));
  for (const e of events) {
    if (e.project !== project.slug || !e.item_id || !Number.isFinite(Date.parse(e.at))) continue;
    if (e.kind === 'removed') pieces.delete(e.item_id);
    if (e.kind !== 'accepted') continue;
    const prev = pieces.get(e.item_id);
    pieces.set(e.item_id, {
      id: e.item_id,
      title: e.piece_title || e.title || prev?.title || e.item_id,
      handle: e.handle,
      merged_at: e.at,
      url: pieceUrl(project, e) || prev?.url || null,
    });
  }
  return [...pieces.values()].sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at)).slice(0, 12);
}

export async function liveDistricts(
  fetcher = fetch,
  baseline = [],
  globalRead = readActivity(null, fetcher, null).catch(() => null),
) {
  const [{ projects }, activity] = await Promise.all([json(api + '?action=projects', fetcher), globalRead]);
  if (!Array.isArray(projects)) throw Error('Missing project list');
  return Promise.all(
    projects
      .filter((p) => p.slug !== worldSlug && !UNLISTED_DISTRICTS.has(p.slug))
      .map(async (p) => {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug)) throw Error('Invalid project slug');
      const query = '&project=' + encodeURIComponent(p.slug);
      const board = await json(api + '?action=board' + query, fetcher);
      if (
        board.project?.slug !== p.slug ||
        !Number.isInteger(board.counters?.open) ||
        !Number.isInteger(p.built)
      )
        throw Error('Incomplete district');
      const project = { ...p, ...board.project };
      let recent = baseline.find((d) => d.slug === p.slug)?.recent ?? [];
      if (!activity) {
        // Older desks only publish the per-project recent feed.
        const legacy = await json(api + '?action=recent' + query, fetcher);
        recent = legacy.recent
          .filter((r) => r.item_id && Number.isFinite(Date.parse(r.merged_at)))
          .map((r) => ({
            id: r.item_id,
            title: r.piece_title || r.title || r.item_id,
            handle: r.handle,
            merged_at: r.merged_at,
            url: pieceUrl(project, r),
          }));
      }
      return {
        slug: p.slug,
        title: p.title || p.slug,
        summary: p.summary || '',
        site_url: safeUrl(p.site_url),
        built: p.built,
        total: p.total,
        open: board.counters.open,
        item_url: project.item_url,
        recent: districtPieces(project, recent, activity?.events ?? []),
      };
    }),
  );
}

export async function loadDistricts(fetcher = fetch, previous = []) {
  const globalRead = readActivity(null, fetcher, null).catch(() => null);
  const snapshot = previous.length ? previous : await json('./src/districts.json', fetcher).catch(() => []);
  const baseline = snapshot.filter((d) => d.slug !== worldSlug);
  try {
    return await liveDistricts(fetcher, baseline, globalRead);
  } catch {
    const activity = await globalRead;
    if (!activity) return baseline;
    const districts = new Map(baseline.map((d) => [d.slug, d]));
    for (const e of activity.events) {
      if (e.project === worldSlug) continue;
      if (!districts.has(e.project) && /^[a-z0-9-]+$/.test(e.project))
        districts.set(e.project, {
          slug: e.project,
          title: e.project_title || e.project,
          recent: [],
          summary: '',
        });
    }
    return [...districts.values()].map((d) => ({
      ...d,
      recent: districtPieces(d, d.recent, activity.events),
    }));
  }
}
export async function loadWorld(fetcher = fetch) {
  const index = await json('./plots/index.json', fetcher);
  if (index.version !== 1 || !Array.isArray(index.lots) || !Array.isArray(index.plots))
    throw Error('Missing world index');
  return index;
}
export function arrivals(districts) {
  return districts
    .flatMap((d) => d.recent.map((piece) => ({ ...piece, district: d.title })))
    .sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at));
}
