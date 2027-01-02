import type { SurfaceKind } from "../city/layout";
import { growWild } from "./wild";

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
export const LIMIT = 100;
/** Past either end of the road there is only this much. */
const PAST_END = 27;
/** The drawn ground is a mesh of this size, and the bike rides on exactly that mesh. */
export const GRID = 6;
/** Where the sand ends: signs stand just past it. */
export const EDGE_AT = HALF_WIDTH + SHOULDER - 0.15;
export const SECTION = 48;
/** The viewpoints: a straight, level lot beside the road where the hill falls away and the valley is
    open. Found by checking the sight lines over the real hills. Metres along the road, and the side. */
export const VIEWS: [number, 1 | -1][] = [[1930, 1], [3910, -1], [5810, -1], [8090, -1], [9650, 1], [11550, 1]];
/** How deep the dips in the road are. */
const ROLL = 2;
/** Half as long as it is, how far out it reaches past the gravel, and the taper at each end. */
export const LOT = { half: 21, deep: 13, ramp: 14 };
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
  /** The nearest piece of road, up to about 120 m away. */
  const locate = (x: number, z: number): RoadSpot | null => {
    const close = legs(x, z)[0];
    if (close && Math.abs(close.d) <= BOX) return close;
    let [a, da] = [-1, 1e9];
    for (const i of around(x, z, LIMIT + 20)) {
      const d = (X(i) - x) ** 2 + (Z(i) - z) ** 2;
      if (d < da) [a, da] = [i, d];
    }
    return a < 0 ? null : project(x, z, a);
  };

  const raw = (i: number, j: number) => land[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))] / 10 + low - floor;
  const hill = (x: number, z: number) => {
    const [u, v] = [(x - x0) / cell, (z - z0) / cell];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    /* The ground beside a dip goes down with it, so the bank is no steeper than it was. */
    const by = legs(x, z)[0];
    const near = by ? dips[Math.round(Math.min(length, Math.max(0, by.s)) / step)] * (1 - ease((Math.abs(by.d) - HALF_WIDTH) / 24)) : 0;
    return (raw(i, j) * (1 - a) + raw(i + 1, j) * a) * (1 - b) + (raw(i, j + 1) * (1 - a) + raw(i + 1, j + 1) * a) * b + near;
  };
  const wild = growWild({ length, pointAt, hill, roadGap: (x, z) => Math.abs(locate(x, z)?.d ?? 99) });
  /* The land at each corner of the ground mesh, kept because a ride asks for the same few again and again. */
  const corners = new Map<number, number>();
  const corner = (i: number, j: number): number => {
    const key = (i + 32768) * 65536 + j + 32768;
    let y = corners.get(key);
    if (y === undefined) {
      if (corners.size > 60000) corners.clear();
      corners.set(key, (y = wild.land(i * GRID, j * GRID)));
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
  const extraAt = (s: number, side: number): number => {
    for (const [at, to] of VIEWS) if (to === Math.sign(side) && Math.abs(s - at) < LOT.half + LOT.ramp) return LOT.deep * (1 - ease((Math.abs(s - at) - LOT.half) / LOT.ramp));
    return 0;
  };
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

  const collides = (x: number, z: number, r: number): boolean => {
    const spot = locate(x, z);
    if (!spot) return true;
    const a = Math.abs(spot.d);
    const extra = extraAt(spot.s, spot.d);
    return extra > 2.4 && Math.abs(a - HALF_WIDTH - SHOULDER - extra + 0.35) < 0.25 + r;
  };
  /** Off the end of the road, or further from it than the map goes. */
  const outOfBounds = (x: number, z: number): boolean => {
    const spot = locate(x, z);
    if (!spot || Math.abs(spot.d) > LIMIT + 8) return true;
    for (const [end, dir] of [[0, -1], [length, 1]] as const) {
      const p = pointAt(end);
      if (Math.hypot(x - p.x, z - p.z) < PAST_END && ((x - p.x) * Math.sin(p.yaw) - (z - p.z) * Math.cos(p.yaw)) * dir > -1) return true;
    }
    return false;
  };
  const surfaceAt = (x: number, z: number): SurfaceKind => {
    const spot = locate(x, z);
    const a = Math.abs(spot?.d ?? 99);
    const extra = spot ? extraAt(spot.s, spot.d) : 0;
    if (a <= HALF_WIDTH + 0.1 || (extra > 0 && a < HALF_WIDTH + SHOULDER + extra)) return "road";
    return a < HALF_WIDTH + SHOULDER + 0.6 || wild.sandAt(x, z) > 0.5 ? "dirt" : "grass";
  };

  const lots: Lot[] = VIEWS.map(([s, side]) => {
    const p = pointAt(s, side * (HALF_WIDTH + SHOULDER + LOT.deep));
    return { s, side, x: p.x, z: p.z, y: levelAt(s) };
  });
  /** Benches and a coin viewer, on the half of the lot without parked cars. */
  const lotThings = (l: Lot) =>
    ([["bench", 4], ["viewer", 8], ["bench", 12]] as const).map(([what, along]) => {
      const p = pointAt(l.s + along, l.side * (HALF_WIDTH + SHOULDER + LOT.deep - 1.7));
      return { what, x: p.x, z: p.z, y: heightAt(p.x, p.z) };
    });
  /** How tall something may stand here: nothing in a viewpoint, and below eye level where one looks out. */
  const room = (x: number, z: number, y: number): number => {
    for (const l of lots) {
      if (Math.abs(x - l.x) > 190 || Math.abs(z - l.z) > 190) continue;
      if (legs(x, z).some((q) => extraAt(q.s, q.d) > 0 && Math.abs(q.d) < HALF_WIDTH + SHOULDER + extraAt(q.s, q.d) + 2.5)) return 0;
      const yaw = yawAt(l.s);
      const [dx, dz] = [x - l.x, z - l.z];
      const out = (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * l.side;
      const along = Math.abs(dx * Math.sin(yaw) - dz * Math.cos(yaw));
      if (out < -LOT.deep - 1) continue;
      if (out < 4 && along < LOT.half + LOT.ramp + 3) return 0;
      if (along < LOT.half + 6 + out * 0.8) return Math.max(0, l.y - 0.5 - y);
    }
    return 999;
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
    forest.set(section, out);
    if (forest.size > 300) forest.delete(forest.keys().next().value as number);
    return out;
  };
  const trunkOf = (t: Tree) => (t.kind === "rock" ? 0.85 : t.kind === "redwood" ? 0.5 : 0.24) * t.k;
  /** Every trunk and boulder that could be within a few metres, whichever stretch of road it belongs to. */
  const stands = new Map<string, Tree[]>();
  const PATCH = 16;
  const standing = (x: number, z: number): Tree[] => {
    const [i, j] = [Math.floor(x / PATCH), Math.floor(z / PATCH)];
    const key = `${i},${j}`;
    let have = stands.get(key);
    if (!have) {
      const [cx, cz] = [(i + 0.5) * PATCH, (j + 0.5) * PATCH];
      const sections = new Set(around(cx, cz, LIMIT + 30).map((k) => Math.floor((k * step) / SECTION)));
      have = [...sections].flatMap(treesIn).filter((t) => Math.abs(t.x - cx) < PATCH && Math.abs(t.z - cz) < PATCH);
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
    let name = "Waterman Gap";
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
    const near = Array.from({ length: 9 }, (_, i) => s - 12 + i * 3);
    if (near.some((q) => Math.abs(bendAt(q)) > 0.022 || dropAt(q, side) || onBridge(q)) || sides.some((r) => Math.abs(r.s - s) < 22) || VIEWS.some(([v]) => Math.abs(v - s) < 60)) continue;
    const p = pointAt(s, d);
    if (legs(p.x, p.z).some((q) => Math.abs(q.s - s) > 30 && Math.abs(q.d) < HALF_WIDTH + 4) || wild.bare(p.x, p.z)) continue;
    parked.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), yaw: p.yaw + (side < 0 ? Math.PI : 0) + (((k * 13) % 7) - 3) * 0.012, pitch: Math.atan2(levelAt(s + 2) - levelAt(s - 2), 4) * side, s, d });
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
    parked, lots, lotThings, extraAt, room,
    length, step, count: n, sides, bridges, pointAt, yawAt, bendAt, levelAt, locate, legs, hill, heightAt, dropAt, onBridge, collides, outOfBounds, surfaceAt,
    treesIn, trunkOf, standing, stretchesNear, wild, inWater: wild.inLake, inCreek: wild.inCreek, bendSpeed, placeAt, feetAt,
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
