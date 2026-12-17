/* ==========================================================================
   Labubu Bop It, running. The game is a line-by-line port of the firmware
   (Junior_Design_PCB / labubu_bopit_1.ino): same actions, thresholds,
   timing, LCD screens and voice lines. It runs on the real board, placed in
   the real printed shell, and every read and write lights the parts and
   buses it touches: ADC, I²C, I²S, UART to the DFPlayer and SPI to the LCD.
   ========================================================================== */
import { BoardViewer } from './viewer.js';
import { BOARDS } from './stage.js';
import { $, $$, reduceMotion, coarsePointer, onVisible } from './util.js';
import {
  Group, Mesh, MeshPhysicalMaterial, MeshBasicMaterial, MeshStandardMaterial, BoxGeometry, PlaneGeometry, SphereGeometry,
  CanvasTexture, SRGBColorSpace, LinearFilter, Vector3, Vector2, Matrix4, Box3, QuadraticBezierCurve3, CatmullRomCurve3, CurvePath,
  TubeGeometry, BufferGeometry, Line,
  LineBasicMaterial, DoubleSide, Raycaster, MathUtils, GLTFLoader, MeshoptDecoder,
} from '../vendor/three.min.js';

/* --------------------------------------------------------- firmware values */
const FW = {
  SCREAM_THRESH: 800, POT_TWIST_THRESH: 300, INPUT_TIMEOUT_MS: 4000, MIN_TIMEOUT_MS: 500, TIMEOUT_DECAY_PCT: 12,
  SPEEDUP_INTERVAL: 5, POINTS: 5, WIN: 100, WRONG_POT: 500, WRONG_TILT: 30,
  CRADLE_TILT: 22, CRADLE_HYST: 8, CRADLE_REQUIRED: 2, CRADLE_SETTLE: 30, CRADLE_FRAME_MS: 33, AUDIO_WAIT_MAX_MS: 3500,
};
const COL = { BG: 0x0000, TITLE: 0xFFE0, ACTION: 0xF800, SCORE: 0x07FF, SUCCESS: 0x07E0, FAIL: 0xF800, BAR: 0x07E0, BAR_BG: 0x4208, CRADLE: 0xFD20, LIT: 0x07E0, WHITE: 0xFFFF, DIM: 0x8410 };
// the SD card's /01/ folder, exactly as recorded
const VOICE = [
  'Listen to exactly what I say...', 'Twist my ear, or else!', 'Tilt me, tilt me, tilt me!', "Scream at me, you won't!",
  'Ha ha ha, you lost, LOSER!!!', 'Too slow! Pathetic!', 'Game over! I win, obviously!',
  'Too easy. Boring!', 'Faster! Keep up!', 'Finally a challenge. Maybe.',
  'Fine. Next!', "Lucky. Don't get cocky!", 'Hmph. Again!', 'Good job, human...', 'New high score!',
];
const BANK = { fail: [4, 5, 6], levelup: [7, 8, 9], success: [10, 11, 12], win: [13, 14] };
const TWIST = 0, SCREAM = 1, CRADLE = 2;
const ACTION_NAMES = ['TWIST IT!', 'SCREAM!', 'TILT IT!'];
const ACTION_HINTS = ['Rotate the ear!', 'Yell at it!', 'Rock side to side!'];
const PROMPT_TRACK = [1, 3, 2];
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rgb565 = c => `rgb(${Math.round(((c >> 11) & 31) * 255 / 31)},${Math.round(((c >> 5) & 63) * 255 / 63)},${Math.round((c & 31) * 255 / 31)})`;

/* ------------------------------------------------- 5x7 font (Adafruit GFX) */
// classic 5x7 glyphs for ASCII 0x20-0x7E, one byte per column, bit 0 at the top
const FONT = `0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649552250 0005030000 001c224100 0041221c00
14083e0814 08083e0808 0050300000 0808080808 0060600000 2010080402 3e5149453e 00427f4000 4261514946 2141454b31
1814127f10 2745454539 3c4a494930 0171090503 3649494936 064949291e 0036360000 0056360000 0814224100 1414141414
0041221408 0201510906 324979413e 7e1111117e 7f49494936 3e41414122 7f4141221c 7f49494941 7f09090901 3e4149497a
7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f020c027f 7f0408107f 3e4141413e 7f09090906 3e4151215e
7f09192946 4649494931 01017f0101 3f4040403f 1f2040201f 3f4038403f 6314081463 0708700807 6151494543 007f414100
0204081020 0041417f00 0402010204 4040404040 0001020400 2054545478 7f48444438 3844444420 384444487f 3854545418
087e090102 0c5252523e 7f08040478 00447d4000 2040443d00 7f10284400 00417f4000 7c04180478 7c08040478 3844444438
7c14141408 081414187c 7c08040408 4854545420 043f444020 3c4040207c 1c2040201c 3c4030403c 4428102844 0c5050503c
4464544c44 0008364100 00007f0000 0041360800 1008081008`.split(/\s+/).map(h => [0, 2, 4, 6, 8].map(i => parseInt(h.slice(i, i + 2), 16)));

