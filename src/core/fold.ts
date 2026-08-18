/**
 * Minimal TypeScript model of the FOLD file format
 * (https://github.com/edemaine/fold/blob/main/doc/spec.md), the de-facto
 * standard JSON representation for crease patterns used by tools like
 * Origami Simulator, Rabbit Ear, and FOLD2VR.
 *
 * We support the subset of the spec needed to describe a crease pattern
 * and (optionally) a partially/fully folded state:
 *   vertices_coords, edges_vertices, edges_assignment, edges_foldAngle,
 *   faces_vertices, and file_frames for multi-step animations.
 */

export type EdgeAssignment = 'M' | 'V' | 'B' | 'F' | 'U';

export interface FoldFrame {
  frame_title?: string;
  frame_classes?: string[];
  vertices_coords?: number[][];
  edges_vertices?: [number, number][];
  edges_assignment?: EdgeAssignment[];
  edges_foldAngle?: (number | null)[];
  faces_vertices?: number[][];
  frame_parent?: number;
  frame_inherit?: boolean;
}

export interface FoldDoc extends FoldFrame {
  file_spec?: number;
  file_creator?: string;
  file_author?: string;
  file_title?: string;
  file_description?: string;
  file_classes?: string[];
  file_frames?: FoldFrame[];
}

/** A flattened, validated, in-memory crease pattern ready for simulation. */
export interface CreasePattern {
  title: string;
  /** vertex index -> [x, y] in flat (unfolded) paper coordinates */
  vertices: [number, number][];
  /** edge index -> [vertexA, vertexB] */
  edges: [number, number][];
  assignment: EdgeAssignment[];
  /** target fold angle in degrees; mountain is negative, valley positive by convention here */
  foldAngle: number[];
  /** face index -> ordered vertex indices (CCW in flat pattern) */
  faces: number[][];
}

const MV_TO_SIGN: Record<EdgeAssignment, -1 | 0 | 1> = {
  M: -1,
  V: 1,
  B: 0,
  F: 0,
  U: 0,
};

/** Default target fold angle (degrees) for an edge, used when edges_foldAngle is absent. */
export function defaultFoldAngle(a: EdgeAssignment): number {
  if (a === 'M') return -180;
  if (a === 'V') return 180;
  return 0;
}

export function signOf(a: EdgeAssignment): -1 | 0 | 1 {
  return MV_TO_SIGN[a];
}

/** Parse+validate a raw FOLD JSON document (or a single frame) into a CreasePattern. */
export function loadFoldDoc(doc: FoldDoc): CreasePattern {
  const vertices = (doc.vertices_coords ?? []).map((v) => [v[0] ?? 0, v[1] ?? 0] as [number, number]);
  const edges = (doc.edges_vertices ?? []).map((e) => [e[0], e[1]] as [number, number]);
  const assignment = (doc.edges_assignment ?? edges.map(() => 'U' as EdgeAssignment)).slice();
  while (assignment.length < edges.length) assignment.push('U');

  const foldAngle = edges.map((_, i) => {
    const explicit = doc.edges_foldAngle?.[i];
    if (typeof explicit === 'number') return explicit;
    return defaultFoldAngle(assignment[i]);
  });

  const faces = (doc.faces_vertices ?? []).map((f) => f.slice());

  if (vertices.length === 0) throw new Error('FOLD document has no vertices_coords');
  if (edges.length === 0) throw new Error('FOLD document has no edges_vertices');
  for (const [a, b] of edges) {
    if (a < 0 || a >= vertices.length || b < 0 || b >= vertices.length) {
      throw new Error(`edge references out-of-range vertex (${a}, ${b})`);
    }
  }

  return {
    title: doc.file_title ?? 'untitled',
    vertices,
    edges,
    assignment,
    foldAngle,
    faces,
  };
}

