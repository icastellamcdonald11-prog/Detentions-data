/** Minimal Wavefront OBJ writer, used by the "export mesh" button in the viewer. */
import type { Vec3 } from './geometry';

export function trianglesToObj(triangleVerts: [Vec3, Vec3, Vec3][], objectName = 'model'): string {
  const lines: string[] = [`o ${objectName}`];
  const vertexIndex = new Map<string, number>();
  const positions: Vec3[] = [];
  const faces: [number, number, number][] = [];

  const key = (p: Vec3) => `${p[0].toFixed(8)},${p[1].toFixed(8)},${p[2].toFixed(8)}`;
  const getIdx = (p: Vec3): number => {
    const k = key(p);
    let idx = vertexIndex.get(k);
    if (idx === undefined) {
      idx = positions.length;
      positions.push(p);
      vertexIndex.set(k, idx);
    }
    return idx;
  };

  for (const [a, b, c] of triangleVerts) {
    faces.push([getIdx(a), getIdx(b), getIdx(c)]);
  }

  for (const p of positions) lines.push(`v ${p[0]} ${p[1]} ${p[2]}`);
  for (const [a, b, c] of faces) lines.push(`f ${a + 1} ${b + 1} ${c + 1}`);

  return lines.join('\n') + '\n';
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
