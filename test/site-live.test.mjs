import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sample } from './plot-fixtures.mjs';
import * as data from '../src/data.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/site-desk.json', import.meta.url)));
// Match the initial three placements in the recorded timeline.
const seedIds = ['p001', 'p002', 'p003'];
const index = {
  version: 1,
  lots: [...seedIds, 'p014'].map((id) => ({ id })),
  plots: seedIds.map((id) => ({ ...sample(id), author: 'Loopfunder' })),
};
const extra = { ...index.plots[0], id: 'p014' };
const published = { ...index, plots: [...index.plots, extra] };
const ids = (frame) => frame.plots.map((p) => p.id);

test('project activity follows the opaque cursor, sends no credentials, and reads art only from the published index', async () => {
  assert.equal(typeof data.readActivity, 'function');
  await data.readActivity('page/+1', async (url, options) => {
    const q = new URL(url).searchParams;
    assert.equal(q.get('action'), 'activity');
    assert.equal(q.get('project'), 'common-ground');
    assert.equal(q.get('since'), 'page/+1');
    assert.equal(options.credentials, 'omit');
    return Response.json(fixture.activity[1]);
  });
});

test('live snapshots replace scaffolds, wait for published art, suppress removals and deduplicate events', async () => {
  const { LiveWorld } = await import('../src/live.js');
  assert.equal(typeof LiveWorld, 'function');
  const state = new LiveWorld();
  state.publish(index);
  state.activity(fixture.activity[0]);
  assert.equal(state.live.get('p014').state, 'claimed');
  state.activity(fixture.activity[1]);
  assert.equal(state.live.get('p014').state, 'submitted');
  assert.ok(!state.live.has('p019'));
  state.activity(fixture.activity[2]);
  assert.ok(!ids(state.world()).includes('p014'));
  state.publish(published);
  assert.equal(state.world().plots.at(-1).cells, extra.cells);
  assert.equal(state.credit('p014'), '~ada');
  state.activity(fixture.activity[2]);
  assert.equal(state.events.filter((e) => e.seq === 6).length, 1);
  state.activity(fixture.activity[3]);
  assert.ok(!ids(state.world()).includes('p014'));
});

test('unreachable desk drops expired live markers, backs off, keeps checking the published index and recovers', async () => {
  const { LiveWorld, pollWorld } = await import('../src/live.js');
  assert.equal(typeof pollWorld, 'function');
  const state = new LiveWorld();
  state.activity(fixture.activity[0]);
  const urls = [];
  const offline = async (url) => {
    urls.push(url);
    if (url.startsWith('https:')) throw new TypeError('Failed to fetch');
    return Response.json(published);
  };
  await pollWorld(state, offline, 1000);
  assert.equal(state.live.size, 0);
  assert.deepEqual(ids(state.world()), ids(published));
  await pollWorld(state, offline, 16000);
  assert.equal(urls.filter((u) => u.startsWith('https:')).length, 1);
  assert.equal(urls.filter((u) => u === './plots/index.json').length, 2);
  await pollWorld(
    state,
    async (url) => Response.json(url.startsWith('https:') ? fixture.activity[1] : index),
    33000,
  );
  assert.equal(state.live.get('p014').state, 'submitted');
});

test('replay can seek backwards, never shows a removed piece, and ends at the published world', async () => {
  const { makeReplay } = await import('../src/replay.js');
  assert.equal(typeof makeReplay, 'function');
  const replay = makeReplay(index, { ...fixture.timeline, items: fixture.timeline.items.toReversed() });
  assert.equal(replay.length, 3);
  assert.deepEqual(ids(replay.frame(0)), []);
  assert.deepEqual(ids(replay.frame(2)), ['p001', 'p002']);
  for (let i = 0; i <= replay.length; i++) {
    assert.ok(!replay.frame(i).footprints.some((f) => f.item_id === 'p014'));
    assert.ok(!replay.frame(i).last?.remove);
  }
  assert.deepEqual(replay.frame(3).plots, index.plots);
  assert.equal(replay.frame(3).footprints.length, 0);
  assert.deepEqual(ids(replay.frame(1)), ['p001']);
  assert.ok(replay.duration <= 750);
  const fallback = makeReplay(index, null);
  assert.deepEqual(fallback.frame(fallback.length).plots, index.plots);
  assert.equal(fallback.frame(2).date, null);
});

