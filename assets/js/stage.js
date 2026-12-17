/* ==========================================================================
   Stage: the UI around BoardViewer (toolbar, BOM panel, part cards,
   measuring, fullscreen and modal viewers).
   ========================================================================== */
import { BoardViewer } from './viewer.js';
import { $, $$, h, icons, app, coarsePointer, reduceMotion, toast, onVisible } from './util.js';

const TPS = 'Synchronous buck converter. The schematic part is a TPS56339; the 3D body is a generic SOT-23-6.';
export const BOARDS = {
  cm5: {
    key: 'cm5', title: 'CM5 Carrier', short: 'CM5', model: 'assets/models/cm5_carrier.glb', mask: '#1d4f9c', step: 'models/cm5_carrier.step', stepSize: '22 MB',
    // copper, mask and silkscreen rendered from the Gerber X2 outputs
    artwork: { top: 'assets/boards/cm5/top.webp', bottom: 'assets/boards/cm5/bottom.webp', topSm: 'assets/boards/cm5/top-2k.webp', bottomSm: 'assets/boards/cm5/bottom-2k.webp' },
    rename: { 3: 'JST' },
    notes: {
      U1: { p: 'Raspberry Pi Compute Module 5', n: 'The system-on-module footprint. The CM5 mates through two 100-pin board-to-board connectors.', k: 'Module' },
      U2: { p: 'TPS56339 buck (5 V / 3V3)', n: TPS }, U3: { p: 'TPS56339 buck (5 V / 3V3)', n: TPS },
      J2: { p: 'GCT USB4105 USB-C', n: 'USB-C input: one of the two sources into the power mux, plus USB 2.0.' },
      J3: { p: 'Abracon ARJM11D7 RJ45 MagJack', n: 'RJ45 with integrated magnetics. The Ethernet MDI pairs run as impedance-controlled differential pairs.' },
      J7: { p: 'USB Type-A receptacle', n: 'Right-angle USB-A (292303-1).' },
      J1: { p: 'Samtec TMM-107 2×7 header', n: '2 mm pitch, 14-pin header.' },
      3: { p: 'JST-SH 4-pin (BM04B-SRSS-TB)', n: '1 mm pitch, 4-pin JST-SH connector. Its designator in the layout file is “3”.', k: 'Connector' },
      L1: { n: 'Power inductor for one of the buck stages.' }, L2: { p: 'Würth WE-PD power inductor', n: 'Power inductor for one of the buck stages.' },
      Y1: { n: '32.768 kHz crystal.' },
      D: { n: 'Green 0603 status LED.' },
    },
  },
  bopit: {
    key: 'bopit', title: 'Bop It · Labubu Edition', short: 'BOP IT', model: 'assets/models/bop_it.glb', mask: '#0b4425', step: 'models/bop_it.step', stepSize: '12 MB',
    artwork: { top: 'assets/boards/bopit/top.webp', bottom: 'assets/boards/bopit/bottom.webp', topSm: 'assets/boards/bopit/top-2k.webp', bottomSm: 'assets/boards/bopit/bottom-2k.webp' },
    extras: [{ label: 'Labubu enclosure', model: 'assets/models/labubu.glb', color: '#e8a90f' }],
    notes: {
      X1: { p: 'ESP32-S3-WROOM-1-N16R8', n: 'Dual-core Xtensa LX7 with Wi-Fi + BLE, 16 MB flash and 8 MB PSRAM. It runs the game loop.' },
      U1: { p: 'Bosch BNO055 9-DOF IMU', n: 'IMU with on-chip sensor fusion, on I²C. This is the “shake it” input.' },
      U2: { p: 'DFPlayer Mini (DFR0299)', n: 'MP3 player on UART. It plays the voice prompts through the speaker on J3.', k: 'Module' },
      U3: { p: 'TPS56339 3V3 buck', n: TPS + ' It makes the 3V3 rail from the 2S battery.' },
      U4: { p: 'onsemi NCP718 LDO', n: 'Makes the 5 V rail for the NeoPixel header (P2).' },
      L1: { n: 'Coilcraft XGL4030 inductor for the 3V3 buck.' },
      J1: { p: 'GCT USB4105 USB-C', n: 'USB-C to the ESP32-S3 native USB, for flashing and serial.' },
      J2: { p: 'Würth 2-pin terminal block', n: '2S Li-ion battery input. It goes through the slide switch SW1 to VBAT.' },
      J3: { p: 'Speaker connector', n: 'Speaker output from the DFPlayer.' },
      J4: { p: '4-pin mic header', n: 'CLK, DATA, 3V3, GND for an I²S/PDM microphone breakout.' },
      J5: { p: 'Hirose TF31 18-pin FPC', n: '0.5 mm FPC: an EYE-SPI link to the ILI9341 TFT (SPI).' },
      P1: { p: 'RV16AF 10 kΩ potentiometer', n: 'Read by the ADC. This is the “twist it” input.' },
      P2: { p: 'JST-XH 3-pin', n: 'NeoPixel header: 5 V, data, GND.' },
      SW1: { p: 'Slide switch', n: 'Main power switch between the battery and VBAT.' },
      SW2: { p: 'Tactile switch', n: 'Reset (EN) button.' }, SW3: { p: 'Tactile switch', n: 'BOOT button for ESP32-S3 download mode.' },
      D1: { n: 'Green 3V3 power indicator.' },
    },
  },
  airbrakes: {
    // exported without designators, so it is shown as a display model: no part picking or explode
    key: 'airbrakes', title: 'Airbrakes Controller', short: 'AIRBRAKES', model: 'assets/models/airbrakes.glb', mask: '#12632f', step: 'models/airbrakes.step', stepSize: '16 MB', display: true,
    artwork: { top: 'assets/boards/airbrakes/top.webp', bottom: 'assets/boards/airbrakes/bottom.webp', topSm: 'assets/boards/airbrakes/top-2k.webp', bottomSm: 'assets/boards/airbrakes/bottom-2k.webp' },
  },
  xmas: {
    // exported without designators, so it is shown as a display model: no part picking or explode
    key: 'xmas', title: 'Christmas Tree', short: 'XMAS', model: 'assets/models/xmas.glb', mask: '#11603a', step: 'models/xmas.step', stepSize: '10 MB', display: true,
    artwork: { top: 'assets/boards/xmas/top.webp', bottom: 'assets/boards/xmas/bottom.webp', topSm: 'assets/boards/xmas/top-2k.webp', bottomSm: 'assets/boards/xmas/bottom-2k.webp' },
  },
  gs: {
    key: 'gs', title: 'Liquid Engine Ground Station', short: 'GS', model: 'assets/models/ground_station.glb', mask: '#0d4a28', step: 'models/ground_station.step', stepSize: '13 MB',
    rename: { _: 'LoRa' },
    notes: {
      U1: { p: 'STM32H7B0VBT6', n: 'Arm Cortex-M7 at 280 MHz in LQFP-100.' },
      _: { p: 'SX1262 LoRa module', n: 'RF telemetry. It feeds the SMA through an impedance-matched trace.', k: 'Module' },
      J1: { p: 'Cinch 142-0701-801 SMA', n: 'Edge-mount SMA jack for the antenna.' },
      J2: { p: 'GCT USB4105 USB-C', n: 'USB-C for serial and power.' },
      J4: { p: 'ASSMANN DB9', n: 'DB9 connector for the RS-422 link.' },
    },
  },
};

