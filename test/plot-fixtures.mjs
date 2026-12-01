export const spec = { x: 4, y: 4, kind: 'meadow', max_height: 5 };
export const grid = (fn) =>
  Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => fn(x, y)).join(''));

// A courtyard with a glass pond, pale paths, a red pavilion and a slate patio.
export function sample(id = 'p004') {
  return {
    format: 1,
    id,
    cells: grid((x, y) => {
      if ((y < 7 && x < 5) || (y < 5 && x < 7)) return 'w';
      if (y >= 11 && x >= 9) return 't';
      if (y >= 7 && y <= 11 && x >= 2 && x <= 6) return 'r';
      if (y >= 2 && y <= 6 && x >= 10 && (x < 14 || y >= 4)) return 's';
      return 'c';
    }),
    heights: grid((x, y) => (x * y && x < 15 && y < 15 ? (x + y) % 3 : 0)),
  };
}

export const tightSpec = { ...spec, kind: 'lantern' };

export function generator(initial) {
  let state = initial;
  return (n) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % n;
  };
}

// Distinct full-sized inputs for runtime coverage. Two solid features give
// each plot local structure even when the slot adds no required material.
export function busyScene(id, slot, rand) {
  const edge = (x, y) => ({ north: y, west: x, south: 15 - y, east: 15 - x })[slot.edge] < 2;
  const roofX = 2 + rand(3), roofY = 2 + rand(3), poolX = 8 + rand(3), poolY = 8 + rand(3);
  return {
    format: 1, id,
    cells: grid((x, y) => {
      if (edge(x, y)) return 'w';
      if (slot.kind === 'grove' && x >= 3 && x < 9 && y >= 3 && y < 7) return 'm';
      if (x >= roofX && x < roofX + 4 && y >= roofY && y < roofY + 4) return 'r';
      if (x >= poolX && x < poolX + 4 && y >= poolY && y < poolY + 4) return 't';
      if (x >= 11 && x <= 13 && y >= 2 && y <= 5) return 'c';
      return 'wtsbgfmlrcypnai'[rand(15)];
    }),
    heights: grid((x, y) => [x, y].some((v) => v === 0 || v === 15) ? rand(2) : rand(4)),
    lights: [[0, 0], [7, 4], [15, 15]],
  };
}
