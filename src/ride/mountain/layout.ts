import { createTrails } from "../trails";
import { TRAILS } from "./trails";
import { shopRoof, steadRoof } from "../roofs";
import { footprints, inStead, isFarm, STEAD_HALF, type Stead } from "../steads";
import type { SurfaceKind } from "../city/layout";
import { growWild, shoreOf } from "./wild";

/**
 * Big Basin Way (Highway 236) from Waterman Gap to the park headquarters, at full size: the road
 * line from OpenStreetMap and the hills from public elevation data, packed by
 * scripts/geo/build_big_basin.py. No three.js here, so scripts/ride/check_physics.ts can ride it
 * in Node.
 *
 * `s` is metres along the road from Waterman Gap, `d` metres to the right of the centre line.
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
  kind: "redwood" | "oak" | "rock";
  near: boolean;
  /** One of the big ones lining the road, whose boughs meet over it. */
  wide?: boolean;
}

/** Pieces each stretch between two points of the file is cut into, so bends are round. */
const FINER = 4;
/** Centre line to the edge of the pavement. */
export const HALF_WIDTH = 4.4;
/** Sideways grip on the mountain, m/s²: below about 16 mph the bike turns as it does everywhere else,
    and only a bend taken much too fast runs wide. */
export const SIDE_GRIP = 13;
/** The suspension keeps the tyres on the ground until it drops away faster than this, m/s. */
export const HUG = 2.2;
/** Middle of a lane. */
export const LANE = 2.1;
/** Sand beside the pavement, before the plants. */
export const SHOULDER = 2.3;
/** Where the graded roadside has melted into the hill. */
export const VERGE = 17;
/** How far off the road the map goes: about 100 m each way. */
const LIMIT = 100;
/** Past either end of the road there is only this much. */
const PAST_END = 27;
/** The cliffs round the valley: how far from the road they start, the same in front of a viewpoint, how wide and tall the face is, and the strip along the edge of the map. */
const RIM = { from: 270, view: 620, wide: 95, tall: 125, edge: 130 };
/** One square of the hills, metres, and how far apart the trees out there stand. */
export const WILD = 192;
const EVERY = 16;
/** The drawn ground is a mesh of this size, and the bike rides on exactly that mesh. */
export const GRID = 6;
/** Where the sand ends: signs stand just past it. */
export const EDGE_AT = HALF_WIDTH + SHOULDER - 0.15;
export const SECTION = 48;
/** The viewpoints: a straight, level lot beside the road where the hill falls away and the valley is
    open. Found by checking the sight lines over the real hills. Metres along the road, and the side. */
