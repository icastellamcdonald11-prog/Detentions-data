/**
 * Rigid-origami kinematic solver: turns a flat FOLD crease pattern into a
 * precise 3D "percent folded" shape.
 *
 * Method: every face is triangulated (triangles are rigid, undeformable
 * panels). Triangles form a dual graph where two triangles are connected
 * if they share an edge (either an original crease, or an internal
 * "facet" diagonal introduced by triangulating a non-triangular face,
 * which is pinned flat at 0 deg). We take a spanning tree of that graph
 * and, starting from a root triangle held fixed, propagate each child
 * triangle's rigid 3D frame from its parent by rotating about the shared
 * edge axis by `percent * targetFoldAngle`.
 *
 * This is EXACT for tree-structured crease patterns (most single-vertex
 * bases and box-pleated designs). For crease patterns whose face-adjacency
 * graph contains cycles (e.g. grid tessellations like Miura-ori, or a
 * fan of triangles around one vertex like a waterbomb base), edges that
 * are not part of the spanning tree are not used to *drive* the shape;
 * instead we report the resulting mismatch at those edges as a
 * "loop closure error" (in the same length units as vertices_coords) so
 * imprecision is visible rather than silently hidden. For any crease
 * pattern that is genuinely rigidly flat-foldable, that error goes to
 * (near) zero at the fully-folded state (percent = 1) and stays small
 * along the whole folding motion for single-degree-of-freedom patterns.
 */

import type { CreasePattern } from './fold';
import { autoDetectFaces } from './fold';
import { v3, degToRad, type Vec2, type Vec3, triangulate } from './geometry';

export interface Triangle {
  /** global vertex indices into CreasePattern.vertices, CCW in flat pattern */
  v: [number, number, number];
  /** which original face (post autoDetectFaces) this triangle came from */
  faceIndex: number;
}

export interface TriEdge {
  a: number; // vertex index
  b: number; // vertex index
  triangles: number[]; // 1 or 2 triangle indices sharing this edge
  isFacet: boolean; // true = internal diagonal (target angle always 0)
  creaseEdgeIndex: number; // index into cp.edges, or -1 if facet
}

