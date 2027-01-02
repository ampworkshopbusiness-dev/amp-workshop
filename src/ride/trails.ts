import type * as THREE from "three";

type Three = typeof import("three");

/** A footpath: a few corners on the map, rounded off here. `name` is its place in the list of names on the signs. */
export interface Trail {
  name: number;
  /** Which corner has the bench and the view. */
  top?: number;
  points: readonly (readonly [x: number, z: number])[];
}
export type Spot = { x: number; z: number };
/** Half as wide as the path is. */
export const PATH = 0.85;
const EVERY = 1.6;
const BOX = 12;

/** Corners cut twice, then a point every step or so. */
const walked = (points: Trail["points"]): Spot[] => {
  let line = points.map(([x, z]) => ({ x, z }));
  for (let k = 0; k < 2; k++)
    line = [line[0], ...line.slice(1).flatMap((b, i) => ((a) => [0.25, 0.75].map((t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })))(line[i])), line[line.length - 1]];
  const out = [line[0]];
  for (const q of line.slice(1)) {
    const p = out[out.length - 1];
    const far = Math.hypot(q.x - p.x, q.z - p.z);
    for (let k = 1; k <= Math.floor(far / EVERY); k++) out.push({ x: p.x + ((q.x - p.x) * k * EVERY) / far, z: p.z + ((q.z - p.z) * k * EVERY) / far });
  }
  return out;
};

export function createTrails(list: readonly Trail[]) {
  const lines = list.map((t) => ({ name: t.name, line: walked(t.points), top: t.top === undefined ? null : { x: t.points[t.top][0], z: t.points[t.top][1] } }));
  const boxes = new Map<number, Spot[]>();
  const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;
  for (const { line } of lines)
    for (const p of line) {
      const k = key(Math.floor(p.x / BOX), Math.floor(p.z / BOX));
      const have = boxes.get(k);
      if (have) have.push(p);
      else boxes.set(k, [p]);
    }
  return {
    lines,
    /** How far the nearest path is, up to about 12 m. */
    gap(x: number, z: number): number {
      let best = 99;
      const [i, j] = [Math.floor(x / BOX), Math.floor(z / BOX)];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of boxes.get(key(i + a, j + b)) ?? []) best = Math.min(best, Math.hypot(p.x - x, p.z - z));
      return best;
    },
  };
}

/** The path itself: a strip of bare earth laid on the ground, fading into it along ragged edges. Its material has to be see-through for that. */
export function trailStrip(T: Three, line: readonly Spot[], ground: (x: number, z: number) => number): THREE.BufferGeometry {
  const [at, uv, color, idx]: number[][] = [[], [], [], []];
  line.forEach((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const far = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const [nx, nz] = [-(b.z - a.z) / far, (b.x - a.x) / far];
    [-1.25, -0.55, 0.55, 1.25].forEach((k, n) => {
      const wide = PATH * k * (1 + (Math.abs(k) > 1 ? 0.22 : 0.12) * Math.sin(i * 1.1 + n * 2));
      const [x, z] = [p.x + nx * wide, p.z + nz * wide];
      at.push(x, ground(x, z) + 0.05, z);
      uv.push(k * 0.35, i * 0.4);
      const worn = (0.92 + 0.08 * Math.sin(i * 2.9 + n));
      color.push(0.42 * worn, 0.27 * worn, 0.15 * worn, Math.abs(k) > 1 ? 0 : Math.min(1, (i + 1) / 4, (line.length - i) / 4));
      if (i && n) idx.push(i * 4 + n, i * 4 + n - 1, i * 4 + n - 5, i * 4 + n, i * 4 + n - 5, i * 4 + n - 4);
    });
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new T.Float32BufferAttribute(color, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