const KIND_ORDER = ['Module', 'IC', 'Connector', 'Connector / pot', 'Switch', 'Inductor', 'Crystal', 'Diode / LED', 'Transistor', 'Resistor', 'Capacitor', 'Ferrite bead', 'Mount', 'Part'];
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function info(comp, cfg) {
  const notes = cfg.notes || {};
  const prefix = (/^[A-Z]+/.exec(comp.name) || [''])[0];
  const note = notes[comp.name] || (prefix === 'D' && notes.D) || {};
  const raw = comp.part || '';
  let part = note.p;
  if (!part) {
    let m;
    if ((m = /^([RC])(0201|0402|0603|0805|1206)$/.exec(raw))) part = `${m[2]} ${m[1] === 'R' ? 'resistor' : 'capacitor'}`;
    else if ((m = /^c-([\w-]+?)-(?:s|e\d)-3d$/i.exec(raw))) part = m[1].toUpperCase();
    else if (/^Cap_Kemet_T495/.test(raw)) part = 'Kemet T495 tantalum capacitor';
    else if (/^LED_0603_GREEN/.test(raw)) part = 'Green LED (0603)';
    else if (/^\d{6,}$/.test(raw) || /^Open CASCADE/.test(raw) || !raw) part = '';
    else part = comp.pretty;
  }
  return {
    des: (cfg.rename && cfg.rename[comp.name]) || comp.name,
    kind: note.k || comp.kind,
    part, note: note.n || '',
  };
}

