/* ==========================================================================
   Scope-style thrust plot: sweep-in capture, cursor readout with running
   impulse, average line and peak marker.
   ========================================================================== */
import { reduceMotion, onVisible, coarsePointer } from './util.js';

export async function initScope(el) {
  if (el.dataset.init) return; el.dataset.init = '1';
  let data;
  try { data = await (await fetch(el.dataset.scope)).json(); } catch { return; }
  const pts = data.points;
  const cv = document.createElement('canvas');
  const read = document.createElement('div'); read.className = 'scope-read'; read.setAttribute('aria-hidden', 'true');
  const IDLE = `<b>CH1</b> thrust · ${coarsePointer ? 'drag across' : 'hover'} to inspect`;
  read.innerHTML = IDLE;
  el.append(cv, read);
  const ctx = cv.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const T = 1.8, F = 350;
  const M = { l: 46, r: 14, t: 18, b: 40 };
  // running impulse (trapezoid)
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + (pts[i][0] - pts[i - 1][0]) * (pts[i][1] + pts[i - 1][1]) / 2);
  const peak = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
  let W = 0, H = 0, sweep = reduceMotion ? 1 : 0, cursor = null, raf = 0;

  const X = t => M.l + (t / T) * (W - M.l - M.r);
  const Y = f => H - M.b - (f / F) * (H - M.t - M.b);

  function resize() {
    const r = cv.getBoundingClientRect();
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    draw();
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // grid
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    for (let f = 0; f <= F; f += 50) {
      const y = Math.round(Y(f)) + 0.5;
      ctx.strokeStyle = f === 0 ? 'rgba(160,185,230,0.28)' : 'rgba(160,185,230,0.09)';
      ctx.setLineDash(f === 0 ? [] : [2, 4]);
      ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(W - M.r, y); ctx.stroke();
      ctx.fillStyle = 'rgba(160,175,200,0.6)'; ctx.textAlign = 'right';
      ctx.fillText(String(f), M.l - 8, y);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let t = 0; t <= T + 1e-6; t += 0.2) {
      const x = Math.round(X(t)) + 0.5;
      ctx.strokeStyle = t === 0 ? 'rgba(160,185,230,0.28)' : 'rgba(160,185,230,0.09)';
      ctx.setLineDash(t === 0 ? [] : [2, 4]);
      ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, H - M.b); ctx.stroke();
      ctx.fillStyle = 'rgba(160,175,200,0.6)';
      ctx.fillText(t.toFixed(1), x, H - M.b + 7);
    }
    ctx.setLineDash([]);
    ctx.save(); ctx.translate(12, (M.t + H - M.b) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(160,175,200,0.5)'; ctx.fillText('THRUST (N)', 0, 0); ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillStyle = 'rgba(160,175,200,0.5)'; ctx.fillText('TIME (s)', (M.l + W - M.r) / 2, H - 4);

    const tMax = sweep * T;
    const vis = pts.filter(p => p[0] <= tMax);
    if (vis.length > 1) {
      // fill
      const g = ctx.createLinearGradient(0, Y(F), 0, Y(0));
      g.addColorStop(0, 'rgba(255,184,28,0.22)'); g.addColorStop(1, 'rgba(255,184,28,0)');
      ctx.beginPath(); ctx.moveTo(X(vis[0][0]), Y(0));
      for (const p of vis) ctx.lineTo(X(p[0]), Y(p[1]));
      ctx.lineTo(X(vis[vis.length - 1][0]), Y(0)); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
      // glow + trace
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (const [w, c] of [[6, 'rgba(255,184,28,0.12)'], [3, 'rgba(255,184,28,0.25)'], [1.6, '#ffc94a']]) {
        ctx.beginPath(); vis.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))));
        ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke();
      }
      if (sweep < 1) {
        const h = vis[vis.length - 1];
        const rg = ctx.createRadialGradient(X(h[0]), Y(h[1]), 0, X(h[0]), Y(h[1]), 16);
        rg.addColorStop(0, 'rgba(255,230,160,1)'); rg.addColorStop(1, 'rgba(255,184,28,0)');
        ctx.fillStyle = rg; ctx.fillRect(X(h[0]) - 16, Y(h[1]) - 16, 32, 32);
      }
    }
    if (sweep >= 1) {
      // average line
      ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(141,179,255,0.55)'; ctx.lineWidth = 1;
      const ya = Math.round(Y(data.avg)) + 0.5;
      ctx.beginPath(); ctx.moveTo(M.l, ya); ctx.lineTo(W - M.r, ya); ctx.stroke(); ctx.setLineDash([]);
      // under the line at the left, where the trace sits well above the average
      chip(`AVG ${data.avg.toFixed(0)} N`, M.l + 16, ya + 5, 'left', 'rgba(141,179,255,0.9)');
      // peak
      const px = X(peak[0]), py = Y(peak[1]);
      ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fillStyle = '#06080d'; ctx.fill(); ctx.strokeStyle = '#ffb81c'; ctx.lineWidth = 1.6; ctx.stroke();
      const pl = `PEAK ${data.peak.toFixed(1)} N`, right = px + 10 + ctx.measureText(pl).width + 8 < W - M.r;
      chip(pl, right ? px + 10 : px - 10, Math.max(2, py - 18), right ? 'left' : 'right', '#ffd36b');
      // burn bracket
      const yb = H - M.b - 8, x0 = X(0), x1 = X(data.burn);
      ctx.strokeStyle = 'rgba(255,184,28,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, yb - 4); ctx.lineTo(x0, yb); ctx.lineTo(x1, yb); ctx.lineTo(x1, yb - 4); ctx.stroke();
      ctx.fillStyle = 'rgba(255,211,107,0.8)'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(`BURN ${data.burn.toFixed(2)} s`, (x0 + x1) / 2, yb - 3);
    }
    if (cursor !== null && sweep >= 1) {
      const p = pts[cursor];
      const x = Math.round(X(p[0])) + 0.5, y = Y(p[1]);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, H - M.b); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = '#ffb81c'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,184,28,0.4)'; ctx.stroke();
    }
  }

  // label on a dark plate so the trace never hides it; y is the top edge
  function chip(text, x, y, align, color) {
    ctx.font = '600 10px "JetBrains Mono", monospace';
    const w = ctx.measureText(text).width + 8, x0 = align === 'right' ? x - w : x;
    ctx.fillStyle = 'rgba(5,7,11,0.82)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, y, w, 15, 3) : ctx.rect(x0, y, w, 15); ctx.fill();
    ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x0 + 4, y + 8);
    ctx.font = '500 10px "JetBrains Mono", monospace';
  }

  function nearest(clientX) {
    const r = cv.getBoundingClientRect();
    const t = ((clientX - r.left) - M.l) / (W - M.l - M.r) * T;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] < t) lo = m; else hi = m; }
    return Math.abs(pts[lo][0] - t) < Math.abs(pts[hi][0] - t) ? lo : hi;
  }
  el.addEventListener('pointermove', e => {
    if (sweep < 1) return;
    cursor = nearest(e.clientX);
    const p = pts[cursor];
    read.innerHTML = `t <b>${p[0].toFixed(3)} s</b> · F <b>${p[1].toFixed(1)} N</b> · ∫F dt <b>${cum[cursor].toFixed(1)} N·s</b>`;
    draw();
  });
  // touch keeps the last reading after the finger lifts
  el.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse') return; cursor = null; read.innerHTML = IDLE; draw(); });

  new ResizeObserver(resize).observe(el);
  resize();
  if (!reduceMotion) {
    onVisible(el, () => {
      const t0 = performance.now();
      const step = now => {
        sweep = Math.min(1, (now - t0) / 1700);
        draw();
        if (sweep < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.4 });
  }
}