test('districts share one unscoped activity read, using piece titles and removing withdrawn arrivals', async () => {
  const urls = [];
  const ds = await data.liveDistricts(async (url) => {
    const q = new URL(url).searchParams;
    urls.push(q);
    const project = {
      slug: 'garden',
      title: 'Garden',
      built: 1,
      total: 3,
      item_url: 'https://example.org/#{item}',
    };
    return Response.json(
      {
        projects: { projects: [project] },
        board: { project, counters: { open: 2 } },
        activity: fixture.globalActivity,
      }[q.get('action')] ?? {},
    );
  });
  const calls = urls.filter((q) => q.get('action') === 'activity');
  assert.equal(calls.length, 1);
  assert.ok(!calls[0].has('project'));
  assert.equal(ds[0].recent[0].title, 'Birch at dusk');
  assert.equal(data.arrivals(ds).length, 1);
});

test('a replacement acceptance cannot put the withdrawn artwork back while publication catches up', async () => {
  const { LiveWorld } = await import('../src/live.js');
  const state = new LiveWorld();
  state.publish(published);
  state.activity(fixture.activity[3]);
  const replacement = { ...fixture.activity[2].events[0], seq: 8, handle: '~new' };
  state.activity({ ...fixture.activity[2], events: [replacement] });
  state.publish(structuredClone(published));
  assert.ok(!ids(state.world()).includes('p014'));
  state.publish(index);
  state.publish(published);
  assert.equal(state.credit('p014'), '~new');
  assert.ok(ids(state.world()).includes('p014'));
});

test('offline index additions and removals produce a dated activity record while the page is open', async () => {
  const { LiveWorld } = await import('../src/live.js');
  const state = new LiveWorld();
  state.publish(index, 0);
  state.publish(published, 1000);
  assert.equal(state.observed.get('p014'), new Date(1000).toISOString());
  state.publish(index, 2000);
  assert.equal(state.withdrawals?.get('p014')?.at, new Date(2000).toISOString());
});

test('a missing all-project board still displays the piece title and district supplied by activity', async () => {
  const ds = await data.loadDistricts(async (url) => {
    if (url === './src/districts.json') return Response.json([]);
    if (new URL(url).searchParams.get('action') === 'activity') return Response.json(fixture.globalActivity);
    throw Error('Unavailable');
  });
  assert.equal(data.arrivals(ds)[0].district, 'Garden');
  assert.equal(data.arrivals(ds)[0].title, 'Birch at dusk');
});

test('an undated refill arrives as a normal placement after the recorded history, without its removed predecessor', async () => {
  const { makeReplay } = await import('../src/replay.js');
  const replay = makeReplay(published, fixture.timeline);
  assert.equal(replay.length, 4);
  assert.equal(replay.frame(3).count, 3);
  assert.equal(replay.frame(4).last.item.item_id, 'p014');
  assert.equal(replay.frame(4).last.item.handle, published.plots.at(-1).author);
  assert.equal(replay.frame(4).date, null);
});

test('replay uses the historical placement credit and the current published credit at present day', async () => {
  const { makeReplay } = await import('../src/replay.js');
  const replay = makeReplay(index, fixture.timeline);
  assert.equal(replay.frame(1).plots[0].author, '~ori');
  assert.deepEqual(replay.frame(replay.length).plots, index.plots);
});

test('checked and agreeing remain in flight until rejection reopens the lot', async () => {
  const { LiveWorld } = await import('../src/live.js');
  const state = new LiveWorld();
  state.publish(index);
  for (const phase of ['submitted', 'checked', 'agreeing']) {
    const row = { ...fixture.activity[1].live[0], state: phase };
    state.activity({ ...fixture.activity[1], live: [row] });
    assert.equal(state.live.get('p014').state, phase);
  }
  const rejected = { ...fixture.activity[2].events[0], kind: 'rejected' };
  state.activity({ ...fixture.activity[2], events: [rejected] });
  assert.equal(state.live.size, 0);
  assert.ok(!ids(state.world()).includes('p014'));
});

test('a capped timeline stays within forty seconds and reconciles seeds missing from its history', async () => {
  const { makeReplay } = await import('../src/replay.js');
  const items = Array.from({ length: 5000 }, (_, i) => ({
    ...fixture.timeline.items[3],
    accepted_at: new Date(Date.UTC(2025, 0, 1) + 2000 * i).toISOString(),
    removed_at: null,
  }));
  const replay = makeReplay(index, { items, truncated: true });
  assert.equal(replay.truncated, true);
  assert.equal(replay.duration, 40000);
  assert.deepEqual(replay.frame(replay.length).plots, index.plots);
});