const stages = new Map();
export function initStage(el) {
  if (stages.has(el)) return stages.get(el);
  const cfg = BOARDS[el.dataset.stage];
  if (!cfg) return null;
  const s = new Stage(el, cfg);
  stages.set(el, s);
  return s;
}

export function openViewer(key, opener) {
  const inline = document.querySelector(`.stage[data-stage="${key}"]:not(.stage--modal)`);
  if (inline) { const s = initStage(inline); s && s.enterFull(opener); return; }
  const cfg = BOARDS[key]; if (!cfg) return;
  const el = h('div', { class: 'stage stage--modal', 'data-stage': key });
  document.body.appendChild(el);
  const s = new Stage(el, cfg, { modal: true });
  s.enterFull(opener);
}

class Stage {
  constructor(el, cfg, opts = {}) {
    this.el = el; this.cfg = cfg; this.opts = opts;
    this.full = false; this.introDone = false; this.isolated = false;
    this.touch = coarsePointer;
    this.build();
    try {
      this.viewer = new BoardViewer(this.gl, { label: `${cfg.title}: interactive 3D model`, autoRotate: false, maxDpr: this.touch ? 1.75 : 2 });
    } catch (err) {
      console.warn('WebGL unavailable', err);
      this.el.classList.add('no-webgl');
      this.loadText.textContent = 'WebGL unavailable: showing a render instead';
      return;
    }
    this.bind();
    this.load();
  }

