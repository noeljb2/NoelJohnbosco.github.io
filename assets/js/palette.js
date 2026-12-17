/* ==========================================================================
   Command palette (⌘K / Ctrl+K / "/"): jump anywhere, open 3D viewers,
   copy contact details.
   ========================================================================== */
import { $, app } from './util.js';

const box = $('.palette');
const input = $('.palette-input', box);
const list = $('.palette-list', box);
let sel = 0, shown = [], back = null;

// sections and chapters start right at their top; panels inside a board keep clear of the nav bar
const go = (id, offset = 0) => () => app.scrollTo(id === '#top' ? 0 : id, { offset });
const viewer = key => () => import('./stage.js').then(m => m.openViewer(key));
const open = url => () => window.open(url, '_blank', 'noopener');
const COMMANDS = [
  { t: 'Open CM5 carrier in 3D', k: 'viewer', i: '3D', run: viewer('cm5'), q: 'compute module raspberry pi model step' },
  { t: 'Open Bop It board in 3D', k: 'viewer', i: '3D', run: viewer('bopit'), q: 'labubu esp32 model step' },
  { t: 'Open ground station in 3D', k: 'viewer', i: '3D', run: viewer('gs'), q: 'liquid engine stm32 lora model step' },
  { t: 'Open airbrakes controller in 3D', k: 'viewer', i: '3D', run: viewer('airbrakes'), q: 'airbrakes soar rocket stm32 round board' },
  { t: 'Open Christmas tree board in 3D', k: 'viewer', i: '3D', run: viewer('xmas'), q: 'xmas ornament esp32 leds oled' },
  { t: 'Airbrakes controller', k: 'board', i: '01', run: go('#airbrakes'), q: 'stm32 simulink hil rocket drag proudest' },
  { t: 'TSE V4: test stand electronics', k: 'board', i: '02', run: go('#tse'), q: 'daq rp2350 ad7190 static fire thrust' },
  { t: 'CM5 carrier board', k: 'board', i: '03', run: go('#cm5'), q: 'pcie ethernet dsi compute module' },
  { t: 'Bop It: Labubu edition', k: 'board', i: '04', run: go('#bopit'), q: 'junior design esp32' },
  { t: 'Play the Labubu Bop It', k: 'board', i: '▶', run: go('[data-labubu]', -60), q: 'game labubu twist scream tilt firmware simulator play' },
  { t: 'Bop It layer viewer (copper + silk)', k: 'board', i: 'L', run: go('.artwork-panel', -76), q: 'gerber artwork layers copper' },
  { t: 'Thrust curve capture', k: 'data', i: 'F', run: go('.scope-panel', -76), q: 'static fire scope plot' },
  { t: 'Selected work', k: 'section', i: 'W', run: go('#work'), q: 'boards projects index' },
  { t: 'Not pictured: NASA and Hellbender boards', k: 'section', i: 'N', run: go('#unlisted'), q: 'restricted goddard hellbender gnss lid-1 davinci' },
  { t: 'More builds', k: 'section', i: 'B', run: go('#builds'), q: 'airbrakes rfid 555 payload ground station' },
  { t: 'About', k: 'section', i: 'A', run: go('#about'), q: 'pitt education gpa' },
  { t: 'Experience', k: 'section', i: 'E', run: go('#experience'), q: 'nasa goddard hellbender reliable robotics soar shrec fuse acutronic review' },
  { t: 'Toolkit / skills', k: 'section', i: 'T', run: go('#toolkit'), q: 'altium ltspice python c' },
  { t: 'Contact', k: 'section', i: 'C', run: go('#contact') },
  { t: 'Back to top', k: 'section', i: '↑', run: go('#top') },
  { t: 'Copy email address', k: 'contact', i: '@', run: () => app.copyEmail && app.copyEmail(), q: 'nbj5 pitt mail' },
  { t: 'Send an email', k: 'contact', i: '✉', run: () => { location.href = 'mailto:nbj5@pitt.edu'; } },
  { t: 'LinkedIn', k: 'link', i: 'in', run: open('https://linkedin.com/in/noel-johnbosco') },
  { t: 'GitHub', k: 'link', i: 'gh', run: open('https://github.com/noeljb2') },
  { t: 'Download CM5 carrier STEP', k: 'file', i: '↓', run: () => dl('models/cm5_carrier.step'), q: 'cad 3d' },
  { t: 'Download Bop It STEP', k: 'file', i: '↓', run: () => dl('models/bop_it.step'), q: 'cad 3d' },
  { t: 'Download ground station STEP', k: 'file', i: '↓', run: () => dl('models/ground_station.step'), q: 'cad 3d' },
  { t: 'Download airbrakes controller STEP', k: 'file', i: '↓', run: () => dl('models/airbrakes.step'), q: 'cad 3d airbrakes rocket' },
  { t: 'Download Christmas tree STEP', k: 'file', i: '↓', run: () => dl('models/xmas.step'), q: 'cad 3d xmas' },
];
function dl(href) { const a = document.createElement('a'); a.href = href; a.download = ''; document.body.appendChild(a); a.click(); a.remove(); }

