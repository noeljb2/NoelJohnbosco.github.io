/* ==========================================================================
   Chapter openers. Each board gets one pinned, scroll-driven scene:
   the title gives way, the board rises edge-on and turns to face you,
   comes apart, and a few hairline callouts name the parts that matter.
   TSE V4 has no STEP export, so its scene is built from the renders.
   ========================================================================== */
import { gsap, ScrollTrigger } from '../vendor/libs.min.js';
import { $, reduceMotion, clamp, onVisible } from './util.js';

const seg = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
const inOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out = t => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const CFG = {
  tse: {
    kind: 'plate', pcb: 'assets/img/tse-board.webp', w: 913, h: 707, lid: 'assets/img/tse-case.webp',
    notes: [
      { x: 54.3, y: 49.4, d: 'U2', t: 'RP2350B', n: 'Runs the DAQ, the logger and the arm / fire logic.' },
      { x: 31.4, y: 30.9, d: 'U6', t: 'AD7190, 24-bit Σ-Δ', n: 'Load cell and pressure transducer.' },
      { x: 40.9, y: 16.6, d: 'U4_8V', t: 'LT3045', n: 'Ultra-low-noise rail for the analog front end.' },
      { x: 16.2, y: 63.0, d: 'Q4', t: 'Pyro channel', n: 'MOSFET igniter with continuity sense.' },
      { x: 71.1, y: 73.4, d: 'SX1262', t: 'LoRa radio', n: 'Telemetry and wireless ignition.' },
    ],
  },
  cm5: {
    kind: '3d', az: [-64, 24], el: [2, 33], pad: 0.6,
    notes: [
      { d: 'U1', t: 'Compute Module 5', n: 'Mates through two 100-pin board-to-board connectors.' },
      { d: 'J3', t: 'RJ45 MagJack', n: 'Impedance-controlled Ethernet MDI pairs.' },
      { d: 'J9', t: 'XT60 input', n: 'The 2S Li-ion side of the power mux.' },
      { d: 'J2', t: 'USB-C', n: 'The other power source, plus USB 2.0.' },
      { d: 'U2', t: 'TPS56339 buck', n: 'One of two bucks making 3V3 and 5 V.' },
    ],
  },
  bopit: {
    kind: '3d', az: [-58, 26], el: [2, 40], pad: 0.58,
    notes: [
      { d: 'X1', t: 'ESP32-S3', n: 'Runs the game loop.' },
      { d: 'U1', t: 'BNO055 IMU', n: '“Shake it”, with on-chip sensor fusion.' },
      { d: 'P1', t: '10 kΩ potentiometer', n: '“Twist it”, read by the ADC.' },
      { d: 'J4', t: 'Microphone header', n: '“Yell at it”: clock and data for a PDM mic.' },
      { d: 'U2', t: 'DFPlayer Mini', n: 'Voice prompts over UART.' },
      { d: 'J5', t: '18-pin FPC', n: 'The ILI9341 display, over SPI.' },
    ],
  },
};