  /* -------------------------------------------------------------- DOM */
  build() {
    const c = this.cfg, el = this.el;
    el.classList.add('is-init');
    if (this.touch) el.classList.add('is-inline-touch');
    this.gl = h('div', { class: 'stage-gl' });
    el.appendChild(this.gl);
    const ui = this.ui = h('div', { class: 'stage-ui' });
    const views = [['iso', 'Iso'], ['top', 'Top'], ['bottom', 'Bottom'], ['side', 'Side']];
    ui.innerHTML = `
      <div class="stage-badge"><span class="dot-live"></span><b>${esc(c.short)}</b><span class="hide-sm" data-count>live STEP model</span></div>
      <div class="stage-full-title">${esc(c.title)}</div>
      <div class="stage-top">
        <button class="sbtn" type="button" data-act="parts" aria-pressed="false" aria-label="Parts list">${icons.parts}<span class="slabel">Parts</span></button>
        ${c.step ? `<a class="sbtn" href="${c.step}" download aria-label="Download STEP file (${c.stepSize})" title="Download STEP (${c.stepSize})">${icons.download}<span class="slabel">STEP</span></a>` : ''}
        <button class="sbtn" type="button" data-act="shot" aria-label="Save screenshot" title="Save screenshot">${icons.shot}</button>
        <button class="sbtn" type="button" data-act="full" aria-label="Fullscreen viewer" title="Fullscreen (F)">${icons.full}</button>
      </div>
      <div class="stage-load"><span data-load-text>Loading model</span><div class="stage-load-bar"><span></span></div></div>
      <div class="stage-hint">${(this.touch ? 'Drag to orbit · pinch to zoom · two fingers to pan' : 'Drag to orbit · right-drag to pan · Ctrl/⌘ + scroll to zoom') + (c.display ? '' : this.touch ? ' · tap a part' : ' · click a part')}</div>
      <div class="stage-zoomhint" aria-hidden="true">Hold <kbd>Ctrl</kbd> / <kbd>⌘</kbd> and scroll to zoom</div>
      <div class="stage-measure" aria-live="polite"></div>
      <button class="sbtn sbtn--primary stage-tap" type="button" data-act="full">${icons.cube}<span>Tap to explore in 3D</span></button>
      <div class="stage-card" aria-live="polite"></div>
      <aside class="stage-parts" aria-label="Parts list" data-lenis-prevent>
        <header><p><span>Bill of materials</span><span data-parts-count></span></p><input type="search" placeholder="Search U1, USB, inductor…" aria-label="Search parts" /></header>
        <ul></ul>
      </aside>
      <div class="stage-menu" role="menu"></div>
      <div class="stage-bar" role="toolbar" aria-label="3D viewer controls">
        <div class="sgroup">${views.map(([k, l]) => `<button class="sbtn" type="button" data-view="${k}" aria-pressed="${k === 'iso'}" title="${l} view">${icons[k]}<span class="slabel">${l}</span></button>`).join('')}</div>
        <span class="sep"></span>
        <label class="srange" title="Explode (E)">${icons.explode}<span class="slabel">Explode</span><input type="range" min="0" max="100" value="0" aria-label="Explode assembly" data-explode /></label>
        <span class="sep"></span>
        <button class="sbtn" type="button" data-act="xray" aria-pressed="false" title="X-ray board (X)">${icons.xray}<span class="slabel">X-ray</span></button>
        <button class="sbtn" type="button" data-act="layers" aria-pressed="false" aria-haspopup="true" title="Layers & section">${icons.layers}<span class="slabel">Layers</span></button>
        <button class="sbtn" type="button" data-act="measure" aria-pressed="false" title="Measure (M)">${icons.measure}<span class="slabel">Measure</span></button>
        <button class="sbtn" type="button" data-act="rotate" aria-pressed="false" title="Auto-rotate (R)">${icons.rotate}<span class="slabel">Spin</span></button>
      </div>`;
    el.appendChild(ui);
    // the toolbar wraps to two rows on phones; overlays above it follow its height
    const bar = $('.stage-bar', ui);
    this._barRO = new ResizeObserver(() => { if (bar.offsetHeight) el.style.setProperty('--bar-top', (bar.offsetHeight + 14) + 'px'); });
    this._barRO.observe(bar);
    this.tip = h('div', { class: 'stage-tip', 'aria-hidden': 'true' });
    el.appendChild(this.tip);
    this.mLabel = h('div', { class: 'measure-label', hidden: true });
    ui.appendChild(this.mLabel);
    this.loadText = $('[data-load-text]', ui);
    this.loadBar = $('.stage-load-bar span', ui);
    this.card = $('.stage-card', ui);
    this.parts = $('.stage-parts', ui);
    this.menu = $('.stage-menu', ui);
    this.measureEl = $('.stage-measure', ui);
    this.hint = $('.stage-hint', ui);
    this.zoomHint = $('.stage-zoomhint', ui);
    this.explode = $('[data-explode]', ui);
    // layer menu
    const m = [`<h4>Show</h4><label><input type="checkbox" data-layer="parts" checked> Components</label>`];
    if (c.artwork) m.push(`<label><input type="checkbox" data-layer="top" checked> Top copper + silk</label><label><input type="checkbox" data-layer="bottom" checked> Bottom copper + silk</label>`);
    (c.extras || []).forEach((x, i) => m.push(`<label><input type="checkbox" data-extra="${i}"> ${esc(x.label)}</label>`));
    m.push(`<h4>Section</h4><label><input type="checkbox" data-section> Cross-section cut</label><div class="srange"><input type="range" min="-100" max="100" value="0" aria-label="Section position" data-section-range disabled /></div>`);
    this.menu.innerHTML = m.join('');
  }

