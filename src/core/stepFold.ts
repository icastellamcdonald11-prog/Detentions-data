/**
 * Sequential "folding steps" engine: simulates folding a physical sheet of
 * paper the way instructions describe it — pick a crease line across the
 * paper as it currently looks, fold one side over onto the other — rather
 * than solving a whole crease pattern's kinematics at once.
 *
 * Internally the paper is a stack of polygon "layers". Each fold step
 * clips every layer by the chosen line, reflects the half on the moving
 * side, and re-stacks it on top (reversing the moving layers' relative
 * order, since flipping a stack of paper reverses it). Every layer keeps
 * an affine transform back to the ORIGINAL flat sheet, so at any step we
 * can report exact original-paper coordinates and reconstruct the
 * resulting crease pattern in flat coordinates (for cross-checking against
 * the rigid-fold solver, or exporting to FOLD).
 */

import {
  AFFINE_IDENTITY,
  applyAffine,
  clipPolygonByLine,
  composeAffine,
  polygonArea,
  polygonCentroid,
  reflectionAffine,
  signedDistanceToLine,
  type Affine2D,
  type Vec2,
} from './geometry';
import type { EdgeAssignment, CreasePattern } from './fold';

export interface FoldStep {
  label?: string;
  /** crease line, given as two points in the CURRENT view (post all prior steps) */
  line: [Vec2, Vec2];
  /** any point strictly on the side of the line that should move/flip */
  movingSidePoint: Vec2;
  assignment: 'M' | 'V';
}

export interface StepSequence {
  title: string;
  /** flat paper outline, a single simple polygon, in step-0 (original) coordinates */
  paper: Vec2[];
  steps: FoldStep[];
}

export interface Layer {
  id: number;
  polygon: Vec2[]; // current view-space polygon
  stack: number; // higher = physically closer to viewer
  toFlat: Affine2D; // current-view point -> original flat paper point
  regionId: string; // debug provenance
}

export interface StepState {
  stepIndex: number; // number of steps applied so far (0 = flat)
  layers: Layer[];
  /** creases discovered so far, in ORIGINAL flat paper coordinates */
  flatCreases: { a: Vec2; b: Vec2; assignment: EdgeAssignment }[];
}

const AREA_EPS = 1e-7;

function areaAbs(poly: Vec2[]): number {
  return Math.abs(polygonArea(poly));
}

export function initialState(seq: StepSequence): StepState {
  return {
    stepIndex: 0,
    layers: [
      {
        id: 0,
        polygon: seq.paper.slice(),
        stack: 0,
        toFlat: AFFINE_IDENTITY,
        regionId: '0',
      },
    ],
    flatCreases: [],
  };
}

let nextLayerId = 1;

/** Apply a single fold step to a state, returning a new state (does not mutate input). */
export function applyStep(state: StepState, step: FoldStep, paperAreaHint?: number): StepState {
  const [a, b] = step.line;
  const refAreaAbs = paperAreaHint ?? Math.max(1e-6, state.layers.reduce((s, l) => s + areaAbs(l.polygon), 0));
  const areaEps = AREA_EPS * refAreaAbs;

  const movingSideSign = Math.sign(signedDistanceToLine(step.movingSidePoint, a, b)) || 1;
  const R = reflectionAffine(a, b);

  const staying: Layer[] = [];
  const moving: { layer: Layer; newPolygon: Vec2[] }[] = [];
  const newCreaseSegs: { a: Vec2; b: Vec2 }[] = [];

  for (const layer of state.layers) {
    const { positive, negative } = clipPolygonByLine(layer.polygon, a, b);
    const stayPoly = movingSideSign > 0 ? negative : positive;
    const movePoly = movingSideSign > 0 ? positive : negative;

    if (areaAbs(stayPoly) > areaEps) {
      staying.push({ ...layer, polygon: stayPoly });
    }
    if (areaAbs(movePoly) > areaEps) {
      const reflected = movePoly.map((p) => applyAffine(R, p));
      moving.push({ layer, newPolygon: reflected });
    }

    // If the polygon actually straddles the line, the cut itself is a new
    // crease in this layer's local (pre-step) coordinates -> map to flat.
    if (areaAbs(stayPoly) > areaEps && areaAbs(movePoly) > areaEps) {
      // The shared boundary between stayPoly and movePoly (both derived from
      // clipping) lies exactly on the fold line; recover its extent by
      // projecting the layer polygon's intersection points with the line.
      const pts = lineSegmentThroughPolygon(layer.polygon, a, b);
      if (pts) {
        newCreaseSegs.push({ a: applyAffine(layer.toFlat, pts[0]), b: applyAffine(layer.toFlat, pts[1]) });
      }
    }
  }

  // Re-stack: moving layers reverse their relative order and land on top.
  const maxStack = state.layers.reduce((m, l) => Math.max(m, l.stack), -Infinity);
  const movingSortedAsc = moving.slice().sort((x, y) => x.layer.stack - y.layer.stack);
  const newMovingLayers: Layer[] = movingSortedAsc.map((entry, i) => {
    const newStack = maxStack + 1 + (movingSortedAsc.length - 1 - i);
    return {
      id: nextLayerId++,
      polygon: entry.newPolygon,
      stack: newStack,
      toFlat: composeAffine(entry.layer.toFlat, R),
      regionId: `${entry.layer.regionId}.m`,
    };
  });

  const newStayingLayers: Layer[] = staying;

  const flatCreases = state.flatCreases.slice();
  for (const seg of newCreaseSegs) {
    flatCreases.push({ a: seg.a, b: seg.b, assignment: step.assignment });
  }

  return {
    stepIndex: state.stepIndex + 1,
    layers: [...newStayingLayers, ...newMovingLayers],
    flatCreases,
  };
}

