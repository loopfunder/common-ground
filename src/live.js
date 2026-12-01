import { loadWorld, readActivity } from './data.js';

const states = new Set(['claimed', 'submitted', 'checked', 'agreeing']);
export const pollInterval = 15000;
const artKey = (p) => p && JSON.stringify([p.cells, p.heights, p.lights]);

export class LiveWorld {
  index = null;
  cursor = null;
  live = new Map();
  events = [];
  accepted = new Map();
  removed = new Map();
  withdrawals = new Map();
  observed = new Map();
  retryAt = 0;
  failures = 0;

  activity(reply) {
    this.cursor = reply.cursor;
    this.live = new Map(reply.live.filter((r) => states.has(r.state)).map((r) => [r.item_id, r]));
    const recent = new Map(this.events.map((e) => [e.seq, e]));
    for (const e of reply.events) {
      if (recent.has(e.seq)) continue;
      recent.set(e.seq, e);
      if (e.kind === 'accepted') {
        // A fresh acceptance can precede its Pages deployment. Keep old art hidden.
        this.withdrawals.delete(e.item_id);
        this.accepted.set(e.item_id, e);
      } else if (e.kind === 'removed') {
        this.removed.set(e.item_id, artKey(this.index?.plots.find((p) => p.id === e.item_id)));
        this.accepted.delete(e.item_id);
        this.observed.delete(e.item_id);
      }
    }
    this.events = [...recent.values()].slice(-200);
  }

  publish(index, now = Date.now()) {
    const previous = new Map(this.index?.plots.map((p) => [p.id, p]));
    const present = new Map(index.plots.map((p) => [p.id, p]));
    for (const [id, plot] of previous) {
      if (!present.has(id)) {
        this.observed.delete(id);
        if (!this.removed.has(id)) {
          this.withdrawals.set(id, {
            item_id: id,
            kind: 'removed',
            at: new Date(now).toISOString(),
            handle: this.credit(id) || plot.author,
          });
          this.accepted.delete(id);
        }
      }
    }
    for (const [id, oldArt] of this.removed) {
      if (!present.has(id) || (this.accepted.has(id) && artKey(present.get(id)) !== oldArt))
        this.removed.delete(id);
    }
    if (this.index)
      for (const p of index.plots) {
        if (!previous.has(p.id)) {
          this.observed.set(p.id, new Date(now).toISOString());
          this.withdrawals.delete(p.id);
        }
      }
    this.index = index;
  }

  world() {
    return this.index && { ...this.index, plots: this.index.plots.filter((p) => !this.removed.has(p.id)) };
  }

  credit(id) {
    return this.accepted.get(id)?.handle;
  }
}

export async function pollWorld(state, fetcher = fetch, now = Date.now(), onIndex) {
  // Render the local world immediately, even while a cross-origin request times out.
  await Promise.all([
    loadWorld(fetcher)
      .then((index) => {
        state.publish(index, now);
        onIndex?.();
      })
      .catch(() => {}),
    now >= state.retryAt &&
      readActivity(state.cursor, fetcher)
        .then((reply) => {
          state.activity(reply);
          state.failures = 0;
          state.retryAt = 0;
        })
        .catch(() => {
          state.live.clear();
          state.failures++;
          state.retryAt = now + Math.min(240000, pollInterval * 2 ** Math.min(4, state.failures));
        }),
  ]);
}