export const VIEWS: [number, 1 | -1][] = [[1930, 1], [2800, -1], [3910, -1], [5810, -1], [8090, -1], [9650, 1], [11550, 1]];
/** The viewpoint by Via Paloma, over the big lake: how far past the wall its middle is, how big it is, and how far below. */
export const LAKE_VIEW = { s: 2800, side: -1, out: 205, r: 118, below: 26, shore: 62 };
/** How deep the dips in the road are. */
const ROLL = 2;
/** Half as long as it is, how far out it reaches past the gravel, and the taper at each end. */
export const LOT = { half: 21, deep: 13, ramp: 14 };
/** Level ground beside the road for the town at the start and the road works after it: metres along, how far out past the gravel. */
export const TOWN = { to: 148, ramp: 24, deep: 12, front: 12.4 };
export const WORKS = { from: 226, to: 290, ramp: 16, side: -1, deep: 12 };
/** A building: where the middle of its front is, which way is into it, its size and look, and which of the town's signs it carries. */
export interface Building { x: number; y: number; z: number; ix: number; iz: number; wide: number; deep: number; tall: number; look: number; sign: number; kind: "shop" | "home" | "church" }
/** Along Main Street: metres along, side, width, height, look, sign, how far from the road, depth. */
const MAIN: [number, number, number, number, number, number, number?, number?][] = [
  [20, 1, 13, 7.4, 1, 1], [38.5, 1, 22, 6, 0, 0], [55.3, 1, 10.5, 5.2, 2, 2], [80, 1, 16, 7.6, 3, 3], [97, 1, 16, 5.6, 4, 4], [114, 1, 16, 7.4, 1, 8], [131.5, 1, 17, 5.8, 5, 5],
  [41, -1, 12, 3.6, 6, 6, 21.4, 4], [86, -1, 38, 3.9, 7, 7, 16.4, 8.5], [116, -1, 16, 6.2, 5, 9], [134, -1, 17, 5.4, 2, 10],
];
/** Round the block, measured from the corner at the start: along Main Street, out from it, the way into the building, width, depth, height, look, sign. */
const BLOCK: [number, number, "a+" | "a-" | "r+" | "r-", number, number, number, number, number, Building["kind"]?][] = [
  [-14.6, -19, "a-", 16, 8, 7.4, 1, 11], [-14.6, 0, "a-", 20, 8, 5.6, 4, 12], [-14.6, 19, "a-", 16, 8, 5.4, 3, 13], [-14.6, 38, "a-", 15, 8, 5.2, 5, 14], [-14.6, 56, "a-", 12, 8, 3.1, 2, 0, "home"],
  [-1.4, 37, "a+", 13, 9, 5.4, 4, 15], [-1.4, 53, "a+", 11, 8, 3.1, 5, 0, "home"],
  [13, 62.4, "r-", 10, 8, 3.1, 1, 0, "home"], [28, 62.4, "r-", 10.5, 8, 3.1, 4, 0, "home"], [43, 62.4, "r-", 10, 8, 3.1, 2, 0, "home"],
  [3, 74.5, "r+", 10, 8, 3.1, 3, 0, "home"], [22, 74.5, "r+", 9, 13, 4.6, 6, 0, "church"], [41, 74.5, "r+", 11, 8, 3.1, 5, 0, "home"], [58, 74.5, "r+", 14, 9, 5.8, 0, 16],
  [60.2, 37, "a-", 13, 8.5, 5.4, 2, 17], [60.2, 52, "a-", 10, 8, 3.1, 3, 0, "home"],
  [71.2, 38, "a+", 14, 8.5, 5.6, 3, 18], [71.2, 54, "a+", 10, 8, 3.1, 1, 0, "home"], [71.2, 68, "a+", 10, 8, 3.1, 4, 0, "home"],
];
/** Farms and houses along the climb, where the ground is close to level: metres along, side, what. */
export const STEADS: [s: number, side: 1 | -1, kind: Stead][] = [
  [780, 1, "cabin"], [1560, 1, "house"], [2100, 1, "shed"], [3340, -1, "house"], [4040, -1, "cows"], [4800, 1, "cabin"], [5260, 1, "vines"], [6250, -1, "house"], [6600, -1, "shed"], [6870, 1, "cabin"],
  [8860, -1, "house"], [9480, -1, "hay"], [10050, 1, "cabin"], [10620, 1, "rows"], [11240, -1, "house"], [11990, 1, "shed"], [12270, -1, "cabin"],
];
/** How far from the middle of the road their fronts stand. */
export const STEAD_FRONT = 13;
/** The streets round it, from and to, with their sidewalks. */
type Patch = [a0: number, a1: number, r0: number, r1: number];
export const STREETS: { a0: number; a1: number; r0: number; r1: number; walks: Patch[] }[] = [
  { a0: -12.2, a1: 0.5, r0: -36, r1: 78, walks: [[-14.6, -12.2, -36, 78], [-1.4, 0.4, 12, 64.2]] },
  { a0: 62, a1: 69.4, r0: 10.5, r1: 71.8, walks: [[60.2, 62, 19, 64.2], [69.4, 71.2, 19, 71.8]] },
  { a0: 0, a1: 69.4, r0: 64.2, r1: 71.8, walks: [[0.5, 62, 62.4, 64.2], [0, 69.4, 71.8, 73.6]] },
];
/** The land levelled for the block, and how far out it takes to meet the hill again. */
const PLAIN: Patch[] = [[-25, 84, -2, 90], [-25, 150, -42, 27]];
const PLAIN_EDGE = 28;
/** The gas station's forecourt and the market's lot, and the mouth of the side street, where there is no sidewalk. */
export const OPEN: [from: number, to: number, side: 1 | -1][] = [[24, 58, -1], [68, 105, -1], [60.5, 72, 1]];
export interface Lot {
  s: number;
  side: 1 | -1;
  /** The middle of its outer wall. */
  x: number;
  y: number;
  z: number;
}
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
  const { cell, x0, z0, w, h, low, bridges, sides } = head;
  const rough = new Float32Array(buffer.slice(4 + size, 4 + size + head.n * 12));
  const land = new Uint16Array(buffer.slice(4 + size + head.n * 12, 4 + size + head.n * 12 + w * h * 2));
  /* The file has a point every few meters. A curve through them (Catmull-Rom) turns the corners into bends. */
  const step = head.step / FINER;
  const n = (head.n - 1) * FINER + 1;
  const road = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [j, t] = [Math.floor(i / FINER), (i % FINER) / FINER];
    for (let k = 0; k < 3; k++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map((o) => rough[Math.min(head.n - 1, Math.max(0, j + o)) * 3 + k]);
      road[i * 3 + k] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    }
  }
  const length = (n - 1) * step;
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
    for (let k = -2; k <= 2; k++) sum += (yaws[Math.min(n - 1, Math.max(0, i + (k + 1) * FINER))] - yaws[Math.min(n - 1, Math.max(0, i + (k - 1) * FINER))]) / (2 * head.step);
    bends[i] = sum / 5;
  }
  /* The map's heights are smoothed over hundreds of meters. The dips and crests you feel on the real road are put back:
     level at both ends, beside the overlooks, over the creeks, at the side roads, round tight bends and where the road doubles back beside itself. */
  const calm = (s: number): number => {
    let k = Math.min(ease((s - 70) / 90), ease((length - 70 - s) / 90), 1 - ease((Math.abs(bends[Math.round(s / step)]) - 0.025) / 0.035));
    for (const [v] of VIEWS) k = Math.min(k, ease((Math.abs(s - v) - LOT.half - LOT.ramp - 8) / 70));
    for (const [a, b] of bridges) k = Math.min(k, ease((Math.max(a - s, s - b) - 12) / 50));
    for (const r of sides) k = Math.min(k, ease((Math.abs(s - r.s) - 16) / 50));
    return k;
  };
  const keep = new Float32Array(n);
  const dips = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    keep[i] = calm(i * step);
    for (let j = 0; j < n && keep[i] > 0; j += FINER) if (Math.abs(j - i) * step > 90) keep[i] = Math.min(keep[i], ease((Math.hypot(road[j * 3] - road[i * 3], road[j * 3 + 1] - road[i * 3 + 1]) - 26) / 30));
  }
  /* Eased in and out along the road, so the dips never start with a jolt. */
  const reach = Math.round(24 / step);
  for (let i = 0; i < n; i++) {
    const s = i * step;
    let k = 0;
    for (let j = -reach; j <= reach; j++) k += (keep[Math.min(n - 1, Math.max(0, i + j))] * (1 + Math.cos((Math.PI * j) / (reach + 1)))) / (2 * reach + 2);
    road[i * 3 + 2] += dips[i] = k * ROLL * (Math.sin(s / 27) + 0.65 * Math.sin(s / 17.3 + 1.1) + 0.8 * Math.sin(s / 61 + 2));
  }
  /* The lowest point of the road is zero, so nothing here looks like a tunnel to the ride. */
  let floor = Infinity;
  for (let i = 0; i < n; i++) floor = Math.min(floor, road[i * 3 + 2]);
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
    /* Asked hundreds of times a frame, so it makes one object, at the end. */
    let s = 0;
    let d = Infinity;
    let at = i;
    const to = Math.min(n - 2, i);
    for (let a = Math.max(0, i - 1); a <= to; a++) {
      const ex = X(a + 1) - X(a);
      const ez = Z(a + 1) - Z(a);
      const t = Math.min(1, Math.max(0, ((x - X(a)) * ex + (z - Z(a)) * ez) / (ex * ex + ez * ez || 1)));
      const dx = x - X(a) - ex * t;
      const dz = z - Z(a) - ez * t;
      const gap = Math.hypot(dx, dz);
      if (gap >= Math.abs(d)) continue;
      s = (a + t) * step;
      d = gap * Math.sign(dz * ex - dx * ez || 1);
      at = a;
    }
    /* The road is a chain of straight pieces. Square to each piece, the inside of a bend would jump
       forward at every joint and leave a small step in the pavement, so settle on the spot whose own
       crossways line, which turns smoothly, runs through here. */
    if (Math.abs(d) < VERGE)
      for (let k = 0; k < 4; k++) {
        const room = 1 - d * bendAt(s);
        if (room < 0.3) break;
        const u = Math.min(n - 1.001, Math.max(0, s / step));
        const j = Math.floor(u);
        const yaw = yawAt(s);
        const dx = x - (X(j) + (X(j + 1) - X(j)) * (u - j));
        const dz = z - (Z(j) + (Z(j + 1) - Z(j)) * (u - j));
        const fx = Math.sin(yaw);
        const fz = -Math.cos(yaw);
        s = Math.min(length, Math.max(0, s + (dx * fx + dz * fz) / room));
        d = dz * fx - dx * fz;
        at = Math.min(n - 2, Math.floor(s / step));
      }
    return { s, d, i: at };
  };
  /** The nearest road point in the squares around, leaving out those within 36 m of `not` along the road. */
  const nearest = (x: number, z: number, not: number): number => {
    let a = -1;
    let da = 1e9;
    for (let p = -1; p <= 1; p++)
      for (let q = -1; q <= 1; q++) {
        const list = boxes.get(boxOf(x + p * BOX, z + q * BOX));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const i = list[k];
          if (not >= 0 && Math.abs(i - not) * step < 36) continue;
          const d = (X(i) - x) ** 2 + (Z(i) - z) ** 2;
          if (d < da) {
            a = i;
            da = d;
          }
        }
      }
    return a;
  };
  /** The nearest piece of road, and the next nearest when a hairpin brings another leg close by. */
  const legs = (x: number, z: number): RoadSpot[] => {
    const a = nearest(x, z, -1);
    if (a < 0) return [];
    const b = nearest(x, z, a);
    return b < 0 ? [project(x, z, a)] : [project(x, z, a), project(x, z, b)];
  };
  /** Road points in the squares within `m` metres. */
  const around = (x: number, z: number, m: number): number[] => {
    const out: number[] = [];
    const reach = Math.ceil(m / BOX);
    for (let p = -reach; p <= reach; p++) for (let q = -reach; q <= reach; q++) out.push(...(boxes.get(boxOf(x + p * BOX, z + q * BOX)) ?? []));
    return out;
  };
  /* The road point nearest to each square of the land, handed from square to square in two passes. Anywhere on the map knows its way back. */
  const home = new Int32Array(w * h).fill(-1);
  for (let i = 0; i < n; i++) {
    const [p, q] = [Math.round((X(i) - x0) / cell), Math.round((Z(i) - z0) / cell)];
    if (p >= 0 && q >= 0 && p < w && q < h) home[q * w + p] = i;
  }
  const gapTo = (i: number, x: number, z: number) => (i < 0 ? Infinity : Math.hypot(X(i) - x, Z(i) - z));
  for (const way of [1, -1])
    for (let k = way > 0 ? 0 : w * h - 1; k >= 0 && k < w * h; k += way) {
      const [p, q] = [k % w, Math.floor(k / w)];
      const [x, z] = [x0 + p * cell, z0 + q * cell];
      let best = gapTo(home[k], x, z);
      for (const [a, b] of [[-1, 0], [-1, -1], [0, -1], [1, -1]]) {
        const [i, j] = [p + a * way, q + b * way];
        if (i < 0 || j < 0 || i >= w || j >= h) continue;
        const d = gapTo(home[j * w + i], x, z);
        if (d < best) [best, home[k]] = [d, home[j * w + i]];
      }
    }
  /** The nearest piece of road, however far off it is. */
  const locate = (x: number, z: number): RoadSpot => {
    const close = legs(x, z)[0];
    if (close && Math.abs(close.d) <= BOX) return close;
    const [p, q] = [Math.min(w - 2, Math.max(0, Math.floor((x - x0) / cell))), Math.min(h - 2, Math.max(0, Math.floor((z - z0) / cell)))];
    let [a, da] = [0, Infinity];
    for (const k of [q * w + p, q * w + p + 1, (q + 1) * w + p, (q + 1) * w + p + 1])
      for (let i = Math.max(0, home[k] - 8); i <= Math.min(n - 1, home[k] + 8); i++) {
        const d = (X(i) - x) ** 2 + (Z(i) - z) ** 2;
        if (d < da) [a, da] = [i, d];
      }
    return project(x, z, a);
  };

  const lakeAt = pointAt(LAKE_VIEW.s, LAKE_VIEW.side * (HALF_WIDTH + SHOULDER + LOT.deep + LAKE_VIEW.out));
  const big = { x: lakeAt.x, z: lakeAt.z, r: LAKE_VIEW.r, y: levelAt(LAKE_VIEW.s) - LAKE_VIEW.below, shore: LAKE_VIEW.shore };
  /* The valley ends in cliffs, well back from the road, further back in front of a viewpoint and behind the big lake. 0 is the real land, 1 the top of them. */
  const rim = new Float32Array(w * h);
  const looks = VIEWS.map(([s, side]) => ((p) => ({ x: p.x, z: p.z, fx: Math.cos(p.yaw) * side, fz: Math.sin(p.yaw) * side }))(pointAt(s, 0)));
  for (let k = 0; k < w * h; k++) {
    const [p, q] = [k % w, Math.floor(k / w)];
    const [x, z] = [x0 + p * cell, z0 + q * cell];
    const gap = gapTo(home[k], x, z);
    if (gap < RIM.from) continue;
    let from = RIM.from + 12 * Math.sin(x / 61) + 10 * Math.sin(z / 47 + 1);
    for (const v of looks) {
      const far = Math.hypot(x - v.x, z - v.z) || 1;
      from = Math.max(from, RIM.from + (RIM.view - RIM.from) * ease((((x - v.x) * v.fx + (z - v.z) * v.fz) / far - 0.5) / 0.3) * ease((RIM.view + 250 - far) / 100));
    }
    const edge = Math.min(p, q, w - 1 - p, h - 1 - q) * cell;
    const lake = ease((Math.hypot(x - big.x, z - big.z) - big.r - big.shore - 40) / 60);
    rim[k] = Math.max(ease((gap - from) / RIM.wide) * lake, ease((RIM.edge - edge) / RIM.wide));
  }
  const rimAt = (x: number, z: number): number => {
    const [u, v] = [(x - x0) / cell, (z - z0) / cell];
    if (u < 0 || v < 0 || u > w - 1 || v > h - 1) return 1;
    const [i, j] = [Math.min(w - 2, Math.floor(u)), Math.min(h - 2, Math.floor(v))];
    const [a, b, k] = [u - i, v - j, j * w + i];
    return (rim[k] * (1 - a) + rim[k + 1] * a) * (1 - b) + (rim[k + w] * (1 - a) + rim[k + w + 1] * a) * b;
  };
  const raw = (i: number, j: number) => {
    const [p, q] = [Math.min(w - 1, Math.max(0, i)), Math.min(h - 1, Math.max(0, j))];
    const up = rim[q * w + p];
    /* A broken crest, so it reads as a ridge and not a wall. */
    return land[q * w + p] / 10 + low - floor + (up && up * RIM.tall * (1 + 0.16 * Math.sin(p * 1.9 + q * 0.7) + 0.14 * Math.sin(q * 1.3 - p * 0.9)));
  };
  const hill = (x: number, z: number) => {
    const [u, v] = [(x - x0) / cell, (z - z0) / cell];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    /* The ground beside a dip goes down with it, so the bank is no steeper than it was. */
    const by = legs(x, z)[0];
    const near = by ? dips[Math.round(Math.min(length, Math.max(0, by.s)) / step)] * (1 - ease((Math.abs(by.d) - HALF_WIDTH) / 24)) : 0;
    return (raw(i, j) * (1 - a) + raw(i + 1, j) * a) * (1 - b) + (raw(i, j + 1) * (1 - a) + raw(i + 1, j + 1) * a) * b + near;
  };
  const grown = growWild({ length, pointAt, hill, big, roadGap: (x, z) => Math.abs(locate(x, z).d) });
  const trails = createTrails(TRAILS);
  /** The bench at the top of each trail, turned to face the longest drop, or null where a trail has none. */
  const rests = trails.lines.map(({ top }) => {
    if (!top) return null;
    const falls = Array.from({ length: 16 }, (_, k) => (k / 16) * 6.28318).map((yaw) => ({ yaw, low: [30, 60, 100, 140].reduce((sum, m) => sum + hill(top.x + Math.sin(yaw) * m, top.z - Math.cos(yaw) * m), 0) }));
    const { yaw } = falls.reduce((a, b) => (b.low < a.low ? b : a));
    const [x, z] = [top.x + Math.sin(yaw) * 1.7, top.z - Math.cos(yaw) * 1.7];
    return { x, z, yaw, y: hill(x, z) };
  });
  /** Nothing grows in the water, on its banks or on a trail. */
  const wild = { ...grown, bare: (x: number, z: number) => grown.bare(x, z) || trails.gap(x, z) < 2.6 };
  /* The town's own corner: where its streets are laid out from. */
  const start = pointAt(0);
  const [sn0, cs0] = [Math.sin(start.yaw), Math.cos(start.yaw)];
  const corner0 = {
    yaw: start.yaw,
    at: (a: number, r: number) => ({ x: start.x + sn0 * a + cs0 * r, z: start.z - cs0 * a + sn0 * r }),
    from: (x: number, z: number) => ({ a: (x - start.x) * sn0 - (z - start.z) * cs0, r: (x - start.x) * cs0 + (z - start.z) * sn0 }),
  };
  /** 1 on the town's level ground, fading to 0 where the hill takes over. */
  const plainAt = (x: number, z: number, pad = 0): number => {
    if (Math.abs(x - start.x) + Math.abs(z - start.z) > 320) return 0;
    const { a, r } = corner0.from(x, z);
    let gap = 1e9;
    for (const [a0, a1, r0, r1] of PLAIN) gap = Math.min(gap, Math.hypot(Math.max(0, a0 - a, a - a1), Math.max(0, r0 - r, r - r1)));
    return 1 - ease((gap - pad) / PLAIN_EDGE);
  };
  const steads = STEADS.map(([s, side, kind]) => {
    const p = pointAt(s, 0);
    const [sn, cs] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    return {
      kind, side, x: p.x, z: p.z, yaw: p.yaw, level: levelAt(s), half: isFarm(kind) ? STEAD_HALF.farm : STEAD_HALF.home, deep: isFarm(kind) ? 44 : 13,
      /** Along the road, and back from the line of the fronts. */
      from: (x: number, z: number) => ({ a: (x - p.x) * sn - (z - p.z) * cs, r: ((x - p.x) * cs + (z - p.z) * sn) * side - STEAD_FRONT }),
      at: (a: number, r: number) => ((d) => ({ x: p.x + sn * a + cs * d, z: p.z - cs * a + sn * d }))((r + STEAD_FRONT) * side),
    };
  });
  /** The farm or house whose level ground this is, and how level: 1 on it, 0 where the hill takes over. */
  const steadAt = (x: number, z: number, pad = 0) => {
    for (const q of steads) {
      if (Math.abs(x - q.x) + Math.abs(z - q.z) > 190) continue;
      const { a, r } = q.from(x, z);
      const k = 1 - ease((Math.hypot(Math.max(0, Math.abs(a) - q.half), Math.max(0, -6 - r, r - q.deep)) - pad) / 30);
      if (k > 0) return { q, k, a, r };
    }
    return null;
  };
  const plainLevel = (x: number, z: number) => levelAt(Math.min(150, Math.max(0, corner0.from(x, z).a)));
  /* The land at each corner of the ground mesh, kept because a ride asks for the same few again and again. */
  const corners = new Map<number, number>();
  const corner = (i: number, j: number): number => {
    const key = (i + 32768) * 65536 + j + 32768;
    let y = corners.get(key);
    if (y === undefined) {
      if (corners.size > 60000) corners.clear();
      y = wild.land(i * GRID, j * GRID);
      const flat = plainAt(i * GRID, j * GRID);
      if (flat > 0) y += (plainLevel(i * GRID, j * GRID) - y) * flat;
      const own = steadAt(i * GRID, j * GRID);
      if (own) y += (own.q.level - y) * own.k;
      corners.set(key, y);
    }
    return y;
  };
  /** The ground away from the road, triangle for triangle as it is drawn. */
  const land2 = (x: number, z: number): number => {
    const [u, v] = [x / GRID, z / GRID];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    const [p, q] = [corner(i + 1, j), corner(i, j + 1)];
    if (a + b <= 1) {
      const o = corner(i, j);
      return o + (p - o) * a + (q - o) * b;
    }
    const o = corner(i + 1, j + 1);
    return o + (q - o) * (1 - a) + (p - o) * (1 - b);
  };
  /** Corners lean in, up to 5%. */
  const surfaceAcross = (spot: RoadSpot) => {
    const bank = Math.max(-0.05, Math.min(0.05, bendAt(spot.s) * 1.6));
    const flat = Math.max(-HALF_WIDTH - SHOULDER, Math.min(HALF_WIDTH + SHOULDER, spot.d));
    return levelAt(spot.s) - bank * flat;
  };
  /** How much further than the gravel the level ground reaches here, for a viewpoint. */
  const lotAt = (s: number, side: number): number => {
    for (const [at, to] of VIEWS) if (to === Math.sign(side) && Math.abs(s - at) < LOT.half + LOT.ramp) return LOT.deep * (1 - ease((Math.abs(s - at) - LOT.half) / LOT.ramp));
    return 0;
  };
  const padAt = (s: number, side: number): number =>
    s < TOWN.to + TOWN.ramp ? TOWN.deep * (1 - ease((s - TOWN.to) / TOWN.ramp)) : side * WORKS.side > 0 ? WORKS.deep * (1 - ease(Math.max(WORKS.from - s, s - WORKS.to) / WORKS.ramp)) : 0;
  /** The same for a viewpoint, the town or the road works. */
  const extraAt = (s: number, side: number): number => Math.max(lotAt(s, side), padAt(s, side));
  const heightAt = (x: number, z: number): number => {
    let sum = 0;
    let weight = 0;
    let rest = 1;
    for (const leg of legs(x, z)) {
      const k = 1 - ease((Math.abs(leg.d) - HALF_WIDTH - SHOULDER - extraAt(leg.s, leg.d)) / (VERGE - HALF_WIDTH - SHOULDER));
      if (k <= 0) continue;
      const on = k > 0.9999;
      if (on) return surfaceAcross(leg);
      sum += surfaceAcross(leg) * k;
      weight += k;
      rest *= 1 - k;
    }
    if (!weight) return land2(x, z);
    /* Between two legs, each gets its share and the hill takes what is left. */
    return (sum / weight) * (1 - rest) + land2(x, z) * rest;
  };

  /* Where the hill drops away beside the road. Nothing stands there: a bike that leaves the road goes down it. */
  const drops: Record<"-1" | "1", Uint8Array> = { "-1": new Uint8Array(n), "1": new Uint8Array(n) };
  const onBridge = (s: number) => bridges.some(([a, b]) => s > a - 6 && s < b + 6);
  for (const side of [-1, 1] as const) {
    const need = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const p = pointAt(i * step, side * 17);
      need[i] = hill(p.x, p.z) < levelAt(i * step) - 4.5 || onBridge(i * step) ? 1 : 0;
    }
    const out = drops[String(side) as "1"];
    for (let i = 0; i < n; i++) {
      let near = 0;
      for (let k = -4; k <= 4; k++) near += need[Math.min(n - 1, Math.max(0, i + k))];
      out[i] = near >= 5 || onBridge(i * step) ? 1 : 0;
      if (extraAt(i * step, side) > 0) out[i] = 0;
      if (!onBridge(i * step) && sides.some((r) => Math.abs(r.s - i * step) < 14)) out[i] = 0;
    }
  }
  const dropAt = (s: number, side: number) => drops[side < 0 ? "-1" : "1"][Math.round(Math.min(length, Math.max(0, s)) / step)] === 1;

  const buildings: Building[] = [
    ...MAIN.map(([s, side, wide, tall, look, sign, out = TOWN.front, deep = 11]): Building => {
      const p = pointAt(s, side * out);
      return { x: p.x, z: p.z, y: heightAt(p.x, p.z), ix: Math.cos(p.yaw) * side, iz: Math.sin(p.yaw) * side, wide, deep, tall, look, sign, kind: "shop" };
    }),
    ...BLOCK.map(([a, r, into, wide, deep, tall, look, sign, kind = "shop"]): Building => {
      const p = corner0.at(a, r);
      const way = into[1] === "+" ? 1 : -1;
      const [ix, iz] = into[0] === "a" ? [sn0 * way, -cs0 * way] : [cs0 * way, sn0 * way];
      return { ...p, y: heightAt(p.x, p.z), ix, iz, wide, deep, tall, look, sign, kind };
    }),
  ];
  const inBuilding = (x: number, z: number, r: number): boolean =>
    buildings.some((q) => {
      const [dx, dz] = [x - q.x, z - q.z];
      const deep = dx * q.ix + dz * q.iz;
      return deep > -r && deep < q.deep + r && Math.abs(dx * q.iz - dz * q.ix) < q.wide / 2 + r;
    });
  /** The top of the building standing here, for somebody climbing it. */
  const roofAt = (x: number, z: number): number | null => {
    for (const q of buildings) {
      const [dx, dz] = [x - q.x, z - q.z];
      const [deep, across] = [dx * q.ix + dz * q.iz, dx * q.iz - dz * q.ix];
      if (deep > -0.5 && deep < q.deep + 0.5 && Math.abs(across) < q.wide / 2 + 0.5) return q.y + shopRoof(q, across);
    }
    const farm = steadAt(x, z);
    if (farm)
      for (const [n, [a, r, wide, deep]] of footprints(farm.q.kind).entries())
        if (Math.abs(farm.a - a) < wide / 2 + 0.5 && farm.r > r - 0.5 && farm.r < r + deep + 0.5) return farm.q.level + steadRoof(farm.q.kind, n, wide, farm.a - a);
    /* The low stone wall round a viewpoint. */
    const spot = locate(x, z);
    const extra = spot ? lotAt(spot.s, spot.d) : 0;
    if (extra > 2.4 && Math.abs(Math.abs(spot.d) - HALF_WIDTH - SHOULDER - extra + 0.35) < 0.7) return levelAt(spot.s) + 0.57;
    return null;
  };
  const collides = (x: number, z: number, r: number): boolean => {
    const spot = locate(x, z);
    if (!spot) return true;
    const a = Math.abs(spot.d);
    if (spot.s < TOWN.to + 10 && inBuilding(x, z, r)) return true;
    const farm = steadAt(x, z);
    if (farm?.k === 1 && inStead(farm.q.kind, farm.a, farm.r, r)) return true;
    const extra = lotAt(spot.s, spot.d);
    return extra > 2.4 && Math.abs(a - HALF_WIDTH - SHOULDER - extra + 0.35) < 0.25 + r;
  };
  /** Off the end of the road, or high up the cliffs round the valley. */
  const outOfBounds = (x: number, z: number): boolean => {
    if (rimAt(x, z) > 0.72) return true;
    for (const [end, dir] of [[0, -1], [length, 1]] as const) {
      if (!end && plainAt(x, z) > 0) continue;
      const p = pointAt(end);
      if (Math.hypot(x - p.x, z - p.z) < PAST_END && ((x - p.x) * Math.sin(p.yaw) - (z - p.z) * Math.cos(p.yaw)) * dir > -1) return true;
    }
    return false;
  };
  const surfaceAt = (x: number, z: number): SurfaceKind => {
    if (plainAt(x, z) === 1) {
      const { a, r } = corner0.from(x, z);
      if (STREETS.some((t) => [[t.a0, t.a1, t.r0, t.r1], ...t.walks].some(([a0, a1, r0, r1]) => a > a0 && a < a1 && r > r0 && r < r1))) return "road";
    }
    const spot = locate(x, z);
    const a = Math.abs(spot.d);
    const extra = extraAt(spot.s, spot.d);
    if (a <= HALF_WIDTH + 0.1 || (extra > 0 && a < HALF_WIDTH + SHOULDER + extra && !(spot.s > WORKS.from - 20 && spot.s < WORKS.to + 20))) return "road";
    return a < HALF_WIDTH + SHOULDER + 0.6 || wild.sandAt(x, z) > 0.5 || trails.gap(x, z) < 1 ? "dirt" : "grass";
  };

  const lots: Lot[] = VIEWS.map(([s, side]) => {
    const p = pointAt(s, side * (HALF_WIDTH + SHOULDER + LOT.deep));
    return { s, side, x: p.x, z: p.z, y: levelAt(s) };
  });
  /** Benches and a coin viewer, on the half of the lot without parked cars. */
  const lotThings = (l: Lot) =>
    ([["bench", 4], ["viewer", 8], ["bench", 12]] as const).map(([what, along]) => {
      const p = pointAt(l.s + along, l.side * (HALF_WIDTH + SHOULDER + LOT.deep - 1.7));
      return { what, x: p.x, z: p.z, y: heightAt(p.x, p.z), yaw: yawAt(l.s) + (l.side * Math.PI) / 2 };
    });
  /** How tall something may stand here: nothing in a viewpoint, and below eye level where one looks out. */
  const [townAt, worksAt] = [pointAt(TOWN.to / 2), pointAt((WORKS.from + WORKS.to) / 2)];
  const room = (x: number, z: number, y: number): number => {
    /* Clear of the shops and the diggers, crowns and all. */
    if (plainAt(x, z, 5) === 1 || (steadAt(x, z, 4)?.k ?? 0) === 1) return 0;
    if ([townAt, worksAt].some((p) => Math.hypot(x - p.x, z - p.z) < 160) && legs(x, z).some((q) => ((e) => e > 0 && Math.abs(q.d) < HALF_WIDTH + SHOULDER + e + 4)(padAt(q.s, q.d)))) return 0;
    for (const l of lots) {
      if (Math.abs(x - l.x) > 190 || Math.abs(z - l.z) > 190) continue;
      if (legs(x, z).some((q) => extraAt(q.s, q.d) > 0 && Math.abs(q.d) < HALF_WIDTH + SHOULDER + extraAt(q.s, q.d) + 2.5)) return 0;
      const yaw = yawAt(l.s);
      const [dx, dz] = [x - l.x, z - l.z];
      const out = (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * l.side;
      const along = Math.abs(dx * Math.sin(yaw) - dz * Math.cos(yaw));
      if (out < -LOT.deep - 1) continue;
      if (out < 4 && along < LOT.half + LOT.ramp + 3) return 0;
      /* On the way down to the big lake, under the line from the wall to the near shore, so the water shows. */
      const near = LAKE_VIEW.out - LAKE_VIEW.r;
      const drop = l.s === LAKE_VIEW.s && out < near + 24 ? (LAKE_VIEW.below * Math.min(out, near)) / near : 0;
      if (along < LOT.half + 6 + out * 0.8) return Math.max(0, l.y - 0.5 - drop - y);
    }
    /* Nor in front of a bench, higher than it looks out. */
    for (const r of rests) {
      if (!r || Math.abs(x - r.x) > 150 || Math.abs(z - r.z) > 150) continue;
      const [dx, dz] = [x - r.x, z - r.z];
      const ahead = dx * Math.sin(r.yaw) - dz * Math.cos(r.yaw);
      if (ahead > -3 && ahead < 140 && Math.abs(dx * Math.cos(r.yaw) + dz * Math.sin(r.yaw)) < 5 + ahead * 0.55) return Math.max(0, r.y + 0.3 - y);
    }
    return 999;
  };

  /* Redwoods and oaks in rows all the way round the big lake, each kept with the stretch of road it is nearest to. */
  let ringed: (Tree & { section: number })[] | null = null;
  const lakeside = () => {
    if (ringed) return ringed;
    ringed = [];
    const home = Math.floor(LAKE_VIEW.s / SECTION);
    for (const [row, back, every] of [[0, 11, 9], [1, 20, 10], [2, 31, 11], [3, 44, 13]])
      for (let k = 0, count = Math.round((6.2832 * (big.r + back)) / every); k < count; k++) {
        const wander = (n: number) => ((Math.sin(k * 127.1 + row * 311.7 + n * 74.7) * 43758.5453) % 1 + 1) % 1;
        const a = ((k + row * 0.5 + (wander(1) - 0.5) * 0.7) / count) * 6.2832;
        const r = shoreOf(big, a) + back + (wander(2) - 0.5) * 6;
        const [x, z] = [big.x + Math.cos(a) * r, big.z + Math.sin(a) * r];
        const spot = locate(x, z);
        if (Math.abs(spot.d) < HALF_WIDTH + 6 || wild.bare(x, z)) continue;
        const redwood = wander(3) < 0.72;
        const y = heightAt(x, z);
        const k2 = Math.min(0.62 + wander(4) * 0.55, room(x, z, y) / (redwood ? 52 : 25));
        if (k2 < 0.24) continue;
        ringed.push({ x, z, y, k: k2, yaw: wander(5) * 6.283, kind: redwood ? "redwood" : "oak", near: false, section: Math.abs(spot.d) < 120 ? Math.floor(spot.s / SECTION) : home });
      }
    return ringed;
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
    /* Oak and redwood mixed on the ridge, then nearly all redwood on the way down into the park. */
    const wet = 0.5 + 0.42 * Math.min(1, (section * SECTION) / length / 0.7);
    for (let t = 0; t < 70; t++) {
      const s = (section + rand()) * SECTION;
      const side = rand() < 0.5 ? -1 : 1;
      const d = HALF_WIDTH + 3.4 + rand() ** 1.25 * 100;
      const rock = t % 7 === 3 && d > 9;
      const redwood = rand() < wet;
      const [k, yaw] = [0.7 + rand() * 0.75, rand() * 6.283];
      if (s > length - 4 || s < 4 || sides.some((r) => Math.abs(r.s - s) < 9 && d < 26)) continue;
      if (section < 1 && d < 12) continue;
      const p = pointAt(s, side * d);
      /* Never on the road's other leg. */
      if (legs(p.x, p.z).some((q) => Math.abs(q.d) < HALF_WIDTH + (rock ? 5 : 2.9)) || wild.bare(p.x, p.z)) continue;
      const y = heightAt(p.x, p.z);
      const fits = Math.min(k, room(p.x, p.z, y) / (rock ? 1.6 : redwood ? 52 : 25));
      if (fits < 0.24) continue;
      out.push({ x: p.x, z: p.z, y, k: fits, yaw, kind: rock ? "rock" : redwood ? "redwood" : "oak", near: d < 24 });
    }
    /* Old redwoods in rows down both sides, close enough together that the sky hardly shows. */
    for (const side of [-1, 1])
      for (const [from, deep, every] of [[HALF_WIDTH + 4, 5.5, 5.6], [HALF_WIDTH + 11, 9, 5.2], [HALF_WIDTH + 21, 16, 5.2]])
        for (let u = rand() * every; u < SECTION; u += every * (0.75 + rand() * 0.5)) {
          const s = section * SECTION + u;
          const d = from + rand() * deep;
          const [k, yaw, skip] = [0.92 + rand() * 0.6, rand() * 6.283, rand() < 0.1];
          if (skip || s > length - 6 || s < 14 || sides.some((r) => Math.abs(r.s - s) < 8 && d < 26)) continue;
          const p = pointAt(s, side * d);
          if (legs(p.x, p.z).some((q) => Math.abs(q.d) < HALF_WIDTH + 3.6) || wild.bare(p.x, p.z)) continue;
          if (out.some((t) => (t.x - p.x) ** 2 + (t.z - p.z) ** 2 < 6)) continue;
          const y = heightAt(p.x, p.z);
          const fits = Math.min(k, room(p.x, p.z, y) / 52);
          if (fits < 0.24) continue;
          out.push({ x: p.x, z: p.z, y, k: fits, yaw, kind: "redwood", near: d < 24, wide: fits === k && d < HALF_WIDTH + 20 });
        }
    /* The forest behind the block, which the rows along the road do not reach. */
    if (!section)
      for (let t = 0; t < 110; t++) {
        const [a, r, k, yaw] = [-62 + rand() * 190, -50 + rand() * 185, 0.8 + rand() * 0.6, rand() * 6.283];
        const p = corner0.at(a, r);
        const y = heightAt(p.x, p.z);
        if (a > 40 && r < 40 || a > 0 && r < 0 || !room(p.x, p.z, y) || wild.bare(p.x, p.z) || out.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 20)) continue;
        out.push({ x: p.x, z: p.z, y, k, yaw, kind: rand() < 0.75 ? "redwood" : "oak", near: true });
      }
    /* Young redwoods, thick round the outside of every tight bend: whoever runs wide meets one before the slope takes them. */
    for (const [from, deep] of [[4.2, 2.6], [7.4, 3], [11, 4], [15.5, 5]])
      for (let u = rand() * 2.6; u < SECTION; u += 2.3 + rand() * 0.9) {
        const s = section * SECTION + u;
        const [d, k, yaw] = [HALF_WIDTH + from + rand() * deep, 0.5 + rand() * 0.32, rand() * 6.283];
        const bend = bendAt(s);
        if (Math.abs(bend) < 0.021 || s > length - 6 || s < 14 || onBridge(s) || sides.some((r) => Math.abs(r.s - s) < 8 && d < 26)) continue;
        const p = pointAt(s, -Math.sign(bend) * d);
        if (legs(p.x, p.z).some((q) => Math.abs(q.d) < HALF_WIDTH + 3.6) || wild.bare(p.x, p.z) || out.some((t) => (t.x - p.x) ** 2 + (t.z - p.z) ** 2 < 4)) continue;
        const y = heightAt(p.x, p.z);
        const fits = Math.min(k, room(p.x, p.z, y) / 52);
        if (fits >= 0.24) out.push({ x: p.x, z: p.z, y, k: fits, yaw, kind: "redwood", near: d < 24 });
      }
    for (const t of lakeside()) if (t.section === section) out.push(t);
    forest.set(section, out);
    if (forest.size > 300) forest.delete(forest.keys().next().value as number);
    return out;
  };
  /** The forest beyond the trees along the road, one square of hills at a time. */
  const deepWoods = new Map<string, Tree[]>();
  const wildIn = (tx: number, tz: number): Tree[] => {
    const key = `${tx},${tz}`;
    const have = deepWoods.get(key);
    if (have) return have;
    const out: Tree[] = [];
    for (let k = 0; k < (WILD / EVERY) ** 2; k++) {
      const wander = (m: number) => ((Math.sin(k * 12.9898 + tx * 78.233 + tz * 37.719 + m * 53.17) * 43758.5453) % 1 + 1) % 1;
      const x = tx * WILD + ((k % (WILD / EVERY)) + 0.1 + wander(1) * 0.8) * EVERY;
      const z = tz * WILD + (Math.floor(k / (WILD / EVERY)) + 0.1 + wander(2) * 0.8) * EVERY;
      const steep = Math.hypot(hill(x + 8, z) - hill(x - 8, z), hill(x, z + 8) - hill(x, z - 8)) / 16;
      if (steep > 1.05 || rimAt(x, z) > 0.6 || Math.abs(locate(x, z).d) < 98 || wild.bare(x, z) || Math.hypot(x - big.x, z - big.z) < big.r + 75) continue;
      const redwood = wander(3) < 0.7;
      const y = heightAt(x, z);
      const k2 = Math.min(0.6 + wander(4) * 0.8, room(x, z, y) / (redwood ? 52 : 25));
      if (k2 > 0.24) out.push({ x, z, y, k: k2, yaw: wander(5) * 6.283, kind: redwood ? "redwood" : "oak", near: false });
    }
    deepWoods.set(key, out);
    if (deepWoods.size > 120) deepWoods.delete(deepWoods.keys().next().value as string);
    return out;
  };
  const roadNear = (x: number, z: number) => ((p) => ({ x: p.x, z: p.z, yaw: p.yaw }))(pointAt(Math.min(length - 40, Math.max(20, locate(x, z).s)), LANE));
  const trunkOf = (t: Tree) => (t.kind === "rock" ? 0.85 : t.kind === "redwood" ? 0.5 : 0.24) * t.k;
  /** Every trunk and boulder that could be within a few metres, whichever stretch of road it belongs to. */
  /* A bench is as solid as a small boulder. */
  const benches: Tree[] = rests.flatMap((r) => (r ? [{ x: r.x, z: r.z, y: r.y, k: 0.9, yaw: 0, kind: "rock" as const, near: false }] : []));
  const stands = new Map<string, Tree[]>();
  const PATCH = 16;
  const standing = (x: number, z: number): Tree[] => {
    const [i, j] = [Math.floor(x / PATCH), Math.floor(z / PATCH)];
    const key = `${i},${j}`;
    let have = stands.get(key);
    if (!have) {
      const [cx, cz] = [(i + 0.5) * PATCH, (j + 0.5) * PATCH];
      const sections = new Set(around(cx, cz, LIMIT + 30).map((k) => Math.floor((k * step) / SECTION)));
      have = [...[...sections].flatMap(treesIn), ...lakeside(), ...wildIn(Math.floor(cx / WILD), Math.floor(cz / WILD)), ...benches].filter((t) => Math.abs(t.x - cx) < PATCH && Math.abs(t.z - cz) < PATCH);
      if (stands.size > 500) stands.clear();
      stands.set(key, have);
    }
    return have;
  };
  /** Stretches of road (`size` metres each) within `m` metres of a point, however far away by road. */
  const stretchesNear = (x: number, z: number, m: number, size: number) => new Set(around(x, z, m).map((k) => Math.floor((k * step) / size)));

  /** A safe speed for the bend at `s`, m/s: what an advisory sign is based on. */
  const bendSpeed = (s: number) => Math.min(20, Math.sqrt(3.1 / Math.max(1e-3, Math.abs(bendAt(s)))));
  const placeAt = (s: number): string => {
    let name = s < TOWN.to + TOWN.ramp ? "Boulder Creek" : "Waterman Gap";
    for (const r of sides) if (r.s > 2000 && r.s < s + 40 && r.s < length - 100) name = r.name;
    return s > length - 160 ? "Big Basin Redwoods" : name;
  };
  /** Feet above the sea. */
  const feetAt = (s: number) => (head.sea + levelAt(s) + floor) * 3.28084;

  /* Cars left on the gravel beside the straighter stretches. Always the same ones. */
  const parked: { x: number; z: number; y: number; yaw: number; pitch: number; s: number; d: number }[] = [];
  for (let s = 90, k = 0; s < length - 60; k++, s += 95 + ((k * 7919) % 150)) {
    const side = (k * 31) % 5 < 2 ? -1 : 1;
    const d = side * (HALF_WIDTH + 1.55);
    if (s < TOWN.to + TOWN.ramp + 10 || (side === WORKS.side && s > WORKS.from - 24 && s < WORKS.to + 24)) continue;
    const near = Array.from({ length: 9 }, (_, i) => s - 12 + i * 3);
    if (near.some((q) => Math.abs(bendAt(q)) > 0.022 || dropAt(q, side) || onBridge(q)) || sides.some((r) => Math.abs(r.s - s) < 22) || VIEWS.some(([v]) => Math.abs(v - s) < 60)) continue;
    const p = pointAt(s, d);
    if (legs(p.x, p.z).some((q) => Math.abs(q.s - s) > 30 && Math.abs(q.d) < HALF_WIDTH + 4) || wild.bare(p.x, p.z)) continue;
    parked.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), yaw: p.yaw + (side < 0 ? Math.PI : 0) + (((k * 13) % 7) - 3) * 0.012, pitch: Math.atan2(levelAt(s + 2) - levelAt(s - 2), 4) * side, s, d });
  }

  /* In town: along both curbs, and nose in at the market. */
  for (const [s, side] of [[33, 1], [40, 1], [54, 1], [77, 1], [84, 1], [91, 1], [107, 1], [122, 1], [136, 1], [62.5, -1], [112, -1], [119, -1], [134, -1]] as const) {
    const d = side * (HALF_WIDTH + 3.3);
    const p = pointAt(s, d);
    parked.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), yaw: p.yaw + (side < 0 ? Math.PI : 0) + Math.sin(s) * 0.015, pitch: Math.atan2(levelAt(s + 2) - levelAt(s - 2), 4) * side, s, d });
  }
  for (const [a, r, turn] of [[-11, 30, 1], [-11, 47, 1], [-11, -22, 1], [-2.6, 44, -1], [-2.6, 24, -1], [22, 70.7, 0], [36, 65.4, 2], [68.3, 45, 1], [63.1, 33, -1]]) {
    const p = corner0.at(a, r);
    parked.push({ ...p, y: heightAt(p.x, p.z), yaw: start.yaw + (turn * Math.PI) / 2, pitch: 0, s: 60, d: 40 });
  }
  for (const s of [72, 75.2, 81.6, 91.2, 97.6]) {
    const p = pointAt(s, -13.2);
    parked.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), yaw: p.yaw - Math.PI / 2, pitch: 0, s, d: -13.2 });
  }

  /* And a few at each viewpoint, nose to the wall. */
  lots.forEach((l, n) => {
    for (const i of [0, 2, 3].slice(n % 2)) {
      const s = l.s - LOT.half + 2.55 + i * 3.1;
      const d = l.side * (LOT.deep + 1);
      const p = pointAt(s, d);
      parked.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), yaw: p.yaw + (l.side * Math.PI) / 2, pitch: 0, s, d });
    }
  });

  return {
    corner: corner0, steads, steadAt, buildings, parked, lots, lotThings, extraAt, room,
    length, step, count: n, sides, bridges, pointAt, yawAt, bendAt, levelAt, locate, legs, hill, heightAt, dropAt, onBridge, collides, roofAt, roadNear, rimAt, trails, rests, wildIn, outOfBounds, surfaceAt,
    big, treesIn, trunkOf, standing, stretchesNear, wild, inWater: wild.inLake, inCreek: wild.inCreek, bendSpeed, placeAt, feetAt,
    bounds: { minX: x0, maxX: x0 + w * cell, minZ: z0, maxZ: z0 + h * cell },
  };
}
export type Mountain = ReturnType<typeof readMountain>;
export const MOUNTAIN_FILE = "/ride/big-basin.bin";

