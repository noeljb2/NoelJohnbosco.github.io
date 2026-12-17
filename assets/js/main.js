/* ==========================================================================
   Boot: smooth scroll, reveals, micro-interactions, lazy feature modules.
   ========================================================================== */
import { gsap, ScrollTrigger, SplitText, ScrambleTextPlugin, Lenis } from '../vendor/libs.min.js';
import { $, $$, reduceMotion, finePointer, toast, onVisible, app } from './util.js';

gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin);
window.__nj = true;
const root = document.documentElement;
if (reduceMotion) root.classList.add('no-anim');

/* ---------------------------------------------------------- smooth scroll */
let lenis = null;
if (!reduceMotion) {
  lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 1, smoothWheel: true, syncTouch: false });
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
  const offset = opts.offset ?? -84;
  // Lenis already subtracts the root scroll-padding-top (kept for no-JS anchors), so add it back
  const pad = el ? parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0 : 0;
  if (lenis) lenis.scrollTo(el || 0, { offset: offset + pad, duration: opts.duration ?? 1.3, immediate: !!opts.immediate, lock: false });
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
  app.scrollTo(id === '#top' ? 0 : el, { offset: id === '#top' ? 0 : -84 });
  history.replaceState(null, '', id === '#top' ? location.pathname + location.search : id);
});

/* ------------------------------------------------------------------ loader */
function runLoader() {
  const loader = $('.loader');
  const pins = $('.loader-pins');
  if (pins && !pins.children.length) {
    const ns = 'http://www.w3.org/2000/svg';
    const add = (x1, y1, x2, y2, i) => { const l = document.createElementNS(ns, 'line'); Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => l.setAttribute(k, v)); l.style.animationDelay = (i * 0.035) + 's'; pins.appendChild(l); };
    let i = 0;
    for (const p of [44, 54, 66, 76]) { add(p, 34, p, 18, i++); add(p, 86, p, 102, i++); add(34, p, 18, p, i++); add(86, p, 102, p, i++); }
  }
  const pct = $('.loader-pct'), line = $('.loader-line');
  const msgs = ['routing nets…', 'pouring copper…', 'running DRC…', 'plotting gerbers…'];
  let p = 0, done = false;
  const fontsReady = (document.fonts && document.fonts.ready) || Promise.resolve();
  const timer = setInterval(() => {
    p = Math.min(done ? 100 : 92, p + (done ? 14 : Math.max(1.5, (92 - p) * 0.09)));
    if (pct) pct.textContent = Math.round(p) + '%';
    if (line) line.textContent = msgs[Math.min(msgs.length - 1, Math.floor(p / 26))];
    if (p >= 100) { clearInterval(timer); finish(); }
  }, 40);
  const finishLater = () => { done = true; };
  Promise.race([fontsReady, new Promise(r => setTimeout(r, 1800))]).then(() => setTimeout(finishLater, reduceMotion ? 0 : 250));
  function finish() {
    if (!loader) return startHero();
    loader.classList.add('is-done');
    setTimeout(() => loader.remove(), 800);
    startHero();
  }
}

