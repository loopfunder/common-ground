import { painter, hash, drawPlot, plaza, landmark } from './drawing.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const field = ['#bbcd94', '#b4c989', '#c4d39c', '#b7cb8f', '#bed095'];
function perimeter(i, n) {
  const v = ((i + 0.5) * 52) / n;
  if (v < 13) return [v - 0.5, -0.74];
  if (v < 26) return [12.74, v - 13 - 0.5];
  if (v < 39) return [12.5 - (v - 26), 12.74];
  return [-0.74, 12.5 - (v - 39)];
}
function pad(p, x, y, seed, active) {
  const grass = field[seed % field.length];
  p.tile(x + 0.025, y + 0.025, 0.95, 0.95, 0, grass);
  const ctx = p.ctx;
  // A survey stake and a little patch of wildflowers leave most of the lot open.
  const stakeX = x + 0.12 + (seed % 5) * 0.1,
    stakeY = y + 0.17 + ((seed >>> 4) % 4) * 0.12;
  p.block(stakeX, stakeY, 0.027, 0.027, 0, 0.065, '#b09f67');
  for (let i = 0; i < 4; i++) {
    const tx = x + 0.12 + ((seed >>> (i * 3)) % 16) * 0.048,
      ty = y + 0.14 + ((seed >>> (7 + i * 3)) % 15) * 0.048;
    p.tile(tx, ty, 0.068, 0.031, 0.001, i === 0 ? '#e7dfa4' : '#94b378');
  }
  // Boundary plantings and grass clumps give each unclaimed lot a different silhouette.
  if (seed % 6 === 0) p.pine(x + 0.16, y + 0.17, 0.25 + (seed % 3) * 0.07);
  else if (seed % 3 === 0) {
    for (let k = 0; k < 3; k++)
      p.block(x + 0.13 + k * 0.065, y + 0.15, 0.075, 0.07, 0, 0.05 + (k % 2) * 0.04, '#89a66c');
  }
  if (active) {
    ctx.strokeStyle = '#344f36';
    ctx.lineWidth = 1.7;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    [
      [0.04, 0.04],
      [0.96, 0.04],
      [0.96, 0.96],
      [0.04, 0.96],
    ].forEach(([a, b], i) => ctx[i ? 'lineTo' : 'moveTo'](...p.pos(x + a, y + b, 0.015)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
function ocean(ctx, w, h, time) {
  const grad = ctx.createLinearGradient(0, 0, w * 0.24, h);
  grad.addColorStop(0, '#c6ded0');
  grad.addColorStop(0.5, '#a9d2c4');
  grad.addColorStop(1, '#8cbeb3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Broken ripples give the map scale while keeping the sea quiet.
  for (let row = 0; row < h / 23; row++)
    for (let col = 0; col < w / 39 + 1; col++) {
      const n = hash(row + ',' + col);
      if (n % 4 === 0) continue;
      const x = col * 39 + (n % 20) + Math.sin(time * 0.001 + row) * 2,
        y = row * 23 + ((n >>> 6) % 14);
      ctx.strokeStyle = n % 3 ? '#d2e5d680' : '#82b6aa57';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 4, y + 1);
      ctx.lineTo(x + 8 + (n % 9), y);
      ctx.stroke();
    }
}
export function mountWorld(canvas, callbacks) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let model = null,
    districts = [],
    objects = [],
    view,
    day = 'cycle',
    zoom = 1,
    panX = 0,
    panY = 0,
    selected = null;
  let w = 0,
    h = 0,
    last = 0,
    frame = 0,
    dirty = true,
    hits = [];
  const start = performance.now(),
    sprites = new Map();
  let active = false;
  function collect() {
    if (!model) return;
    const built = new Map(model.plots.map((p) => [p.id, p]));
    objects = model.lots.map((l) => ({ ...l, plot: built.get(l.id), type: 'lot' }));
    objects.push({ x: 5.5, y: 5.5, type: 'plaza' });
    districts.forEach((district, i) => {
      const [x, y] = perimeter(i, districts.length);
      objects.push({ x: x - 0.5, y: y - 0.5, type: 'district', district });
    });
    objects.sort((a, b) => a.x + a.y - b.x - b.y);
  }
  function lotSprite(p, obj, phase) {
    const key = obj.id + ':' + phase;
    if (!sprites.has(key)) {
      const s = document.createElement('canvas');
      s.width = 304;
      s.height = 266;
      drawPlot(painter(s.getContext('2d'), 152, 92, 147), 0, 0, obj.plot, model.palette, 0, phase);
      sprites.set(key, s);
    }
    const [x, y] = p.pos(obj.x, obj.y);
    const k = p.scale / 147;
    ctx.drawImage(sprites.get(key), x - 152 * k, y - 92 * k, 304 * k, 266 * k);
  }
  function terrain(p) {
    // The raised island has a pale beach, exposed strata and a perimeter promenade.
    p.block(-1.42, -1.42, 14.84, 14.84, -0.45, 0.08, '#d5dabc');
    p.block(-1.35, -1.35, 14.7, 14.7, -0.37, 0.12, '#b39d76');
    p.block(-1.31, -1.31, 14.62, 14.62, -0.25, 0.14, '#bfa981');
    p.block(-1.29, -1.29, 14.58, 14.58, -0.11, 0.11, '#a7bc83');
    for (let i = 0; i < 46; i++) {
      const a = -1.27 + i * 0.316,
        z = -0.12 - (i % 4) * 0.024;
      p.block(a, 13.298, 0.21, 0.008, z, 0.032, '#cdb590');
      p.block(13.298, a, 0.008, 0.21, z, 0.032, '#a48f70');
    }
    p.tile(-0.91, -0.91, 13.82, 13.82, 0.001, '#ddd0a9');
    p.tile(-0.48, -0.48, 12.96, 12.96, 0.002, '#aac088');
    p.tile(-0.04, -0.04, 12.08, 12.08, 0.003, '#d7cfaa');
    // Wooden landings and small offshore outcrops break up the straight sea wall.
    for (const [x, y] of [
      [13.45, 3.1],
      [3.1, 13.46],
      [9.3, 13.5],
      [-1.76, 4.2],
    ]) {
      p.block(x, y, 0.48, 0.29, -0.45, 0.13, '#c6c3a5');
      p.block(x + 0.1, y + 0.03, 0.21, 0.17, -0.32, 0.11, '#a9b7a1');
    }
    for (let j = 0; j < 9; j++) p.block(3.9, 13.12 + j * 0.13, 0.63, 0.118, -0.24, 0.09, '#ad926e');
    for (const x of [3.92, 4.45]) p.block(x, 14.12, 0.075, 0.08, -0.4, 0.39, '#826e51');
  }
  function draw(time = last) {
    if (!model || !w || !h) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const s = Math.min(w / 32.5, h / 15.7) * zoom;
    view = painter(ctx, w / 2 + panX, h * 0.49 - 5.64 * s + panY, s);
    const p = view;
    hits = [];
    ocean(ctx, w, h, reduced.matches ? 0 : time);
    terrain(p);
    const phase = reduced.matches ? 0 : Math.floor(time / 850) % 3;
    const shade =
      day === 'night'
        ? 0.64
        : day === 'day' || reduced.matches
          ? 0
          : Math.max(0, -Math.cos(((time - start) * 2 * Math.PI) / 150000)) * 0.64;
    const edges = [];
    for (let side = 0; side < 4; side++)
      for (let i = 0; i < 14; i++) {
        const a = -0.75 + i;
        const [x, y] = [
          [-1.12, a],
          [a, -1.12],
          [13.12, a],
          [a, 13.12],
        ][side];
        if (i % 5 !== 2) edges.push({ x: x - 0.5, y: y - 0.5, type: 'trees', seed: side * 21 + i });
      }
    const ordered = [...objects, ...edges].sort((a, b) => a.x + a.y - b.x - b.y);
    for (const obj of ordered) {
      const { x, y } = obj;
      if (obj.type === 'trees') {
        p.pine(x + 0.45, y + 0.52, 0.36 + (obj.seed % 4) * 0.09);
        if (obj.seed % 3 === 0) p.pine(x + 0.65, y + 0.38, 0.34);
      } else if (obj.type === 'plaza') plaza(p);
      else if (obj.type === 'district') {
        landmark(p, x + 0.5, y + 0.5, obj.district.slug);
        const [cx, cy] = p.pos(x + 0.5, y + 0.5, 0.32);
        hits.push({ obj, cx, cy, dx: s * 0.68, dy: s * 0.85 });
      } else {
        if (obj.plot) lotSprite(p, obj, phase);
        else pad(p, x, y, hash(obj.id), obj.id === selected?.id);
      }
    }
    if (shade > 0) {
      ctx.fillStyle = 'rgba(19,35,75,' + shade + ')';
      ctx.fillRect(0, 0, w, h);
      for (const o of objects)
        if (o.plot)
          for (const [a, b] of o.plot.lights ?? []) {
            const unit = 0.91 / 16;
            const [cx, cy] = p.pos(
              o.x + 0.045 + (a + 0.5) * unit,
              o.y + 0.045 + (b + 0.5) * unit,
              0.05 + o.plot.heights[b][a] * unit * 0.96,
            );
            const r = Math.max(2, s * 0.14),
              g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
            g.addColorStop(0, 'rgba(255,231,155,' + Math.min(1, shade * 2) + ')');
            g.addColorStop(1, 'rgba(255,216,106,0)');
            ctx.fillStyle = g;
            ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
          }
    }
    const [cx, cy] = p.pos(6, 6, 1.93);
    if (!selected) {
      ctx.save();
      ctx.font = '600 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#254739';
      ctx.fillRect(cx - 50, cy - 21, 100, 18);
      ctx.fillStyle = '#f6f4d9';
      ctx.fillText('CENTRAL PLAZA', cx, cy - 8);
      ctx.strokeStyle = '#365743';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3);
      ctx.lineTo(cx, cy + 3);
      ctx.stroke();
      ctx.restore();
    }
    if (selected?.type === 'lot' && selected.plot) {
      const [hx, hy] = p.pos(selected.x + 0.5, selected.y + 0.5, 0.57);
      ctx.fillStyle = '#f4c34e';
      ctx.beginPath();
      ctx.arc(hx, hy, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    const display =
      shade > 0.28 ? 'Night' : day === 'day' ? 'Day · fixed' : day === 'cycle' ? 'Daylight' : 'Night';
    callbacks.sky(display);
    dirty = false;
  }
  function resize() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    draw();
  }
  function tick(t) {
    last = t;
    if (active && !document.hidden && (dirty || (!reduced.matches && t - frame > 490))) {
      draw(t);
      frame = t;
    }
    requestAnimationFrame(tick);
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting;
    dirty = true;
  }).observe(canvas);
  requestAnimationFrame(tick);
  function hit(px, py) {
    if (!view) return null;
    for (const h of hits.toReversed())
      if (Math.abs(px - h.cx) / h.dx + Math.abs(py - h.cy) / h.dy < 1.3) return h.obj;
    const [ox, oy] = view.pos(0, 0),
      a = (px - ox) / view.scale,
      b = (py - oy) / (0.47 * view.scale);
    const x = Math.floor((a + b) / 2),
      y = Math.floor((b - a) / 2);
    return objects.find((o) => o.type === 'lot' && o.x === x && o.y === y) ?? null;
  }
  function choose(obj) {
    selected = obj;
    callbacks.hover(obj);
    dirty = true;
  }
  function magnify(f, before, after = before) {
    const next = clamp(zoom * f, 0.65, 5);
    if (before) {
      const ox = w / 2, oy = h * 0.49;
      panX = (panX + ox - before[0]) * (next / zoom) + after[0] - ox;
      panY = (panY + oy - before[1]) * (next / zoom) + after[1] - oy;
    }
    zoom = next;
    pan();
    callbacks.zoom(Math.round(zoom * 100));
    draw();
  }
  function pan() {
    const limit = (view?.scale ?? 32) * 15;
    panX = clamp(panX, -limit, limit);
    panY = clamp(panY, -limit, limit);
  }
  function home() {
    zoom = 1;
    panX = 0;
    panY = 0;
    choose(null);
    callbacks.zoom(100);
    draw();
  }
  const pointers = new Map();
  let dragged = false,
    origin = null;
  const coords = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const pinch = () => {
    const [a, b] = pointers.values();
    return {
      distance: Math.hypot(a[0] - b[0], a[1] - b[1]),
      center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    };
  };
  canvas.onpointerdown = (e) => {
    if (pointers.size >= 2) return;
    const pt = coords(e);
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, pt);
    if (pointers.size === 1) {
      origin = pt;
      dragged = false;
    } else dragged = true;
  };
  canvas.onpointermove = (e) => {
    const pt = coords(e),
      prev = pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse') choose(hit(...pt));
      return;
    }
    const before = pointers.size === 2 ? pinch() : null;
    pointers.set(e.pointerId, pt);
    if (before) {
      const after = pinch();
      magnify(before.distance ? after.distance / before.distance : 1, before.center, after.center);
      return;
    }
    if (Math.hypot(pt[0] - origin[0], pt[1] - origin[1]) > 4) dragged = true;
    if (dragged) {
      panX += pt[0] - prev[0];
      panY += pt[1] - prev[1];
      pan();
      choose(null);
      draw();
    }
  };
  canvas.onpointerup = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (!dragged) {
      const obj = hit(...coords(e));
      choose(obj);
      if (obj) callbacks.open(obj);
    }
  };
  canvas.onpointercancel = (e) => {
    pointers.delete(e.pointerId);
    dragged = true;
  };
  canvas.onpointerleave = () => {
    if (!pointers.size) choose(null);
  };
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      magnify(Math.exp(-clamp(e.deltaY, -200, 200) * 0.002), coords(e));
    },
    { passive: false },
  );
  canvas.onfocus = () => {
    if (!selected) choose(objects.find((o) => o.id === 'p001'));
  };
  canvas.onblur = () => choose(null);
  canvas.onkeydown = (e) => {
    if (e.key === 'Home') {
      home();
      e.preventDefault();
      return;
    }
    if (['+', '=', '-'].includes(e.key)) {
      magnify(e.key === '-' ? 0.82 : 1.22);
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter' && selected) {
      e.preventDefault();
      callbacks.open(selected);
      return;
    }
    const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!delta || !view) return;
    e.preventDefault();
    let { x, y } = selected?.type === 'lot' ? selected : { x: 4, y: 5 };
    do {
      x += delta[0];
      y += delta[1];
    } while ([5, 6].includes(x) && [5, 6].includes(y));
    const obj = objects.find((o) => o.type === 'lot' && o.x === x && o.y === y);
    if (!obj) return;
    choose(obj);
    const [cx, cy] = view.pos(x + 0.5, y + 0.5);
    if (cx < 35 || cx > w - 35 || cy < 35 || cy > h - 35) {
      panX += w / 2 - cx;
      panY += h / 2 - cy;
    }
    draw();
  };
  return {
    setModel(value) {
      model = value;
      sprites.clear();
      collect();
      resize();
    },
    setDistricts(value) {
      districts = value;
      collect();
      draw();
    },
    zoom: magnify,
    home,
    sky() {
      day = day === 'cycle' ? 'night' : day === 'night' ? 'day' : 'cycle';
      draw();
      return day;
    },
  };
}