/* -------------------------------------------- ILI9341 (Adafruit GFX subset) */
class Tft {
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.size = 1; this.color = COL.WHITE; this.x = 0; this.y = 0; this.onDraw = null; }
  _px(x, y, w, h, c) { this.g.fillStyle = rgb565(c); this.g.fillRect(x, y, w, h); }
  touch() { this.onDraw && this.onDraw(); }
  fillScreen(c) { this._px(0, 0, 320, 240, c); this.touch(); }
  fillRect(x, y, w, h, c) { if (w > 0 && h > 0) this._px(x, y, w, h, c); this.touch(); }
  drawFastVLine(x, y, h, c) { this.fillRect(x, y, 1, h, c); }
  drawLine(x0, y0, x1, y1, c) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) { this._px(x0, y0, 1, 1, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
    this.touch();
  }
  drawCircle(x0, y0, r, c) {
    let f = 1 - r, ddx = 1, ddy = -2 * r, x = 0, y = r;
    const p = (a, b) => this._px(a, b, 1, 1, c);
    p(x0, y0 + r); p(x0, y0 - r); p(x0 + r, y0); p(x0 - r, y0);
    while (x < y) {
      if (f >= 0) { y--; ddy += 2; f += ddy; }
      x++; ddx += 2; f += ddx;
      p(x0 + x, y0 + y); p(x0 - x, y0 + y); p(x0 + x, y0 - y); p(x0 - x, y0 - y);
      p(x0 + y, y0 + x); p(x0 - y, y0 + x); p(x0 + y, y0 - x); p(x0 - y, y0 - x);
    }
    this.touch();
  }
  fillCircle(x0, y0, r, c) { for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r - dy * dy)); this._px(x0 - w, y0 + dy, 2 * w + 1, 1, c); } this.touch(); }
  setTextSize(s) { this.size = s; }
  setTextColor(c) { this.color = c; }
  setCursor(x, y) { this.x = x; this.y = y; }
  print(str) {
    const s = this.size;
    for (const ch of String(str)) {
      const glyph = FONT[ch.charCodeAt(0) - 32] || FONT[0];
      glyph.forEach((bits, col) => { for (let row = 0; row < 8; row++) if ((bits >> row) & 1) this._px(this.x + col * s, this.y + row * s, s, s, this.color); });
      this.x += 6 * s;
    }
    this.touch();
  }
  centerText(txt, y, size, color) { this.setTextSize(size); this.setTextColor(color); this.setCursor(Math.trunc((320 - txt.length * 6 * size) / 2), y); this.print(txt); }
  progress(x, y, w, h, pct, fg, bg) { pct = clamp(pct, 0, 1); const f = Math.floor(w * pct); if (f > 0) this.fillRect(x, y, f, h, fg); if (f < w) this.fillRect(x + f, y, w - f, h, bg); }
}

/* ---------------------------------------------------------------- the game */
class Halt extends Error {}

class Game {
  constructor(hw) {
    this.hw = hw; // { tft, pot(), roll(), rms(), play(track), bus(name, text) }
    this.gen = 0;
    this.highScore = 0;
    this.lastAction = -1;
    this.phase = 'boot';
    this.action = -1;
  }
  sleep(ms) { const g = this.gen; return new Promise((res, rej) => setTimeout(() => (g === this.gen ? res() : rej(new Halt())), ms)); }
  restart() { this.gen++; this.running = false; this.loop(); }

  async loop() {
    const g = this.gen;
    try {
      this.showTitle();
      for (;;) {
        if (this.running) { await this.gameLoop(); continue; }
        this.setPhase('idle');
        const baseline = this.hw.pot();
        while (!this.running) {
          if (Math.abs(this.hw.pot() - baseline) > FW.POT_TWIST_THRESH) await this.startGame();
          else await this.sleep(50);
        }
      }
    } catch (e) { if (!(e instanceof Halt) || g === this.gen) throw e; }
  }
  setPhase(p, extra) { this.phase = p; this.hw.phase && this.hw.phase(p, extra); }

