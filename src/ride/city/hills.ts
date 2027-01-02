/**
 * The country round the city: green hills with footpaths, closed in by tall cliffs. Plain numbers, no drawing, and the
 * heights are read off the same triangles that `freeRoam.ts` draws, so nobody sinks into a slope.
 */

/** Where the hills start, how far they are drawn, and the size of their squares. */
export const HILLS_FROM = 780;
export const HILLS_TO = 1080;
export const CELL = 10;
/** Distance past `HILLS_FROM` where the cliffs start to rise, and how long they take. */
const CLIFF = 190;
const RISE = 70;

const mix = (a: number, b: number, c: number): number => {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return x - Math.floor(x);
};
const ease = (t: number) => ((c) => c * c * (3 - 2 * c))(Math.min(1, Math.max(0, t)));
/** How far outside the streets a point is. Zero or less is the city. */
export const outBy = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(z)) - HILLS_FROM;
const wave = (x: number, z: number) => Math.sin(x / 47 + Math.sin(z / 71) * 1.3) + Math.sin(z / 53 + Math.sin(x / 83) * 1.4) + 0.6 * Math.sin((x + z) / 29);
/** 0 in the hills, 1 at the top of the cliffs. The foot of them wanders in and out. */
export const cliffAt = (x: number, z: number): number => ease((outBy(x, z) - CLIFF - 14 * Math.sin(x / 61) - 14 * Math.sin(z / 57)) / RISE);

const raw = (i: number, j: number): number => {
  const [x, z] = [i * CELL, j * CELL];
  const out = outBy(x, z);
  if (out <= 0) return 0;
  const cliff = cliffAt(x, z);
  const hills = ease(out / 70) * (5.5 + wave(x, z) * 2.6);
  return hills + cliff * (78 + 16 * wave(x * 1.7, z * 1.7) + 9 * (mix(i, j, 3) - 0.5)) * (0.35 + 0.65 * cliff);
};
const known = new Map<number, number>();
/** The height of one corner of the squares. */
export const corner = (i: number, j: number): number => {
  const key = (i + 200) * 1000 + j + 200;
  let y = known.get(key);
  if (y === undefined) known.set(key, (y = raw(i, j)));
  return y;
};
export function hillHeight(x: number, z: number): number {
  if (outBy(x, z) <= 0) return 0;
  const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
  const [u, v] = [x / CELL - i, z / CELL - j];
  const [b, c] = [corner(i + 1, j), corner(i, j + 1)];
  if (u + v < 1) return ((a) => a + u * (b - a) + v * (c - a))(corner(i, j));
  return ((d) => d + (1 - u) * (c - d) + (1 - v) * (b - d))(corner(i + 1, j + 1));
}

/** One path all the way round through the hills, and short ones up to it from the streets. */
const RING = 95;
const wander = (t: number) => 26 * Math.cos(t / 88) + 11 * Math.cos(t / 37);
const SPURS = [-576, -192, 192, 576];
const PATH = 1.3;
const spurAt = (at: number, out: number) => at + 9 * Math.sin(out / 21) * ease(out / 30);
/** Metres from the edge of the nearest path. Under zero is on it. */
export function pathGap(x: number, z: number): number {
  const out = outBy(x, z);
  if (out < 0 || out > CLIFF) return 99;
  const alongX = Math.abs(z) >= Math.abs(x);
  const t = alongX ? x : z;
  let gap = Math.abs(out - RING - wander(t));
  for (const s of SPURS) if (out < RING + wander(s) + 2) gap = Math.min(gap, Math.abs(t - spurAt(s, out)));
  return gap - PATH;
}
/** The paths as lines to draw, in short steps. */
export function paths(): [number, number][][] {
  const lines: [number, number][][] = [];
  const put = (side: number, t: number, out: number): [number, number] => {
    const e = HILLS_FROM + out;
    return side === 0 ? [t, -e] : side === 1 ? [e, t] : side === 2 ? [t, e] : [-e, t];
  };
  for (let side = 0; side < 4; side++) {
    const round: [number, number][] = [];
    for (let t = -900; t <= 900; t += 2.5) {
      const out = RING + wander(t);
      if (Math.abs(t) <= HILLS_FROM + out) round.push(put(side, t, out));
    }
    lines.push(round);
    for (const s of SPURS) {
      const up: [number, number][] = [];
      for (let out = -2; out <= RING + wander(s); out += 2.5) up.push(put(side, spurAt(s, Math.max(0, out)), out));
      lines.push(up);
    }
  }
  return lines;
}

export interface HillTree {
  x: number;
  z: number;
  scale: number;
  pick: number;
}
/** Trees in loose groups, off the paths and below the cliffs. */
export function hillTrees(): HillTree[] {
  const out: HillTree[] = [];
  const S = 17;
  const n = Math.ceil(HILLS_TO / S);
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) {
      const [x, z] = [(i + mix(i, j, 1) * 0.8) * S, (j + mix(i, j, 2) * 0.8) * S];
      if (outBy(x, z) < 9 || cliffAt(x, z) > 0.12 || pathGap(x, z) < 2.4) continue;
      if (mix(i, j, 4) > 0.3 + 0.28 * Math.sin(x / 63) * Math.sin(z / 59)) continue;
      out.push({ x, z, scale: 0.75 + mix(i, j, 5) * 0.7, pick: mix(i, j, 6) });
    }
  return out;
}
