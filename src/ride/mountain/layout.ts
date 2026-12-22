import type { SurfaceKind } from "../city/layout";

/**
 * Highway 9 from Saratoga village up to Skyline, at full size: the road line from OpenStreetMap
 * and the hills from public elevation data, packed by scripts/geo/build_highway9.py. No three.js
 * here, so scripts/ride/check_physics.ts can ride it in Node.
 *
 * `s` is metres up the road from the village, `d` metres to the right of the centre line.
 */
export interface RoadSpot {
  s: number;
  d: number;
  i: number;
}
export interface SideRoad {
  s: number;
  name: string;
  yaw: number;
}
export interface Tree {
  x: number;
  z: number;
  y: number;
  /** Size and turn, and what it is. */
  k: number;
  yaw: number;
  kind: "redwood" | "oak";
  near: boolean;
}

/** Centre line to the edge of the pavement. */
export const HALF_WIDTH = 4.7;
/** Gravel beside the pavement. */
export const SHOULDER = 1.7;
/** Where the graded roadside has melted into the hill. */
export const VERGE = 16;
/** Further from the road than this is off the map. */
export const LIMIT = 27;
export const RAIL_AT = HALF_WIDTH + 1.15;
export const SECTION = 48;
const ease = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};

export function readMountain(buffer: ArrayBuffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as {
    step: number; n: number; cell: number; x0: number; z0: number; w: number; h: number; low: number; sea: number;
    bridges: [number, number][]; sides: SideRoad[];
  };
  const { step, n, cell, x0, z0, w, h, low, bridges, sides } = head;
  const road = new Float32Array(buffer.slice(4 + size, 4 + size + n * 12));
  const land = new Uint16Array(buffer.slice(4 + size + n * 12, 4 + size + n * 12 + w * h * 2));
  const length = (n - 1) * step;
  /* The lowest point of the road is zero, so nothing here looks like a tunnel to the ride. */
  let floor = Infinity;
  for (let i = 0; i < n; i++) floor = Math.min(floor, road[i * 3 + 2]);

  const at = (i: number, k: number) => road[Math.min(n - 1, Math.max(0, i)) * 3 + k];
  const X = (i: number) => at(i, 0);
  const Z = (i: number) => at(i, 1);
  const yaws = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const y = Math.atan2(X(i + 1) - X(i - 1), -(Z(i + 1) - Z(i - 1)));
    yaws[i] = i ? yaws[i - 1] + Math.atan2(Math.sin(y - yaws[i - 1]), Math.cos(y - yaws[i - 1])) : y;
  }
  /** One over the radius, positive to the right. */
  const bends = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -2; k <= 2; k++) sum += (yaws[Math.min(n - 1, Math.max(0, i + k + 1))] - yaws[Math.min(n - 1, Math.max(0, i + k - 1))]) / (2 * step);
    bends[i] = sum / 5;
  }
  const mix = (a: ArrayLike<number>, s: number) => {
    const u = Math.min(n - 1.001, Math.max(0, s / step));
    const i = Math.floor(u);
    return a[i] + (a[i + 1] - a[i]) * (u - i);
  };
  const yawAt = (s: number) => mix(yaws, s);
  const bendAt = (s: number) => mix(bends, s);
  const levelAt = (s: number) => {
    const u = Math.min(n - 1.001, Math.max(0, s / step));
    const i = Math.floor(u);
    return at(i, 2) + (at(i + 1, 2) - at(i, 2)) * (u - i) - floor;
  };
  const pointAt = (s: number, d = 0) => {
    const u = Math.min(n - 1.001, Math.max(0, s / step));
    const i = Math.floor(u);
    const yaw = yawAt(s);
    return { x: X(i) + (X(i + 1) - X(i)) * (u - i) + Math.cos(yaw) * d, z: Z(i) + (Z(i + 1) - Z(i)) * (u - i) + Math.sin(yaw) * d, yaw };
  };

  /* Road points by square, so finding the nearest one looks at a handful. */
  const BOX = 30;
  const boxes = new Map<number, number[]>();
  const boxOf = (x: number, z: number) => Math.floor((x - x0) / BOX) * 4096 + Math.floor((z - z0) / BOX);
  for (let i = 0; i < n; i++) {
    const key = boxOf(X(i), Z(i));
    const list = boxes.get(key);
    if (list) list.push(i);
    else boxes.set(key, [i]);
  }
  const project = (x: number, z: number, i: number): RoadSpot => {
    let best: RoadSpot = { s: 0, d: Infinity, i };
    for (const a of [Math.max(0, i - 1), Math.min(n - 2, i)]) {
      const [ex, ez] = [X(a + 1) - X(a), Z(a + 1) - Z(a)];
      const len2 = ex * ex + ez * ez || 1;
      const t = Math.min(1, Math.max(0, ((x - X(a)) * ex + (z - Z(a)) * ez) / len2));
      const [dx, dz] = [x - X(a) - ex * t, z - Z(a) - ez * t];
      const d = Math.hypot(dx, dz);
      if (d < Math.abs(best.d)) best = { s: (a + t) * step, d: d * Math.sign(dz * ex - dx * ez || 1), i: a };
    }
    return best;
  };
  /** The nearest piece of road, and the next nearest when a hairpin brings another leg close by. */
  const legs = (x: number, z: number): RoadSpot[] => {
    let [a, b] = [-1, -1];
    let [da, db] = [1e9, 1e9];
    const near: number[] = [];
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) near.push(...(boxes.get(boxOf(x + p * BOX, z + q * BOX)) ?? []));
    for (const i of near) {
      const d = (X(i) - x) ** 2 + (Z(i) - z) ** 2;
      if (d < da) [a, da] = [i, d];
    }
    if (a < 0) return [];
    for (const i of near) {
      if (Math.abs(i - a) * step < 70) continue;
      const d = (X(i) - x) ** 2 + (Z(i) - z) ** 2;
      if (d < db) [b, db] = [i, d];
    }
    return b < 0 ? [project(x, z, a)] : [project(x, z, a), project(x, z, b)];
  };
  const locate = (x: number, z: number): RoadSpot | null => legs(x, z)[0] ?? null;

  const raw = (i: number, j: number) => land[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))] / 10 + low - floor;
  const hill = (x: number, z: number) => {
    const [u, v] = [(x - x0) / cell, (z - z0) / cell];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    return (raw(i, j) * (1 - a) + raw(i + 1, j) * a) * (1 - b) + (raw(i, j + 1) * (1 - a) + raw(i + 1, j + 1) * a) * b;
  };
  /** Corners lean in, up to 5%. */
  const surfaceAcross = (spot: RoadSpot) => {
    const bank = Math.max(-0.05, Math.min(0.05, bendAt(spot.s) * 1.6));
    const flat = Math.max(-HALF_WIDTH - SHOULDER, Math.min(HALF_WIDTH + SHOULDER, spot.d));
    return levelAt(spot.s) - bank * flat;
  };
  const heightAt = (x: number, z: number): number => {
    let sum = 0;
    let weight = 0;
    let rest = 1;
    for (const leg of legs(x, z)) {
      const k = 1 - ease((Math.abs(leg.d) - HALF_WIDTH - SHOULDER) / (VERGE - HALF_WIDTH - SHOULDER));
      if (k <= 0) continue;
      const on = k > 0.9999;
      if (on) return surfaceAcross(leg);
      sum += surfaceAcross(leg) * k;
      weight += k;
      rest *= 1 - k;
    }
    if (!weight) return hill(x, z);
    /* Between two legs, each gets its share and the hill takes what is left. */
    return (sum / weight) * (1 - rest) + hill(x, z) * rest;
  };

  /* Guard rail where the hill drops away, never across a side road. */
  const rails: Record<"-1" | "1", Uint8Array> = { "-1": new Uint8Array(n), "1": new Uint8Array(n) };
  const onBridge = (s: number) => bridges.some(([a, b]) => s > a - 6 && s < b + 6);
  for (const side of [-1, 1] as const) {
    const need = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const p = pointAt(i * step, side * 17);
      need[i] = hill(p.x, p.z) < levelAt(i * step) - 4.5 || onBridge(i * step) ? 1 : 0;
    }
    const out = rails[String(side) as "1"];
    for (let i = 0; i < n; i++) {
      let near = 0;
      for (let k = -4; k <= 4; k++) near += need[Math.min(n - 1, Math.max(0, i + k))];
      out[i] = near >= 5 || onBridge(i * step) ? 1 : 0;
      if (!onBridge(i * step) && sides.some((r) => Math.abs(r.s - i * step) < 14)) out[i] = 0;
    }
  }
  const railAt = (s: number, side: number) => rails[side < 0 ? "-1" : "1"][Math.round(Math.min(length, Math.max(0, s)) / step)] === 1;

  const collides = (x: number, z: number, r: number): boolean => {
    const spot = locate(x, z);
    if (!spot) return true;
    const a = Math.abs(spot.d);
    return a > RAIL_AT - 0.12 - r && a < RAIL_AT + 0.12 + r && railAt(spot.s, spot.d);
  };
  /** Off the end of the road, or too far down the hill to ride back. */
  const outOfBounds = (x: number, z: number): boolean => {
    const spot = locate(x, z);
    if (!spot || Math.abs(spot.d) > LIMIT) return true;
    for (const [end, dir] of [[0, -1], [length, 1]] as const) {
      const p = pointAt(end);
      if (Math.hypot(x - p.x, z - p.z) < LIMIT && ((x - p.x) * Math.sin(p.yaw) - (z - p.z) * Math.cos(p.yaw)) * dir > -1) return true;
    }
    return false;
  };
  const surfaceAt = (x: number, z: number): SurfaceKind => {
    const a = Math.abs(locate(x, z)?.d ?? 99);
    return a <= HALF_WIDTH + 0.1 ? "road" : a < HALF_WIDTH + SHOULDER + 0.6 ? "dirt" : "grass";
  };

  /* The forest, worked out one stretch at a time and always the same. */
  const forest = new Map<number, Tree[]>();
  const treesIn = (section: number): Tree[] => {
    const have = forest.get(section);
    if (have) return have;
    let seed = (Math.imul(section + 11, 0x9e3779b9) >>> 0) || 1;
    const rand = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    const out: Tree[] = [];
    /* Redwoods crowd the creek at the bottom, oaks take the drier slopes near the top. */
    const up = (section * SECTION) / length;
    const wet = up < 0.62 ? 0.72 : 0.72 - (up - 0.62) * 1.3;
    for (let t = 0; t < 46; t++) {
      const s = (section + rand()) * SECTION;
      const side = rand() < 0.5 ? -1 : 1;
      const d = HALF_WIDTH + 3.4 + rand() ** 1.5 * 62;
      const redwood = rand() < wet;
      const [k, yaw] = [0.7 + rand() * 0.75, rand() * 6.283];
      if (s > length - 4 || s < 4 || sides.some((r) => Math.abs(r.s - s) < 9 && d < 26)) continue;
      if (section < 6 && d < 16) continue;
      const p = pointAt(s, side * d);
      /* Never on the road's other leg. */
      if (legs(p.x, p.z).some((q) => Math.abs(q.d) < HALF_WIDTH + 2.9)) continue;
      out.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), k, yaw, kind: redwood ? "redwood" : "oak", near: d < 24 });
    }
    forest.set(section, out);
    if (forest.size > 90) forest.delete(forest.keys().next().value as number);
    return out;
  };
  const trunkOf = (t: Tree) => (t.kind === "redwood" ? 0.5 * t.k : 0.24 * t.k);

  /** A safe speed for the bend at `s`, m/s: what an advisory sign is based on. */
  const bendSpeed = (s: number) => Math.min(20, Math.sqrt(3.1 / Math.max(1e-3, Math.abs(bendAt(s)))));
  const placeAt = (s: number): string => {
    let name = "Saratoga village";
    for (const r of sides) if (r.s > 1500 && r.s < s + 40 && r.s < length - 100) name = r.name;
    return s > length - 160 ? "Skyline" : name;
  };
  /** Feet above the sea. */
  const feetAt = (s: number) => (head.sea + levelAt(s) + floor) * 3.28084;

  return {
    length, step, count: n, sides, bridges, pointAt, yawAt, bendAt, levelAt, locate, legs, hill, heightAt, railAt, onBridge, collides, outOfBounds, surfaceAt,
    treesIn, trunkOf, bendSpeed, placeAt, feetAt,
    bounds: { minX: x0, maxX: x0 + w * cell, minZ: z0, maxZ: z0 + h * cell },
  };
}
export type Mountain = ReturnType<typeof readMountain>;
export const MOUNTAIN_FILE = "/ride/highway9.bin";

