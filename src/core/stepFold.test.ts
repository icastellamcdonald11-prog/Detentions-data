import { describe, expect, it } from 'vitest';
import { applyStep, initialState, layersToFlatCoords, runSequence } from './stepFold';
import { foldInHalfTwice, kiteFoldStart } from '../examples/patterns';
import { polygonArea } from './geometry';

describe('stepFold: fold square in half twice', () => {
  const seq = foldInHalfTwice();

  it('starts as a single full-area layer', () => {
    const s0 = initialState(seq);
    expect(s0.layers.length).toBe(1);
    expect(Math.abs(polygonArea(s0.layers[0].polygon))).toBeCloseTo(4); // 2x2 square
  });

  it('after 1 fold: 2 layers, each half the area, footprint halved', () => {
    const s0 = initialState(seq);
    const s1 = applyStep(s0, seq.steps[0]);
    expect(s1.layers.length).toBe(2);
    for (const l of s1.layers) {
      expect(Math.abs(polygonArea(l.polygon))).toBeCloseTo(2);
    }
  });

  it('after 2 folds: 4 layers each 1/4 area, and flat coords map back to the original 2x2 square', () => {
    const states = runSequence(seq);
    const final = states[states.length - 1];
    expect(final.layers.length).toBe(4);
    for (const l of final.layers) {
      expect(Math.abs(polygonArea(l.polygon))).toBeCloseTo(1);
    }
    const flat = layersToFlatCoords(final);
    for (const layer of flat) {
      for (const p of layer.flatPolygon) {
        expect(p[0]).toBeGreaterThanOrEqual(-1e-9);
        expect(p[0]).toBeLessThanOrEqual(2 + 1e-9);
        expect(p[1]).toBeGreaterThanOrEqual(-1e-9);
        expect(p[1]).toBeLessThanOrEqual(2 + 1e-9);
      }
    }
  });

  it('stacking order reverses among newly-flipped layers', () => {
    const s0 = initialState(seq);
    const s1 = applyStep(s0, seq.steps[0]);
    // one layer stayed (stack 0), one flipped on top (stack 1)
    const stacks = s1.layers.map((l) => l.stack).sort((a, b) => a - b);
    expect(stacks).toEqual([0, 1]);
  });
});

describe('stepFold: kite fold start', () => {
  it('produces a pentagon-ish silhouette with 3 layers after both corner folds', () => {
    const seq = kiteFoldStart();
    const states = runSequence(seq);
    const final = states[states.length - 1];
    // 1 base layer (untouched center strip) + 2 flipped corners = 3 layers total
    expect(final.layers.length).toBe(3);
  });
});