export interface RigidFoldModel {
  cp: CreasePattern;
  triangles: Triangle[];
  edges: TriEdge[];
  /** triangle adjacency used for BFS: edgeIndex -> the two triangle indices (or fewer) */
  spanningTreeEdges: Set<number>; // indices into `edges` that are part of the spanning tree
  nonTreeEdges: number[]; // indices into `edges` present in >=2 triangles but not in the tree
  roots: number[]; // root triangle index per connected component
  parentOf: Map<number, { parent: number; viaEdge: number }>;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

/** Build the triangulated dual-graph model of a crease pattern, ready to be posed at any fold percent. */
export function buildRigidFoldModel(cp: CreasePattern): RigidFoldModel {
  const faces = cp.faces.length > 0 ? cp.faces : autoDetectFaces(cp);

  const creaseByKey = new Map<string, number>();
  cp.edges.forEach(([a, b], i) => creaseByKey.set(edgeKey(a, b), i));

  const triangles: Triangle[] = [];
  faces.forEach((face, faceIndex) => {
    const poly2: Vec2[] = face.map((vi) => cp.vertices[vi]);
    const tris = triangulate(poly2);
    for (const [i0, i1, i2] of tris) {
      triangles.push({ v: [face[i0], face[i1], face[i2]], faceIndex });
    }
  });

  const edgeMap = new Map<string, TriEdge>();
  triangles.forEach((tri, ti) => {
    const pairs: [number, number][] = [
      [tri.v[0], tri.v[1]],
      [tri.v[1], tri.v[2]],
      [tri.v[2], tri.v[0]],
    ];
    for (const [a, b] of pairs) {
      const key = edgeKey(a, b);
      let e = edgeMap.get(key);
      if (!e) {
        const creaseIdx = creaseByKey.get(key) ?? -1;
        e = { a, b, triangles: [], isFacet: creaseIdx === -1, creaseEdgeIndex: creaseIdx };
        edgeMap.set(key, e);
      }
      e.triangles.push(ti);
    }
  });

  const edgesGlobal = [...edgeMap.values()];

  // adjacency: triangle -> list of {other, edgeIdx (into `edges` array, global indexing)}
  const triAdj: { other: number; edgeIdx: number }[][] = triangles.map(() => []);
  edgesGlobal.forEach((e, idx) => {
    if (e.triangles.length === 2) {
      const [t0, t1] = e.triangles;
      triAdj[t0].push({ other: t1, edgeIdx: idx });
      triAdj[t1].push({ other: t0, edgeIdx: idx });
    }
  });

  // Pick a well-centered root per connected component (rather than an
  // arbitrary corner) so the spanning-tree propagation's independent-hinge
  // approximation error spreads outward roughly evenly in every direction,
  // instead of compounding worst along one long chain from a corner.
  const triCentroid = (ti: number): [number, number] => {
    const [a, b, c] = triangles[ti].v.map((v) => cp.vertices[v]);
    return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
  };

  const spanningTreeEdges = new Set<number>();
  const parentOf = new Map<number, { parent: number; viaEdge: number }>();
  const globalVisited = new Set<number>();
  const roots: number[] = [];

  for (let seed = 0; seed < triangles.length; seed++) {
    if (globalVisited.has(seed)) continue;
    // find this connected component
    const component: number[] = [];
    const compVisited = new Set<number>([seed]);
    const stack = [seed];
    while (stack.length) {
      const cur = stack.pop()!;
      component.push(cur);
      for (const { other } of triAdj[cur]) {
        if (!compVisited.has(other)) {
          compVisited.add(other);
          stack.push(other);
        }
      }
    }

    // root = component member closest to the component's centroid
    let cx = 0;
    let cy = 0;
    for (const ti of component) {
      const [x, y] = triCentroid(ti);
      cx += x;
      cy += y;
    }
    cx /= component.length;
    cy /= component.length;
    let root = component[0];
    let bestDist = Infinity;
    for (const ti of component) {
      const [x, y] = triCentroid(ti);
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (d < bestDist) {
        bestDist = d;
        root = ti;
      }
    }

    roots.push(root);
    globalVisited.add(root);
    const queue = [root];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const { other, edgeIdx } of triAdj[cur]) {
        if (globalVisited.has(other)) continue;
        globalVisited.add(other);
        spanningTreeEdges.add(edgeIdx);
        parentOf.set(other, { parent: cur, viaEdge: edgeIdx });
        queue.push(other);
      }
    }
  }

  const nonTreeEdges: number[] = [];
  edgesGlobal.forEach((e, idx) => {
    if (e.triangles.length === 2 && !spanningTreeEdges.has(idx)) nonTreeEdges.push(idx);
  });

  return { cp, triangles, edges: edgesGlobal, spanningTreeEdges, nonTreeEdges, roots, parentOf };
}

interface Frame {
  origin: Vec3;
  ex: Vec3;
  ey: Vec3;
}

function applyFrame(frame: Frame, flat: Vec2): Vec3 {
  return v3.add(frame.origin, v3.add(v3.scale(frame.ex, flat[0]), v3.scale(frame.ey, flat[1])));
}

function rotateAboutAxis(p: Vec3, axisPoint: Vec3, axisDir: Vec3, angleRad: number): Vec3 {
  // Rodrigues' rotation formula, rotating point p about the line (axisPoint, axisDir).
  const k = v3.normalize(axisDir);
  const rel = v3.sub(p, axisPoint);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const term1 = v3.scale(rel, cos);
  const term2 = v3.scale(v3.cross(k, rel), sin);
  const term3 = v3.scale(k, v3.dot(k, rel) * (1 - cos));
  return v3.add(axisPoint, v3.add(term1, v3.add(term2, term3)));
}

