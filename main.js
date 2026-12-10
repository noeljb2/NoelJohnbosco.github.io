/* ======================================================
   main.js — Noel Johnbosco Portfolio
   Three.js + opencascade.js STEP viewer
   ====================================================== */

// ── Navbar scroll effect ──────────────────────────────
window.addEventListener('scroll', () => {
  document.getElementById('navbar').classList.toggle('scrolled', window.scrollY > 40);
});

// ── Fade-in on scroll ─────────────────────────────────
const observer = new IntersectionObserver((entries) => {
  entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); } });
}, { threshold: 0.08 });

document.querySelectorAll('.tl-card, .project-card, .skill-group, .edu-card').forEach(el => {
  el.style.opacity = '0';
  el.style.transform = 'translateY(20px)';
  el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
  observer.observe(el);
});

// Trigger visible class
const style = document.createElement('style');
style.textContent = `.visible { opacity: 1 !important; transform: translateY(0) !important; }`;
document.head.appendChild(style);

// ── 3D Viewer ─────────────────────────────────────────
let renderer, scene, camera, controls, animId;
let ocInstance = null;
let threeReady = false;

// Wait for Three.js scripts to load
function waitForThree(cb) {
  if (typeof THREE !== 'undefined' && THREE.OrbitControls) { cb(); return; }
  setTimeout(() => waitForThree(cb), 50);
}

function initThree(canvas) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05080f);
  scene.fog = new THREE.Fog(0x05080f, 800, 2000);

  const wrapper = document.getElementById('three-canvas-wrapper');
  const W = wrapper.clientWidth;
  const H = wrapper.clientHeight;

  camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 5000);
  camera.position.set(0, 100, 250);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(W, H);
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.shadowMap.enabled = true;

  // Lights
  const ambient = new THREE.AmbientLight(0xffffff, 0.5);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(200, 400, 200);
  sun.castShadow = true;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x93c5fd, 0.4);
  fill.position.set(-200, 100, -200);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xFFB81C, 0.3);
  rim.position.set(0, -200, 100);
  scene.add(rim);

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 20;
  controls.maxDistance = 1500;

  threeReady = true;
}

function animateThree() {
  animId = requestAnimationFrame(animateThree);
  controls.update();
  renderer.render(scene, camera);
}

function stopThree() {
  if (animId) { cancelAnimationFrame(animId); animId = null; }
}

function resizeThree() {
  if (!renderer) return;
  const wrapper = document.getElementById('three-canvas-wrapper');
  const W = wrapper.clientWidth;
  const H = wrapper.clientHeight;
  renderer.setSize(W, H);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resizeThree);

