/* ==========================================================================
   TSE V4 hotspot explorer: annotated render with tilt + tabbed enclosure view.
   Positions are percentages of the render; labels follow the silkscreen.
   ========================================================================== */
import { $, $$, finePointer, reduceMotion } from './util.js';

const SPOTS = {
  tse: [
    { x: 54.3, y: 49.4, t: 'U2 · RP2350B', d: 'Dual Cortex-M33 MCU with QSPI flash. It runs the DAQ, the logger and the arm / fire logic.' },
    { x: 31.4, y: 30.9, t: 'U6 · AD7190', d: '24-bit Σ-Δ ADC for the load cell and pressure transducer.' },
    { x: 18.3, y: 49.4, t: 'U7 · MAX31865', d: 'RTD-to-digital converter for the PT1000.', side: 'right' },
    { x: 40.9, y: 16.6, t: 'U4_8V · LT3045', d: 'Ultra-low-noise 8 V pre-regulator ahead of the analog rails.', below: true },
    { x: 30.4, y: 15.8, t: 'U4_5V_A', d: 'Analog 5 V LDO stage, with its own indicator LED.', below: true },
    { x: 64.6, y: 16.9, t: 'U3 + L3 · TPS62142', d: 'Step-down converter from the input supply.', below: true },
    { x: 85.4, y: 15.6, t: 'J3 · power input', d: 'High-current input connector at the board edge.', side: 'left', below: true },
    { x: 71.1, y: 73.4, t: 'SX1262 LoRa', d: '850–930 MHz LoRa module on SPI, up to 22 dBm. It carries telemetry and wireless ignition.' },
    { x: 92.2, y: 80.5, t: 'J4 · SMA', d: 'Antenna connector for the LoRa link.', side: 'left' },
    { x: 50.1, y: 81.2, t: 'J6 · microSD', d: 'Local high-rate logging over SDIO.' },
    { x: 86.8, y: 50.0, t: 'USB-C', d: 'Flashing and serial console.', side: 'left' },
    { x: 16.2, y: 63.0, t: 'Q4 · D5 · P4: pyro', d: 'MOSFET igniter channel with a flyback diode and continuity sense.', side: 'right' },
    { x: 30.7, y: 77.7, t: 'LS1 · buzzer', d: 'Audible arm / fire state.' },
    { x: 7.5, y: 37.7, t: 'P1–P3 · sensor inputs', d: 'Screw terminals for the load cell, pressure transducer and RTD.', side: 'right' },
  ],
};

export function initHotspots(el, bindTabs) {
  if (el.dataset.init) return; el.dataset.init = '1';
  const spots = SPOTS[el.dataset.hotspots] || [];
  const frame = $('[data-hs-panel="pcb"]', el);
  frame.insertAdjacentHTML('beforeend', spots.map((s, i) => `
    <button class="hs-dot${s.below ? ' is-below' : ''}${s.side ? ' is-' + s.side : ''}" type="button" style="left:${s.x}%;top:${s.y}%" aria-label="${s.t}: ${s.d}" data-i="${i}">
      <span class="hs-label" aria-hidden="true"><b>${s.t}</b><span>${s.d}</span></span>
    </button>`).join(''));
  const dots = $$('.hs-dot', frame);
  dots.forEach(d => d.addEventListener('click', e => {
    e.stopPropagation();
    const open = !d.classList.contains('is-open');
    dots.forEach(x => x.classList.remove('is-open'));
    d.classList.toggle('is-open', open);
  }));
  document.addEventListener('pointerdown', e => { if (!el.contains(e.target)) dots.forEach(x => x.classList.remove('is-open')); });
  el.addEventListener('keydown', e => { if (e.key === 'Escape') dots.forEach(x => x.classList.remove('is-open')); });

  bindTabs(el, '[data-hs-view]', 'data-hs-view', '[data-hs-panel]', 'data-hs-panel');

  if (finePointer && !reduceMotion) {
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      $$('.hs-frame', el).forEach(f => { f.style.transform = `perspective(1400px) rotateX(${(-py * 4).toFixed(2)}deg) rotateY(${(px * 5).toFixed(2)}deg)`; });
    });
    el.addEventListener('pointerleave', () => $$('.hs-frame', el).forEach(f => { f.style.transform = ''; }));
  }
  // staggered pop-in of the markers
  if (!reduceMotion) dots.forEach((d, i) => { d.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 500, delay: 200 + i * 60, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'backwards' }); });
}