export function initChapter(el) {
  if (el.dataset.init) return;
  el.dataset.init = '1';
  const key = el.dataset.chapter, cfg = CFG[key];
  if (!cfg) return;
  const hero = $('.chapter-hero', el), tag = $('.chapter-tag', el), visual = $('.chapter-visual', el);
  const notesEl = $('.chapter-notes', el), legend = $('.chapter-legend', el), cue = $('.chapter-cue', el);
  const isStatic = reduceMotion;
  if (isStatic) el.classList.add('is-static');

  /* ---------------------------------------------------------------- notes */
  notesEl.innerHTML = `<svg>${cfg.notes.map((n, i) => `<g class="nt" opacity="0"><path class="leader" pathLength="1" stroke-dashoffset="1"/><circle class="pin-ring" r="8"/><circle class="pin" r="3.5"/><text class="pin-num">${i + 1}</text></g>`).join('')}</svg>`
    + cfg.notes.map(n => `<div class="note"><b>${esc(n.d)}</b><strong>${esc(n.t)}</strong><span>${esc(n.n)}</span></div>`).join('');
  legend.innerHTML = cfg.notes.map((n, i) => `<li><b>${i + 1}</b><span><em>${esc(n.d)}</em> ${esc(n.t)}</span></li>`).join('');
  const groups = [...notesEl.querySelectorAll('.nt')];
  const labels = [...notesEl.querySelectorAll('.note')];
  const items = [...legend.children];

  /* ---------------------------------------------------------------- scene */
  let p = isStatic ? 1 : 0, viewer = null, fitBox = null, lift = null, plate = null, lid = null, anchors = [];

  if (cfg.kind === 'plate') {
    // hotspot percentages are measured on the full render; the board image is the cut-out crop
    const [cx, cy] = [n => (n.x * 9.54 - 16) / 9.13, n => (n.y * 7.70 - 47) / 7.07];
    visual.innerHTML = `<div class="chapter-plate-wrap"><img class="plate-case" src="${cfg.lid}" alt="" decoding="async" /><div class="chapter-plate"><img class="plate-pcb" src="${cfg.pcb}" alt="" width="${cfg.w}" height="${cfg.h}" decoding="async" />${cfg.notes.map(n => `<span class="anchor" style="left:${cx(n).toFixed(2)}%;top:${cy(n).toFixed(2)}%"></span>`).join('')}</div></div>`;
    plate = $('.chapter-plate', visual); lid = $('.plate-case', visual);
    anchors = [...visual.querySelectorAll('.anchor')];
  } else {
    // a render stands in until the model arrives; load when the page goes idle, or sooner if the reader gets close
    visual.insertAdjacentHTML('beforeend', '<div class="chapter-load" aria-hidden="true"><span></span></div>');
    onVisible(el, () => load(), { rootMargin: '120% 0px' });
    const saveData = navigator.connection && navigator.connection.saveData;
    if (!saveData) {
      const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
      const soon = () => idle(() => load(), { timeout: 4000 });
      if (document.readyState === 'complete') soon(); else addEventListener('load', soon, { once: true });
    }
  }

  let started = false;
  async function load() {
    if (started) return;
    started = true;
    const bar = $('.chapter-load span', visual);
    try {
      const [{ BoardViewer }, { BOARDS }] = await Promise.all([import('./viewer.js'), import('./stage.js')]);
      const v = new BoardViewer(visual, { interactive: false, ground: false, maxDpr: innerWidth <= 760 ? 1.5 : 1.75, label: `${BOARDS[key].title}, 3D model` });
      await v.load(BOARDS[key], f => { if (bar) bar.style.width = Math.round(f * 100) + '%'; });
      viewer = v;
      el.classList.add('is-gl-ready');
      fitBox = v.boxAt(1);
      lift = new (fitBox.min.constructor)(0, -(fitBox.max.y - fitBox.min.y) * 0.16, 0);
      onVisible(el, vis => v.setVisible(vis), { persistent: true, threshold: 0 });
      update();
    } catch (err) {
      console.warn('chapter', key, err);
      el.classList.add('no-gl');
    }
  }

  function anchorPoints() {
    const er = el.getBoundingClientRect();
    if (plate) return anchors.map(a => { const r = a.getBoundingClientRect(); return { x: r.left - er.left, y: r.top - er.top }; });
    if (!viewer) return cfg.notes.map(() => null);
    const vr = visual.getBoundingClientRect();
    return cfg.notes.map(n => { const q = viewer.anchorOf(n.d); return q && !q.behind ? { x: q.x + vr.left - er.left, y: q.y + vr.top - er.top } : null; });
  }

  function update() {
    const W = el.clientWidth, H = el.clientHeight, narrow = innerWidth <= 760;
    // type and frame
    if (!isStatic) {
      const h = seg(p, 0.06, 0.2);
      hero.style.opacity = String(1 - h);
      hero.style.transform = `translateY(${(-h * 48).toFixed(1)}px) scale(${(1 - h * 0.05).toFixed(4)})`;
      hero.style.visibility = h >= 1 ? 'hidden' : '';
      tag.style.opacity = String(seg(p, 0.22, 0.32));
      const v = out(seg(p, 0.1, 0.32));
      visual.style.opacity = String(v);
      visual.style.transform = `translateY(${((1 - v) * 24).toFixed(2)}vh)`;
      cue.style.opacity = String(seg(p, 0.9, 0.98));
    }
    // the object
    if (plate) {
      // the enclosure first, then the board inside it lies down and turns to face you
      const c = inOut(seg(p, 0.3, 0.44));
      lid.style.opacity = String(1 - c);
      lid.style.transform = `translate(-50%, -50%) scale(${(1 + c * 0.08).toFixed(4)})`;
      const r = inOut(seg(p, 0.3, 0.58));
      plate.style.opacity = String(seg(p, 0.3, 0.42));
      plate.style.transform = `translateY(${((1 - r) * 4).toFixed(2)}vh) rotateX(${((1 - r) * 52).toFixed(2)}deg) rotateZ(${((1 - r) * -18).toFixed(2)}deg) scale(${(0.86 + 0.14 * r).toFixed(4)})`;
    } else if (viewer) {
      const r = inOut(seg(p, 0.1, 0.52));
      const az = lerp(cfg.az[0], cfg.az[1], r) + seg(p, 0.52, 1) * 8;
      const elv = lerp(cfg.el[0], cfg.el[1], r);
      viewer.setExplode(inOut(seg(p, 0.42, 0.64)), false);
      viewer._applyOffsets();
      // keep the model clear of the callout columns on wide screens
      const reserve = narrow ? 0 : 2 * (Math.min(250, W * 0.2) + 40);
      const squeeze = narrow ? 1.5 : clamp(W / Math.max(320, W - reserve), 1, 1.7);
      // look a little below the stack's centre so the board sits mid-frame once it comes apart
      viewer.orbit(az, elv, { box: fitBox, pad: cfg.pad * squeeze, shift: lift });
    }
    placeNotes(W, H, narrow);
  }

  function placeNotes(W, H, narrow) {
    const n = cfg.notes.length;
    const vis = cfg.notes.map((_, i) => (isStatic ? 1 : seg(p, 0.6 + i * 0.045, 0.64 + i * 0.045)));
    const pts = (vis.some(x => x > 0)) ? anchorPoints() : null;
    el.classList.toggle('is-narrow', narrow);
    const er = el.getBoundingClientRect(), vr = visual.getBoundingClientRect();
    const top = Math.max(vr.top - er.top + 8, 70), bottom = Math.min(vr.bottom - er.top - 8, H - 30);
    // sides: each callout goes to the column on its own half of the frame (never more than n-1 on one side)
    const order = pts ? cfg.notes.map((_, i) => i).filter(i => pts[i]).sort((a, b) => pts[a].x - pts[b].x) : [];
    let nLeft = order.filter(i => pts[i].x < W / 2).length;
    nLeft = clamp(nLeft, Math.min(1, order.length - 1), Math.max(0, order.length - 1));
    const leftSet = new Set(order.slice(0, nLeft));
    const pad = clamp(W * 0.05, 20, 56); // mirrors --pad
    const lw = Math.min(250, W * 0.2);
    const tops = new Array(n).fill(null);
    if (pts && !narrow) {
      for (const left of [true, false]) {
        const side = order.filter(i => leftSet.has(i) === left).sort((a, b) => pts[a].y - pts[b].y);
        const hs = side.map(i => labels[i].offsetHeight || 60);
        let y = top;
        side.forEach((i, k) => { const want = clamp(pts[i].y - 12, top, bottom - hs[k]); y = Math.max(want, y); tops[i] = y; y += hs[k] + 16; });
        // push back up if the column ran off the bottom
        let limit = bottom;
        for (let k = side.length - 1; k >= 0; k--) { const i = side[k]; if (tops[i] + hs[k] > limit) tops[i] = limit - hs[k]; limit = tops[i] - 16; }
      }
    }
    cfg.notes.forEach((_, i) => {
      const g = groups[i], lab = labels[i], it = items[i], k = vis[i], pt = pts && pts[i];
      const on = k > 0 && !!pt;
      g.setAttribute('opacity', on ? String(Math.min(1, k * 1.6)) : '0');
      if (it) it.classList.toggle('is-on', on && k > 0.4);
      if (!pt) { lab.classList.remove('is-on'); return; }
      const [ring, pin, num] = [g.children[1], g.children[2], g.children[3]];
      for (const c of [ring, pin]) { c.setAttribute('cx', pt.x.toFixed(1)); c.setAttribute('cy', pt.y.toFixed(1)); }
      pin.setAttribute('r', narrow ? '9' : '3.5');
      ring.setAttribute('r', narrow ? '13' : '8');
      num.setAttribute('x', pt.x.toFixed(1)); num.setAttribute('y', (pt.y + 0.5).toFixed(1));
      num.style.display = narrow ? '' : 'none';
      const path = g.children[0];
      if (narrow || tops[i] === null) { path.setAttribute('d', ''); lab.classList.remove('is-on'); return; }
      const left = leftSet.has(i);
      const x = left ? pad : W - pad - lw, y = tops[i];
      lab.style.width = lw + 'px';
      lab.style.left = x.toFixed(1) + 'px'; lab.style.top = y.toFixed(1) + 'px';
      lab.classList.toggle('is-right', !left);
      lab.classList.toggle('is-on', k > 0.15);
      const sx = left ? x + lw + 12 : x - 12, sy = y + 9;
      const ex = left ? Math.max(sx, pt.x - 36) : Math.min(sx, pt.x + 36);
      path.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)}H${ex.toFixed(1)}L${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      path.setAttribute('stroke-dashoffset', (1 - k).toFixed(3));
    });
  }

  /* ------------------------------------------------------------- scroll */
  if (isStatic) {
    new ResizeObserver(() => update()).observe(el);
    if (plate) $('.plate-pcb', visual).addEventListener('load', update, { once: true });
    update();
    return;
  }
  ScrollTrigger.create({
    trigger: el, start: 'top top', end: () => '+=' + Math.round(innerHeight * (innerWidth <= 760 ? 1.7 : 2.4)),
    pin: true, scrub: true, anticipatePin: 1, invalidateOnRefresh: true,
    onUpdate: s => { p = s.progress; update(); },
    onRefresh: s => { p = s.progress; update(); },
  });
  if (plate) $('.plate-pcb', visual).addEventListener('load', update, { once: true });
  update();
}

export function initChapters(els) {
  els.forEach(initChapter);
  ScrollTrigger.refresh();
}
export { gsap };