  /* screens: same layout, sizes and colours as the firmware */
  showTitle() {
    const t = this.hw.tft;
    t.fillScreen(COL.BG);
    t.centerText('LABUBU', 30, 4, COL.TITLE);
    t.centerText('BOP IT!', 80, 4, COL.ACTION);
    t.setTextSize(2); t.setTextColor(COL.DIM); t.setCursor(20, 140); t.print('Twist | Scream | Tilt');
    if (this.highScore > 0) t.centerText(`Best: ${this.highScore}`, 180, 2, COL.SCORE);
    t.centerText('Twist pot to start!', 210, 2, COL.SUCCESS);
    this.hw.screen('LABUBU BOP IT! Twist the ear to start.');
  }
  async showCountdown() {
    const t = this.hw.tft;
    for (let i = 3; i >= 1; i--) { t.fillScreen(COL.BG); t.centerText(String(i), 80, 8, COL.TITLE); this.hw.screen(String(i)); await this.sleep(700); }
    t.fillScreen(COL.BG); t.centerText('GO!', 80, 8, COL.SUCCESS); this.hw.screen('GO!');
    await this.sleep(500);
  }
  showAction(a) {
    const t = this.hw.tft;
    t.fillScreen(COL.BG);
    t.setTextSize(2); t.setTextColor(COL.SCORE); t.setCursor(10, 10); t.print(`Score: ${this.score}`);
    t.setTextSize(1); t.setTextColor(COL.DIM); t.setCursor(230, 10); t.print(`Time: ${(this.timeoutMs / 1000).toFixed(1)}s`);
    t.centerText(ACTION_NAMES[a], 60, 4, COL.ACTION);
    t.centerText(ACTION_HINTS[a], 110, 2, COL.DIM);
    this.hw.screen(`${ACTION_NAMES[a]} ${ACTION_HINTS[a]}`);
  }
  showSuccess(ms) {
    const t = this.hw.tft;
    t.fillScreen(COL.BG);
    t.centerText('NICE!', 40, 5, COL.SUCCESS);
    t.centerText(String(this.score), 100, 6, COL.WHITE);
    t.centerText(`${ms.toFixed(0)} ms`, 170, 2, COL.SCORE);
    if (ms <= this.fastest) t.centerText('NEW BEST!', 200, 2, COL.TITLE);
    this.hw.screen(`Nice! Score ${this.score}, ${ms.toFixed(0)} milliseconds.`);
  }
  showGameOver() {
    const t = this.hw.tft, won = this.score >= FW.WIN;
    t.fillScreen(COL.BG);
    if (won) { t.centerText('YOU', 15, 5, COL.SUCCESS); t.centerText('WON!', 65, 5, COL.SUCCESS); }
    else { t.centerText('GAME', 15, 5, COL.FAIL); t.centerText('OVER', 65, 5, COL.FAIL); }
    t.centerText(`Score: ${this.score}`, 120, 3, COL.WHITE);
    if (this.score >= this.highScore) { this.highScore = this.score; t.centerText('NEW HIGH SCORE!', 155, 2, COL.TITLE); }
    else t.centerText(`Best: ${this.highScore}`, 155, 2, COL.DIM);
    t.setTextSize(1); t.setTextColor(COL.SCORE);
    t.setCursor(20, 185); t.print(`Twists: ${this.twists}  Screams: ${this.screams}  Cradles: ${this.cradles}`);
    if (this.rounds > 0) {
      t.setCursor(20, 200); t.print(`Avg reaction: ${(this.totalReaction / this.rounds).toFixed(0)} ms`);
      t.setCursor(20, 215); t.print(`Fastest: ${(this.fastest < 99999 ? this.fastest : 0).toFixed(0)} ms`);
    }
    t.setCursor(20, 230); t.setTextColor(COL.DIM); t.print('Twist pot to play again');
    this.hw.screen(`${won ? 'You won!' : 'Game over.'} Score ${this.score}. Twist the ear to play again.`);
  }
  drawCradle(roll, sides, leftLit, rightLit, elapsed, timeout, dirty) {
    const t = this.hw.tft, cx = 160, baseY = 145, arm = 55;
    const rings = () => {
      t.drawCircle(40, baseY + arm, 24, leftLit ? COL.LIT : COL.DIM); t.drawCircle(40, baseY + arm, 25, leftLit ? COL.LIT : COL.DIM);
      t.drawCircle(280, baseY + arm, 24, rightLit ? COL.LIT : COL.DIM); t.drawCircle(280, baseY + arm, 25, rightLit ? COL.LIT : COL.DIM);
    };
    if (dirty) { t.fillRect(0, 130, 320, 80, COL.BG); rings(); t.fillCircle(cx, baseY, 4, COL.WHITE); } else rings();
    t.fillRect(cx - arm - 12, baseY + 1, (arm + 12) * 2, arm + 14, COL.BG);
    const r = clamp(roll, -90, 90) * Math.PI / 180;
    const px = cx + Math.trunc(arm * Math.sin(r)), py = baseY + Math.trunc(arm * Math.cos(r));
    t.drawLine(cx, baseY, px, py, COL.CRADLE); t.drawLine(cx + 1, baseY, px + 1, py, COL.CRADLE); t.fillCircle(px, py, 8, COL.CRADLE);
    t.progress(10, 220, 300, 12, 1 - elapsed / timeout, COL.BAR, COL.BAR_BG);
    t.setTextSize(2); t.setTextColor(COL.SCORE); t.fillRect(140, 195, 40, 18, COL.BG); t.setCursor(140, 197); t.print(`${sides}/${FW.CRADLE_REQUIRED}`);
  }

  /* audio: DFPlayer, then wait on its BUSY pin */
  async playAndWait(track) {
    const ms = Math.min(FW.AUDIO_WAIT_MAX_MS, 650 + VOICE[track].length * 55);
    this.hw.play(track, ms);
    await this.sleep(150 + ms);
  }
  async playRandom(bank) { await this.playAndWait(pick(bank)); }

