/* ==========================================================================
   Block diagrams: data-driven SVG with orthogonal routing, animated signal
   and power flow, and hover tracing of each block's connections.
   ========================================================================== */
import { gsap, DrawSVGPlugin } from '../vendor/libs.min.js';
import { reduceMotion, onVisible } from './util.js';
gsap.registerPlugin(DrawSVGPlugin);

const N = (x, y, w, h, t, s, d, cls = '') => ({ x, y, w, h, t, s, d, cls });

const DIAGRAMS = {
  tse: {
    vb: [920, 380],
    groups: [
      { x: 10, y: 22, w: 160, h: 234, label: 'Sensors' },
      { x: 215, y: 22, w: 200, h: 234, label: 'Low-noise analog' },
      { x: 690, y: 6, w: 220, h: 280, label: 'Outputs' },
      { x: 10, y: 296, w: 900, h: 78, label: 'Power' },
    ],
    nodes: {
      lc: N(20, 50, 140, 44, 'Load cell', 'strain bridge', 'Thrust measurement. The bridge is excited from the same 5 V reference the ADC uses, so the reading is ratiometric.'),
      pt: N(20, 120, 140, 44, 'Pressure xducer', 'analog input', 'Chamber / feed pressure into the 24-bit ADC.'),
      rtd: N(20, 190, 140, 44, 'PT1000 RTD', 'temperature', 'Platinum RTD read by the MAX31865.'),
      adc: N(225, 50, 180, 44, 'AD7190', '24-bit Σ-Δ ADC', 'Up to 4.8 kSPS, with a low-noise PGA for bridge-level signals.'),
      ref: N(225, 120, 180, 44, 'REF5050', '5 V reference', 'Precision reference for ratiometric measurement.'),
      max: N(225, 190, 180, 44, 'MAX31865', 'RTD-to-digital', 'RTD converter with fault detection, on SPI.'),
      mcu: N(470, 85, 160, 110, 'RP2350B', 'QSPI flash · USB-C', 'Dual Cortex-M33. It runs the DAQ, the logger and the arm / fire state machine.', 'core'),
      lora: N(700, 30, 200, 44, 'SX1262 LoRa', 'telemetry · arm / fire', 'Long-range link to the ground station, so nobody stands near a live motor.'),
      sd: N(700, 95, 200, 44, 'microSD', 'SDIO logging', 'High-rate local log of every channel.'),
      pyro: N(700, 160, 200, 44, 'Pyro channel', 'MOSFET · continuity sense', 'Igniter drive with continuity check and a flyback diode.'),
      buzz: N(700, 225, 200, 44, 'Buzzer + LEDs', 'status', 'Audible and visual arm / fire state.'),
      vin: N(20, 318, 120, 44, 'VIN', 'battery', 'Battery input to the stand.', 'pwr'),
      fet: N(180, 318, 150, 44, 'P-FET', 'reverse polarity', 'Low-loss reverse-polarity protection.', 'pwr'),
      buck: N(370, 318, 150, 44, 'TPS62142', 'buck', 'Efficient step-down for the digital side.', 'pwr'),
      ldo8: N(560, 318, 150, 44, 'LT3045', '8 V ultra-low-noise', 'Ultra-low-noise pre-regulator ahead of the analog rails.', 'pwr'),
      ldos: N(750, 318, 150, 44, '3V3 / 5 V LDOs', 'analog rails', 'Clean rails for the ADC, reference and sensor excitation.', 'pwr'),
    },
    edges: [
      ['lc', 'adc', 'sig', '', { bx: 0.3 }], ['pt', 'adc', 'sig', '', { bx: 0.75, mx: 192 }], ['rtd', 'max', 'sig'],
      ['ref', 'adc', 'sig', 'VREF', { from: 't', to: 'b' }],
      ['adc', 'mcu', 'sig', 'SPI', { bx: 0.2, mx: 440 }], ['max', 'mcu', 'sig', 'SPI', { bx: 0.8, mx: 440 }],
      ['mcu', 'lora', 'sig', 'SPI', { ax: 0.12, mx: 665 }], ['mcu', 'sd', 'sig', 'SDIO', { ax: 0.37, mx: 665 }],
      ['mcu', 'pyro', 'sig', 'GPIO', { ax: 0.63, mx: 680 }], ['mcu', 'buzz', 'sig', 'PWM', { ax: 0.9, mx: 650 }],
      ['vin', 'fet', 'pwr'], ['fet', 'buck', 'pwr'], ['buck', 'ldo8', 'pwr'], ['ldo8', 'ldos', 'pwr'],
      ['buck', 'mcu', 'pwr', '3V3', { from: 't', to: 'b', ax: 0.55, bx: 0.5, my: 262 }],
    ],
  },
  cm5: {
    vb: [640, 384],
    groups: [{ x: 10, y: 236, w: 620, h: 140, label: 'Power' }],
    nodes: {
      nvme: N(20, 24, 140, 46, 'M.2 NVMe', 'storage', 'M.2 socket for an NVMe SSD on PCIe Gen 2.'),
      eth: N(175, 24, 140, 46, 'RJ45', 'MagJack', 'Gigabit Ethernet through an integrated-magnetics jack. The MDI pairs are impedance controlled.'),
      dsi: N(330, 24, 140, 46, 'Display', 'MIPI-DSI', 'DSI display connector for the field-monitor screen.'),
      usb: N(485, 24, 140, 46, 'USB 2.0', 'host ports', 'USB 2.0 peripherals.'),
      cm5: N(20, 130, 605, 64, 'Raspberry Pi CM5', 'BCM2712 · quad Cortex-A76 · 2× 100-pin board-to-board', 'The compute module mates through two high-density connectors. The carrier breaks out its high-speed interfaces.', 'core'),
      bat: N(20, 262, 130, 44, '2S Li-ion', 'battery', 'Primary field power.', 'pwr'),
      usbc: N(20, 318, 130, 44, 'USB-C', '5 V input', 'Bench / charger power.', 'pwr'),
      mux: N(190, 290, 130, 44, 'TPS2117', 'power mux', 'Seamless priority switch-over between battery and USB-C.', 'pwr'),
      b5: N(360, 262, 130, 44, 'TPS56339', '5 V buck', 'Main 5 V rail for the CM5.', 'pwr'),
      b3: N(360, 318, 130, 44, 'TPS56339', '3V3 buck', '3V3 rail for carrier peripherals.', 'pwr'),
    },
    edges: [
      ['cm5', 'nvme', 'sig', 'PCIe Gen 2', { from: 't', to: 'b', ax: 70 / 605 }],
      ['cm5', 'eth', 'sig', 'MDI', { from: 't', to: 'b', ax: 225 / 605 }],
      ['cm5', 'dsi', 'sig', 'DSI', { from: 't', to: 'b', ax: 380 / 605 }],
      ['cm5', 'usb', 'sig', 'USB', { from: 't', to: 'b', ax: 535 / 605 }],
      ['bat', 'mux', 'pwr', '', { bx: 0.3 }], ['usbc', 'mux', 'pwr', '', { bx: 0.7 }],
      ['mux', 'b5', 'pwr', '', { ax: 0.3 }], ['mux', 'b3', 'pwr', '', { ax: 0.7 }],
      ['b5', 'cm5', 'pwr', '5 V', { from: 't', to: 'b', bx: 405 / 605 }],
      ['b3', 'cm5', 'pwr', '3V3', { from: 'r', to: 'b', bx: 560 / 605 }],
    ],
  },
  bopit: {
    vb: [640, 392],
    groups: [{ x: 10, y: 296, w: 620, h: 90, label: 'Power' }],
    nodes: {
      imu: N(20, 36, 170, 44, 'BNO055 IMU', '9-DOF · sensor fusion', '“Shake it”: the IMU fuses its own orientation on-chip.'),
      mic: N(20, 100, 170, 44, 'PDM mic', 'MP23DB01 MEMS', '“Yell into it”: audio level from a PDM microphone.'),
      pot: N(20, 164, 170, 44, 'Rotary pot', '10 kΩ · RV16', '“Twist it”: the knob on the Labubu’s ear.'),
      usb: N(20, 228, 170, 44, 'USB-C', 'native USB', 'Flashing and serial straight to the ESP32-S3.'),
      esp: N(240, 40, 160, 240, 'ESP32-S3', 'WROOM-1 · N16R8', 'Runs the game loop, rounds, timing and persistent high scores.', 'core'),
      lcd: N(450, 50, 170, 44, 'ILI9341 TFT', '2.4″ · EYE-SPI FPC', 'Prompts, score and round timer.'),
      dfp: N(450, 120, 170, 44, 'DFPlayer Mini', 'MP3 → speaker', 'Voice prompts from the microSD, played through the speaker.'),
      neo: N(450, 190, 170, 44, 'NeoPixels', 'JST-XH · 5 V', 'Addressable LEDs driven from one GPIO.'),
      bat: N(20, 318, 130, 44, '2S Li-ion', 'terminal block', 'Battery input.', 'pwr'),
      sw: N(180, 318, 110, 44, 'SW1', 'slide switch', 'Main power switch.', 'pwr'),
      buck: N(320, 318, 140, 44, 'TPS56339', '3V3 buck', 'Main logic rail.', 'pwr'),
      ldo: N(490, 318, 130, 44, 'NCP718', '5 V LDO', '5 V for the NeoPixel header.', 'pwr'),
    },
    edges: [
      ['imu', 'esp', 'sig', 'I²C', { bx: 18 / 240 }], ['mic', 'esp', 'sig', 'I²S', { bx: 82 / 240 }], ['pot', 'esp', 'sig', 'ADC', { bx: 146 / 240 }], ['usb', 'esp', 'sig', 'USB', { bx: 210 / 240 }],
      ['esp', 'lcd', 'sig', 'SPI', { ax: 32 / 240 }], ['esp', 'dfp', 'sig', 'UART', { ax: 102 / 240 }], ['esp', 'neo', 'sig', 'GPIO', { ax: 172 / 240 }],
      ['bat', 'sw', 'pwr'], ['sw', 'buck', 'pwr', 'VBAT'],
      ['sw', 'ldo', 'pwr', '', { from: 'b', to: 'b', my: 378 }],
      ['buck', 'esp', 'pwr', '3V3', { from: 't', to: 'b', ax: 0.5, bx: (390 - 240) / 160 }],
      ['ldo', 'neo', 'pwr', '5 V', { from: 't', to: 'b', ax: 0.5, bx: (555 - 450) / 170 }],
    ],
  },
};