/** Where a timed run can begin. All but the last climb to Skyline; that one runs down to the village. */
export const STARTS = ["village", "sanborn", "gulch", "skyline"] as const;
export type StartId = (typeof STARTS)[number];
const START_AT: Record<StartId, number> = { village: 14, sanborn: 4060, gulch: 6790, skyline: -14 };
export const goesDown = (id: StartId) => id === "skyline";
/** In the right-hand lane, pointing the way the run goes. */
export function startOf(m: Mountain, id: StartId) {
  const down = goesDown(id);
  const at = START_AT[id] < 0 ? m.length + START_AT[id] : START_AT[id];
  const p = m.pointAt(at, down ? -2.35 : 2.35);
  return { x: p.x, z: p.z, yaw: down ? p.yaw + Math.PI : p.yaw };
}
export interface Climb {
  start: StartId;
  phase: "ready" | "run" | "done";
  time: number;
  /** Metres left to the far end. */
  left: number;
  topMps: number;
}
export const newClimb = (m: Mountain, start: StartId): Climb => ({ start, phase: "ready", time: 0, left: m.length - Math.abs(START_AT[start]), topMps: 0 });
/** The clock starts when the bike does and stops at the far end. */
export function stepClimb(c: Climb, m: Mountain, x: number, z: number, speed: number, dt: number): "finish" | null {
  const spot = m.locate(x, z);
  if (spot) c.left = Math.max(0, (goesDown(c.start) ? spot.s : m.length - spot.s) - 26);
  if (c.phase === "ready" && speed > 0.6) c.phase = "run";
  if (c.phase !== "run") return null;
  c.time += dt;
  c.topMps = Math.max(c.topMps, speed);
  if (c.left > 0) return null;
  c.phase = "done";
  return "finish";
}
