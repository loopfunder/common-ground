const SIZE = 16;
const AREA = SIZE * SIZE;
const PALETTE = '.wtsbgfmlrcypnai';
const COLOURS = PALETTE.length - 1;
const PAIRS = COLOURS * COLOURS;
const MAX_HEIGHT = 8;
const HEIGHT_OFFSETS = 2 * MAX_HEIGHT + 1;
const MIN_DISTANCE = 52;
const MAX_LAG = SIZE / 2;

function bounds(cells) {
  let x0 = SIZE, y0 = SIZE, x1 = -1, y1 = -1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (cells[y][x] === '.') continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  return { x0, y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

export function rejectLowEffort(cells, occupied, heights) {
  const { x0, y0, width, height } = bounds(cells);
  let periodWork = (2 * MAX_LAG + 2) * MAX_LAG * AREA;
  for (let dy = 0; dy <= MAX_LAG; dy++) {
    for (let dx = dy === 0 ? 1 : -MAX_LAG; dx <= MAX_LAG; dx++) {
      const across = width - Math.abs(dx);
      const down = height - dy;
      if (across <= 0 || down <= 0) continue;
      periodWork -= across * down;
      if (periodWork < 0) throw new Error('too large to verify: pattern work budget exhausted');
      const startX = x0 + Math.max(0, -dx);
      let compared = 0, matches = 0;
      for (let y = y0; y < y0 + down; y++) {
        for (let x = startX; x < startX + across; x++) {
          const a = cells[y][x], b = cells[y + dy][x + dx];
          if (a === '.' && b === '.') continue;
          compared++;
          matches += Number(a === b);
        }
      }
      if (compared >= 24 && compared * 2 >= occupied && matches * 10 >= compared * 9) {
        throw new Error('break up repeating stripes, checkerboards or bands; vary the shapes across the plot');
      }
    }
  }

  if (occupied - Math.max(...heights) < 5) {
    throw new Error('add relief: at least 5 occupied cells must differ from the most common height');
  }

  // Three matching tiles in a 2 by 2 window form a corner. Require a little
  // grouping in two materials so a single solid slot-required band is insufficient.
  const corners = new Map();
  for (let y = 0; y < SIZE - 1; y++) {
    for (let x = 0; x < SIZE - 1; x++) {
      const a = cells[y][x], b = cells[y][x + 1], c = cells[y + 1][x], d = cells[y + 1][x + 1];
      let colour = '.';
      if ((a === b && (a === c || a === d)) || (a === c && a === d)) colour = a;
      else if (b === c && b === d) colour = b;
      if (colour !== '.') corners.set(colour, (corners.get(colour) ?? 0) + 1);
    }
  }
  if ([...corners.values()].filter((count) => count >= 4).length < 2) {
    throw new Error('group at least two colours into shapes; each needs four 2-by-2 windows with three matching tiles');
  }
}

const frames = [];
for (const swap of [false, true]) {
  for (const flipX of [false, true]) {
    for (const flipY of [false, true]) {
      frames.push(Array.from({ length: AREA }, (_, i) => {
        let x = i % SIZE, y = i >> 4;
        if (swap) [x, y] = [y, x];
        return (flipY ? SIZE - 1 - y : y) * SIZE + (flipX ? SIZE - 1 - x : x);
      }));
    }
  }
}

function prepare(plot, frame) {
  const oriented = Array.from({ length: SIZE }, (_, y) =>
    Array.from({ length: SIZE }, (_, x) => {
      const i = frame[y * SIZE + x];
      return plot.cells[i >> 4][i % SIZE];
    }));
  const { x0, y0, width, height } = bounds(oriented);
  const colours = new Uint8Array(AREA), heights = new Uint8Array(AREA);
  const rows = new Uint16Array(height);
  let occupied = 0, lowest = MAX_HEIGHT;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const colour = PALETTE.indexOf(oriented[y + y0][x + x0]);
      if (colour === 0) continue;
      const i = y * SIZE + x;
      const source = frame[(y + y0) * SIZE + x + x0];
      colours[i] = colour;
      heights[i] = Number(plot.heights[source >> 4][source % SIZE]);
      lowest = Math.min(lowest, heights[i]);
      rows[y] |= 1 << x;
      occupied++;
    }
  }

  // First-use labels and minimum-relative heights give independent,
  // translation-invariant signatures. Zero marks unoccupied ground in both.
  const labels = new Uint8Array(PALETTE.length);
  const materials = new Uint8Array(AREA), relief = new Uint8Array(AREA);
  let next = 1;
  for (let i = 0; i < AREA; i++) {
    const colour = colours[i];
    if (colour === 0) continue;
    if (labels[colour] === 0) labels[colour] = next++;
    materials[i] = labels[colour];
    relief[i] = heights[i] - lowest + 1;
  }
  return {
    width, height, colours, heights, rows, occupied,
    materialShape: materials.join(','),
    reliefShape: relief.join(','),
  };
}

const popcounts = new Uint8Array(1 << SIZE);
for (let i = 1; i < popcounts.length; i++) popcounts[i] = popcounts[i >> 1] + (i & 1);

