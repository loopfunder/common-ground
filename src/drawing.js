// Coordinates are measured in lots. The painter draws back-to-front in x+y order.
const tones = new Map();
function shade(hex, factor) {
  const key = hex + factor;
  if (!tones.has(key)) {
    const n = parseInt(hex.slice(1), 16);
    const rgb = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * factor));
    tones.set(key, 'rgb(' + rgb.join(',') + ')');
  }
  return tones.get(key);
}
export function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
export function painter(ctx, ox, oy, scale) {
  const pos = (x, y, z = 0) => [ox + (x - y) * scale, oy + ((x + y) * 0.47 - z) * scale];
  function face(points, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y, z], i) => ctx[i ? 'lineTo' : 'moveTo'](...pos(x, y, z)));
    ctx.closePath();
    ctx.fill();
  }
  function tile(x, y, w, d, z, color) {
    face(
      [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + d, z],
        [x, y + d, z],
      ],
      color,
    );
  }
  function block(x, y, w, d, z, h, color) {
    const top = z + h;
    if (h > 0) {
      face(
        [
          [x, y + d, top],
          [x + w, y + d, top],
          [x + w, y + d, z],
          [x, y + d, z],
        ],
        shade(color, 0.77),
      );
      face(
        [
          [x + w, y, top],
          [x + w, y + d, top],
          [x + w, y + d, z],
          [x + w, y, z],
        ],
        shade(color, 0.61),
      );
    }
    tile(x, y, w, d, top, color);
  }
  // Four triangular facets form a pitched crown, used for trees and slate roofs.
  function crown(x, y, r, z, height, col) {
    const tip = [x, y, z + height],
      a = [x - r, y - r, z],
      b = [x + r, y - r, z],
      c = [x + r, y + r, z],
      d = [x - r, y + r, z];
    face([a, b, tip], col);
    face([a, d, tip], col);
    face([b, c, tip], shade(col, 0.71));
    face([d, c, tip], shade(col, 0.9));
  }
  function pine(x, y, size) {
    const r = size * 0.26;
    block(x - 0.04, y - 0.04, 0.08, 0.08, 0, size * 0.4, '#946c45');
    crown(x, y, r, size * 0.22, size * 0.57, '#578563');
    crown(x, y, r * 0.77, size * 0.46, size * 0.55, '#699570');
  }
  return { ctx, pos, face, tile, block, crown, pine, scale };
}
const roofs = ['#b65d43', '#59768c', '#648d72', '#bc9251', '#85728b', '#4b8290', '#a86b5e'];
export function landmark(p, x, y, slug) {
  const h = hash(slug),
    c = roofs[h % roofs.length],
    type = (h >>> 5) % 5;
  const { block, crown, face } = p;
  block(x - 0.42, y - 0.36, 0.84, 0.72, 0, 0.09, '#d4c8a5');
  const z = 0.09;
  if (type === 0) {
    // a gate between two capped piers
    for (const offset of [-0.3, 0.18]) {
      block(x + offset, y - 0.15, 0.16, 0.34, z, 0.49, '#e5d7b2');
      crown(x + offset + 0.08, y + 0.02, 0.17, 0.58, 0.27, c);
    }
    block(x - 0.25, y - 0.09, 0.56, 0.16, 0.43, 0.15, c);
  } else if (type === 1) {
    // a lantern with an inset clerestory
    block(x - 0.24, y - 0.24, 0.48, 0.48, z, 0.42, '#d8ba8e');
    block(x - 0.18, y - 0.18, 0.36, 0.36, 0.51, 0.22, '#f0d488');
    crown(x, y, 0.29, 0.73, 0.37, c);
  } else if (type === 2) {
    // a hall with a long gabled roof
    block(x - 0.32, y - 0.2, 0.64, 0.4, z, 0.4, '#dfc69f');
    face(
      [
        [x - 0.37, y - 0.25, 0.49],
        [x + 0.37, y - 0.25, 0.49],
        [x + 0.37, y, 0.78],
        [x - 0.37, y, 0.78],
      ],
      c,
    );
    face(
      [
        [x - 0.37, y, 0.78],
        [x + 0.37, y, 0.78],
        [x + 0.37, y + 0.25, 0.49],
        [x - 0.37, y + 0.25, 0.49],
      ],
      shade(c, 0.84),
    );
    face(
      [
        [x + 0.37, y - 0.25, 0.49],
        [x + 0.37, y, 0.78],
        [x + 0.37, y + 0.25, 0.49],
      ],
      '#edddbb',
    );
  } else if (type === 3) {
    // stepped roof and a watch bell
    block(x - 0.27, y - 0.27, 0.54, 0.54, z, 0.3, '#d9c9a5');
    block(x - 0.33, y - 0.33, 0.66, 0.66, 0.39, 0.1, c);
    block(x - 0.16, y - 0.16, 0.32, 0.32, 0.49, 0.21, '#e8d9b5');
    crown(x, y, 0.27, 0.7, 0.28, c);
  } else {
    block(x - 0.24, y - 0.24, 0.48, 0.48, z, 0.53, '#d6c096');
    for (const dx of [-0.25, 0.12])
      for (const dy of [-0.25, 0.12]) block(x + dx, y + dy, 0.13, 0.13, 0.62, 0.12, c);
    block(x - 0.07, y - 0.07, 0.14, 0.14, 0.62, 0.18, c);
  }
  // Door, threshold and a warm pair of windows on the front elevation.
  if (type !== 0) {
    const front = [0, 0.245, 0.205, 0.275, 0.245][type];
    face(
      [
        [x - 0.07, y + front, 0.1],
        [x + 0.055, y + front, 0.1],
        [x + 0.055, y + front, 0.27],
        [x - 0.07, y + front, 0.27],
      ],
      '#705b45',
    );
    face(
      [
        [x + 0.12, y + front, 0.26],
        [x + 0.18, y + front, 0.26],
        [x + 0.18, y + front, 0.34],
        [x + 0.12, y + front, 0.34],
      ],
      '#f8dda0',
    );
    block(x - 0.12, y + front, 0.24, 0.1, 0.09, 0.035, '#bc9f77');
  }
  // Heraldic flag carries a slug-derived length, hue and stripe.
  const mast = 0.85 + (h % 6) * 0.025;
  block(x - 0.03, y - 0.03, 0.035, 0.035, 0.52, mast - 0.32, '#785e42');
  const top = mast + 0.2,
    width = 0.16 + ((h >>> 11) % 6) * 0.023;
  face(
    [
      [x, y, top],
      [x + width, y, top],
      [x + width * 0.8, y, top - 0.07],
      [x + width, y, top - 0.13],
      [x, y, top - 0.13],
    ],
    c,
  );
}
export function emblem(slug) {
  const el = document.createElement('canvas');
  el.width = 80;
  el.height = 80;
  el.className = 'emblem';
  el.setAttribute('aria-hidden', 'true');
  const ctx = el.getContext('2d');
  if (!ctx) return el;
  const n = hash(slug);
  ctx.fillStyle = ['#e7edd9', '#efe1c8', '#dce8e2', '#e5e1e7'][n % 4];
  ctx.fillRect(0, 0, 80, 80);
  const p = painter(ctx, 39, 53, 38);
  landmark(p, 0, 0, slug);
  return el;
}
export function drawPlot(p, x, y, plot, palette, turn = 0, phase = 0) {
  const offset = 0.045,
    unit = 0.91 / 16;
  p.block(x + offset, y + offset, 0.91, 0.91, 0, 0.042, '#b6bd86');
  const lit = new Set((plot.lights ?? []).map(([a, b]) => a + 16 * b));
  for (let sum = 0; sum <= 30; sum++)
    for (let i = Math.max(0, sum - 15); i <= Math.min(15, sum); i++) {
      const j = sum - i;
      let a = i,
        b = j;
      for (let t = 0; t < turn; t++) [a, b] = [b, 15 - a];
      const c = plot.cells[b][a],
        v = +plot.heights[b][a] * unit * 0.96;
      const px = x + offset + i * unit,
        py = y + offset + j * unit;
      p.block(px, py, unit * 1.01, unit * 1.01, 0.042, v, palette[c].hex);
      if (c === 'w' && (i * 3 + j * 7 + phase) % 17 === 0)
        p.tile(px + 0.006, py + 0.014, unit * 0.58, unit * 0.17, 0.044 + v, '#a3d5cc');
      if (lit.has(a + b * 16)) p.tile(px + 0.012, py + 0.012, unit * 0.62, unit * 0.62, 0.044 + v, '#f7da82');
    }
}
export function detailPlot(canvas, plot, palette, turn) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.clientWidth || 400,
    h = canvas.clientHeight || 204,
    r = Math.min(2, devicePixelRatio);
  canvas.width = w * r;
  canvas.height = h * r;
  ctx.scale(r, r);
  const s = Math.min(w * 0.37, h * 0.7),
    p = painter(ctx, w * 0.5, h * 0.57 - s * 0.37, s);
  p.block(0.015, 0.015, 0.97, 0.97, -0.08, 0.11, '#aa986f');
  drawPlot(p, 0, 0, plot, palette, turn);
}
export function plaza(p) {
  const x = 5,
    y = 5;
  p.block(x + 0.04, y + 0.04, 1.92, 1.92, 0, 0.06, '#d3c3a1');
  p.tile(x + 0.15, y + 0.15, 1.7, 1.7, 0.061, '#eee0b8');
  for (const offset of [0.17, 0.44, 1.48, 1.74]) {
    p.tile(x + offset, y + 0.15, 0.025, 1.7, 0.062, '#d5c6a2');
    p.tile(x + 0.15, y + offset, 1.7, 0.025, 0.062, '#d5c6a2');
  }
  p.pine(5.3, 5.3, 0.65);
  p.pine(6.67, 5.28, 0.69);
  p.pine(5.28, 6.68, 0.68);
  // A stepped public clock with a copper spire and four bright faces.
  p.block(5.57, 5.57, 0.86, 0.86, 0.06, 0.12, '#bcaa82');
  p.block(5.66, 5.66, 0.68, 0.68, 0.18, 0.17, '#e2d2aa');
  p.block(5.75, 5.75, 0.5, 0.5, 0.35, 0.65, '#e6d6ad');
  p.block(5.71, 5.71, 0.58, 0.58, 0.96, 0.09, '#997953');
  p.block(5.78, 5.78, 0.44, 0.44, 1.05, 0.28, '#c49859');
  const ctx = p.ctx;
  for (const point of [
    [6.01, 6.225, 1.19],
    [6.225, 6.01, 1.19],
  ]) {
    const [cx, cy] = p.pos(...point);
    ctx.fillStyle = '#fcf3ca';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 0.086 * p.scale, 0.095 * p.scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#534e3d';
    ctx.fillRect(cx - 1, cy - 0.057 * p.scale, 1.2, 0.063 * p.scale);
    ctx.fillRect(cx, cy, 0.041 * p.scale, 1.3);
  }
  p.crown(6, 6, 0.33, 1.33, 0.38, '#688778');
  p.block(5.98, 5.98, 0.04, 0.04, 1.71, 0.17, '#cc9f4d');
  p.pine(6.7, 6.7, 0.48);
}
