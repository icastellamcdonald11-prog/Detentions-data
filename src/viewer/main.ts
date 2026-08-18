import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { loadFoldDoc, toFoldDoc, type CreasePattern, type FoldDoc } from '../core/fold';
import { buildRigidFoldModel, poseAtPercent, type RigidFoldModel } from '../core/rigidFold';
import { deriveCreasePattern, initialState, runSequence, type StepSequence, type StepState } from '../core/stepFold';
import { downloadTextFile, trianglesToObj } from '../core/exportMesh';
import { buildRigidMeshes } from './sceneRigid';
import { buildStepMeshes } from './sceneSteps';
import { crossBox, foldInHalfTwice, kiteFoldStart, miuraOri, singleVertex8Fold } from '../examples/patterns';
import { triangulate, type Vec3 } from '../core/geometry';

type Mode = 'rigid' | 'steps';

const RIGID_EXAMPLES: Record<string, () => CreasePattern> = {
  'Cross box (tree fold)': crossBox,
  'Miura-ori 2x2 (grid, cyclic)': () => miuraOri(2, 2),
  'Single-vertex 8-fold (cyclic fan)': singleVertex8Fold,
};

const STEP_EXAMPLES: Record<string, () => StepSequence> = {
  'Fold square in half twice': foldInHalfTwice,
  'Kite fold start': kiteFoldStart,
};

// ---------- three.js scaffolding ----------

const viewport = document.getElementById('viewport') as HTMLDivElement;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14161a);

const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
camera.position.set(4, -4, 4);
camera.up.set(0, 0, 1);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x404050, 1.1));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
dirLight.position.set(3, -2, 5);
scene.add(dirLight);

const grid = new THREE.GridHelper(10, 20, 0x2c313c, 0x21242c);
grid.rotation.x = Math.PI / 2;
scene.add(grid);

let contentGroup = new THREE.Group();
scene.add(contentGroup);

