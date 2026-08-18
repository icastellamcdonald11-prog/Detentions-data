import { describe, expect, it } from 'vitest';
import { buildRigidFoldModel, poseAtPercent } from './rigidFold';
import { crossBox, miuraOri, singleVertex8Fold } from '../examples/patterns';
import { v3 } from './geometry';

describe('crossBox (tree-structured, should be exact)', () => {
  it('has zero non-tree edges (dual graph is a tree)', () => {
    const model = buildRigidFoldModel(crossBox());
    expect(model.nonTreeEdges.length).toBe(0);
  });

  it('has zero loop-closure error at every fold percent', () => {
    const model = buildRigidFoldModel(crossBox());
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const posed = poseAtPercent(model, t);
      expect(posed.loopClosureError).toBeCloseTo(0, 9);
    }
  });

  it('folds flaps up to be vertical at percent=1 (90deg target)', () => {
    const cp = crossBox();
    const model = buildRigidFoldModel(cp);
    const posed = poseAtPercent(model, 1);
    // bottom flap's far corners (vertices 4,5) should have moved out of the z=0 plane
    const p4 = posed.positions.get(4)!;
    const p5 = posed.positions.get(5)!;
    expect(Math.abs(p4[2])).toBeGreaterThan(0.9); // ~1 unit up/down for a 90deg fold of a 1-unit flap
    expect(Math.abs(p5[2])).toBeGreaterThan(0.9);
  });

  it('preserves edge lengths (rigid panels, no stretching)', () => {
    const cp = crossBox();
    const model = buildRigidFoldModel(cp);
    const posed = poseAtPercent(model, 0.6);
    for (const [a, b] of cp.edges) {
      const pa = posed.positions.get(a);
      const pb = posed.positions.get(b);
      if (!pa || !pb) continue;
      const folded = v3.len(v3.sub(pa, pb));
      const flat = Math.hypot(cp.vertices[a][0] - cp.vertices[b][0], cp.vertices[a][1] - cp.vertices[b][1]);
      expect(folded).toBeCloseTo(flat, 6);
    }
  });
});

describe('miuraOri (cyclic grid)', () => {
  it('has non-tree edges (dual graph has cycles)', () => {
    const model = buildRigidFoldModel(miuraOri(3, 3));
    expect(model.nonTreeEdges.length).toBeGreaterThan(0);
  });

  it('loop closure error is zero at percent=0 (flat) and stays finite through the motion', () => {
    const model = buildRigidFoldModel(miuraOri(3, 3));
    const flat = poseAtPercent(model, 0);
    expect(flat.loopClosureError).toBeCloseTo(0, 6);
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const posed = poseAtPercent(model, t);
      expect(Number.isFinite(posed.loopClosureError)).toBe(true);
    }
  });
});

describe('singleVertex8Fold (cyclic fan)', () => {
  it('satisfies Kawasaki theorem: alternating sector angle sums are both 180deg', () => {
    const cp = singleVertex8Fold();
    const center = cp.vertices[8];
    const angles = Array.from({ length: 8 }, (_, k) => {
      const p = cp.vertices[k];
      return Math.atan2(p[1] - center[1], p[0] - center[0]);
    });
    // sectors between consecutive boundary points (already in angular order by construction)
    const sectorDeg: number[] = [];
    for (let i = 0; i < 8; i++) {
      let d = angles[(i + 1) % 8] - angles[i];
      while (d <= 0) d += 2 * Math.PI;
      sectorDeg.push((d * 180) / Math.PI);
    }
    const oddSum = sectorDeg[0] + sectorDeg[2] + sectorDeg[4] + sectorDeg[6];
    const evenSum = sectorDeg[1] + sectorDeg[3] + sectorDeg[5] + sectorDeg[7];
    expect(oddSum).toBeCloseTo(180, 6);
    expect(evenSum).toBeCloseTo(180, 6);
  });

  it('satisfies Maekawa theorem: |M - V| = 2 at the center vertex', () => {
    const cp = singleVertex8Fold();
    const spokeAssignments = cp.assignment.slice(0, 8);
    const m = spokeAssignments.filter((a) => a === 'M').length;
    const v = spokeAssignments.filter((a) => a === 'V').length;
    expect(Math.abs(m - v)).toBe(2);
  });

  it('loop closure error shrinks to near zero at the fully-folded state', () => {
    const model = buildRigidFoldModel(singleVertex8Fold());
    const err0 = poseAtPercent(model, 0).loopClosureError;
    const err1 = poseAtPercent(model, 1).loopClosureError;
    expect(err0).toBeCloseTo(0, 6);
    expect(err1).toBeLessThan(1e-6);
  });
});