  /* ------------------------------------------------------------ wiring */
  bind() {
    const v = this.viewer, ui = this.ui;
    ui.addEventListener('click', e => {
      const b = e.target.closest('[data-act], [data-view]');
      if (!b) return;
      if (b.dataset.view) { this.restore(); v.setView(b.dataset.view); return; }
      this.act(b.dataset.act);
    });
    this.explode.addEventListener('input', () => { v.setExplode(this.explode.value / 100); this.fill(this.explode); this.hideHint(); });
    this.explode.addEventListener('change', () => { if (!v.selected) v.refit(); });
    this.menu.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.layer) v.setLayer(t.dataset.layer, t.checked);
      else if (t.dataset.extra !== undefined) this.toggleExtra(+t.dataset.extra, t.checked);
      else if (t.hasAttribute('data-section')) {
        const r = $('[data-section-range]', this.menu); r.disabled = !t.checked;
        v.setSection(t.checked ? r.value / 100 : null);
      }
    });
    this.menu.addEventListener('input', e => { if (e.target.hasAttribute('data-section-range')) { v.setSection(e.target.value / 100); this.fill(e.target, -100, 100); } });
    document.addEventListener('pointerdown', e => {
      if (!this.menu.classList.contains('is-on')) return;
      if (!this.menu.contains(e.target) && !e.target.closest('[data-act="layers"]')) this.toggleMenu(false);
    });

    // parts panel
    const input = $('input', this.parts);
    input.addEventListener('input', () => this.renderParts(input.value));
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { const first = $('ul button', this.parts); first && first.click(); }
      if (e.key === 'Escape') { e.stopPropagation(); input.value ? (input.value = '', this.renderParts('')) : this.act('parts'); }
    });
    const list = $('ul', this.parts);
    list.addEventListener('click', e => {
      const b = e.target.closest('button[data-i]'); if (!b) return;
      const comp = v.components[+b.dataset.i];
      this.restore(); v.select(comp, true); this.hideHint();
    });
    list.addEventListener('pointerover', e => { const b = e.target.closest('button[data-i]'); v.hover(b ? v.components[+b.dataset.i] : null); });
    list.addEventListener('pointerleave', () => v.hover(null));

    this.card.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('x')) v.select(null);
      if (b.dataset.card === 'focus') v.focusComponent(v.selected);
      if (b.dataset.card === 'isolate') this.isolate(!this.isolated);
    });

    // inline wheel: zoom only with Ctrl/⌘ (or in fullscreen) so the page keeps scrolling
    this.el.addEventListener('wheel', e => {
      const allow = this.full || e.ctrlKey || e.metaKey;
      v.controls.enableZoom = allow;
      if (!allow && e.target.closest('.viewer-canvas')) this.flashZoomHint();
    }, { capture: true, passive: true });
    v.controls.enableZoom = false;

    // viewer events
    v.addEventListener('state', () => this.sync());
    v.addEventListener('hover', e => {
      const c = e.detail;
      $$('.stage-parts button.is-hl', this.parts).forEach(b => b.classList.remove('is-hl'));
      if (c) $(`.stage-parts button[data-i="${v.components.indexOf(c)}"]`, this.parts)?.classList.add('is-hl');
    });
    v.addEventListener('pointer', e => this.moveTip(e.detail));
    v.addEventListener('select', e => this.showCard(e.detail));
    v.addEventListener('measure', e => this.showMeasure(e.detail));
    v.addEventListener('render', () => this.placeMeasureLabel());
    v.controls.addEventListener('start', () => { this.hideHint(); this.toggleMenu(false); });

    // keyboard
    this.el.addEventListener('pointerenter', () => { this.hot = true; });
    this.el.addEventListener('pointerleave', () => { this.hot = false; });
    this._onKey = e => this.key(e);
    document.addEventListener('keydown', this._onKey);

    // visibility: pause rendering off-screen, play the intro on first view
    this._unvis = onVisible(this.el, (vis, en) => {
      v.setVisible(vis || this.full);
      if (vis && en.intersectionRatio > 0.3) this.maybeIntro();
    }, { persistent: true, threshold: [0, 0.35] });
  }

  async load() {
    const v = this.viewer;
    try {
      await v.load(this.cfg, p => {
        this.loadBar.style.width = Math.round(p * 100) + '%';
        this.loadText.textContent = `Loading model · ${Math.round(p * 100)}%`;
      });
    } catch (err) {
      console.error(err);
      this.loadText.textContent = 'Could not load the 3D model';
      this.el.classList.add('no-webgl');
      return;
    }
    this.loaded = true;
    this.el.classList.add('is-loaded');
    if (this.cfg.display) this.el.classList.add('is-display');
    $('[data-count]', this.ui).textContent = this.cfg.display ? 'live STEP model' : `${v.components.length} parts · live STEP model`;
    this.renderParts('');
    this.sync();
    if (this.full) { v.setView('iso', 0); this.maybeIntro(true); }
    else {
      const r = this.el.getBoundingClientRect();
      if (r.top < innerHeight * 0.75 && r.bottom > innerHeight * 0.25) this.maybeIntro();
    }
  }

  maybeIntro(force) {
    if (!this.loaded || this.introDone) return;
    if (!force && !this.full) { const r = this.el.getBoundingClientRect(); if (r.top > innerHeight * 0.8 || r.bottom < innerHeight * 0.2) return; }
    this.introDone = true;
    if (!reduceMotion) this.viewer.playIntro();
    if (this.touch && !reduceMotion) setTimeout(() => !this.viewer.userInteracted && this.viewer.setAutoRotate(true), 2300);
  }

  /* ---------------------------------------------------------- actions */
  act(a) {
    const v = this.viewer;
    if (a !== 'layers') this.toggleMenu(false);
    switch (a) {
      case 'full': this.full ? this.exitFull() : this.enterFull(); break;
      case 'xray': v.setXray(!v.state.xray); break;
      case 'rotate': v.setAutoRotate(!v.state.autoRotate); break;
      case 'measure': v.select(null); v.setMeasuring(!v.state.measuring); break;
      case 'layers': this.toggleMenu(); break;
      case 'parts': {
        const on = !this.parts.classList.contains('is-on');
        this.parts.classList.toggle('is-on', on);
        $('[data-act="parts"]', this.ui).setAttribute('aria-pressed', String(on));
        if (on && !this.touch) setTimeout(() => $('input', this.parts).focus({ preventScroll: true }), 300);
        break;
      }
      case 'shot': {
        if (!this.loaded) return;
        const url = v.screenshot();
        const link = h('a', { href: url, download: `${this.cfg.key}-noel-johnbosco.png` });
        document.body.appendChild(link); link.click(); link.remove();
        toast('Screenshot saved');
        break;
      }
    }
    this.hideHint();
  }

  toggleMenu(force) {
    const btn = $('[data-act="layers"]', this.ui);
    const on = force ?? !this.menu.classList.contains('is-on');
    this.menu.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    if (on) {
      const sr = this.el.getBoundingClientRect(), br = btn.getBoundingClientRect();
      const w = this.menu.offsetWidth || 230;
      this.menu.style.left = Math.max(8, Math.min(sr.width - w - 8, br.left - sr.left + br.width / 2 - w / 2)) + 'px';
    }
  }

  async toggleExtra(i, on) {
    const x = this.cfg.extras[i];
    $$('[data-extra]', this.menu).forEach(cb => { if (+cb.dataset.extra !== i) cb.checked = false; });
    this.restore();
    this.viewer.select(null);
    await this.viewer.showExtra(x, on);
    $$('[data-layer]', this.menu).forEach(cb => { cb.disabled = on; });
  }

  isolate(on) {
    const v = this.viewer;
    this.isolated = on && !!v.selected;
    if (this.isolated) { for (const c of v.components) c.node.visible = c === v.selected; v.invalidate(); }
    else v.applyLayers();
    const b = $('[data-card="isolate"]', this.card); if (b) b.setAttribute('aria-pressed', String(this.isolated));
  }
  restore() { if (this.isolated) this.isolate(false); }

  key(e) {
    if (!(this.full || this.hot) || !this.loaded) return;
    if (e.target.closest && e.target.closest('input, textarea') && e.key !== 'Escape') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.palette:not([hidden]), .lightbox:not([hidden])')) return;
    const v = this.viewer;
    const k = e.key.toLowerCase();
    const map = { 1: 'iso', 2: 'top', 3: 'bottom', 4: 'side' };
    if (map[k]) { v.setView(map[k]); }
    else if (k === 'e' && !this.cfg.display) { const to = v.state.explode > 0.5 ? 0 : 1; v.setExplode(to); this.explode.value = to * 100; this.fill(this.explode); if (!v.selected) v.refit(); }
    else if (k === 'x') this.act('xray');
    else if (k === 'm') this.act('measure');
    else if (k === 'r') this.act('rotate');
    else if (k === 'p' && !this.cfg.display) this.act('parts');
    else if (k === 'f') this.act('full');
    else if (e.key === 'Escape') {
      if (this.menu.classList.contains('is-on')) this.toggleMenu(false);
      else if (v.state.measuring) v.setMeasuring(false);
      else if (v.selected) { this.restore(); v.select(null); }
      else if (this.full) this.exitFull();
      else return;
    } else if (e.key === 'Tab' && this.full) { this.trap(e); return; }
    else return;
    e.preventDefault();
    this.hideHint();
  }

  trap(e) {
    const f = $$('button:not([disabled]), a[href], input:not([disabled])', this.el).filter(x => x.offsetParent !== null);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
  }

  /* -------------------------------------------------------- fullscreen */
  enterFull(opener) {
    if (this.full) return;
    this.full = true;
    this.returnFocus = opener || document.activeElement;
    if (!this.opts.modal) {
      this.ph = h('div', { class: 'stage-ph', 'aria-hidden': 'true' });
      this.ph.style.height = this.el.offsetHeight + 'px';
      this.el.replaceWith(this.ph);
      document.body.appendChild(this.el);
    }
    this.el.classList.add('is-full');
    this.el.setAttribute('data-lenis-prevent', '');
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', `${this.cfg.title}: 3D viewer`);
    app.lock && app.lock(true);
    if (this.viewer) { this.viewer.controls.enableZoom = true; this.viewer.setVisible(true); }
    this.prevHash = location.hash;
    history.replaceState(null, '', '#3d-' + this.cfg.key);
    const b = $$('[data-act="full"]', this.ui);
    b.forEach(x => { if (!x.classList.contains('stage-tap')) { x.innerHTML = icons.exit; x.setAttribute('aria-label', 'Exit fullscreen'); } });
    if (this.viewer && this.loaded) requestAnimationFrame(() => this.viewer.setView(this.viewer.state.view || 'iso'));
    setTimeout(() => $('.stage-top [data-act="full"]', this.ui)?.focus({ preventScroll: true }), 60);
    this.maybeIntro(true);
  }

  exitFull() {
    if (!this.full) return;
    this.full = false;
    this.el.classList.remove('is-full');
    this.el.removeAttribute('data-lenis-prevent');
    ['role', 'aria-modal', 'aria-label'].forEach(a => this.el.removeAttribute(a));
    app.lock && app.lock(false);
    history.replaceState(null, '', this.prevHash && !this.prevHash.startsWith('#3d-') ? this.prevHash : location.pathname + location.search);
    if (this.opts.modal) { this.destroy(); this.returnFocus?.focus?.({ preventScroll: true }); return; }
    this.ph.replaceWith(this.el); this.ph = null;
    const b = $('.stage-top [data-act="full"]', this.ui);
    if (b) { b.innerHTML = icons.full; b.setAttribute('aria-label', 'Fullscreen viewer'); }
    if (this.viewer) {
      this.viewer.controls.enableZoom = false;
      this.parts.classList.remove('is-on'); $('[data-act="parts"]', this.ui).setAttribute('aria-pressed', 'false');
      requestAnimationFrame(() => this.viewer.setView(this.viewer.state.view || 'iso'));
    }
    if (this.returnFocus && this.returnFocus.isConnected && !this.el.contains(this.returnFocus)) this.returnFocus.focus({ preventScroll: true });
  }

  destroy() {
    document.removeEventListener('keydown', this._onKey);
    this._barRO && this._barRO.disconnect();
    this._unvis && this._unvis();
    this.viewer && this.viewer.dispose();
    this.el.remove();
  }

  /* ------------------------------------------------------------- views */
  sync() {
    const v = this.viewer, st = v.state, ui = this.ui;
    const set = (sel, on) => { const b = $(sel, ui); b && b.setAttribute('aria-pressed', String(!!on)); };
    set('[data-act="xray"]', st.xray); set('[data-act="measure"]', st.measuring); set('[data-act="rotate"]', st.autoRotate);
    $$('[data-view]', ui).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === st.view)));
    if (document.activeElement !== this.explode) { this.explode.value = Math.round(st.explode * 100); this.fill(this.explode); }
    this.el.classList.toggle('is-measuring', !!st.measuring);
    this.measureEl.classList.toggle('is-on', !!st.measuring);
    if (st.measuring && !this.measureEl.innerHTML) this.measureEl.innerHTML = 'Click two points on the model';
    if (!st.measuring) { this.measureEl.innerHTML = ''; this.mLabel.hidden = true; }
  }

  fill(input, min = 0, max = 100) { input.style.setProperty('--fill', ((input.value - min) / (max - min) * 100) + '%'); }

  renderParts(q) {
    const v = this.viewer, list = $('ul', this.parts);
    const query = q.trim().toLowerCase();
    const groups = new Map();
    v.components.forEach((c, i) => {
      const inf = info(c, this.cfg);
      const hay = `${inf.des} ${inf.part} ${inf.kind} ${inf.note} ${c.part}`.toLowerCase();
      if (query && !hay.includes(query)) return;
      if (!groups.has(inf.kind)) groups.set(inf.kind, []);
      groups.get(inf.kind).push({ i, inf });
    });
    const kinds = [...groups.keys()].sort((a, b) => (KIND_ORDER.indexOf(a) + 99) % 99 - (KIND_ORDER.indexOf(b) + 99) % 99);
    let n = 0;
    list.innerHTML = kinds.map(k => {
      const items = groups.get(k).sort((a, b) => natural(a.inf.des, b.inf.des));
      n += items.length;
      return `<li><h5>${esc(k)} · ${items.length}</h5>${items.map(({ i, inf }) => `<button type="button" data-i="${i}" class="${v.selected === v.components[i] ? 'is-sel' : ''}"><b>${esc(inf.des)}</b><span>${esc(inf.part || inf.kind)}</span></button>`).join('')}</li>`;
    }).join('') || `<li class="empty">No parts match “${esc(q)}”.</li>`;
    $('[data-parts-count]', this.parts).textContent = query ? `${n} / ${v.components.length}` : `${v.components.length} parts`;
  }

  moveTip(d) {
    if (!d || !d.comp || this.viewer.state.measuring) { this.tip.classList.remove('is-on'); return; }
    const inf = info(d.comp, this.cfg);
    this.tip.innerHTML = `<b>${esc(inf.des)}</b>${esc(inf.part || inf.kind)}`;
    const r = this.el.getBoundingClientRect();
    const tw = this.tip.offsetWidth, th = this.tip.offsetHeight;
    let x = d.x - r.left + 16, y = d.y - r.top + 18;
    if (x + tw > r.width - 8) x = d.x - r.left - tw - 12;
    if (y + th > r.height - 8) y = d.y - r.top - th - 12;
    this.tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    this.tip.classList.add('is-on');
  }

  showCard(comp) {
    $$('.stage-parts button.is-sel', this.parts).forEach(b => b.classList.remove('is-sel'));
    if (!comp) { this.card.classList.remove('is-on'); this.restore(); return; }
    $(`.stage-parts button[data-i="${this.viewer.components.indexOf(comp)}"]`, this.parts)?.classList.add('is-sel');
    const inf = info(comp, this.cfg);
    const s = comp.size;
    this.card.innerHTML = `
      <button class="x" type="button" aria-label="Close part details">${icons.close}</button>
      <div><span class="des">${esc(inf.des)}</span><span class="kind">${esc(inf.kind)}</span></div>
      ${inf.part ? `<p class="part">${esc(inf.part)}</p>` : ''}
      ${inf.note ? `<p class="note">${esc(inf.note)}</p>` : ''}
      <dl><dt>Footprint</dt><dd>${s.x.toFixed(1)} × ${s.z.toFixed(1)} mm</dd><dt>Height</dt><dd>${s.y.toFixed(2)} mm</dd><dt>Side</dt><dd>${comp.side > 0 ? 'Top' : 'Bottom'}</dd></dl>
      <div class="row"><button class="sbtn" type="button" data-card="focus">${icons.focus}Focus</button><button class="sbtn" type="button" data-card="isolate" aria-pressed="false">${icons.layers}Isolate</button></div>`;
    this.card.classList.add('is-on');
    this.isolated = false;
  }

  showMeasure(d) {
    const el = this.measureEl;
    if (!this.viewer.state.measuring) return;
    if (!d) { el.innerHTML = 'Click two points on the model'; this.mLabel.hidden = true; return; }
    if (d.pending) { el.innerHTML = 'Now click a second point'; this.mLabel.hidden = true; return; }
    el.innerHTML = `<b>${d.distance.toFixed(2)} mm</b> &nbsp;ΔX ${d.dx.toFixed(2)} · ΔY ${d.dy.toFixed(2)} · ΔZ ${d.dz.toFixed(2)}<br><span class="muted">Click again to start a new measurement · Esc to finish</span>`;
    this.mPoints = [d.a, d.b];
    this.mLabel.textContent = d.distance.toFixed(2) + ' mm';
    this.mLabel.hidden = false;
    this.placeMeasureLabel();
  }
  placeMeasureLabel() {
    if (this.mLabel.hidden || !this.mPoints) return;
    const mid = this.mPoints[0].clone().add(this.mPoints[1]).multiplyScalar(0.5);
    const p = this.viewer.project(mid);
    this.mLabel.style.left = p.x + 'px'; this.mLabel.style.top = p.y + 'px';
    this.mLabel.style.visibility = p.behind ? 'hidden' : '';
  }

  flashZoomHint() {
    if (this.touch) return;
    this.zoomHint.classList.add('is-on');
    clearTimeout(this._zt); this._zt = setTimeout(() => this.zoomHint.classList.remove('is-on'), 1100);
  }
  hideHint() { this.hint.classList.add('is-off'); }
}