/** Find the two points where an (assumed convex-ish, simple) polygon boundary crosses an infinite line. */
function lineSegmentThroughPolygon(poly: Vec2[], a: Vec2, b: Vec2): [Vec2, Vec2] | null {
  const n = poly.length;
  const dist = poly.map((p) => signedDistanceToLine(p, a, b));
  const hits: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const d0 = dist[i];
    const d1 = dist[(i + 1) % n];
    if (Math.abs(d0) < 1e-9) hits.push(poly[i]);
    if ((d0 > 0 && d1 < 0) || (d0 < 0 && d1 > 0)) {
      const t = d0 / (d0 - d1);
      const p0 = poly[i];
      const p1 = poly[(i + 1) % n];
      hits.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
    }
  }
  if (hits.length < 2) return null;
  // pick the two hit points farthest apart (robust to duplicate/collinear hits)
  let best: [Vec2, Vec2] = [hits[0], hits[1]];
  let bestD = -1;
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const d = Math.hypot(hits[i][0] - hits[j][0], hits[i][1] - hits[j][1]);
      if (d > bestD) {
        bestD = d;
        best = [hits[i], hits[j]];
      }
    }
  }
  return bestD > 1e-9 ? best : null;
}

/** Run an entire sequence, returning the state after each step (index 0 = flat/start). */
export function runSequence(seq: StepSequence): StepState[] {
  const states = [initialState(seq)];
  for (const step of seq.steps) {
    states.push(applyStep(states[states.length - 1], step));
  }
  return states;
}

/** Report the exact original-paper (flat) coordinates of every current layer's vertices, for the inspector. */
export function layersToFlatCoords(state: StepState): { layerId: number; stack: number; flatPolygon: Vec2[] }[] {
  return state.layers.map((l) => ({
    layerId: l.id,
    stack: l.stack,
    flatPolygon: l.polygon.map((p) => applyAffine(l.toFlat, p)),
  }));
}

/** Centroid of the whole folded shape's current outline (bounding footprint), for camera framing. */
export function overallCentroid(state: StepState): Vec2 {
  const all = state.layers.flatMap((l) => l.polygon);
  return polygonCentroid(all.length >= 3 ? all : [...all, all[0] ?? [0, 0], all[0] ?? [0, 0]]);
}

/** Convert the discovered flat creases (+ original paper outline) into a CreasePattern / FOLD-ready structure. */
export function deriveCreasePattern(seq: StepSequence, finalState: StepState, title = seq.title): CreasePattern {
  const vertices: Vec2[] = [];
  const vertexIndex = new Map<string, number>();
  const key = (p: Vec2) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const getIdx = (p: Vec2): number => {
    const k = key(p);
    let idx = vertexIndex.get(k);
    if (idx === undefined) {
      idx = vertices.length;
      vertices.push(p);
      vertexIndex.set(k, idx);
    }
    return idx;
  };

  const edges: [number, number][] = [];
  const assignment: EdgeAssignment[] = [];

  for (let i = 0; i < seq.paper.length; i++) {
    const a = getIdx(seq.paper[i]);
    const b = getIdx(seq.paper[(i + 1) % seq.paper.length]);
    edges.push([a, b]);
    assignment.push('B');
  }
  for (const c of finalState.flatCreases) {
    const a = getIdx(c.a);
    const b = getIdx(c.b);
    edges.push([a, b]);
    assignment.push(c.assignment);
  }

  const foldAngle = assignment.map((a) => (a === 'M' ? -180 : a === 'V' ? 180 : 0));

  return { title, vertices, edges, assignment, foldAngle, faces: [] };
}