/**
 * Levels: real stretches of the road, each ridden start to finish without a crash. The land beside
 * it is open to ride, but only the road counts: progress stops while the bike is off it.
 */
export const LEVELS = ["gap", "switchbacks", "china", "drop", "full"] as const;
export type LevelId = (typeof LEVELS)[number];
/** What the menus offer: a level, or the whole road with no clock and nowhere to be. */
export type RoadPick = LevelId | "free";
const SPAN: Record<LevelId, [number, number]> = { gap: [1990, 2960], switchbacks: [4080, 5060], china: [6830, 7830], drop: [12290, 13290], full: [16, 13340] };
export const spanOf = (id: LevelId) => SPAN[id];
/** How much of the whole road a try covered, in percent. `at` is how far through the level it got. */
export const roadShare = (id: LevelId, at: number): number => (Math.min(1, Math.max(0, at)) * (SPAN[id][1] - SPAN[id][0]) * 100) / (SPAN.full[1] - SPAN.full[0]);
/** Where free roam can put the bike: either end of the road, or a viewpoint by its number. */
export function roamSpot(m: Mountain, to: string) {
  if (to === "start") return m.pointAt(SPAN.full[0], LANE);
  if (to === "end") return ((p) => ({ ...p, yaw: p.yaw + Math.PI }))(m.pointAt(SPAN.full[1], -LANE));
  const l = m.lots[Number(to)] ?? m.lots[0];
  /* On the open side of the lot, half turned toward the view. */
  const p = m.pointAt(l.s - 3, l.side * (HALF_WIDTH + 3));
  return { ...p, yaw: p.yaw + l.side * 0.6 };
}
/** In the right-hand lane, pointing down the road. */
export function startOf(m: Mountain, id: LevelId) {
  return m.pointAt(SPAN[id][0], LANE);
}
/** Off the pavement and its gravel. */
export const OFF_ROAD = HALF_WIDTH + SHOULDER + 0.35;
/** Coming back onto the road further ahead than this has skipped some of it. */
const CUT = 30;
/** The clock runs this many times faster while the bike is out of its lane. */
export const OUT_OF_LANE = 2;