function anchor(n, side, f = 0.5) {
  if (side === 'r') return [n.x + n.w, n.y + n.h * f];
  if (side === 'l') return [n.x, n.y + n.h * f];
  if (side === 't') return [n.x + n.w * f, n.y];
  return [n.x + n.w * f, n.y + n.h];
}
function route(A, B, o = {}) {
  let from = o.from, to = o.to;
  if (!from) {
    if (B.x >= A.x + A.w) { from = 'r'; to = 'l'; }
    else if (B.x + B.w <= A.x) { from = 'l'; to = 'r'; }
    else if (B.y > A.y) { from = 'b'; to = 't'; } else { from = 't'; to = 'b'; }
  }
  const a = anchor(A, from, o.ax ?? 0.5), b = anchor(B, to, o.bx ?? 0.5);
  const horizA = from === 'l' || from === 'r', horizB = to === 'l' || to === 'r';
  let pts;
  if (horizA && horizB) {
    if (Math.abs(a[1] - b[1]) < 0.5) pts = [a, b];
    else { const mx = o.mx ?? (a[0] + b[0]) / 2; pts = [a, [mx, a[1]], [mx, b[1]], b]; }
  } else if (!horizA && !horizB) {
    if (Math.abs(a[0] - b[0]) < 0.5) pts = [a, b];
    else { const my = o.my ?? (a[1] + b[1]) / 2; pts = [a, [a[0], my], [b[0], my], b]; }
  } else if (horizA) pts = [a, [b[0], a[1]], b];
  else pts = [a, [a[0], b[1]], b];
  return pts;
}
const pathD = pts => 'M' + pts.map(p => p.map(v => +v.toFixed(1)).join(' ')).join(' L');
function labelPos(pts) {
  let best = 0, bl = -1;
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (l > bl) { bl = l; best = i; } }
  const p = pts[best - 1], q = pts[best];
  const vertical = Math.abs(p[0] - q[0]) < 0.5;
  return { x: (p[0] + q[0]) / 2 + (vertical ? 6 : 0), y: (p[1] + q[1]) / 2 + (vertical ? 3 : -6), anchor: vertical ? 'start' : 'middle' };
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initDiagram(el) {
  const key = el.dataset.diagram, D = DIAGRAMS[key];
  if (!D || el.dataset.init) return; el.dataset.init = '1';
  const [W, H] = D.vb;
  const nodes = D.nodes;
  const parts = [];
  parts.push(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(key.toUpperCase())} block diagram">`);
  parts.push(`<defs>${['sig', 'pwr'].map(t => `<marker id="dg-${key}-${t}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1.5 L9 5 L0 8.5 z" fill="${t === 'sig' ? '#8db3ff' : '#ffb81c'}" opacity=".85"/></marker>`).join('')}</defs>`);
  for (const g of D.groups) parts.push(`<g class="dg-g"><rect class="dg-group" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="12"/><text class="dg-group-label" x="${g.x + 12}" y="${g.y + 16}">${esc(g.label)}</text></g>`);
  D.edges.forEach(([a, b, type, label, o], i) => {
    const pts = route(nodes[a], nodes[b], o || {});
    const d = pathD(pts);
    const lp = label ? labelPos(pts) : null;
    parts.push(`<g class="dg-edge-g" data-a="${a}" data-b="${b}" data-i="${i}"><path class="dg-edge" d="${d}" marker-end="url(#dg-${key}-${type})" style="stroke:${type === 'pwr' ? 'rgba(255,184,28,.38)' : 'rgba(141,179,255,.38)'}"/><path class="dg-flow dg-flow--${type}" d="${d}" style="animation-delay:${(-i * 0.37).toFixed(2)}s"/>${lp ? `<text class="dg-elabel" x="${lp.x.toFixed(1)}" y="${lp.y.toFixed(1)}" text-anchor="${lp.anchor}">${esc(label)}</text>` : ''}</g>`);
  });
  for (const [id, n] of Object.entries(nodes)) {
    const core = n.cls === 'core', cx = n.x + n.w / 2;
    const tx = core ? cx : n.x + 12, anchorAttr = core ? ' text-anchor="middle"' : '';
    const ty = n.y + n.h / 2 + (n.s ? -2 : 4);
    parts.push(`<g class="dg-node ${n.cls ? 'is-' + n.cls : ''}" data-id="${id}" tabindex="0" role="button" aria-label="${esc(n.t)}: ${esc(n.d)}"><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="9"/><text x="${tx}" y="${ty}"${anchorAttr} class="dg-t${core ? ' dg-core' : ''}">${esc(n.t)}</text>${n.s ? `<text class="dg-sub" x="${tx}" y="${ty + 14}"${anchorAttr}>${esc(n.s)}</text>` : ''}</g>`);
  }
  parts.push('</svg>');
  el.innerHTML = parts.join('') + '<div class="dg-tip" role="status"></div>';
  el.insertAdjacentHTML('afterend', '<div class="dg-legend"><span><i style="background:#8db3ff"></i>Signal</span><span><i style="background:#ffb81c"></i>Power</span><span class="dg-swipe" hidden>Swipe to pan ⇆</span></div>');
  // narrow screens scroll the diagram sideways: fade the clipped edge and say so
  const swipe = el.nextElementSibling.querySelector('.dg-swipe');
  const edgeFade = () => {
    const max = el.scrollWidth - el.clientWidth;
    el.classList.toggle('can-left', el.scrollLeft > 4);
    el.classList.toggle('can-right', max - el.scrollLeft > 4);
    swipe.hidden = max <= 4;
  };
  el.addEventListener('scroll', edgeFade, { passive: true });
  new ResizeObserver(edgeFade).observe(el);

  const svg = el.querySelector('svg');
  const tip = el.querySelector('.dg-tip');
  const edges = [...el.querySelectorAll('.dg-edge-g')];
  const nodeEls = [...el.querySelectorAll('.dg-node')];
  let pinned = null;

  function focus(id) {
    if (!id) { el.classList.remove('is-focus'); tip.classList.remove('is-on'); nodeEls.forEach(n => n.classList.remove('is-lit')); edges.forEach(e => e.classList.remove('is-lit')); return; }
    el.classList.add('is-focus');
    const lit = new Set([id]);
    edges.forEach(e => { const on = e.dataset.a === id || e.dataset.b === id; e.classList.toggle('is-lit', on); if (on) { lit.add(e.dataset.a); lit.add(e.dataset.b); } });
    nodeEls.forEach(n => n.classList.toggle('is-lit', lit.has(n.dataset.id)));
    const n = nodes[id];
    tip.innerHTML = `<b>${esc(n.t)}</b>${esc(n.d)}`;
    // position tooltip next to the block (in CSS pixels)
    const sr = svg.getBoundingClientRect(), er = el.getBoundingClientRect();
    const k = sr.width / W;
    const left = sr.left - er.left + el.scrollLeft;
    let x = left + (n.x + n.w) * k + 10, y = sr.top - er.top + n.y * k;
    tip.classList.add('is-on');
    const tw = tip.offsetWidth;
    if (x + tw > el.scrollLeft + er.width - 6) x = left + n.x * k - tw - 10;
    if (x < el.scrollLeft + 6) { x = left + n.x * k; y = sr.top - er.top + (n.y + n.h) * k + 8; }
    tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(y) + 'px';
  }
  nodeEls.forEach(n => {
    n.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !pinned) focus(n.dataset.id); });
    n.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !pinned) focus(null); });
    n.addEventListener('focus', () => focus(n.dataset.id));
    n.addEventListener('blur', () => { if (!pinned) focus(null); });
    n.addEventListener('click', () => { pinned = pinned === n.dataset.id ? null : n.dataset.id; focus(pinned || (n.matches(':hover') ? n.dataset.id : null)); });
    n.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); n.click(); } if (e.key === 'Escape') { pinned = null; focus(null); n.blur(); } });
  });
  document.addEventListener('pointerdown', e => { if (pinned && !el.contains(e.target)) { pinned = null; focus(null); } });

  // intro: route the copper, then drop in the blocks
  if (reduceMotion) return;
  const lines = el.querySelectorAll('.dg-edge');
  const flows = el.querySelectorAll('.dg-flow, .dg-elabel');
  lines.forEach(l => { l.dataset.marker = l.getAttribute('marker-end'); l.removeAttribute('marker-end'); });
  gsap.set(lines, { drawSVG: '0%' });
  gsap.set(nodeEls, { opacity: 0, y: 8 });
  gsap.set(flows, { opacity: 0 });
  gsap.set(el.querySelectorAll('.dg-g'), { opacity: 0 });
  onVisible(el, () => {
    const tl = gsap.timeline();
    tl.to(el.querySelectorAll('.dg-g'), { opacity: 1, duration: 0.6, stagger: 0.08 })
      .to(nodeEls, { opacity: 1, y: 0, duration: 0.6, ease: 'expo.out', stagger: 0.035 }, 0.1)
      .to(lines, { drawSVG: '100%', duration: 0.9, ease: 'power2.inOut', stagger: { each: 0.04, onComplete() { const l = this.targets()[0]; l.setAttribute('marker-end', l.dataset.marker); } } }, 0.35)
      .to(flows, { opacity: 1, duration: 0.6, stagger: 0.02 }, '-=0.3')
      .add(() => { gsap.set(nodeEls, { clearProps: 'transform,opacity' }); lines.forEach(l => l.setAttribute('marker-end', l.dataset.marker)); });
  }, { threshold: 0.25 });
}