function score(c, q) {
  if (!q) return 1;
  const hay = (c.t + ' ' + c.k + ' ' + (c.q || '')).toLowerCase();
  if (hay.includes(q)) return 3 - hay.indexOf(q) / 200;
  // fuzzy subsequence on the title
  let i = 0; const t = c.t.toLowerCase();
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length ? 1 : 0;
}

function render() {
  const q = input.value.trim().toLowerCase();
  shown = COMMANDS.map(c => [c, score(c, q)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([c]) => c);
  sel = Math.min(sel, Math.max(0, shown.length - 1));
  list.innerHTML = shown.length
    ? shown.map((c, i) => `<li role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === sel}"><span class="pi">${c.i}</span><span>${c.t}</span><span class="pk">${c.k}</span></li>`).join('')
    : '<li class="pempty" role="option" aria-disabled="true">No matches</li>';
  input.setAttribute('aria-activedescendant', shown.length ? `pal-${sel}` : '');
}
function move(d) {
  if (!shown.length) return;
  sel = (sel + d + shown.length) % shown.length;
  list.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', String(i === sel)));
  input.setAttribute('aria-activedescendant', `pal-${sel}`);
  list.children[sel]?.scrollIntoView({ block: 'nearest' });
}
function run(i) {
  const c = shown[i]; if (!c) return;
  closePalette(false);
  setTimeout(c.run, 30);
}

export function openPalette() {
  if (!box.hidden) return;
  back = document.activeElement;
  box.hidden = false;
  app.lock && app.lock(true);
  input.value = ''; sel = 0; render();
  input.focus({ preventScroll: true }); // synchronous, so fast typists don't lose keystrokes
}
export function closePalette(restore = true) {
  if (box.hidden) return;
  box.hidden = true;
  app.lock && app.lock(false);
  if (restore && back && back.focus) back.focus({ preventScroll: true });
}

input.setAttribute('role', 'combobox');
input.setAttribute('aria-controls', 'palette-list');
input.setAttribute('aria-expanded', 'true');
list.id = 'palette-list';
input.addEventListener('input', () => { sel = 0; render(); });
input.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
  else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
  else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
  else if (e.key === 'Tab') e.preventDefault();
});
list.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) run(+li.dataset.i); });
list.addEventListener('pointermove', e => {
  const li = e.target.closest('li[data-i]'); if (!li) return;
  const i = +li.dataset.i; if (i === sel) return;
  sel = i; list.querySelectorAll('li').forEach((x, j) => x.setAttribute('aria-selected', String(j === sel)));
});
box.addEventListener('click', e => { if (e.target.closest('[data-palette-close]')) closePalette(); });
