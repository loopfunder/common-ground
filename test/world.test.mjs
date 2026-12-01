import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('the plaza, seeds, all open lots and their desk limits agree', async () => {
  const { buildAllItems } = await import('../tools/desk-check/make-items.mjs');
  const items = buildAllItems();
  assert.equal(items.length, 140);
  const positions = new Set();
  const kinds = new Set();
  for (const [i, item] of items.entries()) {
    assert.deepEqual(JSON.parse(readFileSync('desk/items/' + item.item_id + '.json')), item);
    assert.equal(item.item_id, 'p' + String(i + 1).padStart(3, '0'));
    assert.equal(item.slot_path, 'plots/' + item.item_id + '.json');
    assert.equal(item.points, 1);
    assert.equal(item.check_kind, 'auto');
    const { x, y, kind } = item.spec;
    assert.ok([x, y].every((v) => Number.isInteger(v) && v >= 0 && v < 12));
    assert.ok(!([5, 6].includes(x) && [5, 6].includes(y)));
    if (i < 3)
      assert.equal(
        Math.min(...[5, 6].flatMap((a) => [5, 6].map((b) => Math.abs(a - x) + Math.abs(b - y)))),
        1,
      );
    positions.add([x, y].join());
    kinds.add(kind);
  }
  assert.equal(positions.size, 140);
  assert.equal(kinds.size, 5);
});
test('revised ticket briefs defer submission to the route chosen in join.txt', async () => {
  const { buildAllItems } = await import('../tools/desk-check/make-items.mjs');
  const revised = buildAllItems().filter(({ item_id }) => item_id >= 'p020');
  assert.ok(revised.some(({ item_id }) => item_id === 'p020'));
  for (const { item_id, brief } of revised) {
    assert.match(brief, /join\.txt/, item_id);
    assert.doesNotMatch(brief, /open a pull request|lease_ref/i, item_id);
  }
});

test('an open project becomes a district with dated piece links; a failed live read uses the snapshot', async () => {
  const { loadDistricts } = await import('../src/data.js');
  const project = {
    slug: 'garden',
    title: 'Garden',
    summary: 'Grow a garden.',
    site_url: 'https://example.org/',
    built: 2,
    total: 12,
  };
  const snapshot = [{ ...project, open: 7, recent: [] }];
  const fetcher = async (url) => {
    const action = new URL(url, 'https://example.org').searchParams.get('action');
    const data = {
      projects: { projects: [project] },
      board: {
        project: { slug: 'garden', repo: 'org/garden', item_url: 'https://example.org/#{item}' },
        counters: { open: 9 },
      },
      recent: {
        recent: [
          { item_id: 'a001', title: 'Birch', handle: '~sam', merged_at: '2026-10-12T12:00:00Z', pr: 2 },
        ],
      },
    };
    return { ok: true, json: async () => (action ? data[action] : snapshot) };
  };
  const live = await loadDistricts(fetcher);
  assert.equal(live[0].open, 9);
  assert.equal(live[0].recent[0].handle, '~sam');
  assert.equal(live[0].recent[0].url, 'https://example.org/#a001');
  const offline = await loadDistricts(async (url) => {
    if (String(url).startsWith('https:')) throw Error('CORS');
    return fetcher(url);
  });
  assert.deepEqual(offline, snapshot);
});
test('the index carries the full lot map and credited, placed plots only', async () => {
  const { buildIndex } = await import('../tools/registry/registry-format.mjs');
  const index = buildIndex({ local: true });
  const published = readdirSync('plots')
    .filter((f) => /^p\d{3}\.json$/.test(f))
    .sort();
  assert.deepEqual(
    index.plots.map((p) => p.id + '.json'),
    published,
  );
  assert.equal(index.lots.length, 140);
  assert.deepEqual(
    index.plots.map((p) => p.author),
    published.map((file) =>
      ['p001.json', 'p002.json', 'p003.json'].includes(file) ? 'Loopfunder' : 'unknown',
    ),
  );
});

test('the arrivals strip keeps a sixth consecutive arrival from the same district in order', async () => {
  const { liveDistricts, arrivals } = await import('../src/data.js');
  const project = { slug: 'garden', title: 'Garden', built: 9, total: 10, site_url: 'https://example.org' };
  const recent = Array.from({ length: 9 }, (_, i) => ({
    item_id: 'a00' + (i + 1),
    title: 'Tree',
    handle: '~sam',
    merged_at: '2026-12-01T01:0' + i + ':00Z',
  }));
  const districts = await liveDistricts(async (url) => ({
    ok: true,
    json: async () =>
      ({
        projects: { projects: [project] },
        board: { project: { slug: 'garden' }, counters: { open: 1 } },
        recent: { recent },
      })[new URL(url).searchParams.get('action')],
  }));
  assert.deepEqual(
    arrivals(districts).map((p) => p.id),
    recent.toReversed().map((p) => p.item_id),
  );
});