export interface Run {
  level: LevelId;
  phase: "ready" | "run" | "done";
  /** Time with the out-of-lane seconds already counted double. */
  time: number;
  /** Real seconds ridden, and how many of them were in the lane. */
  ridden: number;
  clean: number;
  /** 0 to 1 along the level, and the furthest it has been. */
  at: number;
  inLane: boolean;
  /** Where the bike is, for the bar: in the lane, out of it, off the road, or past a piece it skipped. */
  where: "lane" | "out" | "off" | "skipped";
  /** Every time the bike left its lane: where along the level, 0 to 1, for how long, and whether it left the road. */
  slips: { from: number; to: number; secs: number; off: boolean }[];
  /** Metres along the road ridden so far. */
  reach: number;
  topMps: number;
}
export const newRun = (level: LevelId): Run => ({ level, phase: "ready", time: 0, ridden: 0, clean: 0, at: 0, inLane: true, where: "lane", slips: [], reach: SPAN[level][0], topMps: 0 });
/** The clock starts when the bike does and stops at the arch. */
export function stepRun(c: Run, m: Mountain, x: number, z: number, speed: number, dt: number): "finish" | null {
  const spot = m.locate(x, z);
  if (c.phase === "ready" && speed > 0.6) c.phase = "run";
  if (!spot || c.phase !== "run") return null;
  const [from, to] = SPAN[c.level];
  const off = Math.abs(spot.d) > OFF_ROAD;
  const cut = !off && spot.s > c.reach + CUT;
  if (!off && !cut) c.reach = Math.max(c.reach, spot.s);
  c.at = Math.min(1, Math.max(0, (c.reach - from) / (to - from)));
  const wasIn = c.inLane;
  c.inLane = spot.d > -0.2 && spot.d < HALF_WIDTH + 0.15 && !cut;
  c.where = off ? "off" : cut ? "skipped" : c.inLane ? "lane" : "out";
  c.ridden += dt;
  if (c.inLane) c.clean += dt;
  else {
    const at = Math.min(1, Math.max(0, (spot.s - from) / (to - from)));
    if (wasIn || !c.slips.length) c.slips.push({ from: at, to: at, secs: 0, off: false });
    const slip = c.slips[c.slips.length - 1];
    slip.to = Math.max(slip.to, at);
    slip.secs += dt;
    if (off) slip.off = true;
  }
  c.time += c.inLane ? dt : dt * OUT_OF_LANE;
  c.topMps = Math.max(c.topMps, speed);
  if (c.reach < to) return null;
  c.at = 1;
  c.phase = "done";
  return "finish";
}
/** Accuracy: the share of the ride spent in the lane. */
export const cleanShare = (c: Run) => (c.ridden > 0.5 ? c.clean / c.ridden : 1);
/** The times out of the lane that lasted. A wheel over the line for a blink does not count. */
export const slipsOf = (c: Run) => c.slips.filter((s) => s.secs > 0.15);
