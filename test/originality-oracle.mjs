// A reference judge using coordinate lists, explicit shifts and recursive
// palette search. It shares no matching or pattern code with the verifier.
const axis = [...Array(16).keys()];

function features(plot) {
  return plot.cells.flatMap((row, y) => [...row].flatMap((c, x) =>
    c === '.' ? [] : [{ x, y, c, h: Number(plot.heights[y][x]) }],
  ));
}

export function independentOriginality(plot) {
  const occupied = features(plot);
  const xs = occupied.map(({ x }) => x), ys = occupied.map(({ y }) => y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let dx = -8; dx <= 8; dx++) {
    for (let dy = -8; dy <= 8; dy++) {
      if (dx === 0 && dy === 0) continue;
      const pairs = [];
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (x + dx < x0 || x + dx > x1 || y + dy < y0 || y + dy > y1) continue;
          const pair = plot.cells[y][x] + plot.cells[y + dy][x + dx];
          if (pair !== '..') pairs.push(pair);
        }
      }
      if (pairs.length >= Math.max(24, occupied.length / 2) &&
        pairs.filter(([a, b]) => a === b).length / pairs.length >= 0.9) return false;
    }
  }
  const byHeight = Object.values(Object.groupBy(occupied, (tile) => tile.h));
  if (occupied.length - Math.max(...byHeight.map((tiles) => tiles.length)) < 5) return false;

  const corners = [];
  for (const y of axis.slice(1)) {
    for (const x of axis.slice(1)) {
      const square = [plot.cells[y - 1].slice(x - 1, x + 1), plot.cells[y].slice(x - 1, x + 1)].join('');
      const material = [...square].find((c) => c !== '.' && square.split(c).length >= 4);
      if (material) corners.push(material);
    }
  }
  return Object.values(Object.groupBy(corners, (c) => c)).filter((group) => group.length >= 4).length >= 2;
}

function canMatch(pairs, needed) {
  if (pairs.length < needed) return false;
  const groups = Object.values(Object.groupBy(pairs, ([a]) => a)).map((row) =>
    Object.entries(Object.groupBy(row, ([, b]) => b))
      .map(([b, group]) => [b, group.length]).sort((a, b) => b[1] - a[1]),
  );
  const upper = groups.map((row) => row[0][1]);
  const used = new Set();
  function search(i, left, bound) {
    if (left <= 0) return true;
    if (left > bound) return false;
    const remaining = bound - upper[i];
    for (const [colour, votes] of groups[i]) {
      if (used.has(colour) || votes + remaining < left) continue;
      used.add(colour);
      if (search(i + 1, left - votes, remaining)) return true;
      used.delete(colour);
    }
    return search(i + 1, left, remaining);
  }
  return search(0, needed, upper.reduce((sum, count) => sum + count, 0));
}

const cached = new WeakMap();
function lifted(plot, turns, reflected) {
  const tiles = features(plot).map(({ x, y, ...tile }) => {
    for (let k = 0; k < turns; k++) [x, y] = [15 - y, x];
    if (reflected) x = 15 - x;
    return { ...tile, x, y };
  });
  const xs = tiles.map(({ x }) => x), ys = tiles.map(({ y }) => y);
  return {
    tiles, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys),
    at: new Map(tiles.map((tile) => [tile.x + 16 * tile.y, tile])),
  };
}
export function similar(candidate, peer) {
  const a = lifted(candidate, 0, false);
  if (!cached.has(peer)) {
    cached.set(peer, axis.slice(0, 4).flatMap((turns) => [lifted(peer, turns, false), lifted(peer, turns, true)]));
  }
  for (const b of cached.get(peer)) {
    for (let dy = a.y1 - b.y0 - 15; dy <= a.y0 - b.y1 + 15; dy++) {
      for (let dx = a.x1 - b.x0 - 15; dx <= a.x0 - b.x1 + 15; dx++) {
        const matching = [];
        for (const tile of b.tiles) {
          const x = tile.x + dx, y = tile.y + dy;
          if (x < a.x0 || x > a.x1 || y < a.y0 || y > a.y1) continue;
          const placed = a.at.get(x + 16 * y);
          if (placed) matching.push([placed.c, tile.c, placed.h - tile.h]);
        }
        const byDelta = Object.values(Object.groupBy(matching, ([,, delta]) => delta));
        if (matching.length === a.tiles.length && matching.length === b.tiles.length &&
          (byDelta.length === 1 || canMatch(matching, matching.length))) return true;
        const needed = a.tiles.length + b.tiles.length - matching.length - 51;
        if (byDelta.some((group) => canMatch(group, needed))) return true;
      }
    }
  }
  return false;
}