function resize() {
  const w = viewport.clientWidth;
  const h = viewport.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

function frameCamera(radius: number) {
  const dist = Math.max(2, radius * 2.2);
  camera.position.set(dist * 0.6, -dist * 0.7, dist * 0.6);
  controls.target.set(0, 0, 0);
  camera.near = Math.max(0.01, dist / 200);
  camera.far = dist * 50;
  camera.updateProjectionMatrix();
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

// ---------- app state ----------

let mode: Mode = 'rigid';
let currentCP: CreasePattern = crossBox();
let currentModel: RigidFoldModel = buildRigidFoldModel(currentCP);
let percent = 0;

let currentSeq: StepSequence = foldInHalfTwice();
let stepStates: StepState[] = runSequence(currentSeq);
let stepIndex = 0;

let playing = false;

// ---------- DOM refs ----------

const exampleSelect = document.getElementById('example-select') as HTMLSelectElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const rigidControls = document.getElementById('rigid-controls') as HTMLElement;
const stepControls = document.getElementById('step-controls') as HTMLElement;
const percentSlider = document.getElementById('percent-slider') as HTMLInputElement;
const percentValue = document.getElementById('percent-value') as HTMLElement;
const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
const stepPrev = document.getElementById('step-prev') as HTMLButtonElement;
const stepNext = document.getElementById('step-next') as HTMLButtonElement;
const stepValue = document.getElementById('step-value') as HTMLElement;
const stepMax = document.getElementById('step-max') as HTMLElement;
const stepLabel = document.getElementById('step-label') as HTMLElement;
const modeRigidBtn = document.getElementById('mode-rigid') as HTMLButtonElement;
const modeStepsBtn = document.getElementById('mode-steps') as HTMLButtonElement;
const toggleWireframe = document.getElementById('toggle-wireframe') as HTMLInputElement;
const toggleCreases = document.getElementById('toggle-creases') as HTMLInputElement;
const exportFoldBtn = document.getElementById('export-fold') as HTMLButtonElement;
const exportObjBtn = document.getElementById('export-obj') as HTMLButtonElement;
const inspectorSummary = document.getElementById('inspector-summary') as HTMLElement;
const inspectorVertices = document.getElementById('inspector-vertices') as HTMLElement;
const inspectorEdges = document.getElementById('inspector-edges') as HTMLElement;

function populateExamples() {
  exampleSelect.innerHTML = '';
  const names = mode === 'rigid' ? Object.keys(RIGID_EXAMPLES) : Object.keys(STEP_EXAMPLES);
  for (const name of names) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    exampleSelect.appendChild(opt);
  }
}

function setMode(next: Mode) {
  mode = next;
  modeRigidBtn.classList.toggle('active', mode === 'rigid');
  modeStepsBtn.classList.toggle('active', mode === 'steps');
  rigidControls.classList.toggle('hidden', mode !== 'rigid');
  stepControls.classList.toggle('hidden', mode !== 'steps');
  populateExamples();
  exampleSelect.dispatchEvent(new Event('change'));
}

// ---------- rebuilding the scene ----------

function rebuildRigidScene() {
  contentGroup.removeFromParent();
  contentGroup = new THREE.Group();
  scene.add(contentGroup);

  const posed = poseAtPercent(currentModel, percent / 100);
  const { group, solid } = buildRigidMeshes(currentModel, posed);
  (solid.material as THREE.MeshStandardMaterial).wireframe = toggleWireframe.checked;
  group.children.forEach((child) => {
    if (child instanceof THREE.LineSegments) child.visible = toggleCreases.checked;
  });
  contentGroup.add(group);

  let maxR = 0.01;
  for (const p of posed.positions.values()) maxR = Math.max(maxR, Math.hypot(p[0], p[1], p[2]));
  frameCamera(maxR);

  renderRigidInspector(posed);
}

function rebuildStepScene() {
  contentGroup.removeFromParent();
  contentGroup = new THREE.Group();
  scene.add(contentGroup);

  const state = stepStates[stepIndex];
  const { group } = buildStepMeshes(state);
  group.children.forEach((child) => {
    if (child instanceof THREE.Mesh) {
      (child.material as THREE.MeshStandardMaterial).wireframe = toggleWireframe.checked;
    }
  });
  contentGroup.add(group);

  let maxR = 0.01;
  for (const l of state.layers) for (const p of l.polygon) maxR = Math.max(maxR, Math.hypot(p[0], p[1]));
  frameCamera(maxR);

  stepValue.textContent = String(stepIndex);
  stepMax.textContent = String(stepStates.length - 1);
  stepLabel.textContent =
    stepIndex === 0 ? '(flat, unfolded)' : currentSeq.steps[stepIndex - 1]?.label ?? `Step ${stepIndex}`;
  stepPrev.disabled = stepIndex === 0;
  stepNext.disabled = stepIndex === stepStates.length - 1;

  renderStepInspector(state);
}

function rebuild() {
  if (mode === 'rigid') rebuildRigidScene();
  else rebuildStepScene();
}

// ---------- inspector ----------

function fmt(n: number, digits = 4): string {
  return n.toFixed(digits);
}

function renderRigidInspector(posed: ReturnType<typeof poseAtPercent>) {
  const closureOk = posed.loopClosureError < 1e-4;
  inspectorSummary.innerHTML = `
    <div><b>${escapeHtml(currentModel.cp.title)}</b></div>
    <div>vertices: ${currentModel.cp.vertices.length} &middot; creases: ${currentModel.cp.edges.length}</div>
    <div>triangulated faces: ${currentModel.triangles.length}</div>
    <div>spanning-tree hinges: ${currentModel.spanningTreeEdges.size} &middot; extra (loop) hinges: ${currentModel.nonTreeEdges.length}</div>
    <div class="${closureOk ? 'ok' : 'warn'}">loop-closure error: ${posed.loopClosureError.toExponential(3)} ${
      closureOk ? '(consistent)' : '(non-tree/cyclic pattern — see note)'
    }</div>
  `;

  const rows = currentModel.cp.vertices
    .map((_, i) => {
      const p = posed.positions.get(i);
      if (!p) return null;
      return `<tr><td>${i}</td><td>${fmt(p[0])}</td><td>${fmt(p[1])}</td><td>${fmt(p[2])}</td></tr>`;
    })
    .filter(Boolean)
    .join('');
  inspectorVertices.innerHTML = `<table><thead><tr><th>#</th><th>x</th><th>y</th><th>z</th></tr></thead><tbody>${rows}</tbody></table>`;

  const edgeRows = currentModel.cp.edges
    .map(([a, b], i) => {
      const assignment = currentModel.cp.assignment[i];
      const target = currentModel.cp.foldAngle[i];
      const current = target * (percent / 100);
      return `<tr><td>${a}-${b}</td><td class="mv-${assignment}">${assignment}</td><td>${fmt(current, 1)}&deg;</td><td>${fmt(
        target,
        1
      )}&deg;</td></tr>`;
    })
    .join('');
  inspectorEdges.innerHTML = `<table><thead><tr><th>edge</th><th>mv</th><th>angle</th><th>target</th></tr></thead><tbody>${edgeRows}</tbody></table>`;
}

function renderStepInspector(state: StepState) {
  inspectorSummary.innerHTML = `
    <div><b>${escapeHtml(currentSeq.title)}</b></div>
    <div>layers currently: ${state.layers.length}</div>
    <div>creases discovered so far: ${state.flatCreases.length}</div>
  `;

  const rows = state.layers
    .slice()
    .sort((a, b) => a.stack - b.stack)
    .map((l) => `<tr><td>${l.id}</td><td>${l.stack}</td><td>${l.polygon.length} pts</td></tr>`)
    .join('');
  inspectorVertices.innerHTML = `<table><thead><tr><th>layer</th><th>stack</th><th>shape</th></tr></thead><tbody>${rows}</tbody></table>`;

  const edgeRows = state.flatCreases
    .map(
      (c, i) =>
        `<tr><td>${i}</td><td class="mv-${c.assignment}">${c.assignment}</td><td>(${fmt(c.a[0], 2)},${fmt(
          c.a[1],
          2
        )})&rarr;(${fmt(c.b[0], 2)},${fmt(c.b[1], 2)})</td></tr>`
    )
    .join('');
  inspectorEdges.innerHTML = `<table><thead><tr><th>#</th><th>mv</th><th>flat segment</th></tr></thead><tbody>${edgeRows}</tbody></table>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// ---------- wiring ----------

exampleSelect.addEventListener('change', () => {
  const name = exampleSelect.value;
  if (mode === 'rigid') {
    const factory = RIGID_EXAMPLES[name] ?? RIGID_EXAMPLES[Object.keys(RIGID_EXAMPLES)[0]];
    currentCP = factory();
    currentModel = buildRigidFoldModel(currentCP);
    percent = Number(percentSlider.value);
    rebuild();
  } else {
    const factory = STEP_EXAMPLES[name] ?? STEP_EXAMPLES[Object.keys(STEP_EXAMPLES)[0]];
    currentSeq = factory();
    stepStates = runSequence(currentSeq);
    stepIndex = 0;
    rebuild();
  }
});

modeRigidBtn.addEventListener('click', () => setMode('rigid'));
modeStepsBtn.addEventListener('click', () => setMode('steps'));

percentSlider.addEventListener('input', () => {
  percent = Number(percentSlider.value);
  percentValue.textContent = String(percent);
  rebuildRigidScene();
});

playBtn.addEventListener('click', () => {
  playing = !playing;
  playBtn.textContent = playing ? '⏸ Pause' : '▶ Animate fold';
});

let lastTime = performance.now();
function playLoop() {
  requestAnimationFrame(playLoop);
  const now = performance.now();
  const dt = now - lastTime;
  lastTime = now;
  if (playing && mode === 'rigid') {
    percent = (percent + dt * 0.03) % 100;
    percentSlider.value = String(Math.round(percent));
    percentValue.textContent = String(Math.round(percent));
    rebuildRigidScene();
  }
}

stepPrev.addEventListener('click', () => {
  if (stepIndex > 0) {
    stepIndex--;
    rebuildStepScene();
  }
});
stepNext.addEventListener('click', () => {
  if (stepIndex < stepStates.length - 1) {
    stepIndex++;
    rebuildStepScene();
  }
});

toggleWireframe.addEventListener('change', rebuild);
toggleCreases.addEventListener('change', rebuild);

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  const text = await file.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    alert('Could not parse file as JSON: ' + (e as Error).message);
    return;
  }
  if (json && typeof json === 'object' && 'paper' in json && 'steps' in json) {
    setMode('steps');
    currentSeq = json as StepSequence;
    stepStates = runSequence(currentSeq);
    stepIndex = 0;
    rebuild();
  } else {
    try {
      setMode('rigid');
      currentCP = loadFoldDoc(json as FoldDoc);
      currentModel = buildRigidFoldModel(currentCP);
      percent = Number(percentSlider.value);
      rebuild();
    } catch (e) {
      alert('Could not load as a FOLD document: ' + (e as Error).message);
    }
  }
});

exportFoldBtn.addEventListener('click', () => {
  if (mode === 'rigid') {
    const posed = poseAtPercent(currentModel, percent / 100);
    const positions3: Vec3[] = currentModel.cp.vertices.map((_, i) => posed.positions.get(i) ?? [0, 0, 0]);
    const doc = toFoldDoc(currentModel.cp, positions3);
    downloadTextFile('crease-pattern-folded.fold.json', JSON.stringify(doc, null, 2));
  } else {
    const state = stepStates[stepIndex];
    const cp = deriveCreasePattern(currentSeq, state);
    const doc = toFoldDoc(cp);
    downloadTextFile('fold-steps-derived.fold.json', JSON.stringify(doc, null, 2));
  }
});

exportObjBtn.addEventListener('click', () => {
  if (mode === 'rigid') {
    const posed = poseAtPercent(currentModel, percent / 100);
    const tris: [Vec3, Vec3, Vec3][] = currentModel.triangles.map((tri) => [
      posed.positions.get(tri.v[0]) ?? [0, 0, 0],
      posed.positions.get(tri.v[1]) ?? [0, 0, 0],
      posed.positions.get(tri.v[2]) ?? [0, 0, 0],
    ]);
    downloadTextFile('folded-model.obj', trianglesToObj(tris, 'folded_model'), 'text/plain');
  } else {
    const state = stepStates[stepIndex];
    const tris: [Vec3, Vec3, Vec3][] = [];
    for (const layer of state.layers) {
      const z = layer.stack * 0.03;
      for (const [i, j, k] of triangulate(layer.polygon)) {
        const p = (idx: number): Vec3 => [layer.polygon[idx][0], layer.polygon[idx][1], z];
        tris.push([p(i), p(j), p(k)]);
      }
    }
    downloadTextFile('folded-steps.obj', trianglesToObj(tris, 'folded_steps'), 'text/plain');
  }
});

// ---------- boot ----------

populateExamples();
exampleSelect.value = Object.keys(RIGID_EXAMPLES)[0];
resize();
rebuild();
requestAnimationFrame(playLoop);
animate();
