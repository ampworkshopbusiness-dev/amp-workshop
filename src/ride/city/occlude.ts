import { BLOCKS, GRID_MIN, blockPlan, type Parcel } from "./layout";
import { DECKS } from "./skyway";

/**
 * What the rider can't see behind other buildings. Every city block is tested with a few straight
 * lines from the rider to points on it; one clear line is enough to keep it. Blocks behind a wall
 * of nearer buildings are then never handed to the graphics card. Plain math, no three.js, so
 * scripts/ride/check_unseen.ts can compare it with a slow, exact answer.
 */
export interface Eye {
  x: number;
  y: number;
  z: number;
}
interface Slab {
  x1: number;
  x2: number;
  z1: number;
  z2: number;
  top: number;
}
const CELL = 64;
/** Always drawn this close, and never tested past the fog. */
const CLOSE = 70;
/** A block stays this long after it was last seen, in seconds. */
const LINGER = 1.2;
/** Lines tested in one frame. */
const LINES = 600;
/** The square foot of a tower. Above it towers taper, so only their core is sure to hide anything. */
const FOOT = 7.9;

const at = (v: number) => Math.floor((v - GRID_MIN) / CELL);
const parcels: Parcel[] = [];
const slabs: Slab[][] = Array.from({ length: BLOCKS * BLOCKS }, () => []);
const spots: Eye[][] = Array.from({ length: BLOCKS * BLOCKS }, () => []);
const each = (x1: number, x2: number, z1: number, z2: number, visit: (i: number) => void) => {
  for (let i = Math.max(0, at(x1)); i <= Math.min(BLOCKS - 1, at(x2)); i++) for (let j = Math.max(0, at(z1)); j <= Math.min(BLOCKS - 1, at(z2)); j++) visit(i * BLOCKS + j);
};
let built = false;
function build() {
  built = true;
  const known = new Set<string>();
  for (let i = 0; i < BLOCKS; i++)
    for (let j = 0; j < BLOCKS; j++) {
      for (const p of blockPlan(i, j).parcels) {
        const key = `${p.x},${p.z}`;
        if (known.has(key)) continue;
        known.add(key);
        parcels.push(p);
        const box = (k: number, top: number) => {
          const [w, d] = [(p.w / 2) * k, (p.d / 2) * k];
          each(p.x - w, p.x + w, p.z - d, p.z + d, (n) => slabs[n].push({ x1: p.x - w, x2: p.x + w, z1: p.z - d, z2: p.z + d, top }));
        };
        box(0.98, Math.min(p.h, FOOT) * 0.95);
        if (p.h > FOOT) box(0.6, p.h * 0.95);
        const [w, d] = [p.w / 2 + 0.6, p.d / 2 + 0.6];
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]])
          for (const y of [2, p.h * 0.5, p.h * 0.85, p.h + 1.5, p.h > 34 ? p.h + 11 : p.h]) each(p.x + sx * w, p.x + sx * w, p.z + sz * d, p.z + sz * d, (n) => spots[n].push({ x: p.x + sx * w, y, z: p.z + sz * d }));
      }
      /* The streets round the block, at road height and above the cars. */
      const [x0, z0] = [GRID_MIN + i * CELL, GRID_MIN + j * CELL];
      for (let k = 0; k < CELL; k += 8) for (const y of [1, 6]) for (const [x, z] of [[x0 + k, z0 + 1], [x0 + 1, z0 + k], [x0 + k, z0 + CELL - 1], [x0 + CELL - 1, z0 + k], [x0 + k, z0 + 9], [x0 + 9, z0 + k]]) spots[i * BLOCKS + j].push({ x, y, z });
    }
  /* The highway itself, high over the street. */
  for (const d of DECKS) for (let i = 0; i < d.pts.length; i += 3) if (d.pts[i].y > 6) each(d.pts[i].x, d.pts[i].x, d.pts[i].z, d.pts[i].z, (n) => spots[n].push({ x: d.pts[i].x, y: d.pts[i].y + 1, z: d.pts[i].z }));
}

