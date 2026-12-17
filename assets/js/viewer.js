/* ==========================================================================
   BoardViewer — interactive 3D PCB viewer (three.js)
   Loads a GLB converted from the Altium STEP export. Every top-level node is
   a real reference designator (U1, R22, J5 …) so parts can be picked,
   searched, exploded and measured.
   ========================================================================== */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Box3, Vector3, Vector2, Color,
  ACESFilmicToneMapping, SRGBColorSpace, PMREMGenerator, DirectionalLight, HemisphereLight,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PlaneGeometry, Mesh,
  CanvasTexture, TextureLoader, Raycaster, Plane, DoubleSide, BackSide, FrontSide,
  BufferGeometry, Line, LineBasicMaterial, LineDashedMaterial, Float32BufferAttribute,
  SphereGeometry, Box3Helper, MathUtils, Quaternion, Spherical,
  OrbitControls, GLTFLoader, MeshoptDecoder, RoomEnvironment,
} from '../vendor/three.min.js';

const ease = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = t => { const c1 = 1.25, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

// phones and low-memory devices get the half-size board artwork (4096 px textures can exhaust iOS WebGL memory)
const SMALL = typeof matchMedia === 'function' && (matchMedia('(max-width: 900px), (pointer: coarse)').matches || (navigator.deviceMemory && navigator.deviceMemory <= 4));
// textures are decoded once and shared by every viewer of the same board
const texCache = new Map();
const texLoader = new TextureLoader();
function loadTexture(url) {
  if (!texCache.has(url)) texCache.set(url, new Promise((res, rej) => texLoader.load(url, res, undefined, rej)).catch(err => { texCache.delete(url); throw err; }));
  return texCache.get(url);
}

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
function loadGLB(url, onProgress) {
  if (!cache.has(url)) {
    cache.set(url, new Promise((resolve, reject) => {
      loader.load(url, resolve, e => onProgress && e.total && onProgress(e.loaded / e.total), reject);
    }).catch(err => { cache.delete(url); throw err; }));
  }
  return cache.get(url);
}

/** Friendly name for an Altium/vendor 3D model name. */
export function prettyPart(name = '') {
  let s = name.replace(/_eec$/i, '').replace(/\.PRT$/i, '');
  s = s.replace(/^(IC|Conn|Ind|Crys|Cap|Res|LED|Diode|Xtal)_/i, (m, p) => ({ ic: '', conn: '', ind: '', crys: '', cap: '', res: '', led: 'LED ', diode: '', xtal: '' }[p.toLowerCase()]));
  s = s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return s || name;
}

const PREFIX = {
  U: 'IC', R: 'Resistor', C: 'Capacitor', L: 'Inductor', D: 'Diode / LED', J: 'Connector', P: 'Connector / pot',
  SW: 'Switch', S: 'Switch', Q: 'Transistor', Y: 'Crystal', X: 'Module', FB: 'Ferrite bead', H: 'Mount', LS: 'Speaker', MIC: 'Microphone', F: 'Fuse', TP: 'Test point', DS: 'Indicator',
};
export function partKind(des) {
  const m = /^([A-Z]+)/.exec(des || '');
  return (m && PREFIX[m[1]]) || 'Part';
}

function tuneMaterial(m) {
  // OCC exports everything as metallic=1/roughness=1. Re-derive believable PBR values from colour.
  const c = m.color.clone().convertLinearToSRGB();
  const hsl = {}; c.getHSL(hsl);
  const hue = hsl.h * 360;
  let metal = 0, rough = 0.55;
  if (hsl.s < 0.12 && hsl.l > 0.58) { metal = 1; rough = 0.32; }                       // tin / nickel / shields
  else if (hue >= 30 && hue <= 50 && hsl.s > 0.5 && hsl.l > 0.3 && hsl.l < 0.62) { metal = 1; rough = 0.28; } // gold
  else if (hsl.l < 0.12) { rough = 0.62; }                                               // black epoxy
  else if (hsl.s > 0.45) { rough = 0.45; }                                               // coloured plastics
  const out = new MeshStandardMaterial({ color: m.color, metalness: metal, roughness: rough, side: DoubleSide, envMapIntensity: metal ? 1.15 : 0.8 });
  out.name = m.name;
  return out;
}

function makeGroundTexture() {
  const s = 1024, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const g = cv.getContext('2d');
  const step = s / 64;
  for (let i = 0; i <= 64; i++) {
    const major = i % 8 === 0;
    g.strokeStyle = major ? 'rgba(0,0,0,0.10)' : 'rgba(0,0,0,0.045)';
    g.lineWidth = major ? 2 : 1;
    g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, s); g.stroke();
    g.beginPath(); g.moveTo(0, i * step); g.lineTo(s, i * step); g.stroke();
  }
  // radial fade so the grid dissolves into the page
  const fade = g.createRadialGradient(s / 2, s / 2, s * 0.08, s / 2, s / 2, s * 0.5);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = fade; g.fillRect(0, 0, s, s);
  const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function makeShadowTexture() {
  const s = 256, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const g = cv.getContext('2d');
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, 'rgba(0,0,0,0.42)'); r.addColorStop(0.55, 'rgba(0,0,0,0.16)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
  const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace;
  return t;
}

export class BoardViewer extends EventTarget {
  constructor(container, opts = {}) {
    super();
    this.el = container;
    this.opts = opts;
    this.state = { explode: 0, xray: false, section: null, measuring: false, autoRotate: !!opts.autoRotate, layers: { parts: true, top: true, bottom: true } };
    this.components = [];
    this.byName = new Map();
    this.anim = [];
    this.needsRender = true;
    this.visible = true;
    this.disposed = false;

    const r = this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxDpr || 2));
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.localClippingEnabled = true;
    r.domElement.className = 'viewer-canvas';
    r.domElement.setAttribute('aria-label', opts.label || '3D board model');
    r.domElement.setAttribute('role', 'img');
    container.appendChild(r.domElement);

    this.scene = new Scene();
    const pm = new PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    // neutral studio light: the page is white, so no coloured rims
    this.scene.add(new HemisphereLight(0xfffdf8, 0xd6cdbd, 0.55));
    const key = new DirectionalLight(0xffffff, 1.45); key.position.set(120, 260, 160); this.scene.add(key);
    const rim = new DirectionalLight(0xffffff, 0.55); rim.position.set(-220, 90, -200); this.scene.add(rim);
    const fill = new DirectionalLight(0xf3f1ec, 0.35); fill.position.set(-80, -160, 120); this.scene.add(fill);

    this.camera = new PerspectiveCamera(32, 1, 1, 6000);
    this.camera.position.set(140, 140, 180);

    const c = this.controls = new OrbitControls(this.camera, r.domElement);
    c.enableDamping = true; c.dampingFactor = 0.075;
    c.rotateSpeed = 0.75; c.zoomSpeed = 0.9; c.panSpeed = 0.8;
    c.screenSpacePanning = true;
    c.autoRotate = this.state.autoRotate; c.autoRotateSpeed = 0.9;
    c.addEventListener('change', () => this.invalidate());
    if (opts.interactive === false) c.enabled = false;
    c.addEventListener('start', () => { this.stopCameraTween(); this.userInteracted = true; if (c.autoRotate && this.opts.stopRotateOnInteract !== false) this.setAutoRotate(false); });

    this.root = new Group(); this.scene.add(this.root);
    this.clipPlane = new Plane(new Vector3(-1, 0, 0), 0);
    this.clipPlanes = [];

    // ground grid + contact shadow
    const ground = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: makeGroundTexture(), transparent: true, depthWrite: false, opacity: 0.9 }));
    ground.rotation.x = -Math.PI / 2; ground.renderOrder = -2; this.ground = ground; this.scene.add(ground);
    const shadow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -1; this.shadow = shadow; this.scene.add(shadow);
    if (opts.ground === false) ground.visible = false;

    this.raycaster = new Raycaster();
    this.pointer = new Vector2();
    this.measure = { points: [], group: new Group() };
    this.scene.add(this.measure.group);

    if (opts.interactive !== false && opts.picking !== false) this._bindPointer();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();
    this._tick = this._tick.bind(this);
    this._raf = requestAnimationFrame(this._tick);
  }

  /* ---------------------------------------------------------------- load */
  async load(cfg, onProgress) {
    this.cfg = cfg;
    const gltf = await loadGLB(cfg.model, onProgress);
    if (this.disposed) return;
    const model = gltf.scene.clone(true);
    // OCC writes metres; work in millimetres.
    model.scale.setScalar(1000);
    const matCache = new Map();
    let boardNode = null;
    model.traverse(o => {
      if (o.isMesh) {
        const src = o.material;
        if (!matCache.has(src)) matCache.set(src, tuneMaterial(src));
        o.material = matCache.get(src);
      }
    });
    const pcb = model.children[0] && model.children[0].children.length > 1 ? model.children[0] : model;
    boardNode = pcb.children.find(n => /^board$/i.test(n.name)) || null;
    this.model = model;
    this.root.add(model);
    model.updateMatrixWorld(true);

    // centre: board centre at origin, top copper at y = 0
    const bb = new Box3().setFromObject(boardNode || model);
    const ctr = bb.getCenter(new Vector3());
    model.position.set(-ctr.x, -bb.max.y, -ctr.z);
    model.updateMatrixWorld(true);
    this.boardBox = new Box3().setFromObject(boardNode || model);
    this.fullBox = new Box3().setFromObject(model);
    const bsize = this.boardBox.getSize(new Vector3());
    this.boardSize = bsize;
    const boardMid = (this.boardBox.min.y + this.boardBox.max.y) / 2;

    // board material: glossy solder mask
    if (boardNode) {
      const mask = new Color(cfg.mask || '#1d6b3a');
      this.boardMat = new MeshPhysicalMaterial({ color: mask, roughness: 0.55, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.35, side: DoubleSide, envMapIntensity: 0.28 });
      boardNode.traverse(o => { if (o.isMesh) { o.material = this.boardMat; o.userData.isBoard = true; } });
      this.boardNode = boardNode;
    }

    // component registry (display-only models, exported without designators, skip it: no picking or explode)
    this.partNodes = pcb.children.filter(n => n !== boardNode);
    for (const node of cfg.display ? [] : pcb.children) {
      if (node === boardNode) continue;
      const box = new Box3().setFromObject(node);
      if (box.isEmpty()) continue;
      const c = box.getCenter(new Vector3());
      const size = box.getSize(new Vector3());
      const side = c.y >= boardMid ? 1 : -1;
      const part = node.children[0] ? node.children[0].name : '';
      const comp = { name: node.name || '?', part, pretty: prettyPart(part), kind: partKind(node.name), node, side, center: c, size, box, base: node.position.clone(), offset: 0, target: 0, highlight: 0 };
      node.traverse(o => { if (o.isMesh) o.userData.comp = comp; });
      this.components.push(comp);
      this.byName.set(comp.name.toUpperCase(), comp);
    }
    // explode lift: bigger parts travel further, ordered for a readable stack
    const vols = this.components.map(c => c.size.x * c.size.y * c.size.z).sort((a, b) => a - b);
    for (const c of this.components) {
      const v = c.size.x * c.size.y * c.size.z;
      const rank = vols.indexOf(v) / Math.max(1, vols.length - 1);
      c.lift = (8 + 26 * rank + (c.size.y * 0.6)) * c.side;
    }
    // parent-space unit conversion (node lives inside a ×1000 scaled model)
    this.unit = 1 / 1000;

    // artwork overlays (real copper + silkscreen from the vector PCB print)
    if (cfg.artwork) await this._addArtwork(cfg.artwork);

    // stage dressing sized to the board
    const span = Math.max(this.fullBox.getSize(new Vector3()).x, this.fullBox.getSize(new Vector3()).z);
    this.ground.scale.setScalar(span * 2.6);
    this.ground.position.y = this.fullBox.min.y - 6;
    this.shadow.scale.set(bsize.x * 1.5, bsize.z * 1.9, 1);
    this.shadow.position.y = this.fullBox.min.y - 5.5;

    this.controls.minDistance = span * 0.25;
    this.controls.maxDistance = span * 6;
    this.span = span;
    this.applyClipping();
    this.setView('iso', 0);
    this.invalidate();
    this.dispatchEvent(new CustomEvent('loaded', { detail: { components: this.components } }));
    return this;
  }

  async _addArtwork(art) {
    const pick = k => (SMALL && art[k + 'Sm']) || art[k];
    const b = this.boardBox, w = b.max.x - b.min.x, h = b.max.z - b.min.z;
    const geo = new PlaneGeometry(w, h); geo.rotateX(-Math.PI / 2);
    const make = async (url, y, side) => {
      const tex = await loadTexture(url);
      tex.colorSpace = SRGBColorSpace; tex.anisotropy = Math.max(tex.anisotropy, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
      const m = new Mesh(geo, new MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.6, metalness: 0, envMapIntensity: 0.28, side, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set((b.min.x + b.max.x) / 2, y, (b.min.z + b.max.z) / 2);
      m.renderOrder = 2; m.userData.isBoard = true; m.userData.art = true;
      this.root.add(m); // root-local == world at load time; follows the board if a scene moves it
      return m;
    };
    const [top, bottom] = await Promise.all([
      art.top ? make(pick('top'), b.max.y + 0.035, FrontSide) : null,
      art.bottom ? make(pick('bottom'), b.min.y - 0.035, BackSide) : null,
    ]);
    this.art = { top, bottom };
  }

  /* --------------------------------------------------------------- extras */
  async showExtra(cfg, on) {
    // e.g. the 3D-printed enclosure. Shown on its own so nothing is misaligned.
    if (!this.extras) this.extras = new Map();
    let ex = this.extras.get(cfg.model);
    if (on && !ex) {
      const gltf = await loadGLB(cfg.model);
      const g = gltf.scene.clone(true); g.scale.setScalar(1000);
      g.traverse(o => { if (o.isMesh) { o.material = new MeshPhysicalMaterial({ color: new Color(cfg.color || '#f2c12e'), roughness: 0.62, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.5, envMapIntensity: 0.45, side: DoubleSide }); } });
      const box = new Box3().setFromObject(g); const c = box.getCenter(new Vector3());
      g.position.set(-c.x, -box.min.y + this.fullBox.min.y, -c.z);
      ex = { group: g, box: new Box3().setFromObject(g) };
      this.extras.set(cfg.model, ex);
    }
    if (!ex) return;
    if (on) { this.scene.add(ex.group); this.root.visible = false; for (const k of ['top', 'bottom']) if (this.art && this.art[k]) this.art[k].visible = false; this.frameBox(ex.box, 1.25); }
    else { this.scene.remove(ex.group); this.root.visible = true; this.applyLayers(); this.setView('iso'); }
    this.extraOn = on;
    this.applyClipping();
    this.invalidate();
  }

  /* ------------------------------------------------------------- controls */
  invalidate() { this.needsRender = true; }
  setAutoRotate(v) { this.state.autoRotate = v; this.controls.autoRotate = v; this.dispatchEvent(new CustomEvent('state')); this.invalidate(); }

  setExplode(v, animate = true) {
    v = MathUtils.clamp(v, 0, 1);
    this.state.explode = v;
    for (const c of this.components) {
      c.target = c.lift * v;
      if (!animate) c.offset = c.target;
    }
    this._settle = true;
    this.invalidate();
    this.dispatchEvent(new CustomEvent('state'));
  }

  setXray(on) {
    this.state.xray = on;
    if (this.boardMat) {
      this.boardMat.transparent = on; this.boardMat.opacity = on ? 0.16 : 1; this.boardMat.depthWrite = !on;
      this.boardMat.needsUpdate = true;
    }
    if (this.art) for (const k of ['top', 'bottom']) if (this.art[k]) this.art[k].material.opacity = on ? 0.45 : 1;
    this.invalidate();
    this.dispatchEvent(new CustomEvent('state'));
  }

  setLayer(name, on) {
    this.state.layers[name] = on; this.applyLayers(); this.dispatchEvent(new CustomEvent('state'));
  }
  applyLayers() {
    const L = this.state.layers;
    for (const n of this.partNodes || []) n.visible = L.parts;
    if (this.art) { if (this.art.top) this.art.top.visible = L.top && !this.extraOn; if (this.art.bottom) this.art.bottom.visible = L.bottom && !this.extraOn; }
    this.invalidate();
  }

  setSection(v) {
    // v in [-1, 1] maps across the board width; null disables
    this.state.section = v;
    if (v !== null && v !== undefined) {
      const b = this.fullBox; const x = MathUtils.lerp(b.min.x - 1, b.max.x + 1, (v + 1) / 2);
      this.clipPlane.constant = x;
      this.clipPlanes = [this.clipPlane];
    } else this.clipPlanes = [];
    this.applyClipping();
    this.dispatchEvent(new CustomEvent('state'));
  }
  applyClipping() {
    const set = new Set();
    this.scene.traverse(o => { if (o.isMesh && o !== this.ground && o !== this.shadow) set.add(o.material); });
    for (const m of set) { m.clippingPlanes = this.clipPlanes; m.needsUpdate = true; }
    this.invalidate();
  }

  /* -------------------------------------------------------------- camera */
  frameBox(box, pad = 1.1, dir = new Vector3(0.62, 0.78, 0.95), dur = 0.9) {
    const size = box.getSize(new Vector3()); const ctr = box.getCenter(new Vector3());
    const radius = size.length() / 2;
    const fov = MathUtils.degToRad(this.camera.fov);
    const fitH = radius / Math.sin(fov / 2);
    const fitW = radius / Math.sin(Math.atan(Math.tan(fov / 2) * this.camera.aspect));
    const dist = Math.max(fitH, fitW) * pad;
    const pos = ctr.clone().add(dir.clone().normalize().multiplyScalar(dist));
    this.tweenCamera(pos, ctr, dur);
  }

  setView(name, dur = 0.9) {
    if (!this.fullBox) return;
    const dirs = {
      iso: new Vector3(0.62, 0.78, 0.95),
      top: new Vector3(0, 1, 0.0001),
      bottom: new Vector3(0, -1, -0.0001), // camera roll that keeps the back's silkscreen upright
      front: new Vector3(0, 0.18, 1),
      side: new Vector3(1, 0.18, 0),
    };
    this.frameBox(this._viewBox(name), name === 'iso' ? 0.78 : 0.74, dirs[name] || dirs.iso, dur);
    this.state.view = name;
    this.dispatchEvent(new CustomEvent('state'));
  }

  _viewBox(name) {
    let box = this.extraOn ? [...this.extras.values()].find(e => e.group.parent)?.box || this.fullBox : (name === 'top' || name === 'bottom' ? this.boardBox.clone().expandByScalar(2) : this.fullBox.clone());
    if (!this.extraOn && this.state.explode > 0 && this.components.length) {
      // include the exploded stack so nothing leaves the frame
      const ex = this.state.explode;
      const up = Math.max(0, ...this.components.map(c => c.lift)), down = Math.min(0, ...this.components.map(c => c.lift));
      box = box.clone(); box.max.y += up * ex; box.min.y += down * ex;
    }
    return box;
  }
  /** World box of the assembly at a given explode amount (0..1). */
  boxAt(ex = 0) {
    const box = this.fullBox.clone();
    if (!this.components.length || !ex) return box;
    const up = Math.max(0, ...this.components.map(c => c.lift)), down = Math.min(0, ...this.components.map(c => c.lift));
    box.max.y += up * ex; box.min.y += down * ex;
    return box;
  }
  /** Place the camera directly on an orbit around a box (for scroll-driven scenes; no tween). */
  orbit(azDeg, elDeg, { box = this.fullBox, pad = 1, shift = null } = {}) {
    if (!box) return;
    const ctr = box.getCenter(new Vector3());
    if (shift) ctr.add(shift);
    const radius = box.getSize(new Vector3()).length() / 2;
    const fov = MathUtils.degToRad(this.camera.fov);
    const fitH = radius / Math.sin(fov / 2);
    const fitW = radius / Math.sin(Math.atan(Math.tan(fov / 2) * this.camera.aspect));
    const dist = Math.max(fitH, fitW) * pad;
    const a = MathUtils.degToRad(azDeg), e = MathUtils.degToRad(elDeg);
    const dir = new Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
    this.camTween = null;
    this.camera.position.copy(ctr).addScaledVector(dir, dist);
    this.controls.target.copy(ctr);
    this.camera.lookAt(ctr);
    this.camera.updateMatrixWorld();
    this.invalidate();
  }
  /** Screen position (CSS px, relative to the canvas) of the top of a part, by designator. */
  anchorOf(des) {
    const c = this.byName.get(String(des).toUpperCase());
    if (!c) return null;
    const box = new Box3().setFromObject(c.node);
    const p = box.getCenter(new Vector3()); p.y = c.side > 0 ? box.max.y : box.min.y;
    return this.project(p);
  }

  /** Re-frame the current view (keeps the user's viewing angle). */
  refit(dur = 0.7) {
    if (!this.fullBox) return;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const name = this.state.view || 'iso';
    this.frameBox(this._viewBox(name), name === 'iso' ? 0.78 : 0.74, dir, dur);
  }

  tweenCamera(pos, target, dur = 0.9) {
    if (!dur) {
      this.camera.position.copy(pos); this.controls.target.copy(target); this.controls.update(); this.invalidate(); return;
    }
    this.camTween = { t: 0, dur, p0: this.camera.position.clone(), p1: pos.clone(), t0: this.controls.target.clone(), t1: target.clone() };
    this.invalidate();
  }
  stopCameraTween() { this.camTween = null; }

  focusComponent(comp, dur = 0.9) {
    if (!comp) return;
    const box = new Box3().setFromObject(comp.node);
    const s = Math.max(box.getSize(new Vector3()).length(), 8);
    const ctr = box.getCenter(new Vector3());
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (comp.side < 0 && dir.y > 0) dir.y *= -1;
    this.tweenCamera(ctr.clone().add(dir.multiplyScalar(s * 3.2 + 20)), ctr, dur);
  }

  /* ----------------------------------------------------------- selection */
  _setHighlight(comp, on, color) {
    if (!comp) return;
    comp.node.traverse(o => {
      if (!o.isMesh) return;
      if (on) {
        if (!o.userData.baseMat) o.userData.baseMat = o.material;
        const m = o.userData.baseMat.clone();
        m.emissive = new Color(color); m.emissiveIntensity = 0.55;
        m.clippingPlanes = this.clipPlanes;
        o.material = m;
      } else if (o.userData.baseMat) {
        o.material.dispose(); o.material = o.userData.baseMat; delete o.userData.baseMat;
      }
    });
    this.invalidate();
  }
  /** Light a part by designator (used by scenes that narrate the board, e.g. the Labubu game). */
  glow(des, on, color = 0xc47a3f) {
    const comp = this.byName.get(String(des).toUpperCase());
    if (!comp || comp === this.selected) return;
    if (!!comp.glowing === on) return;
    comp.glowing = on;
    this._setHighlight(comp, on, color);
  }
  hover(comp) {
    if (comp === this.hovered) return;
    if (this.hovered && this.hovered !== this.selected) this._setHighlight(this.hovered, false);
    this.hovered = comp;
    if (comp && comp !== this.selected) this._setHighlight(comp, true, 0x2f62b3);
    this.dispatchEvent(new CustomEvent('hover', { detail: comp }));
  }
  select(comp, focus = false) {
    if (this.selected === comp) { if (focus) this.focusComponent(comp); return; }
    if (this.selected) { this._setHighlight(this.selected, false); if (this.selHelper) { this.scene.remove(this.selHelper); this.selHelper = null; } }
    this.selected = comp || null;
    if (comp) {
      if (this.hovered === comp) this._setHighlight(comp, false);
      this._setHighlight(comp, true, 0xc47a3f);
      this._updateSelHelper();
      if (focus) this.focusComponent(comp);
    }
    this.dispatchEvent(new CustomEvent('select', { detail: this.selected }));
    this.invalidate();
  }
  _updateSelHelper() {
    if (!this.selected) return;
    const box = new Box3().setFromObject(this.selected.node).expandByScalar(0.6);
    if (!this.selHelper) { this.selHelper = new Box3Helper(box, 0xc47a3f); this.selHelper.material.transparent = true; this.selHelper.material.opacity = 0.9; this.selHelper.material.depthTest = false; this.selHelper.renderOrder = 10; this.scene.add(this.selHelper); }
    else this.selHelper.box.copy(box);
  }
  find(q) {
    q = (q || '').trim().toUpperCase();
    if (!q) return [];
    return this.components.filter(c => c.name.toUpperCase().includes(q) || c.part.toUpperCase().includes(q) || c.pretty.toUpperCase().includes(q));
  }

  /* ------------------------------------------------------------- measure */
  setMeasuring(on) {
    this.state.measuring = on;
    if (!on) this.clearMeasure();
    this.el.classList.toggle('is-measuring', on);
    this.dispatchEvent(new CustomEvent('state'));
  }
  clearMeasure() {
    const g = this.measure.group;
    while (g.children.length) { const c = g.children.pop(); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); }
    this.measure.points = [];
    this.dispatchEvent(new CustomEvent('measure', { detail: null }));
    this.invalidate();
  }
  _addMeasurePoint(p) {
    const m = this.measure;
    if (m.points.length >= 2) this.clearMeasure();
    m.points.push(p.clone());
    const dot = new Mesh(new SphereGeometry(Math.max(this.span / 220, 0.35), 16, 12), new MeshBasicMaterial({ color: 0xc4601f, depthTest: false }));
    dot.position.copy(p); dot.renderOrder = 12; m.group.add(dot);
    if (m.points.length === 2) {
      const g = new BufferGeometry().setFromPoints(m.points);
      const line = new Line(g, new LineDashedMaterial({ color: 0xc4601f, dashSize: 1.2, gapSize: 0.8, depthTest: false }));
      line.computeLineDistances(); line.renderOrder = 11; m.group.add(line);
      const d = m.points[0].distanceTo(m.points[1]);
      const delta = m.points[1].clone().sub(m.points[0]);
      this.dispatchEvent(new CustomEvent('measure', { detail: { distance: d, dx: Math.abs(delta.x), dy: Math.abs(delta.z), dz: Math.abs(delta.y), a: m.points[0], b: m.points[1] } }));
    } else this.dispatchEvent(new CustomEvent('measure', { detail: { pending: true } }));
    this.invalidate();
  }
  project(p) {
    const v = p.clone().project(this.camera);
    const r = this.el.getBoundingClientRect();
    return { x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height, behind: v.z > 1 };
  }

  /* --------------------------------------------------------- intro anim */
  playIntro() {
    // "pick & place": parts drop onto the board in a sweep, like an assembly line
    if (!this.components.length) return;
    const xs = this.components.map(c => c.center.x);
    const min = Math.min(...xs), max = Math.max(...xs);
    for (const c of this.components) {
      c.introDelay = 0.05 + 0.9 * (c.center.x - min) / Math.max(1, max - min) + Math.random() * 0.12;
      c.introT = 0;
      c.offset = c.side * (40 + Math.random() * 25);
      c.node.visible = false;
    }
    this.intro = { t: 0, dur: 1.9 };
    this.invalidate();
  }

  /* ----------------------------------------------------------- snapshot */
  screenshot() {
    this._render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  /* ------------------------------------------------------------ pointer */
  _bindPointer() {
    const el = this.renderer.domElement;
    let down = null;
    const pick = e => {
      const r = el.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const targets = [];
      if (this.root.visible) targets.push(this.root);
      if (this.art) for (const k of ['top', 'bottom']) if (this.art[k] && this.art[k].visible) targets.push(this.art[k]);
      const hits = this.raycaster.intersectObjects(targets, true).filter(h => {
        if (!h.object.visible) return false;
        if (this.clipPlanes.length && this.clipPlane.distanceToPoint(h.point) < 0) return false;
        let o = h.object; while (o) { if (!o.visible) return false; o = o.parent; }
        if (this.state.xray && h.object.userData.isBoard) return false;
        return true;
      });
      return hits[0] || null;
    };
    this._pick = pick;
    el.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch' || this.extraOn) return;
      this._lastMove = e;
      if (!this._hoverQueued) {
        this._hoverQueued = true;
        requestAnimationFrame(() => {
          this._hoverQueued = false;
          const ev = this._lastMove; if (!ev || down) return;
          const h = pick(ev);
          const comp = h && h.object.userData.comp || null;
          this.hover(this.state.measuring ? null : comp);
          el.style.cursor = this.state.measuring ? 'crosshair' : comp ? 'pointer' : '';
          this.dispatchEvent(new CustomEvent('pointer', { detail: { x: ev.clientX, y: ev.clientY, comp, point: h && h.point } }));
        });
      }
    });
    el.addEventListener('pointerleave', () => { this.hover(null); this.dispatchEvent(new CustomEvent('pointer', { detail: null })); });
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    el.addEventListener('pointerup', e => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 450;
      down = null;
      if (moved > 6 || !quick || this.extraOn) return;
      const h = pick(e);
      if (this.state.measuring) { if (h) this._addMeasurePoint(h.point); return; }
      const comp = h && h.object.userData.comp || null;
      this.select(comp);
    });
    el.addEventListener('dblclick', e => {
      if (this.state.measuring) return;
      const h = pick(e); const comp = h && h.object.userData.comp;
      if (comp) this.select(comp, true); else this.setView(this.state.view || 'iso');
    });
  }

  /* -------------------------------------------------------------- frame */
  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.invalidate();
  }
  setVisible(v) { this.visible = v; if (v) this.invalidate(); }

  _tick(now) {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._tick);
    const dt = Math.min(0.1, ((now - (this._last || now)) / 1000) || 0.016);
    this._last = now;
    if (!this.visible) return;
    let active = false;

    if (this.camTween) {
      const tw = this.camTween; tw.t += dt / tw.dur;
      const k = easeInOut(Math.min(1, tw.t));
      this.camera.position.lerpVectors(tw.p0, tw.p1, k);
      this.controls.target.lerpVectors(tw.t0, tw.t1, k);
      if (tw.t >= 1) this.camTween = null;
      active = true;
    }
    if (this.intro) {
      const it = this.intro; it.t += dt;
      let done = true;
      for (const c of this.components) {
        const local = (it.t - c.introDelay) / 0.55;
        if (local < 0) { done = false; continue; }
        c.node.visible = this.state.layers.parts;
        const k = Math.min(1, local);
        const start = c.side * 55;
        c.offset = MathUtils.lerp(start, c.target, easeOutBack(k));
        if (k < 1) done = false;
      }
      if (done) { this.intro = null; for (const c of this.components) c.offset = c.target; }
      this._applyOffsets();
      active = true;
    } else if (this._settle) {
      let moving = false;
      for (const c of this.components) {
        const d = c.target - c.offset;
        if (Math.abs(d) > 0.01) { c.offset += d * Math.min(1, dt * 7); moving = true; } else c.offset = c.target;
      }
      this._applyOffsets();
      if (!moving) this._settle = false;
      active = true;
    }
    if (this.controls.update()) active = true;
    if (this.controls.autoRotate) active = true;
    if (active || this.needsRender) { this._render(); this.needsRender = false; }
  }
  _applyOffsets() {
    for (const c of this.components) c.node.position.y = c.base.y + c.offset * this.unit;
    if (this.selHelper) this._updateSelHelper();
  }
  _render() { this.renderer.render(this.scene, this.camera); this.dispatchEvent(new Event('render')); }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this._raf);
    this._ro.disconnect();
    this.controls.dispose();
    this.scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.map && m.map.dispose(); m.dispose(); }); } });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