// Hungarian algorithm for maximum-weight one-to-one colour assignment.
// Each of the 15 augmentations visits at most 15 columns and scans at most 15 edges per visit.
function bestPaletteMatch(weights) {
  const rowPotential = new Int16Array(COLOURS + 1);
  const colPotential = new Int16Array(COLOURS + 1);
  const owner = new Uint8Array(COLOURS + 1);
  const previous = new Uint8Array(COLOURS + 1);
  const minimum = new Int16Array(COLOURS + 1);
  const used = new Uint8Array(COLOURS + 1);
  for (let row = 1; row <= COLOURS; row++) {
    owner[0] = row;
    let col = 0;
    minimum.fill(32767);
    used.fill(0);
    do {
      used[col] = 1;
      const current = owner[col];
      let delta = 32767, next = 0;
      for (let j = 1; j <= COLOURS; j++) {
        if (used[j]) continue;
        const cost = -weights[(current - 1) * COLOURS + j - 1] - rowPotential[current] - colPotential[j];
        if (cost < minimum[j]) {
          minimum[j] = cost;
          previous[j] = col;
        }
        if (minimum[j] < delta) {
          delta = minimum[j];
          next = j;
        }
      }
      for (let j = 0; j <= COLOURS; j++) {
        if (used[j]) {
          rowPotential[owner[j]] += delta;
          colPotential[j] -= delta;
        } else minimum[j] -= delta;
      }
      col = next;
    } while (owner[col] !== 0);
    do {
      owner[col] = owner[previous[col]];
      col = previous[col];
    } while (col !== 0);
  }
  return colPotential[0];
}

export function createCopyChecker(maxWork = 80_000_000) {
  let work = maxWork;
  const prepared = new WeakMap();
  const masks = new Uint16Array(SIZE);
  const heightCounts = new Uint16Array(HEIGHT_OFFSETS);
  const tiles = new Uint16Array(AREA);
  const weights = new Uint16Array(PAIRS);
  const rowMax = new Uint16Array(COLOURS);

  function spend(units) {
    work -= units;
    if (work < 0) throw new Error('too large to verify: copy comparison work budget exhausted');
  }

  function getFrames(plot) {
    if (!prepared.has(plot)) prepared.set(plot, frames.map((frame) => prepare(plot, frame)));
    return prepared.get(plot);
  }

  function nearAtShift(a, b, dx, dy, startY, endY, minOverlap) {
    let overlap = 0;
    for (let y = startY; y < endY; y++) {
      const row = b.rows[y - dy];
      const aligned = dx < 0 ? row >>> -dx : row << dx;
      masks[y] = a.rows[y] & aligned;
      overlap += popcounts[masks[y]];
    }
    if (overlap < minOverlap) return false;

    // Two empty cells always agree. An occupied cell in the union must match
    // both a height offset and the same one-to-one palette assignment.
    const needed = a.occupied + b.occupied - overlap - MIN_DISTANCE + 1;
    if (needed <= 0) return true;
    spend(overlap + HEIGHT_OFFSETS);
    heightCounts.fill(0);
    let size = 0;
    const flatOffset = dy * SIZE + dx;
    for (let y = startY; y < endY; y++) {
      for (let bits = masks[y]; bits; bits &= bits - 1) {
        const i = y * SIZE + 31 - Math.clz32(bits & -bits);
        const j = i - flatOffset;
        const delta = a.heights[i] - b.heights[j] + MAX_HEIGHT;
        heightCounts[delta]++;
        tiles[size++] = delta * PAIRS + (a.colours[i] - 1) * COLOURS + b.colours[j] - 1;
      }
    }
    for (let delta = 0; delta < HEIGHT_OFFSETS; delta++) {
      if (heightCounts[delta] < needed) continue;
      spend(PAIRS + 2 * COLOURS + size);
      weights.fill(0);
      rowMax.fill(0);
      const start = delta * PAIRS;
      for (let i = 0; i < size; i++) {
        const pair = tiles[i] - start;
        if (pair < 0 || pair >= PAIRS) continue;
        const row = Math.floor(pair / COLOURS);
        rowMax[row] = Math.max(rowMax[row], ++weights[pair]);
      }
      let upper = 0;
      for (const best of rowMax) upper += best;
      if (upper < needed) continue;
      spend(2 * (COLOURS + 1) ** 3);
      if (bestPaletteMatch(weights) >= needed) return true;
    }
    return false;
  }

  function near(a, b) {
    const minOverlap = Math.ceil((a.occupied + b.occupied - MIN_DISTANCE + 1) / 2);
    // b's origin relative to a. These are all relative offsets attainable
    // when both occupied bounding rectangles fit somewhere in the lot.
    for (let dy = a.height - SIZE; dy <= SIZE - b.height; dy++) {
      const startY = Math.max(0, dy), endY = Math.min(a.height, dy + b.height);
      for (let dx = a.width - SIZE; dx <= SIZE - b.width; dx++) {
        spend(1);
        const width = Math.min(a.width, dx + b.width) - Math.max(0, dx);
        const height = endY - startY;
        if (width <= 0 || height <= 0 || width * height < minOverlap) continue;
        spend(height);
        if (nearAtShift(a, b, dx, dy, startY, endY, minOverlap)) return true;
      }
    }
    return false;
  }

  return function rejectCopy(plot, existing) {
    if (existing.length > 140) throw new Error('too large to verify: base inventory exceeds 140 plots');
    if (!existing.length) return;
    const [candidate] = getFrames(plot);
    for (const other of existing) {
      for (const frame of getFrames(other)) {
        const prefix = 'near copy of plots/' + other.id + '.json';
        if (candidate.materialShape === frame.materialShape) {
          throw new Error(prefix + ': same material layout after alignment and palette relabelling; redraw the shapes');
        }
        if (candidate.reliefShape === frame.reliefShape) {
          throw new Error(prefix + ': same footprint and relief after alignment and height offset; reshape the terrain');
        }
        if (near(candidate, frame)) {
          throw new Error(prefix + ': fewer than 52 cell differences after alignment, palette relabelling and height offset');
        }
      }
    }
  };
}
