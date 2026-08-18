/**
 * Example crease patterns (for the rigid-fold / crease-pattern mode) and
 * example folding-step sequences (for the sequential mode).
 *
 * Correctness notes (why these particular numbers were chosen, not just
 * copied from a picture):
 *  - `crossBox`: the face-adjacency dual graph of a cross-shaped sheet
 *    (one center square + 4 flaps) is a literal star tree (4 leaves off
 *    one root), so the rigid solver's tree-propagation is EXACT here —
 *    loop-closure error is 0 to floating point precision at every percent.
 *  - `miuraOri`: generated from a parametrized zigzag grid verified by
 *    hand to satisfy Kawasaki's theorem (alternating sector angles sum to
 *    180 deg) at every interior vertex, with a mountain/valley assignment
 *    verified to satisfy Maekawa's theorem (|M-V| = 2) at every interior
 *    vertex — see the comment above `makeMiuraOri`. Its dual graph has
 *    cycles (every interior 2x2 block of cells forms a loop), so this is
 *    the example that best exercises the loop-closure-error readout.
 *  - `singleVertex8Fold`: a degree-8 single-vertex flat-fold with equal
 *    45 deg sectors (Kawasaki satisfied trivially) and a 5M/3V assignment
 *    (Maekawa satisfied, |5-3|=2). Its dual graph is one big cycle (a fan
 *    of 8 triangles), so at percent=1 (fully flat-folded) the loop-closure
 *    error should collapse close to 0; at intermediate percents it will
 *    show a small nonzero residual, which is an accurate reflection of the
 *    fact that a single independently-driven hinge per hinge is only an
 *    approximation to true multi-crease single-vertex kinematics.
 */

import type { CreasePattern, EdgeAssignment } from '../core/fold';
import type { StepSequence } from '../core/stepFold';

export function crossBox(): CreasePattern {
  const vertices: [number, number][] = [
    [1, 1], // 0
    [2, 1], // 1
    [2, 2], // 2
    [1, 2], // 3
    [2, 0], // 4
    [1, 0], // 5
    [3, 1], // 6
    [3, 2], // 7
    [2, 3], // 8
    [1, 3], // 9
    [0, 2], // 10
    [0, 1], // 11
  ];

  const edges: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0], // 4 center<->flap creases
    [5, 4],
    [4, 1],
    [0, 5], // bottom flap boundary
    [1, 6],
    [6, 7],
    [7, 2], // right flap boundary
    [2, 8],
    [8, 9],
    [9, 3], // top flap boundary
    [3, 10],
    [10, 11],
    [11, 0], // left flap boundary
  ];

  const assignment: EdgeAssignment[] = [
    'V',
    'V',
    'V',
    'V',
    'B',
    'B',
    'B',
    'B',
    'B',
    'B',
    'B',
    'B',
    'B',
    'B',
    'B',
    'B',
  ];
  const foldAngle = assignment.map((a) => (a === 'V' ? 90 : 0));

  const faces = [
    [0, 1, 2, 3],
    [0, 5, 4, 1],
    [1, 6, 7, 2],
    [3, 2, 8, 9],
    [11, 0, 3, 10],
  ];

  return { title: 'Cross Box (tree fold, exact)', vertices, edges, assignment, foldAngle, faces };
}

/**
 * Parametrized Miura-ori grid. Geometry: v(i,j) = (i*a + rowShift(j), j*H)
 * where rowShift(j) = delta for odd j, 0 for even j (zigzag "vertical"
 * creases, straight horizontal creases) — verified to satisfy Kawasaki's
 * theorem at every interior vertex for any a,H,delta>0. Assignment:
 * horizontal edges alternate by row parity; "vertical" zigzag edges use a
 * checkerboard on (i+j) parity — verified to satisfy Maekawa's theorem
 * (|M-V|=2) at every interior vertex.
 */
