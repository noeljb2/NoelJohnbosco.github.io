/* ==========================================================================
   Boot: smooth scroll, chapters, reveals, small interactions, lazy modules.
   ========================================================================== */
import { gsap, ScrollTrigger, SplitText, Lenis } from '../vendor/libs.min.js';
import { $, $$, reduceMotion, finePointer, toast, onVisible, app } from './util.js';
import { initChapters } from './intro.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
window.__nj = true;
const root = document.documentElement;
if (reduceMotion) root.classList.add('no-anim');

/* ---------------------------------------------------------- smooth scroll */
let lenis = null;
if (!reduceMotion) {
  lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1, smoothWheel: true, syncTouch: false });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
app.lenis = lenis;
app.lock = (on) => {
  app._locks = Math.max(0, (app._locks || 0) + (on ? 1 : -1));
  const locked = app._locks > 0;
  document.body.classList.toggle('is-locked', locked);
  if (lenis) locked ? lenis.stop() : lenis.start();
};
app.scrollTo = (target, opts = {}) => {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el && target !== 0) return;
  const offset = opts.offset ?? 0;
  // Lenis already subtracts the root scroll-padding-top (kept for no-JS anchors), so add it back
  const pad = el ? parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0 : 0;
  if (lenis) lenis.scrollTo(el || 0, { offset: offset + pad, duration: opts.duration ?? 1.4, immediate: !!opts.immediate, lock: false });
  else {
    const y = el ? el.getBoundingClientRect().top + window.scrollY + offset : 0;
    window.scrollTo({ top: y, behavior: opts.immediate || reduceMotion ? 'auto' : 'smooth' });
  }
};

// in-page anchors go through the smooth scroller
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
  const id = a.getAttribute('href');
  if (id.length < 2) return;
  const el = document.getElementById(id.slice(1));
  if (!el) return;
  e.preventDefault();
  closeMenu();
  app.scrollTo(id === '#top' ? 0 : el);
  history.replaceState(null, '', id === '#top' ? location.pathname + location.search : id);
});

