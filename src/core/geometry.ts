/** Small dependency-free 2D/3D vector/geometry helpers shared by both fold engines. */

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export const v2 = {
  add: (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]],
  sub: (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]],
  scale: (a: Vec2, s: number): Vec2 => [a[0] * s, a[1] * s],
  dot: (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1],
  cross: (a: Vec2, b: Vec2): number => a[0] * b[1] - a[1] * b[0],
  len: (a: Vec2): number => Math.hypot(a[0], a[1]),
  normalize: (a: Vec2): Vec2 => {
    const l = v2.len(a) || 1;
    return [a[0] / l, a[1] / l];
  },
};

export const v3 = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  len: (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  normalize: (a: Vec3): Vec3 => {
    const l = v3.len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ],
};

/** Reflect point p across the infinite line through (a, b), all in 2D. */
export function reflectPointAcrossLine(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const d = v2.normalize(v2.sub(b, a));
  const ap = v2.sub(p, a);
  const proj = v2.scale(d, v2.dot(ap, d));
  const perp = v2.sub(ap, proj);
  return v2.sub(p, v2.scale(perp, 2));
}

/** Signed distance of point p from the line through (a,b); sign flips across the line. */
export function signedDistanceToLine(p: Vec2, a: Vec2, b: Vec2): number {
  const d = v2.normalize(v2.sub(b, a));
  const n: Vec2 = [-d[1], d[0]];
  return v2.dot(v2.sub(p, a), n);
}

/**
 * Clip a (possibly non-convex, simple) polygon by an infinite line, returning
 * the sub-polygon(s) on the positive side and on the negative side of the line
 * (Sutherland-Hodgman against a half-plane). A polygon that straddles the line
 * may split into a single polygon per side (assumes convexity of the cut is not
 * required, but result may be non-simple for very non-convex faces — acceptable
 * since origami faces are triangulated before this is called in practice).
 */
export function clipPolygonByLine(
  poly: Vec2[],
  a: Vec2,
  b: Vec2
): { positive: Vec2[]; negative: Vec2[] } {
  const positive: Vec2[] = [];
  const negative: Vec2[] = [];
  const n = poly.length;
  if (n === 0) return { positive, negative };

  const dist = poly.map((p) => signedDistanceToLine(p, a, b));

  for (let i = 0; i < n; i++) {
    const cur = poly[i];
    const next = poly[(i + 1) % n];
    const dCur = dist[i];
    const dNext = dist[(i + 1) % n];

    if (dCur >= 0) positive.push(cur);
    if (dCur <= 0) negative.push(cur);

    if ((dCur > 0 && dNext < 0) || (dCur < 0 && dNext > 0)) {
      const t = dCur / (dCur - dNext);
      const ix: Vec2 = [cur[0] + (next[0] - cur[0]) * t, cur[1] + (next[1] - cur[1]) * t];
      positive.push(ix);
      negative.push(ix);
    }
  }
  return { positive: dedupeConsecutive(positive), negative: dedupeConsecutive(negative) };
}

function dedupeConsecutive(pts: Vec2[], eps = 1e-9): Vec2[] {
  const out: Vec2[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > eps) out.push(p);
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= eps) out.pop();
  }
  return out;
}

export function polygonArea(poly: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

export function polygonCentroid(poly: Vec2[]): Vec2 {
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    const cross = x1 * y2 - x2 * y1;
    a += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  a *= 0.5;
  if (Math.abs(a) < 1e-12) {
    // degenerate (collinear) fallback: simple average
    const n = poly.length || 1;
    return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (6 * a), cy / (6 * a)];
}

/** Triangulate a simple polygon (convex or reflex) via ear clipping. Returns index triples into `poly`. */
export function triangulate(poly: Vec2[]): [number, number, number][] {
  const n = poly.length;
  if (n < 3) return [];
  if (n === 3) return [[0, 1, 2]];

  const idx = poly.map((_, i) => i);
  const tris: [number, number, number][] = [];
  const area = polygonArea(poly);
  const ccw = area > 0;

  const cross = (o: Vec2, a: Vec2, bpt: Vec2) =>
    (a[0] - o[0]) * (bpt[1] - o[1]) - (a[1] - o[1]) * (bpt[0] - o[0]);

  const pointInTri = (p: Vec2, a: Vec2, b: Vec2, c: Vec2) => {
    const d1 = cross(a, b, p);
    const d2 = cross(b, c, p);
    const d3 = cross(c, a, p);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  };

  let guard = 0;
  while (idx.length > 3 && guard < 10000) {
    guard++;
    let earFound = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i - 1 + idx.length) % idx.length];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % idx.length];
      const a = poly[i0];
      const b = poly[i1];
      const c = poly[i2];
      const cr = cross(a, b, c);
      const isConvex = ccw ? cr > 0 : cr < 0;
      if (!isConvex) continue;

      let anyInside = false;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        if (pointInTri(poly[j], a, b, c)) {
          anyInside = true;
          break;
        }
      }
      if (anyInside) continue;

      tris.push([i0, i1, i2]);
      idx.splice(i, 1);
      earFound = true;
      break;
    }
    if (!earFound) break; // degenerate polygon; bail out gracefully
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

export function radToDeg(r: number): number {
  return (r * 180) / Math.PI;
}

/** 2D affine transform p -> M*p + t, stored as [[a,b],[c,d]] and [tx,ty]. */
export interface Affine2D {
  m: [number, number, number, number]; // a b c d (row-major 2x2)
  t: Vec2;
}

export const AFFINE_IDENTITY: Affine2D = { m: [1, 0, 0, 1], t: [0, 0] };

export function applyAffine(aff: Affine2D, p: Vec2): Vec2 {
  const [a, b, c, d] = aff.m;
  return [a * p[0] + b * p[1] + aff.t[0], c * p[0] + d * p[1] + aff.t[1]];
}

/** Compose so that composeAffine(outer, inner) applied to p == outer(inner(p)). */
export function composeAffine(outer: Affine2D, inner: Affine2D): Affine2D {
  const [a1, b1, c1, d1] = outer.m;
  const [a2, b2, c2, d2] = inner.m;
  const m: [number, number, number, number] = [
    a1 * a2 + b1 * c2,
    a1 * b2 + b1 * d2,
    c1 * a2 + d1 * c2,
    c1 * b2 + d1 * d2,
  ];
  const t: Vec2 = applyAffine(outer, inner.t);
  return { m, t };
}

/** The affine reflection transform across the infinite line through (a, b). Self-inverse. */
export function reflectionAffine(a: Vec2, b: Vec2): Affine2D {
  const d = v2.normalize(v2.sub(b, a));
  // Reflection matrix across a line through origin with direction d=(dx,dy):
  // R = [[2dx^2-1, 2dx dy], [2dx dy, 2dy^2-1]]
  const dx = d[0];
  const dy = d[1];
  const m: [number, number, number, number] = [2 * dx * dx - 1, 2 * dx * dy, 2 * dx * dy, 2 * dy * dy - 1];
  const linear: Affine2D = { m, t: [0, 0] };
  // Full reflection = translate(-a) then reflect-through-origin-dir then translate(+a)
  const negA = applyAffine(linear, [-a[0], -a[1]]);
  const t: Vec2 = [negA[0] + a[0], negA[1] + a[1]];
  return { m, t };
}