// ── Load opencascade.js (lazy, one-time) ──────────────
function loadOC() {
  return new Promise((resolve) => {
    if (ocInstance) { resolve(ocInstance); return; }

    setLoadingLabel('Loading OpenCASCADE (first time ~10s)…');

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/opencascade.js@1.1.1/dist/oc.js';
    script.onload = () => {
      opencascade({
        locateFile: (f) => `https://cdn.jsdelivr.net/npm/opencascade.js@1.1.1/dist/${f}`
      }).then(oc => {
        ocInstance = oc;
        resolve(oc);
      });
    };
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

// ── STEP → Three.js mesh conversion ──────────────────
function stepToThreeMesh(oc, stepData) {
  const fname = 'model.step';

  // Write to virtual FS
  if (oc.FS.analyzePath('/' + fname).exists) {
    oc.FS.unlink('/' + fname);
  }
  oc.FS.createDataFile('/', fname, stepData, true, true);

  // Read STEP
  const reader = new oc.STEPControl_Reader_1();
  const readStatus = reader.ReadFile(fname);
  if (readStatus !== oc.IFSelect_ReturnStatus.IFSelect_RetDone) {
    console.error('STEP read failed:', readStatus);
    return null;
  }

  reader.TransferRoots(new oc.Message_ProgressRange_1());
  const shape = reader.OneShape();

  // Mesh the shape
  new oc.BRepMesh_IncrementalMesh_2(shape, 0.1, false, 0.5, false);

  // Extract triangulated geometry
  const positions = [];
  const normals = [];
  const indices = [];
  let indexBase = 0;

  const faceExplorer = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_FACE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE
  );

  for (; faceExplorer.More(); faceExplorer.Next()) {
    const face = oc.TopoDS.Face_1(faceExplorer.Current());
    const reversed = face.Orientation_1() === oc.TopAbs_Orientation.TopAbs_REVERSED;

    const location = new oc.TopLoc_Location_1();
    const triangulation = oc.BRep_Tool.Triangulation(face, location, 0);
    if (triangulation.IsNull()) continue;

    const tri = triangulation.get();
    const nNodes = tri.NbNodes();
    const nTris = tri.NbTriangles();

    // Compute normals per face
    const faceNormalsTool = new oc.BRepGProp_Face_2(face);

    for (let i = 1; i <= nNodes; i++) {
      const pt = tri.Node(i);
      positions.push(pt.X(), pt.Y(), pt.Z());
      // Approximate normal from face
      normals.push(0, 1, 0); // will be recomputed
    }

    for (let t = 1; t <= nTris; t++) {
      const triObj = tri.Triangle(t);
      const n1 = triObj.Value(1) - 1 + indexBase;
      const n2 = triObj.Value(2) - 1 + indexBase;
      const n3 = triObj.Value(3) - 1 + indexBase;
      if (reversed) {
        indices.push(n1, n3, n2);
      } else {
        indices.push(n1, n2, n3);
      }
    }

    indexBase += nNodes;
  }

  if (positions.length === 0) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Material — multi-color to distinguish components
  const mat = new THREE.MeshPhongMaterial({
    color: 0x2d7a4f,       // PCB green
    specular: 0x334455,
    shininess: 40,
    side: THREE.DoubleSide,
  });

  return new THREE.Mesh(geo, mat);
}

// ── Open / close modal ────────────────────────────────
function setLoadingLabel(text) {
  document.getElementById('loading-label').textContent = text;
}

function showLoading(show) {
  document.getElementById('viewer-loading').style.display = show ? 'flex' : 'none';
}

window.open3DViewer = async function (stepUrl, title) {
  const modal = document.getElementById('viewer-modal');
  document.getElementById('viewer-title').textContent = title;
  modal.classList.add('open');
  showLoading(true);
  setLoadingLabel('Initializing renderer…');

  // Clear old scene objects (keep lights)
  if (scene) {
    const toRemove = [];
    scene.traverse(obj => { if (obj.isMesh) toRemove.push(obj); });
    toRemove.forEach(obj => { scene.remove(obj); obj.geometry.dispose(); });
  }

  // Init Three.js once
  await new Promise(resolve => waitForThree(resolve));

  if (!threeReady) {
    const canvas = document.getElementById('three-canvas');
    initThree(canvas);
  }
  resizeThree();

  // Start render loop
  stopThree();
  animateThree();

  // Show placeholder box while loading STEP
  addPlaceholderBoard();

  // Load opencascade.js
  const oc = await loadOC();

  if (!oc) {
    setLoadingLabel('Failed to load OpenCASCADE. Showing placeholder.');
    return;
  }

  // Fetch STEP file
  setLoadingLabel('Fetching STEP file…');
  let stepData;
  try {
    const response = await fetch(stepUrl);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    stepData = new Uint8Array(await response.arrayBuffer());
  } catch (err) {
    setLoadingLabel('Could not load STEP file: ' + err.message);
    return;
  }

  // Parse and render
  setLoadingLabel('Parsing geometry…');
  setTimeout(() => {
    try {
      const mesh = stepToThreeMesh(oc, stepData);
      if (mesh) {
        // Remove placeholder
        const ph = scene.getObjectByName('placeholder');
        if (ph) { scene.remove(ph); ph.geometry.dispose(); }

        scene.add(mesh);

        // Center and fit camera
        const box = new THREE.Box3().setFromObject(mesh);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);

        mesh.position.sub(center);
        controls.target.set(0, 0, 0);
        camera.position.set(0, maxDim * 0.6, maxDim * 1.5);
        controls.update();

        showLoading(false);
      } else {
        setLoadingLabel('Mesh extraction returned empty. STEP may be unsupported.');
      }
    } catch (err) {
      console.error(err);
      setLoadingLabel('Parse error: ' + err.message);
    }
  }, 50);
};

function addPlaceholderBoard() {
  const ph = scene.getObjectByName('placeholder');
  if (ph) return;

  const boardGeo = new THREE.BoxGeometry(120, 4, 80);
  const boardMat = new THREE.MeshPhongMaterial({ color: 0x1a5c35, shininess: 60 });
  const board = new THREE.Mesh(boardGeo, boardMat);
  board.name = 'placeholder';

  // Add some component blocks
  const compMat = new THREE.MeshPhongMaterial({ color: 0x222222, shininess: 80 });
  const compPositions = [
    [-30, 4, -20, 20, 8, 20],
    [20, 4, 15, 15, 5, 15],
    [-10, 4, 25, 8, 4, 8],
    [35, 4, -25, 10, 6, 10],
    [-40, 4, 20, 6, 3, 6],
  ];
  compPositions.forEach(([x, y, z, w, h, d]) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, compMat);
    m.position.set(x, y, z);
    board.add(m);
  });

  // Spinning animation
  const startTime = Date.now();
  const originalAnimate = animateThree;
  function animateWithSpin() {
    animId = requestAnimationFrame(animateWithSpin);
    const t = (Date.now() - startTime) * 0.001;
    board.rotation.y = t * 0.4;
    controls.update();
    renderer.render(scene, camera);
  }
  stopThree();
  animateWithSpin();
  animId = animId; // keep reference

  scene.add(board);
  camera.position.set(0, 80, 200);
  controls.target.set(0, 0, 0);
  controls.update();
}

window.close3DViewer = function () {
  document.getElementById('viewer-modal').classList.remove('open');
  stopThree();
  showLoading(true);
  setLoadingLabel('Loading OpenCASCADE…');
};

// Close modal on backdrop click
document.getElementById('viewer-modal').addEventListener('click', function (e) {
  if (e.target === this) close3DViewer();
});

// Close on Escape
document.addEventListener('keydown', e => { if (e.key === 'Escape') close3DViewer(); });