/** True when a building stands in the way of the straight line from `e` to `t`. */
export function hidden(e: Eye, t: Eye): boolean {
  if (!built) build();
  const [dx, dy, dz] = [t.x - e.x, t.y - e.y, t.z - e.z];
  const long = Math.hypot(dx, dz);
  const steps = Math.ceil(long / 20);
  let last = -1;
  for (let s = 0; s <= steps; s++) {
    const k = s / steps;
    const [i, j] = [at(e.x + dx * k), at(e.z + dz * k)];
    if (i < 0 || j < 0 || i >= BLOCKS || j >= BLOCKS) continue;
    const n = i * BLOCKS + j;
    if (n === last) continue;
    last = n;
    for (const b of slabs[n]) {
      let t0 = 0;
      /* Stops short, so a building never hides its own front. */
      let t1 = 1 - 1 / Math.max(2, long);
      if (Math.abs(dx) < 1e-6) {
        if (e.x < b.x1 || e.x > b.x2) continue;
      } else {
        const [a, c] = [(b.x1 - e.x) / dx, (b.x2 - e.x) / dx];
        t0 = Math.max(t0, Math.min(a, c));
        t1 = Math.min(t1, Math.max(a, c));
      }
      if (Math.abs(dz) < 1e-6) {
        if (e.z < b.z1 || e.z > b.z2) continue;
      } else {
        const [a, c] = [(b.z1 - e.z) / dz, (b.z2 - e.z) / dz];
        t0 = Math.max(t0, Math.min(a, c));
        t1 = Math.min(t1, Math.max(a, c));
      }
      if (t0 < t1 && Math.max(e.y + dy * t0, e.y + dy * t1) < b.top) return true;
    }
  }
  return false;
}

/** The blocks in sight, kept up to date a few lines at a time. */
export function createSight() {
  if (!built) build();
  const seen = new Float32Array(BLOCKS * BLOCKS);
  let clock = LINGER;
  let from: Eye | null = null;
  let near: number[] = [];
  let next = 0;
  let sorted = -1;
  return {
    /** Points on a block, for the check. */
    spots: (n: number) => spots[n],
    /** `reach` is how far the fog lets anyone see. */
    step(dt: number, eye: Eye, reach: number, lines = LINES) {
      clock += dt;
      /* Put down somewhere else: everything counts as seen until it has been looked at. */
      if (!from || Math.hypot(eye.x - from.x, eye.z - from.z) > 30) seen.fill(clock);
      from = { ...eye };
      if (clock - sorted > 0.5 || sorted < 0) {
        sorted = clock;
        near = [];
        for (let i = 0; i < BLOCKS; i++)
          for (let j = 0; j < BLOCKS; j++) {
            const d = Math.hypot(GRID_MIN + (i + 0.5) * CELL - eye.x, GRID_MIN + (j + 0.5) * CELL - eye.z);
            if (d < CLOSE + 25) seen[i * BLOCKS + j] = clock + 1;
            else if (d < reach + 46) near.push(i * BLOCKS + j);
          }
      }
      /* The camera hangs around the rider, so the lines start from a small cloud of points. */
      let left = lines;
      for (let tries = near.length * 4; tries > 0 && left > 0; tries--) {
        next = (next + 1) % near.length;
        const n = near[next];
        if (clock - seen[n] < 0.4) continue;
        left--;
        const list = spots[n];
        const from2 = { x: eye.x + (Math.random() - 0.5) * 3, y: eye.y + Math.random() * 1.5, z: eye.z + (Math.random() - 0.5) * 3 };
        if (!hidden(from2, list[Math.floor(Math.random() * list.length)])) seen[n] = clock;
      }
    },
    /** Is anything between these edges in sight? */
    any(x1: number, x2: number, z1: number, z2: number): boolean {
      let yes = false;
      /* Outside the grid there is nothing to test. */
      if (at(x1) < 0 || at(z1) < 0 || at(x2) >= BLOCKS || at(z2) >= BLOCKS) return true;
      each(x1, x2, z1, z2, (n) => (yes ||= clock - seen[n] < LINGER));
      return yes;
    },
  };
}