/* ----------------------------------------------------------- text reveals */
function initSplits() {
  if (reduceMotion) return;
  for (const el of $$('[data-split]')) {
    SplitText.create(el, {
      type: 'lines', mask: 'lines', linesClass: 'line', autoSplit: true,
      onSplit(self) {
        return gsap.from(self.lines, { yPercent: 105, duration: 1.2, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
      },
    });
  }
}

function initReveals() {
  const els = $$('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('is-in')); return; }
  const io = new IntersectionObserver(entries => {
    let n = 0;
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.style.transitionDelay = (n++ * 0.08) + 's';
      en.target.classList.add('is-in');
      io.unobserve(en.target);
      setTimeout(() => { en.target.style.transitionDelay = ''; }, 1400);
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  els.forEach(e => io.observe(e));
}

function initCounters() {
  for (const el of $$('.count[data-to]')) {
    const to = parseFloat(el.dataset.to), dec = parseInt(el.dataset.dec || '0', 10);
    const fmt = v => v.toFixed(dec);
    if (reduceMotion) { el.textContent = fmt(to); continue; }
    onVisible(el, () => {
      const o = { v: 0 };
      gsap.to(o, { v: to, duration: 1.6, ease: 'power3.out', onUpdate: () => { el.textContent = fmt(o.v); } });
    }, { threshold: 0.6 });
  }
}

/* ---------------------------------------------------------------- nav etc */
const nav = $('#nav');
function closeMenu() {
  if (!nav) return;
  nav.classList.remove('is-open');
  const b = $('.nav-burger', nav); if (b) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', 'Open menu'); }
}
function initNav() {
  const burger = $('.nav-burger', nav);
  burger.addEventListener('click', () => {
    const open = !nav.classList.contains('is-open');
    nav.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  document.addEventListener('click', e => { if (nav.classList.contains('is-open') && !nav.contains(e.target)) closeMenu(); });

  let lastY = window.scrollY;
  const onScroll = () => {
    const y = window.scrollY;
    nav.classList.toggle('is-scrolled', y > 10);
    const down = y > lastY + 4, up = y < lastY - 4;
    if (down && y > 600 && !nav.classList.contains('is-open')) nav.classList.add('is-hidden');
    else if (up || y < 200) nav.classList.remove('is-hidden');
    if (Math.abs(y - lastY) > 4) lastY = y;
  };
  if (lenis) lenis.on('scroll', onScroll); else addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  nav.addEventListener('focusin', () => nav.classList.remove('is-hidden'));

  // active section: the boards and their neighbours all count as "Work"
  const links = new Map($$('[data-nav]').map(a => [a.getAttribute('href').slice(1), a]));
  const owner = { work: 'work', airbrakes: 'work', tse: 'work', cm5: 'work', bopit: 'work', unlisted: 'work', builds: 'work', about: 'about', experience: 'experience', toolkit: 'toolkit', contact: 'contact' };
  const io = new IntersectionObserver(entries => {
    for (const en of entries) if (en.isIntersecting) {
      links.forEach(a => a.classList.remove('is-active'));
      links.get(owner[en.target.id])?.classList.add('is-active');
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  Object.keys(owner).forEach(id => { const s = document.getElementById(id); if (s) io.observe(s); });
  const top = document.getElementById('top');
  if (top) new IntersectionObserver(([en]) => { if (en.isIntersecting) links.forEach(a => a.classList.remove('is-active')); }, { rootMargin: '-45% 0px -50% 0px' }).observe(top);
}

/* ------------------------------------------------- work index: preview */
function initIndexPreview() {
  const list = $('.index');
  if (!list || !finePointer) return;
  const rows = $$('.index-row[data-preview]', list);
  const box = document.createElement('div');
  box.className = 'index-preview'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = rows.map(r => `<img src="${r.dataset.preview}" alt="" decoding="async"${r.dataset.fit === 'contain' ? ' class="is-contain"' : ''} />`).join('');
  document.body.appendChild(box);
  const imgs = $$('img', box);
  const qx = gsap.quickTo(box, 'x', { duration: 0.6, ease: 'power3' }), qy = gsap.quickTo(box, 'y', { duration: 0.6, ease: 'power3' });
  let shown = false;
  const place = e => {
    const w = box.offsetWidth, h = box.offsetHeight;
    let x = e.clientX + 32; if (x + w > innerWidth - 16) x = e.clientX - 32 - w;
    const y = Math.max(12, Math.min(innerHeight - h - 12, e.clientY - h / 2));
    if (!shown) { gsap.set(box, { x, y }); shown = true; } else { qx(x); qy(y); }
  };
  list.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') place(e); });
  rows.forEach((r, i) => r.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse') return;
    imgs.forEach((im, k) => im.classList.toggle('is-on', k === i));
    box.classList.add('is-on');
  }));
  const hide = () => { box.classList.remove('is-on'); shown = false; };
  list.addEventListener('pointerleave', hide);
  list.addEventListener('click', hide);
}

/* ----------------------------------------- not-pictured: blank fab plates */
function initGhosts() {
  const ns = 'http://www.w3.org/2000/svg';
  for (const el of $$('.ghost-plate[data-seed]')) {
    let s = +el.dataset.seed || 1;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const flex = !!el.dataset.flex;
    const id = 'hatch-' + el.dataset.seed;
    const parts = [];
    let board;
    if (flex) {
      board = `<path class="gp-board" fill="url(#${id})" d="M60 128h196c8 0 14-6 22-14h52a10 10 0 0 1 10 10v52a10 10 0 0 1-10 10h-52c-8-8-14-14-22-14H60a8 8 0 0 1-8-8v-28a8 8 0 0 1 8-8z"/>`;
      for (let k = 0; k < 4; k++) parts.push(`<rect class="gp-part" x="${292 + (k % 2) * 22}" y="${128 + Math.floor(k / 2) * 24}" width="14" height="18" rx="2"/>`);
      for (let k = 0; k < 6; k++) parts.push(`<rect class="gp-part" x="${72 + k * 30}" y="${142 + (k % 2) * 6}" width="${10 + rnd() * 8}" height="8" rx="1.5"/>`);
    } else {
      const bw = 300 + rnd() * 30, bh = 200 + rnd() * 30, bx = (400 - bw) / 2, by = (300 - bh) / 2;
      board = `<rect class="gp-board" fill="url(#${id})" x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="10"/>`;
      for (const [hx, hy] of [[bx + 14, by + 14], [bx + bw - 14, by + 14], [bx + 14, by + bh - 14], [bx + bw - 14, by + bh - 14]]) parts.push(`<circle class="gp-hole" cx="${hx}" cy="${hy}" r="6"/>`);
      const placed = [];
      for (let tries = 0; tries < 140 && placed.length < 11; tries++) {
        const big = placed.length < 2;
        const w = big ? 46 + rnd() * 40 : 12 + rnd() * 26, h = big ? 40 + rnd() * 30 : 10 + rnd() * 18;
        const x = bx + 26 + rnd() * (bw - 52 - w), y = by + 26 + rnd() * (bh - 52 - h);
        if (placed.some(p => x < p[0] + p[2] + 10 && x + w + 10 > p[0] && y < p[1] + p[3] + 10 && y + h + 10 > p[1])) continue;
        placed.push([x, y, w, h]);
        parts.push(`<rect class="gp-part" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${big ? 4 : 2}"/>`);
      }
    }
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 400 300'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.innerHTML = `<defs><pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#f8f5ee"/><line x1="0" y1="0" x2="0" y2="7" stroke="#dcd4c6" stroke-width="1"/></pattern></defs>${board}${parts.join('')}`;
    el.prepend(svg);
  }
}

/* ------------------------------------- feature steps: sticky visual swaps */
function initSteps() {
  for (const root of $$('[data-steps]')) {
    const steps = $$('.step', root), views = $$('.sv', root);
    const set = i => {
      steps.forEach((s, k) => s.classList.toggle('is-on', k === i));
      views.forEach((v, k) => v.classList.toggle('is-on', k === i));
    };
    set(0);
    const io = new IntersectionObserver(entries => {
      for (const en of entries) if (en.isIntersecting) set(+en.target.dataset.step);
    // on phones the visual sticks to the top half, so read the step crossing the middle of the lower half
    }, { rootMargin: matchMedia('(max-width: 900px)').matches ? '-72% 0px -26% 0px' : '-48% 0px -48% 0px' });
    steps.forEach(s => io.observe(s));
  }
}

/* -------------------------------------------------------------------- tabs */
function bindTabs(container, btnSel, attr, panelSel, panelAttr, onChange) {
  const btns = $$(btnSel, container);
  const select = (btn, focus) => {
    const key = btn.getAttribute(attr);
    btns.forEach(b => { const on = b === btn; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    $$(panelSel, container).forEach(p => { p.hidden = p.getAttribute(panelAttr) !== key; });
    if (focus) btn.focus();
    onChange && onChange(key);
    ScrollTrigger.refresh();
  };
  btns.forEach((b, i) => {
    b.tabIndex = b.getAttribute('aria-selected') === 'true' ? 0 : -1;
    b.addEventListener('click', () => select(b));
    b.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); select(btns[(i + d + btns.length) % btns.length], true); }
    });
  });
}
function initTabs() {
  for (const c of $$('[data-tabs]')) bindTabs(c, '[data-tab]', 'data-tab', '[data-panel]', 'data-panel');
}

/* ------------------------------------------------------------ small stuff */
function initCopy() {
  for (const b of $$('[data-copy]')) {
    b.addEventListener('click', async () => {
      const text = b.dataset.copy;
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch {
        const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        ta.remove();
      }
      if (ok) toast(`Copied ${text}`); else location.href = 'mailto:' + text;
    });
  }
}
app.copyEmail = () => $('[data-copy]')?.click();

function initBom() {
  const input = $('.bom-filter'); if (!input) return;
  const rows = $$('.bom tbody tr');
  const count = $('.bom-count');
  const total = rows.length;
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    let n = 0;
    for (const r of rows) { const hit = !q || r.textContent.toLowerCase().includes(q); r.classList.toggle('is-hidden', !hit); if (hit) n++; }
    if (count) count.textContent = q ? `${n} of ${total} line items` : `Rev C · ${total} line items`;
  });
}

/* -------------------------------------------------- lazy feature modules */
function lazy(selector, loader, margin = '700px') {
  const els = $$(selector);
  if (!els.length) return;
  const io = new IntersectionObserver(entries => {
    for (const en of entries) if (en.isIntersecting) { io.unobserve(en.target); loader(en.target); }
  }, { rootMargin: `${margin} 0px` });
  els.forEach(e => io.observe(e));
}

function initModules() {
  lazy('[data-stage]', el => import('./stage.js').then(m => m.initStage(el)), '900px');
  lazy('[data-artwork]', el => import('./artwork.js').then(m => m.initArtwork(el)));
  lazy('[data-labubu]', el => import('./labubu.js').then(m => m.initLabubu(el)), '600px');
  // diagrams are built up front (cheap) so their height never shifts the page mid-scroll; the intro still waits for view
  if ($('[data-diagram]')) import('./diagram.js').then(m => { $$('[data-diagram]').forEach(el => m.initDiagram(el)); ScrollTrigger.refresh(); });
  lazy('[data-scope]', el => import('./scope.js').then(m => m.initScope(el)), '300px');
  lazy('[data-hotspots]', el => import('./hotspots.js').then(m => m.initHotspots(el, bindTabs)), '400px');

  // lightbox: delegated, module loaded on first use (and prefetched when idle)
  const lb = () => import('./lightbox.js');
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-lightbox]');
    if (!t) return;
    e.preventDefault();
    lb().then(m => m.openFrom(t));
  });
  // 3D modal viewers
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-open-viewer]');
    if (!t) return;
    import('./stage.js').then(m => m.openViewer(t.dataset.openViewer, t));
  });
  // palette
  const openPalette = () => import('./palette.js').then(m => m.openPalette());
  $$('[data-palette-open]').forEach(b => b.addEventListener('click', openPalette));
  document.addEventListener('keydown', e => {
    const typing = e.target.closest && e.target.closest('input, textarea, [contenteditable]');
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); openPalette(); }
    else if (e.key === '/' && !typing && !document.querySelector('.lightbox:not([hidden])')) { e.preventDefault(); openPalette(); }
  });
  const idle = window.requestIdleCallback || (f => setTimeout(f, 1500));
  idle(() => { lb(); import('./palette.js'); });

  // deep links: #3d-cm5 opens the viewer fullscreen
  const m = /^#3d-(\w+)$/.exec(location.hash);
  if (m) import('./stage.js').then(s => s.openViewer(m[1]));
  else if (location.hash.length > 1) {
    const el = document.getElementById(location.hash.slice(1));
    if (el) setTimeout(() => app.scrollTo(el, { immediate: true }), 80);
  }
}

/* ----------------------------------------------------------------- boot */
function boot() {
  if ('scrollRestoration' in history) history.scrollRestoration = location.hash ? 'auto' : 'manual';
  // pinned chapters first: every later trigger measures the page with their spacing in place
  initChapters($$('[data-chapter]'));
  initNav();
  initReveals();
  initSplits();
  initCounters();
  initTabs();
  initCopy();
  initBom();
  initIndexPreview();
  initGhosts();
  initSteps();
  initModules();
  import('./hero.js').then(m => m.initHero($('.hero-canvas'))).catch(err => console.warn('hero', err));
  addEventListener('load', () => ScrollTrigger.refresh());
  document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
}
boot();