/** Serialize a CreasePattern (optionally with solved 3D positions) back to FOLD JSON. */
export function toFoldDoc(
  cp: CreasePattern,
  positions3?: [number, number, number][]
): FoldDoc {
  return {
    file_spec: 1.1,
    file_creator: 'origami-simulator',
    file_title: cp.title,
    frame_classes: positions3 ? ['foldedState'] : ['creasePattern'],
    vertices_coords: positions3 ?? cp.vertices.map(([x, y]) => [x, y, 0]),
    edges_vertices: cp.edges.map((e) => [...e]),
    edges_assignment: cp.assignment.slice(),
    edges_foldAngle: cp.foldAngle.slice(),
    faces_vertices: cp.faces.map((f) => f.slice()),
  };
}

/** Build faces from edges automatically if faces_vertices was omitted, via planar-graph face tracing. */
export function autoDetectFaces(cp: CreasePattern): number[][] {
  if (cp.faces.length > 0) return cp.faces;

  // Build adjacency with polar angle ordering at each vertex, then trace
  // faces by always turning to the next edge in clockwise order (standard
  // planar straight-line graph face-tracing / "next edge" algorithm).
  const n = cp.vertices.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of cp.edges) {
    adj[a].push(b);
    adj[b].push(a);
  }
  for (let v = 0; v < n; v++) {
    const [vx, vy] = cp.vertices[v];
    adj[v].sort((p, q) => {
      const ap = Math.atan2(cp.vertices[p][1] - vy, cp.vertices[p][0] - vx);
      const aq = Math.atan2(cp.vertices[q][1] - vy, cp.vertices[q][0] - vx);
      return ap - aq;
    });
  }

  const visited = new Set<string>();
  const faces: number[][] = [];

  for (const [a, b] of cp.edges) {
    for (const [start, next] of [[a, b], [b, a]] as [number, number][]) {
      const key = `${start}->${next}`;
      if (visited.has(key)) continue;
      const face: number[] = [start];
      let prev = start;
      let cur = next;
      let guard = 0;
      while (cur !== start && guard < 10000) {
        guard++;
        visited.add(`${prev}->${cur}`);
        face.push(cur);
        const neighbors = adj[cur];
        const incomingAngle = Math.atan2(
          cp.vertices[prev][1] - cp.vertices[cur][1],
          cp.vertices[prev][0] - cp.vertices[cur][0]
        );
        // pick the neighbor whose edge is the next one clockwise from the incoming edge
        let bestIdx = 0;
        let bestDelta = Infinity;
        for (let i = 0; i < neighbors.length; i++) {
          if (neighbors[i] === prev && neighbors.length > 1) {
            // allow revisiting prev only if it's truly the only option (dead end)
          }
          const ang = Math.atan2(
            cp.vertices[neighbors[i]][1] - cp.vertices[cur][1],
            cp.vertices[neighbors[i]][0] - cp.vertices[cur][0]
          );
          let delta = incomingAngle - ang;
          while (delta <= 0) delta += 2 * Math.PI;
          while (delta > 2 * Math.PI) delta -= 2 * Math.PI;
          if (delta < bestDelta) {
            bestDelta = delta;
            bestIdx = i;
          }
        }
        const nextV = neighbors[bestIdx];
        prev = cur;
        cur = nextV;
      }
      visited.add(`${prev}->${cur}`);
      // The outer boundary face is traced too (with reverse orientation / largest
      // area magnitude with opposite sign); drop degenerate / duplicate traces.
      if (face.length >= 3) {
        faces.push(face);
      }
    }
  }

  // De-duplicate faces that are the same cycle, and drop the single largest
  // face by |signed area| (that's the outer, unbounded face of the planar graph).
  const seen = new Set<string>();
  const unique: { face: number[]; area: number }[] = [];
  for (const face of faces) {
    const min = Math.min(...face);
    const idx = face.indexOf(min);
    const rot = face.slice(idx).concat(face.slice(0, idx));
    const sig = rot.join(',');
    if (seen.has(sig)) continue;
    seen.add(sig);
    unique.push({ face: rot, area: signedArea(rot.map((i) => cp.vertices[i])) });
  }
  unique.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  unique.shift(); // drop outer face
  return unique.filter((f) => f.area > 1e-9 * Math.max(1, Math.abs(f.area))).map((f) => f.face);
}

function signedArea(poly: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}
