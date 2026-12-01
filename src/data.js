const api = 'https://loopfunder.com/api/desk';
async function json(url, fetcher) {
  const r = await fetcher(url, { signal: AbortSignal.timeout(8000), credentials: 'omit' });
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
export async function liveDistricts(fetcher = fetch) {
  const { projects } = await json(api + '?action=projects', fetcher);
  if (!Array.isArray(projects)) throw Error('Missing project list');
  return Promise.all(
    projects.map(async (p) => {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug)) throw Error('Invalid project slug');
      const query = '&project=' + encodeURIComponent(p.slug);
      const [board, activity] = await Promise.all(
        ['board', 'recent'].map((a) => json(api + '?action=' + a + query, fetcher)),
      );
      if (
        board.project?.slug !== p.slug ||
        !Number.isInteger(board.counters?.open) ||
        !Number.isInteger(p.built) ||
        !Array.isArray(activity.recent)
      )
        throw Error('Incomplete district');
      const recent = activity.recent
        .filter((r) => typeof r.item_id === 'string' && Number.isFinite(Date.parse(r.merged_at)))
        .sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at))
        .slice(0, 12)
        .map((r) => ({
          id: r.item_id,
          title: r.title || r.item_id,
          handle: r.handle,
          url: pieceUrl(board.project, r),
          merged_at: r.merged_at,
        }));
      return {
        slug: p.slug,
        title: p.title || p.slug,
        summary: p.summary || '',
        site_url: safeUrl(p.site_url),
        built: p.built,
        total: p.total,
        open: board.counters.open,
        recent,
      };
    }),
  );
}
export async function loadDistricts(fetcher = fetch) {
  try {
    return await liveDistricts(fetcher);
  } catch {
    return json('./src/districts.json', fetcher);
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