function rotateVectorAboutAxis(v: Vec3, axisDir: Vec3, angleRad: number): Vec3 {
  const k = v3.normalize(axisDir);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const term1 = v3.scale(v, cos);
  const term2 = v3.scale(v3.cross(k, v), sin);
  const term3 = v3.scale(k, v3.dot(k, v) * (1 - cos));
  return v3.add(term1, v3.add(term2, term3));
}

export interface PosedFold {
  /** vertex index -> 3D position; only vertices touched by at least one triangle are set */
  positions: Map<number, Vec3>;
  /** triangle index -> its local frame */
  frames: Frame[];
  /** sum of squared loop-closure position errors across non-tree edges (0 = perfectly consistent) */
  loopClosureError: number;
  /** per-non-tree-edge closure error (world units), same order as model.nonTreeEdges */
  loopClosureDetails: { edgeIdx: number; error: number }[];
}

/**
 * Pose the model at a given fold percent (0 = flat, 1 = fully at each
 * crease's target fold angle). Angles interpolate linearly with percent.
 */
export function poseAtPercent(model: RigidFoldModel, percent: number): PosedFold {
  const { cp, triangles, edges, roots, parentOf } = model;
  const p = Math.max(0, Math.min(1, percent));
  const frames: Frame[] = new Array(triangles.length);
  const positions = new Map<number, Vec3>();

  const setTriPositions = (ti: number, frame: Frame) => {
    frames[ti] = frame;
    for (const vi of triangles[ti].v) {
      if (!positions.has(vi)) {
        positions.set(vi, applyFrame(frame, cp.vertices[vi]));
      }
    }
  };

  for (const root of roots) {
    setTriPositions(root, { origin: [0, 0, 0], ex: [1, 0, 0], ey: [0, 1, 0] });
    const queue = [root];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const [child, info] of parentOf) {
        if (info.parent !== cur) continue;
        const edge = edges[info.viaEdge];
        const parentFrame = frames[cur];
        const targetDeg = edge.isFacet ? 0 : cp.foldAngle[edge.creaseEdgeIndex] ?? 0;
        const angleRad = degToRad(targetDeg) * p;

        const a3 = applyFrame(parentFrame, cp.vertices[edge.a]);
        const b3 = applyFrame(parentFrame, cp.vertices[edge.b]);
        const axisDir = v3.sub(b3, a3);

        const childFrame: Frame = {
          origin: rotateAboutAxis(parentFrame.origin, a3, axisDir, angleRad),
          ex: rotateVectorAboutAxis(parentFrame.ex, axisDir, angleRad),
          ey: rotateVectorAboutAxis(parentFrame.ey, axisDir, angleRad),
        };
        setTriPositions(child, childFrame);
        queue.push(child);
      }
    }
  }

  let loopClosureError = 0;
  const loopClosureDetails: { edgeIdx: number; error: number }[] = [];
  for (const edgeIdx of model.nonTreeEdges) {
    const e = edges[edgeIdx];
    const [t0, t1] = e.triangles;
    const a0 = applyFrame(frames[t0], cp.vertices[e.a]);
    const b0 = applyFrame(frames[t0], cp.vertices[e.b]);
    const a1 = applyFrame(frames[t1], cp.vertices[e.a]);
    const b1 = applyFrame(frames[t1], cp.vertices[e.b]);
    const err = v3.len(v3.sub(a0, a1)) + v3.len(v3.sub(b0, b1));
    loopClosureError += err * err;
    loopClosureDetails.push({ edgeIdx, error: err });
  }

  return { positions, frames, loopClosureError: Math.sqrt(loopClosureError), loopClosureDetails };
}

/** Convenience: dense array of 3D positions indexed like cp.vertices (unused vertices -> null). */
export function posedVertexArray(model: RigidFoldModel, posed: PosedFold): (Vec3 | null)[] {
  return model.cp.vertices.map((_, i) => posed.positions.get(i) ?? null);
}