  wrongAction(expected, potBase, tiltBase) {
    if (expected !== TWIST && Math.abs(this.hw.pot() - potBase) > FW.WRONG_POT) return 'pot';
    if (expected !== CRADLE && Math.abs(this.hw.roll() - tiltBase) > FW.WRONG_TILT) return 'tilt';
    return null;
  }
  async waitForAction(a, timeout) {
    const t = this.hw.tft;
    let start = performance.now();
    let potBase = this.hw.pot(), tiltBase = this.hw.roll();
    let lastRoll = 0, sides = 0, lastSide = 0, armed = true, leftLit = false, rightLit = false, lastDraw = 0, first = true;
    if (a === CRADLE) {
      if (Math.abs(this.hw.roll()) > FW.CRADLE_SETTLE) {
        t.fillRect(0, 130, 320, 80, COL.BG); t.centerText('Hold level...', 155, 2, COL.DIM);
        const s0 = performance.now();
        while (Math.abs(this.hw.roll()) > FW.CRADLE_SETTLE && performance.now() - s0 < 800) await this.sleep(20);
        start = performance.now(); potBase = this.hw.pot(); tiltBase = this.hw.roll();
      }
      lastRoll = this.hw.roll();
    }
    this.setPhase('wait', { action: a, start, timeout });
    while (performance.now() - start < timeout) {
      const elapsed = performance.now() - start, pct = 1 - elapsed / timeout;
      const wrong = this.wrongAction(a, potBase, tiltBase);
      if (wrong) return { ok: false, wrong, ms: performance.now() - start };
      let hit = false;
      if (a === TWIST) {
        const v = this.hw.pot();
        if (Math.abs(v - potBase) > FW.POT_TWIST_THRESH) { hit = true; this.hw.bus('adc', `GPIO6 ADC ${v}, Δ ${Math.abs(v - potBase)} > ${FW.POT_TWIST_THRESH}`); }
        t.progress(10, 220, 300, 12, pct, COL.BAR, COL.BAR_BG);
        await this.sleep(15);
      } else if (a === SCREAM) {
        const rms = this.hw.rms();
        const bar = clamp(Math.round(rms * 300 / 2000), 0, 300);
        t.fillRect(10, 180, 300, 16, COL.BG); t.fillRect(10, 180, bar, 16, COL.TITLE); t.drawFastVLine(10 + 120, 180, 16, COL.FAIL);
        if (rms > FW.SCREAM_THRESH) { hit = true; this.hw.bus('i2s', `PDM RMS ${rms.toFixed(0)} > ${FW.SCREAM_THRESH}`); }
        t.progress(10, 220, 300, 12, pct, COL.BAR, COL.BAR_BG);
        await this.sleep(15);
      } else {
        let roll = this.hw.roll();
        roll = 0.6 * roll + 0.4 * lastRoll; lastRoll = roll;
        const side = s => { lastSide = s; sides++; if (s < 0) leftLit = true; else rightLit = true; armed = false; this.hw.bus('i2c', `BNO055 roll ${roll.toFixed(1)}°, side ${sides}/${FW.CRADLE_REQUIRED}`); };
        if (lastSide === 0) { if (roll <= -FW.CRADLE_TILT) side(-1); else if (roll >= FW.CRADLE_TILT) side(1); }
        else {
          if (!armed && Math.abs(roll) < FW.CRADLE_HYST) armed = true;
          if (armed && lastSide === -1 && roll >= FW.CRADLE_TILT) side(1);
          else if (armed && lastSide === 1 && roll <= -FW.CRADLE_TILT) side(-1);
        }
        const now = performance.now();
        if (now - lastDraw >= FW.CRADLE_FRAME_MS || first) { this.drawCradle(roll, sides, leftLit, rightLit, elapsed, timeout, first); lastDraw = now; first = false; }
        if (sides >= FW.CRADLE_REQUIRED) hit = true;
        await this.sleep(5);
      }
      if (hit) return { ok: true, ms: performance.now() - start };
    }
    return { ok: false, wrong: null, ms: timeout };
  }

  pickAction() {
    let a;
    do a = Math.floor(Math.random() * 3); while (a === this.lastAction);
    this.lastAction = a;
    return a;
  }
  async startGame() {
    Object.assign(this, { score: 0, timeoutMs: FW.INPUT_TIMEOUT_MS, rounds: 0, twists: 0, screams: 0, cradles: 0, fastest: 99999, totalReaction: 0, running: true });
    this.hw.bus('adc', 'GPIO6 ADC moved > 300 from baseline: start');
    this.setPhase('countdown');
    await this.playAndWait(0);
    await this.showCountdown();
  }
  async gameLoop() {
    const a = this.pickAction();
    this.action = a;
    this.setPhase('prompt', { action: a });
    this.showAction(a);
    await this.playAndWait(PROMPT_TRACK[a]);
    const r = await this.waitForAction(a, this.timeoutMs);
    if (r.ok) {
      this.score += FW.POINTS; this.rounds++; this.totalReaction += r.ms;
      if (r.ms < this.fastest) this.fastest = r.ms;
      if (a === TWIST) this.twists++; else if (a === SCREAM) this.screams++; else this.cradles++;
      this.setPhase('result', { ok: true, ms: r.ms });
      if (this.score >= FW.WIN) { this.showSuccess(r.ms); await this.sleep(400); await this.playRandom(BANK.win); await this.gameOver(); return; }
      await this.playRandom(BANK.success);
      this.showSuccess(r.ms);
      if (this.rounds % FW.SPEEDUP_INTERVAL === 0) {
        const next = Math.max(FW.MIN_TIMEOUT_MS, Math.floor(this.timeoutMs * (100 - FW.TIMEOUT_DECAY_PCT) / 100));
        if (next !== this.timeoutMs) { this.timeoutMs = next; this.hw.tft.centerText('SPEED UP!', 220, 2, COL.TITLE); await this.playRandom(BANK.levelup); }
      }
      await this.sleep(400);
    } else {
      this.setPhase('result', { ok: false, wrong: r.wrong });
      if (r.wrong) { this.hw.tft.fillRect(0, 150, 320, 30, COL.BG); this.hw.tft.centerText('WRONG ACTION!', 155, 3, COL.FAIL); this.hw.screen('Wrong action!'); await this.sleep(300); }
      await this.playRandom(BANK.fail);
      await this.gameOver();
    }
  }
  async gameOver() {
    this.running = false;
    this.setPhase('over');
    this.showGameOver();
    await this.sleep(3000);
  }
}

/* ------------------------------------------------------------- the widget */
const BUSES = {
  adc: { from: 'P1', to: 'X1', label: 'ADC · GPIO6', color: 0x2f5fa8 },
  i2c: { from: 'U1', to: 'X1', label: 'I²C · BNO055', color: 0x2f5fa8 },
  i2s: { from: 'J4', to: 'X1', label: 'I²S · PDM mic', color: 0x2f5fa8 },
  uart: { from: 'X1', to: 'U2', label: 'UART · DFPlayer', color: 0xc07538, at: 0.3 },
  spk: { from: 'U2', to: 'J3', label: 'Speaker', color: 0xc07538, at: 1 },
  spi: { from: 'X1', to: 'J5', label: 'SPI · LCD', color: 0x2f5fa8 },
};
const STATES = [['idle', 'Waiting'], ['countdown', 'Countdown'], ['prompt', 'Prompt'], ['wait', 'Listening'], ['result', 'Result'], ['over', 'Game over']];