/* ---------------------------------------------------------------- hero in */
function startHero() {
  const hero = $('.hero');
  import('./hero.js').then(m => m.initHero($('.hero-canvas'))).catch(err => console.warn('hero', err));
  if (reduceMotion) { hero.classList.add('is-ready'); return; }
  const lines = $$('.hero-line');
  const splits = lines.map(l => SplitText.create(l, { type: 'chars', charsClass: 'char' }));
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' }, onComplete: () => hero.classList.add('is-ready') });
  tl.from('.hero-eyebrow', { y: 16, opacity: 0, duration: 0.9 }, 0.05)
    .from(splits[0].chars, { yPercent: 115, rotate: 6, duration: 1.25, stagger: 0.04 }, 0.1)
    .from(splits[1].chars, { yPercent: 115, rotate: 6, duration: 1.25, stagger: 0.035 }, 0.22)
    .from(['.hero-role', '.hero-sub'], { y: 24, opacity: 0, duration: 1.1, stagger: 0.1 }, 0.55)
    .from('.hero-cta > *', { y: 20, opacity: 0, duration: 1, stagger: 0.08 }, 0.7)
    .from('.hero-status', { yPercent: 100, opacity: 0, duration: 1 }, 0.8);
  // parallax drift on the title as the hero scrolls away
  gsap.to('.hero-inner', { yPercent: -18, opacity: 0.25, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
  initRoles();
}

function initRoles() {
  const el = $('.hero-role-swap');
  if (!el) return;
  const roles = el.dataset.roles.split('|');
  let i = 0;
  const next = () => {
    i = (i + 1) % roles.length;
    gsap.to(el, { duration: 1.1, scrambleText: { text: roles[i], chars: '01<>/_#=+', speed: 0.6, revealDelay: 0.15 }, ease: 'none' });
  };
  let iv = setInterval(next, 2800);
  document.addEventListener('visibilitychange', () => { clearInterval(iv); if (!document.hidden) iv = setInterval(next, 2800); });
}

/* ----------------------------------------------------------- text reveals */
function initSplits() {
  for (const el of $$('[data-split]')) {
    if (reduceMotion) continue;
    SplitText.create(el, {
      type: 'lines', mask: 'lines', linesClass: 'line', autoSplit: true,
      onSplit(self) {
        return gsap.from(self.lines, { yPercent: 105, duration: 1.15, ease: 'expo.out', stagger: 0.09, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
      },
    });
  }
  for (const el of $$('.board-title')) {
    if (reduceMotion) continue;
    gsap.from(el, { clipPath: 'inset(0 0 100% 0)', y: 40, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
  }
}

function initReveals() {
  const els = $$('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('is-in')); return; }
  const io = new IntersectionObserver(entries => {
    let n = 0;
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.style.transitionDelay = (n++ * 0.07) + 's';
      en.target.classList.add('is-in');
      io.unobserve(en.target);
      setTimeout(() => { en.target.style.transitionDelay = ''; }, 1200);
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  els.forEach(e => io.observe(e));
}

function initCounters() {
  for (const el of $$('.count[data-to]')) {
    const to = parseFloat(el.dataset.to), dec = parseInt(el.dataset.dec || '0', 10);
    const fmt = v => v.toFixed(dec);
    if (reduceMotion) { el.textContent = fmt(to); continue; }
    onVisible(el, () => {
      const o = { v: 0 };
      gsap.to(o, { v: to, duration: 1.8, ease: 'power3.out', onUpdate: () => { el.textContent = fmt(o.v); } });
    }, { threshold: 0.6 });
  }
}

/* ---------------------------------------------------------------- nav etc */
const nav = $('#nav');
function closeMenu() { if (!nav) return; nav.classList.remove('is-open'); $('.nav-burger', nav)?.setAttribute('aria-expanded', 'false'); }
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

  const bar = $('.scroll-progress span');
  let lastY = window.scrollY;
  const onScroll = () => {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
    nav.classList.toggle('is-scrolled', y > 40);
    const down = y > lastY + 4, up = y < lastY - 4;
    if (down && y > 500 && !nav.classList.contains('is-open')) nav.classList.add('is-hidden');
    else if (up || y < 200) nav.classList.remove('is-hidden');
    if (Math.abs(y - lastY) > 4) lastY = y;
  };
  if (lenis) lenis.on('scroll', onScroll); else addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  nav.addEventListener('focusin', () => nav.classList.remove('is-hidden'));

  // active section
  const links = new Map($$('[data-nav]').map(a => [a.getAttribute('href').slice(1), a]));
  const io = new IntersectionObserver(entries => {
    for (const en of entries) if (en.isIntersecting) {
      links.forEach(a => a.classList.remove('is-active'));
      links.get(en.target.id)?.classList.add('is-active');
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  links.forEach((a, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
}

/* ------------------------------------------------------------------ cursor */
function initCursor() {
  if (!finePointer || reduceMotion) return;
  const cur = $('.cursor'); if (!cur) return;
  root.classList.add('has-cursor');
  const dot = $('.cursor-dot', cur), ring = $('.cursor-ring', cur), label = $('.cursor-label', cur);
  const dx = gsap.quickSetter(dot, 'x', 'px'), dy = gsap.quickSetter(dot, 'y', 'px');
  const rx = gsap.quickTo(ring, 'x', { duration: 0.45, ease: 'power3' }), ry = gsap.quickTo(ring, 'y', { duration: 0.45, ease: 'power3' });
  let shown = false, px = -1, py = -1, raf = 0;
  const NATIVE = 'input, textarea, select, .viewer-canvas, .artwork-view, .lb-stage, .lightbox, .scope, .stage-parts, .stage-menu, .palette';
  const update = t => {
    const native = !!(t && t.closest(NATIVE));
    cur.classList.toggle('is-hidden', native);
    root.classList.toggle('cursor-native', native);
    const inter = t && t.closest('a, button, [role="tab"], label, .hs-dot, .dg-node, input');
    let lab = !native && t && t.closest('[data-cursor], [data-lightbox]');
    if (lab && inter && inter !== lab && lab.contains(inter)) lab = null; // a button inside a labelled area
    const text = lab ? (lab.dataset.cursor || 'View') : '';
    cur.classList.toggle('is-label', !!text);
    if (text && label.textContent !== text) label.textContent = text;
    cur.classList.toggle('is-hover', !text && !!inter);
  };
  // the element under a still pointer changes on scroll and when overlays open/close
  const recheck = () => { if (raf || px < 0) return; raf = requestAnimationFrame(() => { raf = 0; update(document.elementFromPoint(px, py)); }); };
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    if (!shown) { gsap.set([dot, ring], { x: e.clientX, y: e.clientY }); shown = true; cur.classList.remove('is-hidden'); }
    px = e.clientX; py = e.clientY;
    dx(px); dy(py); rx(px); ry(py);
    update(e.target instanceof Element ? e.target : null);
  }, { passive: true });
  addEventListener('scroll', recheck, { passive: true });
  addEventListener('click', () => setTimeout(recheck, 60));
  addEventListener('keyup', e => { if (e.key === 'Escape') setTimeout(recheck, 60); });
  document.addEventListener('pointerleave', () => cur.classList.add('is-hidden'));
  document.documentElement.addEventListener('mouseleave', () => cur.classList.add('is-hidden'));
}

function initMagnetic() {
  if (!finePointer || reduceMotion) return;
  for (const el of $$('.magnetic')) {
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--bx', ((e.clientX - r.left - r.width / 2) * 0.28).toFixed(1) + 'px');
      el.style.setProperty('--by', ((e.clientY - r.top - r.height / 2) * 0.38).toFixed(1) + 'px');
    });
    el.addEventListener('pointerleave', () => { el.style.setProperty('--bx', '0px'); el.style.setProperty('--by', '0px'); });
  }
}

function initTilt() {
  for (const card of $$('[data-tilt]')) {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      if (!finePointer || reduceMotion) return;
      gsap.to(card, { rotateY: (px - 0.5) * 5, rotateX: (0.5 - py) * 5, transformPerspective: 1100, duration: 0.6, ease: 'power3.out', overwrite: 'auto' });
    });
    card.addEventListener('pointerleave', () => { if (finePointer && !reduceMotion) gsap.to(card, { rotateY: 0, rotateX: 0, duration: 0.9, ease: 'elastic.out(1, 0.6)', overwrite: 'auto' }); });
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
  const count = $('.bom-bar .muted');
  const total = rows.length;
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    let n = 0;
    for (const r of rows) { const hit = !q || r.textContent.toLowerCase().includes(q); r.classList.toggle('is-hidden', !hit); if (hit) n++; }
    if (count) count.textContent = q ? `${n} of ${total} line items` : `Rev C · ${total} line items`;
  });
}

function initMarquee() {
  const track = $('.marquee-track'); if (!track) return;
  track.innerHTML += track.innerHTML; // seamless loop
  if (reduceMotion) return;
  const tw = gsap.to(track, { xPercent: -50, duration: 38, ease: 'none', repeat: -1 });
  let boost = 1;
  if (lenis) lenis.on('scroll', ({ velocity }) => { boost = 1 + Math.min(6, Math.abs(velocity) * 0.25); });
  gsap.ticker.add(() => { boost += (1 - boost) * 0.06; tw.timeScale(boost); });
  onVisible(track, v => v ? tw.resume() : tw.pause(), { persistent: true });
}

function initTimeline() {
  const tl = $('.timeline'); if (!tl) return;
  if (!reduceMotion) {
    ScrollTrigger.create({ trigger: tl, start: 'top 70%', end: 'bottom 70%', onUpdate: s => tl.style.setProperty('--tl', (s.progress * 100).toFixed(2) + '%') });
  } else tl.style.setProperty('--tl', '100%');
  for (const it of $$('.tl-item', tl)) {
    ScrollTrigger.create({ trigger: it, start: 'top 72%', onEnter: () => it.classList.add('is-lit'), onLeaveBack: () => it.classList.remove('is-lit') });
  }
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
  // diagrams are built up front (cheap) so their height never shifts the page mid-scroll; the intro still waits for view
  if ($('[data-diagram]')) import('./diagram.js').then(m => $$('[data-diagram]').forEach(el => m.initDiagram(el)));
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
    if (el) setTimeout(() => app.scrollTo(el, { immediate: true }), 60);
  }
}

/* ----------------------------------------------------------------- boot */
function boot() {
  if ('scrollRestoration' in history) history.scrollRestoration = location.hash ? 'auto' : 'manual';
  initNav();
  initReveals();
  initSplits();
  initCounters();
  initCursor();
  initMagnetic();
  initTilt();
  initTabs();
  initCopy();
  initBom();
  initMarquee();
  initTimeline();
  initModules();
  runLoader();
  addEventListener('load', () => ScrollTrigger.refresh());
  document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
}
boot();
