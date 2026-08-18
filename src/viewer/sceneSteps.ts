import * as THREE from 'three';
import type { StepState } from '../core/stepFold';
import { triangulate } from '../core/geometry';

const THICKNESS = 0.03; // visual paper thickness per layer, in pattern units

export interface StepMeshes {
  group: THREE.Group;
}

/** Build a stack of thin extruded layers for a sequential-fold state, one per current paper layer. */
export function buildStepMeshes(state: StepState): StepMeshes {
  const group = new THREE.Group();
  const paperColor = new THREE.Color(0xf2ede1);

  for (const layer of state.layers) {
    const z = layer.stack * THICKNESS;
    const tris = triangulate(layer.polygon);
    if (tris.length === 0) continue;

    const positions: number[] = [];
    const normals: number[] = [];
    for (const [i, j, k] of tris) {
      for (const idx of [i, j, k]) {
        const [x, y] = layer.polygon[idx];
        positions.push(x, y, z);
        normals.push(0, 0, 1);
      }
    }
    // add a thin underside so the layer reads as a solid slab from any angle
    for (const [i, j, k] of tris) {
      for (const idx of [k, j, i]) {
        const [x, y] = layer.polygon[idx];
        positions.push(x, y, z - THICKNESS * 0.6);
        normals.push(0, 0, -1);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    const shade = 1 - Math.min(0.35, layer.stack * 0.03);
    const material = new THREE.MeshStandardMaterial({
      color: paperColor.clone().multiplyScalar(shade),
      side: THREE.DoubleSide,
      roughness: 0.8,
      metalness: 0.0,
    });
    const mesh = new THREE.Mesh(geom, material);
    group.add(mesh);

    // outline
    const outlinePts: number[] = [];
    for (let i = 0; i < layer.polygon.length; i++) {
      const [x1, y1] = layer.polygon[i];
      const [x2, y2] = layer.polygon[(i + 1) % layer.polygon.length];
      outlinePts.push(x1, y1, z + 0.001, x2, y2, z + 0.001);
    }
    const outlineGeom = new THREE.BufferGeometry();
    outlineGeom.setAttribute('position', new THREE.Float32BufferAttribute(outlinePts, 3));
    const outline = new THREE.LineSegments(outlineGeom, new THREE.LineBasicMaterial({ color: 0x333844 }));
    group.add(outline);
  }

  return { group };
}
