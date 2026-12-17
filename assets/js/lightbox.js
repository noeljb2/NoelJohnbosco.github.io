/* ==========================================================================
   Lightbox: grouped galleries with zoom (wheel / pinch / double-click),
   drag-to-pan, swipe and keyboard navigation.
   ========================================================================== */
import { $, $$, app, clamp, reduceMotion } from './util.js';

const box = $('.lightbox');
const stage = $('.lb-stage', box);
const img = $('.lb-img', box);
const cap = $('.lb-caption', box);
const count = $('.lb-count', box);
let items = [], index = 0, opener = null;
const z = { s: 1, x: 0, y: 0 };
let base = null;

function srcOf(el) {
  const im = el.tagName === 'IMG' ? el : $('img', el);
  return el.dataset.full || (im && (im.currentSrc || im.src)) || '';
}
function altOf(el) {
  const im = el.tagName === 'IMG' ? el : $('img', el);
  return (im && im.alt) || el.dataset.caption || '';
}
// visible caption: data-caption when present (an empty one means none), else the alt text
function captionOf(el) {
  return el.hasAttribute('data-caption') ? el.dataset.caption : altOf(el);
}

export function openFrom(el) {
  const group = el.dataset.lightbox;
  items = $$(`[data-lightbox="${CSS.escape(group)}"]`);
  index = Math.max(0, items.indexOf(el));
  opener = el;
  box.hidden = false;
  box.classList.toggle('is-single', items.length < 2);
  app.lock && app.lock(true);
  show(index);
  requestAnimationFrame(() => $('.lb-close', box).focus({ preventScroll: true }));
}

function close() {
  if (box.hidden) return;
  box.hidden = true;
  img.removeAttribute('src');
  app.lock && app.lock(false);
  opener && opener.focus && opener.focus({ preventScroll: true });
}

function show(i) {
  index = (i + items.length) % items.length;
  const el = items[index];
  reset(false);
  img.style.animation = 'none'; void img.offsetWidth; img.style.animation = '';
  img.src = srcOf(el);
  img.alt = altOf(el);
  cap.textContent = captionOf(el);
  count.textContent = items.length > 1 ? `${String(index + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}` : '';
  // preload neighbours
  [1, -1].forEach(d => { const n = items[(index + d + items.length) % items.length]; if (n) { const p = new Image(); p.src = srcOf(n); } });
}

/* ------------------------------------------------------------------ zoom */
function measure() {
  // untransformed image rect relative to the stage
  const t = img.style.transform; img.style.transform = 'none';
  const r = img.getBoundingClientRect(); img.style.transform = t;
  base = r;
}
function apply(animate) {
  img.style.transition = animate && !reduceMotion ? 'transform .35s cubic-bezier(.16,1,.3,1)' : 'none';
  img.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
  stage.classList.toggle('is-zoomed', z.s > 1.01);
}
function clampPan() {
  if (!base) return;
  const sr = stage.getBoundingClientRect();
  const w = base.width * z.s, h = base.height * z.s;
  // keep the image covering the stage when larger, centred when smaller
  const minX = Math.min(sr.left - base.left, sr.right - base.left - w), maxX = Math.max(sr.left - base.left, sr.right - base.left - w);
  const minY = Math.min(sr.top - base.top, sr.bottom - base.top - h), maxY = Math.max(sr.top - base.top, sr.bottom - base.top - h);
  if (w <= sr.width) z.x = (base.width - w) / 2; else z.x = clamp(z.x, minX, maxX);
  if (h <= sr.height) z.y = (base.height - h) / 2; else z.y = clamp(z.y, minY, maxY);
}
function zoomTo(s, cx, cy, animate = true) {
  if (!base) measure();
  s = clamp(s, 1, 6);
  // keep the point under (cx, cy) fixed
  const lx = (cx - base.left - z.x) / z.s, ly = (cy - base.top - z.y) / z.s;
  z.x = cx - base.left - lx * s; z.y = cy - base.top - ly * s; z.s = s;
  if (s === 1) { z.x = 0; z.y = 0; } else clampPan();
  apply(animate);
}
function reset(animate = true) { z.s = 1; z.x = 0; z.y = 0; base = null; apply(animate); }
const centre = () => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

img.addEventListener('load', () => { base = null; });
stage.addEventListener('wheel', e => {
  e.preventDefault();
  const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  zoomTo(z.s * Math.exp(-dy * (Math.abs(dy) < 40 ? 0.012 : 0.0025)), e.clientX, e.clientY, false);
}, { passive: false });
stage.addEventListener('dblclick', e => { if (z.s > 1.01) reset(); else zoomTo(2.5, e.clientX, e.clientY); });

const pts = new Map();
let drag = null, pinch = null, swipe = null;
stage.addEventListener('pointerdown', e => {
  if (e.target !== img && e.target !== stage) return;
  try { stage.setPointerCapture(e.pointerId); } catch (_) {}
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!base) measure();
  if (pts.size === 1) { drag = { x: e.clientX, y: e.clientY, zx: z.x, zy: z.y, moved: false, target: e.target }; swipe = z.s <= 1.01; }
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: z.s }; swipe = false; }
});
stage.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pts.size >= 2) {
    const [a, b] = [...pts.values()];
    zoomTo(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2, false);
  } else if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (z.s > 1.01) { stage.classList.add('is-drag'); z.x = drag.zx + dx; z.y = drag.zy + dy; clampPan(); apply(false); }
    else if (swipe) { img.style.transition = 'none'; img.style.transform = `translate(${dx}px, 0)`; img.style.opacity = String(1 - Math.min(0.6, Math.abs(dx) / 600)); }
  }
});
const end = e => {
  if (!pts.has(e.pointerId)) return;
  pts.delete(e.pointerId);
  stage.classList.remove('is-drag');
  if (pts.size < 2) pinch = null;
  if (drag && swipe && !pts.size) {
    const dx = e.clientX - drag.x;
    img.style.opacity = '';
    if (Math.abs(dx) > 70 && items.length > 1) { show(index + (dx < 0 ? 1 : -1)); }
    else { apply(true); if (!drag.moved && e.type === 'pointerup' && drag.target === stage) close(); }
  } else if (drag && !drag.moved && !pts.size && e.type === 'pointerup' && drag.target === stage && z.s <= 1.01) close();
  if (!pts.size) drag = null;
};
stage.addEventListener('pointerup', end);
stage.addEventListener('pointercancel', end);

box.addEventListener('click', e => {
  const b = e.target.closest('[data-lb]');
  if (b) {
    const a = b.dataset.lb;
    if (a === 'close') close();
    else if (a === 'prev') show(index - 1);
    else if (a === 'next') show(index + 1);
    else if (a === 'in') zoomTo(z.s * 1.6, ...centre());
    else if (a === 'out') zoomTo(z.s / 1.6, ...centre());
    else if (a === 'reset') reset();
    return;
  }
  if (e.target.classList.contains('lb-backdrop')) close();
});

document.addEventListener('keydown', e => {
  if (box.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); close(); }
  else if (e.key === 'ArrowRight') show(index + 1);
  else if (e.key === 'ArrowLeft') show(index - 1);
  else if (e.key === '+' || e.key === '=') zoomTo(z.s * 1.6, ...centre());
  else if (e.key === '-') zoomTo(z.s / 1.6, ...centre());
  else if (e.key === '0') reset();
  else if (e.key === 'Tab') {
    const f = $$('button', box).filter(b => b.offsetParent !== null);
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
});
addEventListener('resize', () => { if (!box.hidden) reset(false); });
