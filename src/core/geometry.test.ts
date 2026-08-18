import { describe, expect, it } from 'vitest';
import {
  applyAffine,
  clipPolygonByLine,
  composeAffine,
  polygonArea,
  reflectionAffine,
  reflectPointAcrossLine,
  triangulate,
} from './geometry';

describe('reflectPointAcrossLine', () => {
  it('reflects across the x-axis', () => {
    const p = reflectPointAcrossLine([2, 3], [0, 0], [1, 0]);
    expect(p[0]).toBeCloseTo(2);
    expect(p[1]).toBeCloseTo(-3);
  });

  it('is its own inverse', () => {
    const p: [number, number] = [5, -2];
    const r1 = reflectPointAcrossLine(p, [1, 1], [3, 4]);
    const r2 = reflectPointAcrossLine(r1, [1, 1], [3, 4]);
    expect(r2[0]).toBeCloseTo(p[0]);
    expect(r2[1]).toBeCloseTo(p[1]);
  });
});

describe('reflectionAffine', () => {
  it('matches reflectPointAcrossLine', () => {
    const a: [number, number] = [1, 1];
    const b: [number, number] = [4, 2];
    const R = reflectionAffine(a, b);
    const p: [number, number] = [-3, 7];
    const viaAffine = applyAffine(R, p);
    const viaDirect = reflectPointAcrossLine(p, a, b);
    expect(viaAffine[0]).toBeCloseTo(viaDirect[0]);
    expect(viaAffine[1]).toBeCloseTo(viaDirect[1]);
  });

  it('composes with itself to the identity', () => {
    const R = reflectionAffine([0, 0], [1, 2]);
    const RR = composeAffine(R, R);
    const p: [number, number] = [3, -5];
    const out = applyAffine(RR, p);
    expect(out[0]).toBeCloseTo(p[0]);
    expect(out[1]).toBeCloseTo(p[1]);
  });
});

describe('clipPolygonByLine', () => {
  it('splits a unit square in half vertically', () => {
    const square: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const { positive, negative } = clipPolygonByLine(square, [0.5, 0], [0.5, 1]);
    expect(Math.abs(polygonArea(positive))).toBeCloseTo(0.5);
    expect(Math.abs(polygonArea(negative))).toBeCloseTo(0.5);
  });

  it('keeps the whole polygon on one side when the line misses it', () => {
    const square: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const { positive, negative } = clipPolygonByLine(square, [5, 0], [5, 1]);
    expect(Math.abs(polygonArea(positive))).toBeCloseTo(1);
    expect(negative.length).toBe(0);
  });
});

describe('triangulate', () => {
  it('triangulates a square into 2 triangles covering the same area', () => {
    const square: [number, number][] = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ];
    const tris = triangulate(square);
    expect(tris.length).toBe(2);
    let total = 0;
    for (const [i, j, k] of tris) {
      total += Math.abs(polygonArea([square[i], square[j], square[k]]));
    }
    expect(total).toBeCloseTo(4);
  });

  it('handles an L-shaped reflex polygon', () => {
    const L: [number, number][] = [
      [0, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [1, 2],
      [0, 2],
    ];
    const tris = triangulate(L);
    expect(tris.length).toBe(4);
    let total = 0;
    for (const [i, j, k] of tris) {
      total += Math.abs(polygonArea([L[i], L[j], L[k]]));
    }
    expect(total).toBeCloseTo(3); // area of the L shape
  });
});
