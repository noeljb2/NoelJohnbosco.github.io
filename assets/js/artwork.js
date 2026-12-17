/* ==========================================================================
   2D layer viewer for the Bop It artwork (vector, from the Altium print).
   Pan / zoom / flip, per-layer toggles and a live X/Y readout in board mm.
   ========================================================================== */
import { $, $$, h, icons, app, clamp, coarsePointer } from './util.js';

const BOARD_H = 47.752; // mm, board outline height (Y is flipped in SVG space)
const LAYERS = [
  { id: 'top', label: 'Top copper', c: '#ff4b4b', with: ['knock'] },
  { id: 'inner', label: 'Inner', c: '#d68cff' },
  { id: 'bottom', label: 'Bottom copper', c: '#3f7bff' },
  { id: 'tsilk', label: 'Top silk', c: '#ffe45c' },
  { id: 'bsilk', label: 'Bottom silk', c: '#a3a36a' },
  { id: 'mech', label: 'Mech', c: '#b86bff' },
  { id: 'drill', label: 'Drills', c: '#e8e8e8' },
];

export async function initArtwork(el) {
  if (el.dataset.init) return; el.dataset.init = '1';
  el.innerHTML = '<div class="art-loading">Loading artwork…</div>';
  let text;
  try {
    const res = await fetch(el.dataset.artwork);
    if (!res.ok) throw new Error(res.status);
    text = await res.text();
  } catch (e) { el.innerHTML = '<div class="art-loading">Artwork failed to load</div>'; return; }

  const view = h('div', { class: 'artwork-view' });
  view.innerHTML = text;
  const svg = $('svg', view);
  svg.removeAttribute('width'); svg.removeAttribute('height');
  const vb = svg.viewBox.baseVal;
  el.innerHTML = '';
  el.appendChild(view);

  // toolbar
  const tools = h('div', { class: 'art-tools' });
  tools.innerHTML = LAYERS.map(l => `<button class="art-chip" type="button" aria-pressed="true" data-ly="${l.id}" style="--c:${l.c}"><i></i>${l.label}</button>`).join('') +
    `<div class="art-right"><button class="art-chip" type="button" aria-pressed="false" data-art="flip" title="View from the bottom">${icons.flip.replace('<svg', '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"')}Flip</button><button class="art-chip" type="button" data-art="full" aria-label="Expand layer viewer">${icons.full.replace('<svg', '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"')}</button></div>`;
  el.appendChild(tools);
  const read = h('div', { class: 'art-read', 'aria-hidden': 'true' }, '<span><b>X</b><i data-x>—</i></span><span><b>Y</b><i data-y>—</i></span><span><b>Z</b><i data-z>100%</i></span>');
  el.appendChild(read);
  const zoom = h('div', { class: 'art-zoom' }, '<button class="art-chip" type="button" data-art="out" aria-label="Zoom out">−</button><button class="art-chip" type="button" data-art="fit" aria-label="Fit board">⤢</button><button class="art-chip" type="button" data-art="in" aria-label="Zoom in">+</button>');
  el.appendChild(zoom);
  const hint = h('div', { class: 'stage-zoomhint', 'aria-hidden': 'true' }, 'Hold <kbd>Ctrl</kbd> / <kbd>⌘</kbd> and scroll to zoom');
  el.appendChild(hint);

  const groups = Object.fromEntries($$('.ly', svg).map(g => [g.dataset.layer, g]));
  const state = { s: 1, x: 0, y: 0, base: 1, flip: false, full: false };
  const xEl = $('[data-x]', read), yEl = $('[data-y]', read), zEl = $('[data-z]', read);

  function layout() {
    const r = view.getBoundingClientRect();
    // base scale: fit the board outline (0..86 x 0..48 mm) into the space between the chip rows and the bottom controls
    const bw = 90, bh = 50;
    state.top = tools.offsetTop + tools.offsetHeight + 6;
    state.avail = Math.max(60, r.height - state.top - (zoom.offsetHeight + 12 + 6));
    state.base = Math.min((r.width - 12) / bw, state.avail / bh);
    svg.setAttribute('width', vb.width * state.base);
    svg.setAttribute('height', vb.height * state.base);
    state.W = vb.width * state.base; state.H = vb.height * state.base; state.vw = r.width; state.vh = r.height;
  }
  function fit(animate = true) {
    layout();
    state.s = 1;
    // centre the board (board centre in viewBox units)
    const cx = (86.233 / 2 - vb.x) * state.base, cy = (BOARD_H / 2 - vb.y) * state.base;
    state.x = state.vw / 2 - (state.flip ? state.W - cx : cx);
    state.y = state.top + state.avail / 2 - cy;
    apply(animate);
  }
  function apply(animate) {
    svg.style.transition = animate ? 'transform .5s cubic-bezier(.16,1,.3,1)' : 'none';
    const { s, x, y } = state;
    svg.style.transform = state.flip
      ? `translate(${x + state.W * s}px, ${y}px) scale(${-s}, ${s})`
      : `translate(${x}px, ${y}px) scale(${s})`;
    zEl.textContent = Math.round(s * 100) + '%';
  }
  // screen point -> content px (pre-scale)
  function toContent(px, py) {
    const lx = (px - state.x) / state.s, ly = (py - state.y) / state.s;
    return [state.flip ? state.W - lx : lx, ly];
  }
  function zoomAt(px, py, factor, animate) {
    const s1 = clamp(state.s * factor, 0.6, 40);
    const k = s1 / state.s;
    // keep the content point under the cursor fixed (works for both orientations)
    state.x = px - (px - state.x) * k;
    state.y = py - (py - state.y) * k;
    state.s = s1;
    apply(animate);
  }
  function readout(px, py) {
    const [cx, cy] = toContent(px, py);
    const mmx = cx / state.base + vb.x, mmy = BOARD_H - (cy / state.base + vb.y);
    xEl.textContent = mmx.toFixed(2); yEl.textContent = mmy.toFixed(2);
  }

  // layer toggles
  tools.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ly) {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      const l = LAYERS.find(x => x.id === b.dataset.ly);
      groups[l.id]?.classList.toggle('is-off', !on);
      (l.with || []).forEach(w => groups[w]?.classList.toggle('is-off', !on));
    } else if (b.dataset.art === 'flip') {
      // mirror in place: the content under the view centre stays put
      const cxs = state.vw / 2;
      const [c0] = toContent(cxs, 0);
      state.flip = !state.flip; b.setAttribute('aria-pressed', String(state.flip));
      svg.classList.toggle('is-flipped', state.flip);
      state.x = cxs - (state.flip ? state.W - c0 : c0) * state.s;
      apply(true);
    } else if (b.dataset.art === 'full') toggleFull();
  });
  zoom.addEventListener('click', e => {
    const a = e.target.closest('[data-art]')?.dataset.art;
    if (a === 'fit') fit();
    if (a === 'in' || a === 'out') zoomAt(state.vw / 2, state.vh / 2, a === 'in' ? 1.6 : 1 / 1.6, true);
  });

  // pointer pan + pinch
  const pts = new Map();
  let drag = null, pinch = null;
  view.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try { view.setPointerCapture(e.pointerId); } catch (_) {}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, sx: state.x, sy: state.y };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: state.s };
      drag = null;
    }
    view.classList.add('is-drag');
  });
  view.addEventListener('pointermove', e => {
    const r = view.getBoundingClientRect();
    readout(e.clientX - r.left, e.clientY - r.top);
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      zoomAt(mx, my, (pinch.s * d / pinch.d) / state.s, false);
    } else if (drag) {
      state.x = drag.sx + e.clientX - drag.x; state.y = drag.sy + e.clientY - drag.y; apply(false);
    }
  });
  const end = e => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size === 1) { const p = [...pts.values()][0]; drag = { x: p.x, y: p.y, sx: state.x, sy: state.y }; }
    if (!pts.size) { drag = null; view.classList.remove('is-drag'); }
  };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  view.addEventListener('dblclick', e => { const r = view.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 2, true); });

  // wheel: zoom with Ctrl/⌘ (or pinch on a trackpad) or when expanded; otherwise let the page scroll
  el.addEventListener('wheel', e => {
    if (!(state.full || e.ctrlKey || e.metaKey)) { hint.classList.add('is-on'); clearTimeout(hint._t); hint._t = setTimeout(() => hint.classList.remove('is-on'), 1100); return; }
    e.preventDefault(); e.stopPropagation();
    const r = view.getBoundingClientRect();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    // trackpad pinch arrives as many small ctrl+wheel deltas; mouse wheels as ~100px notches
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-dy * (Math.abs(dy) < 40 ? 0.012 : 0.0025)), false);
  }, { passive: false });

  // expanded mode
  let ph = null, back = null;
  function toggleFull(force) {
    const on = force ?? !state.full;
    if (on === state.full) return;
    state.full = on;
    if (on) {
      back = document.activeElement;
      ph = h('div', { 'aria-hidden': 'true' }); ph.style.height = el.offsetHeight + 'px';
      el.replaceWith(ph); document.body.appendChild(el);
      el.classList.add('is-full'); el.setAttribute('data-lenis-prevent', ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Bop It layer viewer');
      app.lock && app.lock(true);
    } else {
      el.classList.remove('is-full'); el.removeAttribute('data-lenis-prevent'); ['role', 'aria-modal', 'aria-label'].forEach(a => el.removeAttribute(a));
      ph.replaceWith(el); ph = null;
      app.lock && app.lock(false);
      back && back.focus && back.focus({ preventScroll: true });
    }
    const fb = $('[data-art="full"]', tools);
    fb.innerHTML = (on ? icons.exit : icons.full).replace('<svg', '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"');
    fb.setAttribute('aria-label', on ? 'Close expanded viewer' : 'Expand layer viewer');
    requestAnimationFrame(() => fit(false));
  }
  document.addEventListener('keydown', e => { if (state.full && e.key === 'Escape') toggleFull(false); });

  let lastW = 0;
  new ResizeObserver(() => { const w = view.clientWidth; if (w && w !== lastW) { lastW = w; fit(false); } }).observe(view);
  fit(false);
  if (coarsePointer) el.classList.add('is-touch');
}
