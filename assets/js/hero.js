/* ==========================================================================
   Hero: a generative PCB. ICs with buses, 45° routed traces, vias and live
   "signals" running along the copper. The cursor works like an EDA
   crosshair, snapping to the grid and lighting nearby copper.
   ========================================================================== */
import { reduceMotion, finePointer } from './util.js';

const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const GRID_MM = 0.635;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));

export function initHero(canvas) {
  if (!canvas || canvas.dataset.init) return;
  canvas.dataset.init = '1';
  const hero = canvas.closest('.hero');
  const ctx = canvas.getContext('2d');
  const coordX = hero.querySelector('[data-coord="x"]');
  const coordY = hero.querySelector('[data-coord="y"]');
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);

  let W = 0, H = 0, G = 22, traces = [], vias = [], ics = [], staticCv, brightCv, pulses = [], flashes = [], hash = new Map();
  let mouse = null, running = false, visible = true, raf = 0, last = 0, introT = 0, introDur = reduceMotion ? 0 : 1.6;
  const glow = sprite(26, 'rgba(255,200,90,1)');
  const glowB = sprite(26, 'rgba(120,170,255,1)');
  const mask = document.createElement('canvas'), mctx = mask.getContext('2d');
  const R = 190; mask.width = mask.height = Math.ceil(R * 2 * dpr);
  const spot = (() => { const c = document.createElement('canvas'); c.width = c.height = mask.width; const g = c.getContext('2d'); const r = g.createRadialGradient(c.width / 2, c.height / 2, 0, c.width / 2, c.height / 2, c.width / 2); r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.45, 'rgba(0,0,0,0.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, c.width, c.height); return c; })();

  function sprite(size, color) {
    const c = document.createElement('canvas'); c.width = c.height = size * 2;
    const g = c.getContext('2d'); const r = g.createRadialGradient(size, size, 0, size, size, size);
    r.addColorStop(0, color); r.addColorStop(0.25, color.replace(',1)', ',0.55)')); r.addColorStop(1, color.replace(',1)', ',0)'));
    g.fillStyle = r; g.fillRect(0, 0, size * 2, size * 2); return c;
  }

  /* ------------------------------------------------------------ layout */
  function generate() {
    const rect = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(rect.width)); H = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    G = W < 700 ? 18 : W < 1200 ? 21 : 23;
    const cols = Math.ceil(W / G) + 1, rows = Math.ceil(H / G) + 1;
    const occ = new Uint8Array(cols * rows);
    const inb = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;
    const isFree = (x, y) => inb(x, y) && !occ[y * cols + x];
    const mark = (x, y) => { if (inb(x, y)) occ[y * cols + x] = 1; };
    traces = []; vias = []; ics = [];

    // --- ICs with pins + buses
    const icDefs = W < 700
      ? [{ fx: 0.78, fy: 0.80, w: 5, h: 5, sides: [2, 4, 6], label: 'U1' }]
      : [
        { fx: 0.80, fy: 0.34, w: 7, h: 7, sides: [0, 2, 4, 6], label: 'U1' },
        { fx: 0.90, fy: 0.76, w: 6, h: 3, sides: [2, 6], label: 'U2' },
        { fx: 0.60, fy: 0.86, w: 4, h: 4, sides: [0, 4, 6], label: 'U3' },
      ];
    for (const d of icDefs) {
      const x0 = Math.round(d.fx * cols - d.w / 2), y0 = Math.round(d.fy * rows - d.h / 2);
      const ic = { x: x0, y: y0, w: d.w, h: d.h, label: d.label, pins: [] };
      for (let y = y0 - 1; y <= y0 + d.h + 1; y++) for (let x = x0 - 1; x <= x0 + d.w + 1; x++) mark(x, y);
      ics.push(ic);
      for (const side of d.sides) {
        const n = side === 0 || side === 4 ? d.h - 1 : d.w - 1;
        const pins = [];
        for (let i = 0; i < n; i++) {
          if (side === 0) pins.push([x0 + d.w + 1, y0 + 1 + i]);
          if (side === 4) pins.push([x0 - 1, y0 + 1 + i]);
          if (side === 2) pins.push([x0 + 1 + i, y0 + d.h + 1]);
          if (side === 6) pins.push([x0 + 1 + i, y0 - 1]);
        }
        ic.pins.push(...pins.map(p => ({ p, side })));
        bus(pins, side);
      }
    }

    function bus(pins, dir) {
      // centreline from the first pin, others offset to keep perfectly parallel 45° bends
      const n = pins.length;
      // which side of travel the other pins lie on: +1 = right (clockwise)
      const [dx, dy] = DIRS[dir];
      const [px, py] = [pins[1][0] - pins[0][0], pins[1][1] - pins[0][1]];
      const sideSign = Math.sign(dx * py - dy * px) || 1;
      const plan = [];
      let d = dir, total = 0;
      const segs = randi(2, 4);
      for (let i = 0; i < segs; i++) {
        const len = i === 0 ? randi(2, 4) : randi(3, 12);
        plan.push([d, len]); total += len;
        d = (d + (Math.random() < 0.5 ? 1 : 7)) % 8;
        if (d % 2 === 1 && i === segs - 1) break;
      }
      // build centre polyline (cell coords)
      const centre = [[pins[0][0], pins[0][1]]];
      for (const [dd, len] of plan) { const l = centre[centre.length - 1]; centre.push([l[0] + DIRS[dd][0] * len, l[1] + DIRS[dd][1] * len]); }
      const lines = [];
      for (let k = 0; k < n; k++) lines.push(offset(centre, k * sideSign));
      // clip all lines at the first collision (keep them aligned)
      let cut = Infinity;
      for (const ln of lines) {
        const L = sampleLen(ln);
        for (let s = 0.75; s <= L; s += 0.5) {
          const [x, y] = at(ln, s); const cx = Math.round(x), cy = Math.round(y);
          if (!inb(cx, cy) || occ[cy * cols + cx]) { cut = Math.min(cut, s / L); break; }
        }
      }
      for (const ln of lines) {
        const L = sampleLen(ln);
        const end = cut === Infinity ? L : Math.max(0, cut * L - 1.2);
        if (end < 1.5) continue;
        const pts = trim(ln, end);
        for (let s = 0; s <= end; s += 0.5) { const [x, y] = at(pts, s); mark(Math.round(x), Math.round(y)); }
        traces.push({ pts: pts.map(([x, y]) => [x * G, y * G]), w: 1.5, bus: true });
        const e = pts[pts.length - 1]; vias.push([e[0] * G, e[1] * G]);
      }
    }

    // --- random single traces
    const target = Math.round((cols * rows) / (W < 700 ? 34 : 26));
    let attempts = 0;
    while (traces.length < target && attempts++ < target * 12) {
      const x = randi(1, cols - 2), y = randi(1, rows - 2);
      if (!isFree(x, y)) continue;
      const t = walk(x, y, Math.random() < 0.65 ? (Math.random() < 0.5 ? 0 : 4) : randi(0, 7), randi(6, 34));
      if (t) traces.push(t);
    }
    function walk(x, y, d, maxLen) {
      const pts = [[x, y]]; mark(x, y);
      let seg = randi(2, 8), steps = 0;
      while (steps < maxLen) {
        if (seg <= 0) { d = (d + (Math.random() < 0.5 ? 1 : 7)) % 8; seg = randi(2, 10); }
        let ok = false;
        for (const turn of [0, 1, 7]) {
          const nd = (d + turn) % 8; const [dx, dy] = DIRS[nd];
          const nx = x + dx, ny = y + dy;
          if (!isFree(nx, ny)) continue;
          if (dx && dy && !isFree(x + dx, y) && !isFree(x, y + dy)) continue; // no crossing diagonals
          // keep one cell of clearance ahead to avoid hugging
          if (!isFree(nx + dx, ny + dy) && steps < maxLen - 1 && turn === 0 && Math.random() < 0.5) continue;
          if (turn) { d = nd; seg = randi(2, 9); }
          x = nx; y = ny; ok = true; break;
        }
        if (!ok) break;
        mark(x, y); pts.push([x, y]); seg--; steps++;
      }
      if (pts.length < 4) return null;
      const simple = simplify(pts);
      vias.push([simple[0][0] * G, simple[0][1] * G]);
      vias.push([simple[simple.length - 1][0] * G, simple[simple.length - 1][1] * G]);
      return { pts: simple.map(([a, b]) => [a * G, b * G]), w: 1.2 };
    }

    // precompute lengths + spatial hash for cursor lookups
    hash = new Map();
    traces.forEach((t, ti) => {
      t.len = []; let L = 0;
      for (let i = 1; i < t.pts.length; i++) { L += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1]); t.len.push(L); }
      t.L = L;
      for (let s = 0; s < L; s += 10) {
        const [x, y] = pointAt(t, s); const k = ((x / 48) | 0) + ',' + ((y / 48) | 0);
        if (!hash.has(k)) hash.set(k, []);
        hash.get(k).push([ti, s, x, y]);
      }
    });
    staticCv = paint('dim'); brightCv = paint('bright');
    pulses = []; flashes = [];
  }

  /* ------------------------------------------------------- geometry */
  function offset(pts, k) {
    if (!k) return pts.map(p => p.slice());
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)];
      const n1 = norm(i === 0 ? [c[0] - b[0], c[1] - b[1]] : [b[0] - a[0], b[1] - a[1]]);
      const n2 = norm(i === pts.length - 1 ? [b[0] - a[0], b[1] - a[1]] : [c[0] - b[0], c[1] - b[1]]);
      const p1 = [-n1[1], n1[0]], p2 = [-n2[1], n2[0]];
      const m = norm([p1[0] + p2[0], p1[1] + p2[1]]);
      const cos = m[0] * p1[0] + m[1] * p1[1];
      const s = -k / (cos || 1);
      out.push([b[0] + m[0] * s, b[1] + m[1] * s]);
    }
    return out;
  }
  function norm([x, y]) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
  function sampleLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
  function at(pts, s) {
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (s <= l || i === pts.length - 1) { const t = l ? Math.min(1, s / l) : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; }
      s -= l;
    }
    return pts[pts.length - 1];
  }
  function trim(pts, len) {
    const out = [pts[0]]; let s = 0;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (s + l >= len) { out.push(at([pts[i - 1], pts[i]], len - s)); return out; }
      s += l; out.push(pts[i]);
    }
    return out;
  }
  function simplify(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      const d1 = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])], d2 = [Math.sign(c[0] - b[0]), Math.sign(c[1] - b[1])];
      if (d1[0] !== d2[0] || d1[1] !== d2[1]) out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function pointAt(t, s) {
    const p = t.pts;
    let i = 0; while (i < t.len.length - 1 && t.len[i] < s) i++;
    const s0 = i ? t.len[i - 1] : 0, l = t.len[i] - s0 || 1, k = Math.max(0, Math.min(1, (s - s0) / l));
    return [p[i][0] + (p[i + 1][0] - p[i][0]) * k, p[i][1] + (p[i + 1][1] - p[i][1]) * k];
  }

  /* ---------------------------------------------------------- paint */
  function paint(mode) {
    const cv = document.createElement('canvas'); cv.width = canvas.width; cv.height = canvas.height;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    drawBoard(g, mode, 1);
    return cv;
  }
  function drawBoard(g, mode, progress) {
    const bright = mode === 'bright';
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = bright ? 'rgba(255,196,92,0.95)' : 'rgba(132,160,210,0.17)';
    for (const t of traces) {
      g.lineWidth = bright ? t.w + 0.4 : t.w;
      const L = t.L ?? Infinity;
      const lim = progress >= 1 ? Infinity : L * progress;
      g.beginPath(); g.moveTo(t.pts[0][0], t.pts[0][1]);
      if (lim === Infinity) for (let i = 1; i < t.pts.length; i++) g.lineTo(t.pts[i][0], t.pts[i][1]);
      else { let s = 0; for (let i = 1; i < t.pts.length; i++) { const l = t.len[i - 1] - s; if (t.len[i - 1] >= lim) { const [x, y] = pointAt(t, lim); g.lineTo(x, y); break; } g.lineTo(t.pts[i][0], t.pts[i][1]); s += l; } }
      g.stroke();
    }
    if (progress < 1) return;
    for (const [x, y] of vias) {
      g.beginPath(); g.arc(x, y, G * 0.16, 0, Math.PI * 2);
      g.fillStyle = '#06080d'; g.fill();
      g.lineWidth = bright ? 1.6 : 1.2; g.strokeStyle = bright ? 'rgba(255,196,92,0.95)' : 'rgba(150,175,220,0.26)'; g.stroke();
    }
    for (const ic of ics) {
      for (const { p, side } of ic.pins) {
        const [x, y] = [p[0] * G, p[1] * G];
        const horiz = side === 0 || side === 4;
        g.fillStyle = bright ? 'rgba(255,196,92,0.9)' : 'rgba(227,155,84,0.32)';
        if (horiz) g.fillRect(x - (side === 0 ? G * 0.95 : -G * 0.05), y - G * 0.17, G * 0.9, G * 0.34);
        else g.fillRect(x - G * 0.17, y - (side === 2 ? G * 0.95 : -G * 0.05), G * 0.34, G * 0.9);
      }
      const x = ic.x * G - G * 0.2, y = ic.y * G - G * 0.2, w = (ic.w + 0.4) * G, h = (ic.h + 0.4) * G;
      g.fillStyle = bright ? 'rgba(40,32,14,0.0)' : 'rgba(14,19,29,0.92)';
      g.strokeStyle = bright ? 'rgba(255,196,92,0.9)' : 'rgba(160,185,230,0.24)';
      g.lineWidth = 1.2; g.beginPath(); roundRect(g, x, y, w, h, 4); g.fill(); g.stroke();
      if (!bright) {
        g.beginPath(); g.arc(x + G * 0.6, y + G * 0.6, G * 0.14, 0, Math.PI * 2); g.fillStyle = 'rgba(160,185,230,0.3)'; g.fill();
        g.fillStyle = 'rgba(160,185,230,0.32)'; g.font = `500 ${Math.round(G * 0.5)}px "JetBrains Mono", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(ic.label, x + w / 2, y + h / 2);
      }
    }
  }
  function roundRect(g, x, y, w, h, r) { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  /* --------------------------------------------------------- pulses */
  function spawn(ti, s0 = 0, opts = {}) {
    const t = traces[ti]; if (!t || t.L < 40) return;
    const forward = opts.dir ?? (Math.random() < 0.5);
    const blue = Math.random() < 0.22;
    pulses.push({ t, s: forward ? s0 : t.L - s0, dir: forward ? 1 : -1, v: rand(170, 330) * (opts.boost || 1), tail: rand(60, 130), blue });
  }
  function spawnBus() {
    // a "data word": parallel pulses on one bus
    const busIdx = traces.map((t, i) => t.bus ? i : -1).filter(i => i >= 0);
    if (!busIdx.length) return;
    const start = busIdx[randi(0, busIdx.length - 1)];
    const dir = Math.random() < 0.7;
    for (let k = 0; k < 6; k++) { const i = start + k; if (traces[i] && traces[i].bus && Math.random() < 0.75) spawn(i, 0, { dir }); }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (!visible) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (introT < introDur) {
      introT += dt;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const k = 1 - Math.pow(1 - Math.min(1, introT / introDur), 3);
      drawBoard(ctx, 'dim', k);
      if (introT < introDur) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(staticCv, 0, 0);

    // cursor spotlight on copper
    if (mouse) {
      const mx = mouse.x * dpr, my = mouse.y * dpr, r = mask.width / 2;
      mctx.globalCompositeOperation = 'source-over';
      mctx.clearRect(0, 0, mask.width, mask.height);
      mctx.drawImage(spot, 0, 0);
      mctx.globalCompositeOperation = 'source-in';
      mctx.drawImage(brightCv, -(mx - r), -(my - r));
      ctx.globalAlpha = 0.75; ctx.drawImage(mask, mx - r, my - r); ctx.globalAlpha = 1;
    }

    // signals
    if (!reduceMotion) {
      if (pulses.length < (W < 700 ? 7 : 14) && Math.random() < dt * 5) spawn(randi(0, traces.length - 1));
      if (Math.random() < dt * 0.35) spawnBus();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.s += p.v * dt * p.dir;
      const t = p.t;
      const head = Math.max(0, Math.min(t.L, p.s));
      const tailS = Math.max(0, Math.min(t.L, p.s - p.tail * p.dir));
      if ((p.dir > 0 && tailS >= t.L) || (p.dir < 0 && tailS <= 0)) { pulses.splice(i, 1); continue; }
      if (!p.hit && ((p.dir > 0 && p.s >= t.L) || (p.dir < 0 && p.s <= 0))) { p.hit = true; flashes.push({ p: pointAt(t, head), a: 1, blue: p.blue }); }
      const [hx, hy] = pointAt(t, head), [tx, ty] = pointAt(t, tailS);
      const col = p.blue ? '120,170,255' : '255,190,70';
      const gr = ctx.createLinearGradient(tx, ty, hx, hy);
      gr.addColorStop(0, `rgba(${col},0)`); gr.addColorStop(1, `rgba(${col},0.95)`);
      ctx.strokeStyle = gr; ctx.lineWidth = t.w + 0.9;
      ctx.beginPath(); ctx.moveTo(tx, ty);
      // walk the polyline between tail and head so the glow follows the bends
      const a = Math.min(tailS, head), b = Math.max(tailS, head);
      const pts = [];
      for (let j = 0; j < t.len.length; j++) { const sj = t.len[j]; if (sj > a && sj < b) pts.push(t.pts[j + 1]); }
      if (p.dir < 0) pts.reverse();
      for (const q of pts) ctx.lineTo(q[0], q[1]);
      ctx.lineTo(hx, hy); ctx.stroke();
      if (!p.hit) ctx.drawImage(p.blue ? glowB : glow, hx - 13, hy - 13, 26, 26);
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]; f.a -= dt * 1.6;
      if (f.a <= 0) { flashes.splice(i, 1); continue; }
      ctx.globalAlpha = f.a;
      ctx.strokeStyle = f.blue ? 'rgb(120,170,255)' : 'rgb(255,190,70)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(f.p[0], f.p[1], G * 0.16 + (1 - f.a) * G * 0.7, 0, Math.PI * 2); ctx.stroke();
      ctx.drawImage(f.blue ? glowB : glow, f.p[0] - 16, f.p[1] - 16, 32, 32);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';

    // EDA crosshair, snapped to the grid
    if (mouse && finePointer) {
      const sx = Math.round(mouse.x / G) * G, sy = Math.round(mouse.y / G) * G;
      ctx.strokeStyle = 'rgba(255,184,28,0.10)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, sy + 0.5); ctx.lineTo(W, sy + 0.5); ctx.moveTo(sx + 0.5, 0); ctx.lineTo(sx + 0.5, H); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,184,28,0.9)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(sx - 7, sy + 0.5); ctx.lineTo(sx + 8, sy + 0.5); ctx.moveTo(sx + 0.5, sy - 7); ctx.lineTo(sx + 0.5, sy + 8); ctx.stroke();
    }
  }

  function nearest(x, y) {
    const cx = (x / 48) | 0, cy = (y / 48) | 0; let best = null, bd = 60 * 60;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = hash.get((cx + i) + ',' + (cy + j)); if (!arr) continue;
      for (const e of arr) { const d = (e[2] - x) ** 2 + (e[3] - y) ** 2; if (d < bd) { bd = d; best = e; } }
    }
    return best;
  }

  /* ---------------------------------------------------------- events */
  let lastSpawn = 0;
  hero.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    const snapX = Math.round(mouse.x / G), snapY = Math.round((H - mouse.y) / G);
    if (coordX) coordX.textContent = (snapX * GRID_MM).toFixed(2);
    if (coordY) coordY.textContent = (snapY * GRID_MM).toFixed(2);
    if (!reduceMotion && e.timeStamp - lastSpawn > 140) {
      const n = nearest(mouse.x, mouse.y);
      if (n) { lastSpawn = e.timeStamp; const t = traces[n[0]]; const fwd = Math.random() < 0.5; spawn(n[0], fwd ? n[1] : t.L - n[1], { dir: fwd }); }
    }
  }, { passive: true });
  hero.addEventListener('pointerleave', () => { mouse = null; });
  hero.addEventListener('click', e => {
    if (reduceMotion || e.target.closest('a, button')) return;
    const r = canvas.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
    for (let k = 0; k < 6; k++) { const n = nearest(x + rand(-40, 40), y + rand(-40, 40)); if (n) { const t = traces[n[0]]; spawn(n[0], n[1], { dir: true, boost: 1.6 }); spawn(n[0], t.L - n[1], { dir: false, boost: 1.6 }); } }
  });

  let lastW = 0, rT;
  const ro = new ResizeObserver(() => {
    const w = Math.round(canvas.getBoundingClientRect().width);
    const h = Math.round(canvas.getBoundingClientRect().height);
    // mobile URL-bar height changes shouldn't regenerate the board
    if (w === lastW && Math.abs(h - H) < 140 && staticCv) return;
    clearTimeout(rT); rT = setTimeout(() => { lastW = w; generate(); if (reduceMotion) still(); }, lastW ? 180 : 0);
  });
  ro.observe(canvas);

  function still() { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(staticCv, 0, 0); }

  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { threshold: 0 });
  io.observe(hero);
  document.addEventListener('visibilitychange', () => { if (document.hidden) visible = false; else visible = hero.getBoundingClientRect().bottom > 0; });

  lastW = Math.round(canvas.getBoundingClientRect().width);
  generate();
  if (reduceMotion) { still(); return; }
  running = true; raf = requestAnimationFrame(frame);
}