export async function initLabubu(root) {
  if (root.dataset.init) return; root.dataset.init = '1';
  const stageEl = $('.play-stage', root), voiceEl = $('.play-voice', root), labelsEl = $('.play-labels', root), loadEl = $('.play-load', root);
  const lcdOut = $('.play-lcd canvas', root), lcdText = $('.play-lcd-text', root), statsEl = $('.play-stats', root), logEl = $('.play-log', root);
  const dial = $('.dial', root), dialHand = $('.dial-hand', root), tiltIn = $('[data-ctl="tilt"] input', root), yellBtn = $('[data-play="yell"]', root);
  const outs = Object.fromEntries($$('[data-out]', root).map(o => [o.dataset.out, o]));
  const meters = Object.fromEntries($$('[data-meter]', root).map(m => [m.dataset.meter, m]));
  const btn = k => $(`[data-play="${k}"]`, root);
  const statesEl = $('.play-states', root);
  statesEl.innerHTML = STATES.map(([k, l]) => `<li data-state="${k}">${l}</li>`).join('');

  /* inputs ----------------------------------------------------------------- */
  const input = { ear: 0, earTarget: 0, roll: 0, rollTarget: 0, rms: 60, yell: false, mic: null, motion: false };
  let demo = false, userTouched = false, sound = false, xray = true;
  const takeOver = () => { userTouched = true; if (demo) setDemo(false); };

  const adc = () => clamp(Math.round(2048 + input.ear * 4095 / 300 + (Math.random() - 0.5) * 6), 0, 4095);
  let lastTick = {};
  const tick = name => { lastTick[name] = performance.now(); };

  /* LCD -------------------------------------------------------------------- */
  const lcd = document.createElement('canvas'); lcd.width = 320; lcd.height = 240;
  const tft = new Tft(lcd);
  let lcdDirty = true;
  tft.onDraw = () => { lcdDirty = true; tick('spi'); };

  /* bus log ---------------------------------------------------------------- */
  const t0 = performance.now();
  const log = (bus, text) => {
    const li = document.createElement('li');
    li.innerHTML = `<time>${((performance.now() - t0) / 1000).toFixed(2)}s</time><b>${bus}</b><span>${text}</span>`;
    logEl.prepend(li);
    while (logEl.children.length > 6) logEl.lastChild.remove();
  };
  const dfFrame = file => {
    const body = [0xFF, 0x06, 0x0F, 0x00, 0x01, file];
    const sum = (-body.reduce((a, b) => a + b, 0)) & 0xFFFF;
    return ['7E', ...body.map(b => b.toString(16).toUpperCase().padStart(2, '0')), (sum >> 8).toString(16).toUpperCase().padStart(2, '0'), (sum & 255).toString(16).toUpperCase().padStart(2, '0'), 'EF'].join(' ');
  };
  let busyUntil = 0;
  const say = text => {
    if (!sound || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.pitch = 1.5; u.rate = 1.08; speechSynthesis.speak(u);
  };

  const hw = {
    tft,
    pot: () => { tick('adc'); return adc(); },
    roll: () => { tick('i2c'); return input.roll; },
    rms: () => { tick('i2s'); return input.rms; },
    play: (track, ms) => {
      tick('uart');
      busyUntil = performance.now() + 150 + ms;
      const name = `/01/${String(track).padStart(3, '0')}.mp3`;
      log('UART1', `${dfFrame(track)} <em>play ${name}</em>`);
      voiceEl.innerHTML = `<q>${VOICE[track]}</q><small>DFPlayer · ${name}</small>`;
      voiceEl.classList.add('is-on');
      clearTimeout(hw._vt); hw._vt = setTimeout(() => voiceEl.classList.remove('is-on'), 150 + ms + 600);
      say(VOICE[track]);
    },
    bus: (name, text) => { tick(name); log({ adc: 'ADC', i2c: 'I²C', i2s: 'I²S', uart: 'UART1', spi: 'SPI' }[name] || name, text); },
    screen: text => { lcdText.textContent = text; },
    phase: (p, extra) => {
      $$('li', statesEl).forEach(li => li.classList.toggle('is-on', li.dataset.state === p));
      phaseInfo = { p, extra, at: performance.now() };
      if (p === 'result' && extra) log('Game', extra.ok ? `hit in ${extra.ms.toFixed(0)} ms, +${FW.POINTS}` : extra.wrong ? `wrong action (${extra.wrong})` : 'timed out');
    },
  };
  let phaseInfo = { p: 'boot' };
  const game = new Game(hw);

  /* 3D --------------------------------------------------------------------- */
  let viewer = null, figure, ear, earAxis, shellMats = [], arcs = {}, lcdTex, raycaster = new Raycaster();
  const hidden = { visible: true };
  async function build3D() {
    viewer = new BoardViewer(stageEl, { picking: false, ground: false, maxDpr: coarsePointer ? 1.5 : 1.75, label: 'Labubu Bop It, 3D model' });
    viewer.controls.enableZoom = false; viewer.controls.enablePan = false; viewer.controls.rotateSpeed = 0.6;
    if (coarsePointer) stageEl.classList.add('is-touch');
    const [shellGltf] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('assets/models/labubu-shell.glb'),
      viewer.load(BOARDS.bopit),
    ]);
    figure = new Group(); viewer.scene.add(figure);
    const shell = shellGltf.scene; shell.scale.setScalar(1000); figure.add(shell);
    ear = shell.getObjectByName('Ear');
    const mat = new MeshPhysicalMaterial({ color: '#e8a90f', roughness: 0.58, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.5, envMapIntensity: 0.45, side: DoubleSide, transparent: true, opacity: 0.26, depthWrite: false });
    shell.traverse(o => { if (o.isMesh) { o.material = mat; o.renderOrder = 5; } });
    shellMats = [mat];
    // the ear twists about its own long axis, through its base, where the pot sits
    const meta = { pivot: new Vector3(23.73, 228.287, 3.427), axis: new Vector3(0.2351, 0.9624, 0.1364).normalize() };
    earAxis = meta.axis;
    // P1 (an RV16AF, shaft straight up from the board at x 56.85, z -11.6) is the ear's pot: its shaft runs up
    // the ear's axis, legs hanging down. Seat the board around it, lift the pot off into the head, then
    // stand the board behind the screen.
    const p1 = viewer.byName.get('P1');
    const tip = new Vector3(56.85, p1.box.max.y, (p1.box.min.z + p1.box.max.z) / 2);
    const yw = meta.axis.clone();
    const xw = new Vector3(1, 0, 0).addScaledVector(yw, -yw.x).normalize();   // legs face into the head
    const zw = new Vector3().crossVectors(xw, yw);
    const R = new Matrix4().makeBasis(xw, yw, zw);
    const board = viewer.root;
    figure.add(board);
    board.quaternion.setFromRotationMatrix(R);
    board.position.copy(meta.pivot).addScaledVector(yw, 6).sub(tip.clone().applyMatrix4(R));
    board.updateMatrixWorld(true);
    viewer.components.splice(viewer.components.indexOf(p1), 1);
    figure.attach(p1.node);
    const LEGS = [-16.6, -11.6, -6.6];                     // P1's three legs on the board, 5 mm pitch: 3V3, wiper, GND
    const pins = LEGS.map(z => board.localToWorld(new Vector3(40.8, -4.5, z)));
    // board upright behind the LCD, parts facing it, the pot's pads at the top right
    board.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, -1, 0)));
    board.position.set(-2, 64, 26);
    board.updateMatrixWorld(true);
    const pads = LEGS.map(z => board.localToWorld(new Vector3(40.8, -1.8, z)));
    // three wires, pot legs to pads, down through the neck and in behind the board
    const wires = pins.map((pin, i) => {
      const o = (i - 1) * 2.4;
      const curve = new CatmullRomCurve3([
        pin, pin.clone().add(new Vector3(0, -12, 0)), new Vector3(16, 112, -4 + o),
        pads[i].clone().add(new Vector3(0, 4, -8)), pads[i],
      ], false, 'centripetal');
      const color = ['#b5452b', '#2f5fa8', '#2a2622'][i];
      figure.add(new Mesh(new TubeGeometry(curve, 72, 0.8, 8, false), new MeshStandardMaterial({ color, roughness: 0.45 })));
      return curve;
    });
    // the LCD module sits in the belly window
    lcdTex = new CanvasTexture(lcd); lcdTex.colorSpace = SRGBColorSpace; lcdTex.minFilter = LinearFilter; lcdTex.generateMipmaps = false;
    const bezel = new Mesh(new BoxGeometry(60, 44, 3), new MeshStandardMaterial({ color: '#141518', roughness: 0.45, metalness: 0.1 }));
    bezel.position.set(0, 62, 54.1 - 1.6 - 1.5);
    const screen = new Mesh(new PlaneGeometry(48.96, 36.72), new MeshBasicMaterial({ map: lcdTex, toneMapped: false }));
    screen.position.set(0, 62, 54.1 - 1.6 + 0.06);
    figure.add(bezel, screen);
    // a soft contact shadow under the feet
    viewer.shadow.position.set(0, 0.2, 0); viewer.shadow.scale.set(150, 125, 1);
    // bus arcs: a hairline plus a few packets travelling from source to destination,
    // bowed up and out from the board (board space: +y is out of the parts side, -z is up)
    const up = new Vector3(0, 0.55, -0.85).normalize();
    for (const [k, b] of Object.entries(BUSES)) {
      const A = viewer.byName.get(b.from), B = viewer.byName.get(b.to);
      if (!A || !B) continue;
      const a = A.center.clone(); a.y = A.box.max.y + 1.5;
      const c = B.center.clone(); c.y = B.box.max.y + 1.5;
      const mid = a.clone().add(c).multiplyScalar(0.5).addScaledVector(up, 6 + a.distanceTo(c) * 0.32);
      let curve = new QuadraticBezierCurve3(a, mid, c), space = board;
      if (k === 'adc') {
        // pot to pad along the wiper wire, then pad to X1 across the board (carried into the figure's space)
        a.set(40.8, 1.5, LEGS[1]);
        const leg = new QuadraticBezierCurve3(...[a, a.clone().add(c).multiplyScalar(0.5).addScaledVector(up, 8), c].map(v => v.applyMatrix4(board.matrix)));
        curve = new CurvePath(); curve.add(wires[1]); curve.add(leg);
        mid.copy(wires[1].getPoint(0.45)); space = figure;
      } else mid.copy(curve.getPoint(b.at ?? 0.5));   // label sits on the arc
      const line = new Line(new BufferGeometry().setFromPoints(curve.getSpacedPoints(60)), new LineBasicMaterial({ color: b.color, transparent: true, opacity: 0, depthTest: false }));
      line.renderOrder = 8;
      const dots = [0, 1, 2].map(() => { const m = new Mesh(new SphereGeometry(1.05, 10, 8), new MeshBasicMaterial({ color: b.color, transparent: true, opacity: 0, depthTest: false })); m.renderOrder = 9; return m; });
      space.add(line, ...dots);
      const label = document.createElement('span'); label.textContent = b.label; labelsEl.appendChild(label);
      arcs[k] = { curve, line, dots, label, mid, space, on: 0 };
    }
    frame(true);
    stageEl.classList.add('is-loaded');
    bindEarDrag();
  }
  function frame(instant) {
    const box = new Box3(new Vector3(-80, 0, -68), new Vector3(80, 280, 68));
    viewer.frameBox(box, coarsePointer ? 0.8 : 0.74, new Vector3(0.42, 0.22, 1), instant ? 0 : 0.8);
  }
  function bindEarDrag() {
    const el = viewer.renderer.domElement;
    const ptr = new Vector2();
    const hitEar = e => {
      const r = el.getBoundingClientRect();
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ptr, viewer.camera);
      return raycaster.intersectObject(ear, true).length > 0;
    };
    let drag = null;
    el.addEventListener('pointerdown', e => {
      if (!hitEar(e)) return;
      e.stopImmediatePropagation(); e.preventDefault();
      drag = { x: e.clientX, a: input.earTarget };
      el.setPointerCapture?.(e.pointerId);
      takeOver();
    }, true);
    el.addEventListener('pointermove', e => {
      if (drag) { input.earTarget = clamp(drag.a + (e.clientX - drag.x) * 0.9, -150, 150); return; }
      if (e.pointerType === 'mouse') el.style.cursor = hitEar(e) ? 'grab' : '';
    });
    const end = () => { drag = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  /* per-frame update -------------------------------------------------------- */
  let raf = 0, last = performance.now();
  function step(now) {
    raf = requestAnimationFrame(step);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // inputs ease toward their targets (a hand on a real ear is not instant)
    input.ear += (input.earTarget - input.ear) * Math.min(1, dt * 14);
    input.roll += (input.rollTarget - input.roll) * Math.min(1, dt * 10);
    let rmsT = 45 + Math.random() * 40;
    if (input.yell) rmsT = 1050 + Math.random() * 300;
    else if (input.mic) rmsT = Math.max(rmsT, input.mic());
    input.rms += (rmsT - input.rms) * Math.min(1, dt * (input.rms < rmsT ? 18 : 6));
    if (demo) bot(now);
    // readouts
    const v = adc();
    outs.adc.textContent = String(v);
    meters.adc.style.setProperty('--v', (v / 4095).toFixed(4));
    outs.roll.textContent = `${input.roll >= 0 ? '+' : '−'}${Math.abs(input.roll).toFixed(1)}°`;
    const rv = clamp((input.roll + 60) / 120, 0, 1);
    meters.roll.style.setProperty('--l', Math.min(rv, 0.5).toFixed(4));
    meters.roll.style.setProperty('--w', Math.abs(rv - 0.5).toFixed(4));
    outs.rms.textContent = input.rms.toFixed(0);
    meters.rms.style.setProperty('--v', clamp(input.rms / 2000, 0, 1).toFixed(4));
    dialHand.style.transform = `rotate(${input.ear.toFixed(1)}deg)`;
    dial.setAttribute('aria-valuenow', input.ear.toFixed(0));
    if (document.activeElement !== tiltIn) tiltIn.value = String(Math.round(input.rollTarget));
    if (game.running) statsEl.textContent = `Score ${game.score} · round ${game.rounds} · window ${(game.timeoutMs / 1000).toFixed(2)} s · best ${game.highScore}`;
    else statsEl.textContent = game.highScore ? `Best ${game.highScore}. Twist the ear to play.` : 'Twist the ear to play.';
    if (performance.now() < busyUntil) { tick('spk'); tick('uart'); }
    if (lcdDirty) { lcdDirty = false; const g = lcdOut.getContext('2d'); g.drawImage(lcd, 0, 0); if (lcdTex) lcdTex.needsUpdate = true; }
    if (!viewer || !figure) return;
    // the model follows the inputs
    ear.quaternion.setFromAxisAngle(earAxis, MathUtils.degToRad(-input.ear));
    figure.rotation.z = MathUtils.degToRad(-input.roll);
    const shake = input.rms > 500 ? (input.rms - 500) / 900 : 0;
    figure.position.x = Math.sin(now * 0.09) * shake * 0.9;
    // buses: on while their sensor is being polled or their device is busy
    const live = new Set();
    for (const [k, a] of Object.entries(arcs)) {
      const on = now - (lastTick[k] || -1e9) < 240;
      a.on += ((on ? 1 : 0) - a.on) * Math.min(1, dt * 8);
      a.line.material.opacity = a.on * 0.55;
      a.dots.forEach((d, i) => {
        d.material.opacity = a.on;
        d.position.copy(a.curve.getPoint(((now / 900) + i / 3) % 1));
      });
      if (a.on > 0.05) {
        const p = viewer.project(a.space.localToWorld(a.mid.clone()));
        a.label.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        a.label.style.opacity = a.on.toFixed(2);
        live.add(BUSES[k].from); live.add(BUSES[k].to);
      } else a.label.style.opacity = '0';
    }
    for (const des of ['P1', 'X1', 'U1', 'J4', 'U2', 'J3', 'J5']) viewer.glow(des, live.has(des), des === 'U2' || des === 'J3' ? 0xc07538 : 0x2f5fa8);
    viewer.invalidate();
  }

  /* demo: a well-behaved player, so the board can be watched hands-off -------- */
  let botPlan = null;
  function bot(now) {
    const ph = phaseInfo.p;
    if ((ph === 'idle' || ph === 'over') && (!botPlan || botPlan.phaseAt !== phaseInfo.at)) botPlan = { at: now + 1600, act: 'start', phaseAt: phaseInfo.at };
    if (ph === 'wait' && (!botPlan || botPlan.phaseAt !== phaseInfo.at)) botPlan = { at: now + 420 + Math.random() * 650, act: phaseInfo.extra.action, phaseAt: phaseInfo.at };
    if (!botPlan || now < botPlan.at) return;
    const act = botPlan.act;
    if (act === 'start' || act === TWIST) {
      input.earTarget = clamp(input.earTarget + (input.earTarget > 40 ? -55 : 55), -150, 150);
      // a twist during the game-over pause is ignored by the firmware, so keep trying until it starts
      botPlan = { ...botPlan, at: act === 'start' ? now + 2200 : Infinity };
    }
    else if (act === SCREAM) { input.yell = true; setTimeout(() => { if (demo) input.yell = false; }, 700); botPlan = { ...botPlan, at: Infinity }; }
    else if (act === CRADLE) {
      botPlan = { ...botPlan, at: Infinity };
      const seq = [-32, 0, 32, 0];
      seq.forEach((r, i) => setTimeout(() => { if (demo) input.rollTarget = r; }, i * 260));
    }
  }
  function setDemo(on) {
    demo = on; btn('demo').setAttribute('aria-pressed', String(on));
    root.classList.toggle('is-demo', on);
    if (!on) { botPlan = null; input.yell = false; }
  }

  /* controls ------------------------------------------------------------------ */
  // the ear: a dial you can drag around, or the arrow keys
  let dragDial = null;
  const dialAngle = e => { const r = dial.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; };
  dial.addEventListener('pointerdown', e => { takeOver(); dragDial = { a0: dialAngle(e), v0: input.earTarget }; dial.setPointerCapture(e.pointerId); e.preventDefault(); });
  dial.addEventListener('pointermove', e => {
    if (!dragDial) return;
    let d = dialAngle(e) - dragDial.a0; if (d > 180) d -= 360; if (d < -180) d += 360;
    input.earTarget = clamp(dragDial.v0 + d, -150, 150);
    if (Math.abs(d) > 120) { dragDial.a0 = dialAngle(e); dragDial.v0 = input.earTarget; }
  });
  dial.addEventListener('pointerup', () => { dragDial = null; });
  dial.addEventListener('keydown', e => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 15 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -15 : 0;
    if (d) { e.preventDefault(); takeOver(); input.earTarget = clamp(input.earTarget + d, -150, 150); }
  });
  // tilt: a slider, or the phone itself
  tiltIn.addEventListener('input', () => { takeOver(); input.rollTarget = +tiltIn.value; });
  const motionBtn = btn('motion');
  if (coarsePointer && 'DeviceOrientationEvent' in window) {
    motionBtn.hidden = false;
    motionBtn.addEventListener('click', async () => {
      takeOver();
      if (input.motion) { input.motion = false; motionBtn.setAttribute('aria-pressed', 'false'); return; }
      try { if (typeof DeviceOrientationEvent.requestPermission === 'function' && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return; } catch { return; }
      input.motion = true; motionBtn.setAttribute('aria-pressed', 'true');
      addEventListener('deviceorientation', e => { if (input.motion && e.gamma != null) input.rollTarget = clamp(e.gamma, -60, 60); });
    });
  }
  // yell: hold the button (or Space), or use the microphone
  const yell = on => { if (on) takeOver(); input.yell = on; yellBtn.classList.toggle('is-down', on); };
  yellBtn.addEventListener('pointerdown', e => { e.preventDefault(); yell(true); yellBtn.setPointerCapture(e.pointerId); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) yellBtn.addEventListener(ev, () => yell(false));
  yellBtn.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); yell(true); } });
  yellBtn.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') yell(false); });
  btn('mic').addEventListener('click', async () => {
    takeOver();
    const b = btn('mic');
    if (input.mic) { input.mic = null; input.micStream?.getTracks().forEach(t => t.stop()); b.setAttribute('aria-pressed', 'false'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      // map the browser's float RMS onto the firmware's 16-bit PDM RMS scale
      input.mic = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; return clamp(Math.sqrt(s / buf.length) * 7000, 0, 2000); };
      input.micStream = stream; b.setAttribute('aria-pressed', 'true');
    } catch { b.textContent = 'Microphone unavailable'; b.disabled = true; }
  });
  btn('demo').addEventListener('click', () => { userTouched = true; setDemo(!demo); });
  btn('xray').addEventListener('click', () => {
    xray = !xray; btn('xray').setAttribute('aria-pressed', String(xray));
    for (const m of shellMats) { m.opacity = xray ? 0.26 : 1; m.transparent = xray; m.depthWrite = !xray; m.needsUpdate = true; }
  });
  btn('sound').addEventListener('click', () => { sound = !sound; btn('sound').setAttribute('aria-pressed', String(sound)); if (!sound && 'speechSynthesis' in window) speechSynthesis.cancel(); });
  if (!('speechSynthesis' in window)) btn('sound').hidden = true;
  btn('reset').addEventListener('click', () => { input.earTarget = 0; input.rollTarget = 0; botPlan = null; logEl.innerHTML = ''; game.restart(); if (viewer) frame(false); });

  /* start ----------------------------------------------------------------------- */
  root.__labubu = { input, game, adc, get viewer() { return viewer; } }; // read-only handle for tests and the curious
  game.loop();
  onVisible(root, vis => {
    if (vis) { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } viewer && viewer.setVisible(true); }
    else { cancelAnimationFrame(raf); raf = 0; viewer && viewer.setVisible(false); if (demo) setDemo(false); }
  }, { persistent: true, threshold: 0.05 });
  // hands-off visitors get a demo shortly after the widget comes into view
  if (!reduceMotion) onVisible(root, () => setTimeout(() => { if (!userTouched) setDemo(true); }, 2500), { threshold: 0.5 });
  try { await build3D(); } catch (err) { console.warn('labubu 3D', err); stageEl.classList.add('no-gl'); loadEl.textContent = '3D view unavailable. The game still runs on the screen.'; }
}
