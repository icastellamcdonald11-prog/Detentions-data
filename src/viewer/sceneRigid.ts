import * as THREE from 'three';
import type { PosedFold, RigidFoldModel } from '../core/rigidFold';

const MV_COLOR: Record<string, number> = {
  M: 0xff6b6b,
  V: 0x5b9bff,
  B: 0x555b66,
  F: 0x9575cd,
  U: 0x888888,
};

export interface RigidMeshes {
  solid: THREE.Mesh;
  creases: THREE.LineSegments;
  group: THREE.Group;
}

/** Build (or rebuild) the solid triangle mesh + colored crease line segments for a posed rigid-fold model. */
export function buildRigidMeshes(model: RigidFoldModel, posed: PosedFold): RigidMeshes {
  const group = new THREE.Group();

  // --- solid mesh ---
  const positions: number[] = [];
  const normals: number[] = [];
  const indexByVert: number[] = [];
  let vi = 0;
  for (const tri of model.triangles) {
    const pts = tri.v.map((v) => posed.positions.get(v) ?? [0, 0, 0]);
    const [a, b, c] = pts;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    const nn = [n[0] / len, n[1] / len, n[2] / len];
    for (const p of pts) {
      positions.push(p[0], p[1], p[2]);
      normals.push(nn[0], nn[1], nn[2]);
      indexByVert.push(vi++);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const material = new THREE.MeshStandardMaterial({
    color: 0xf2ede1,
    side: THREE.DoubleSide,
    roughness: 0.75,
    metalness: 0.02,
    flatShading: true,
  });
  const solid = new THREE.Mesh(geom, material);
  group.add(solid);

  // --- crease lines ---
  const linePositions: number[] = [];
  const lineColors: number[] = [];
  const color = new THREE.Color();
  for (const edge of model.edges) {
    const t0 = edge.triangles[0];
    if (t0 === undefined) continue;
    const frame = posed.frames[t0];
    if (!frame) continue;
    const a = model.cp.vertices[edge.a];
    const b = model.cp.vertices[edge.b];
    const a3 = [
      frame.origin[0] + a[0] * frame.ex[0] + a[1] * frame.ey[0],
      frame.origin[1] + a[0] * frame.ex[1] + a[1] * frame.ey[1],
      frame.origin[2] + a[0] * frame.ex[2] + a[1] * frame.ey[2],
    ];
    const b3 = [
      frame.origin[0] + b[0] * frame.ex[0] + b[1] * frame.ey[0],
      frame.origin[1] + b[0] * frame.ex[1] + b[1] * frame.ey[1],
      frame.origin[2] + b[0] * frame.ex[2] + b[1] * frame.ey[2],
    ];
    const assignment = edge.isFacet ? 'F' : model.cp.assignment[edge.creaseEdgeIndex];
    if (assignment === 'F') continue; // hide internal triangulation diagonals by default
    linePositions.push(a3[0], a3[1], a3[2], b3[0], b3[1], b3[2]);
    color.setHex(MV_COLOR[assignment] ?? MV_COLOR.U);
    lineColors.push(color.r, color.g, color.b, color.r, color.g, color.b);
  }
  const lineGeom = new THREE.BufferGeometry();
  lineGeom.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  lineGeom.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
  const lineMaterial = new THREE.LineBasicMaterial({ vertexColors: true, linewidth: 2 });
  const creases = new THREE.LineSegments(lineGeom, lineMaterial);
  creases.position.z += 0.001;
  group.add(creases);

  return { solid, creases, group };
}