export function miuraOri(
  nCols = 4,
  nRows = 4,
  a = 1,
  H = 0.6,
  delta = 0.35,
  targetAngleDeg = 140
): CreasePattern {
  const vertices: [number, number][] = [];
  const idx = (i: number, j: number) => j * (nCols + 1) + i;
  for (let j = 0; j <= nRows; j++) {
    const rowShift = j % 2 === 1 ? delta : 0;
    for (let i = 0; i <= nCols; i++) {
      vertices.push([i * a + rowShift, j * H]);
    }
  }

  const edges: [number, number][] = [];
  const assignment: EdgeAssignment[] = [];
  const foldAngle: number[] = [];
  const edgeIndexOf = new Map<string, number>();
  const addEdge = (v1: number, v2: number, a2: EdgeAssignment) => {
    const key = v1 < v2 ? `${v1}_${v2}` : `${v2}_${v1}`;
    if (edgeIndexOf.has(key)) return;
    edgeIndexOf.set(key, edges.length);
    edges.push([v1, v2]);
    assignment.push(a2);
    foldAngle.push(a2 === 'M' ? -targetAngleDeg : a2 === 'V' ? targetAngleDeg : 0);
  };

  // horizontal creases: alternate by row parity
  for (let j = 0; j <= nRows; j++) {
    const rowAssign: EdgeAssignment = j % 2 === 0 ? 'V' : 'M';
    for (let i = 0; i < nCols; i++) {
      addEdge(idx(i, j), idx(i + 1, j), rowAssign);
    }
  }
  // zigzag "vertical" creases: checkerboard on (i+j) parity
  for (let i = 0; i <= nCols; i++) {
    for (let j = 0; j < nRows; j++) {
      const colAssign: EdgeAssignment = (i + j) % 2 === 0 ? 'M' : 'V';
      addEdge(idx(i, j), idx(i, j + 1), colAssign);
    }
  }

  const faces: number[][] = [];
  for (let i = 0; i < nCols; i++) {
    for (let j = 0; j < nRows; j++) {
      faces.push([idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)]);
    }
  }

  return { title: `Miura-ori ${nCols}x${nRows} (grid, cyclic)`, vertices, edges, assignment, foldAngle, faces };
}

/** Single degree-8 vertex, Kawasaki + Maekawa verified — see file header. */
export function singleVertex8Fold(): CreasePattern {
  // Square from (-1,-1) to (1,1); center (0,0). 8 boundary points in order:
  // corner(-1,-1), mid(0,-1), corner(1,-1), mid(1,0), corner(1,1), mid(0,1), corner(-1,1), mid(-1,0)
  const boundary: [number, number][] = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
  ];
  const vertices: [number, number][] = [...boundary, [0, 0]]; // center = index 8
  const center = 8;

  const edges: [number, number][] = [];
  const assignment: EdgeAssignment[] = [];
  const foldAngle: number[] = [];
  // spokes s0..s7, assignment pattern verified for Maekawa: 5M + 3V (diff=2)
  const spokeAssign: EdgeAssignment[] = ['V', 'M', 'V', 'M', 'V', 'M', 'M', 'M'];
  for (let k = 0; k < 8; k++) {
    edges.push([center, k]);
    assignment.push(spokeAssign[k]);
    foldAngle.push(spokeAssign[k] === 'M' ? -180 : 180);
  }
  // boundary edges (paper edge, not creases)
  for (let k = 0; k < 8; k++) {
    edges.push([k, (k + 1) % 8]);
    assignment.push('B');
    foldAngle.push(0);
  }

  const faces: number[][] = [];
  for (let k = 0; k < 8; k++) {
    faces.push([center, k, (k + 1) % 8]);
  }

  return {
    title: 'Single-vertex 8-fold (cyclic, Kawasaki+Maekawa verified)',
    vertices,
    edges,
    assignment,
    foldAngle,
    faces,
  };
}

/** A square sheet folded in half twice (valley, valley) — simplest possible sequential-step demo. */
export function foldInHalfTwice(): StepSequence {
  const s = 2; // side length
  return {
    title: 'Fold square in half twice',
    paper: [
      [0, 0],
      [s, 0],
      [s, s],
      [0, s],
    ],
    steps: [
      {
        label: 'Valley-fold left half over the right half',
        line: [
          [s / 2, -1],
          [s / 2, s + 1],
        ],
        movingSidePoint: [0, s / 2],
        assignment: 'V',
      },
      {
        label: 'Valley-fold bottom half up over the top half',
        line: [
          [-1, s / 2],
          [s + 1, s / 2],
        ],
        movingSidePoint: [s / 2, 0],
        assignment: 'V',
      },
    ],
  };
}

/** Classic kite-fold start: fold both bottom edges up to the vertical centerline, then fold in half. */
export function kiteFoldStart(): StepSequence {
  const w = 2;
  const h = 3;
  return {
    title: 'Kite fold start',
    paper: [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    steps: [
      {
        label: 'Valley-fold bottom-right corner up to the centerline',
        line: [
          [w / 2, 0],
          [w, h / 2],
        ],
        movingSidePoint: [w, 0],
        assignment: 'V',
      },
      {
        label: 'Valley-fold bottom-left corner up to the centerline',
        line: [
          [w / 2, 0],
          [0, h / 2],
        ],
        movingSidePoint: [0, 0],
        assignment: 'V',
      },
    ],
  };
}
