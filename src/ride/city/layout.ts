/**
 * City layout rules for the free-roam city.
 *
 * Pure functions only (no three.js): the ride physics, the traffic simulation, the chunk
 * streamer and the road checks all read the same rules from here, so collision shapes,
 * visible meshes and map lines cannot drift apart.
 *
 * Footprint: 24 x 24 blocks of 64 m, street lines from -768 m to +768 m, then
 * hills and cliffs to ride and walk in (`hills.ts`). The look is downtown San Jose after dark:
 * palm-lined avenues, light-rail tracks and plazas under neon towers.
 *
 * - Streets are ROAD_HALF * 2 wide with a bike lane each side. There are no freeways.
 * - UNDERPASSES: one connected network of street tunnels under the whole city, with sidewalks,
 *   traffic and underground junctions. A street above is only cut open where a ramp comes up.
 * - Jump Yard (3 x 3 blocks of sand), Foothills Raceway (3 x 2 blocks), superblocks where
 *   street segments are closed, four rounded corners, Maple Crescent, Southbank Diagonal.
 * - Gentle hills in the Foothills (NW, +5 m) and Southbank (SE, +3.5 m).
 */
import { HILLS_TO, cliffAt, hillHeight, hillTrees, outBy, pathGap } from "./hills";
import type { Seat } from "../benches";
import type { TimeOfDay } from "../../config/rooms";
import type * as THREE from "three";
import type { StreetProp } from "./street";
import type { FelledTree } from "../damage";

import { COLUMNS, BRIDGE, DECKS, HELIX, isRamp, skywayAt, skywayBlocks } from "./skyway";

export const CHUNK_SIZE = 64;
export const ROAD_HALF = 8;
export const WALK_W = 2.0;
export const SETBACK = 12.2;
export const WALK_TOP = 0.16;
export const LOT_TOP = 0.04;
export const ROAD_TOP = 0.03;

export const TILES = 25;
export const CITY_SIZE = TILES * CHUNK_SIZE;
/** One block is 64 m. 24 x 24 blocks across (25 street lines). */
export const BLOCKS = 24;
export const GRID_N = 25;
export const GRID_MIN = -768;
/** The outer ring of blocks, this many deep, is all houses. */
export const SUBURB = 2;
/** Landmark blocks are numbered from the old city's corner, this many blocks further in. */
const IN = 5;
/** Street grid lines, metres: 64 m apart, centre line at 0. */
export const CITY_LINES: number[] = Array.from({ length: GRID_N }, (_, i) => GRID_MIN + i * CHUNK_SIZE);
/** Where the streets end and the hills in `hills.ts` begin. */
export const CITY_BOUND = 780;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

/* ------------------------------------------------------------------ street network
 *
 * Revision 2b breaks the uniform 1 x 1 grid: some grid street segments are closed to
 * merge blocks into superblocks (Southbank, Works, Market, Northside, Westgate, Eastgate,
 * Jump Yard and Foothills Raceway), and a long diagonal boulevard plus a sweeping crescent
 * cut across blocks. Every query below reads these same tables, so the visible roads,
 * traffic lanes, collisions and the road-plan map stay in step. */

export interface ClosedStreet {
  axis: "h" | "v";
  /** h: edge index along x (0..BLOCKS-1); v: grid line index along x (0..GRID_N-1). */
  i: number;
  /** h: grid line index along z (0..GRID_N-1); v: edge index along z (0..BLOCKS-1). */
  j: number;
  reason: string;
}

const closedTmp: ClosedStreet[] = [];
const closeH = (i0: number, i1: number, j: number, reason: string) => {
  for (let i = i0; i <= i1; i++) closedTmp.push({ axis: "h", i: i + IN, j: j + IN, reason });
};
const closeV = (i: number, j0: number, j1: number, reason: string) => {
  for (let j = j0; j <= j1; j++) closedTmp.push({ axis: "v", i: i + IN, j: j + IN, reason });
};
/* Jump Yard: 3 x 3 tiles, blocks (5..7, 8..10). */
closeV(6, 8, 10, "Jump Yard");
closeV(7, 8, 10, "Jump Yard");
closeH(5, 7, 9, "Jump Yard");
closeH(5, 7, 10, "Jump Yard");
/* Foothills Raceway: 3 x 2 tiles, blocks (0..2, 3..4). */
closeV(1, 3, 4, "Foothills Raceway");
closeV(2, 3, 4, "Foothills Raceway");
closeH(0, 2, 4, "Foothills Raceway");
/* Southbank Superblock: 2 x 3 tiles, blocks (8..9, 11..13). */
closeV(9, 11, 13, "Southbank Superblock");
closeH(8, 9, 12, "Southbank Superblock");
closeH(8, 9, 13, "Southbank Superblock");
/* Works Superblock: 2 x 1 tiles, blocks (11..12, 11). */
closeV(12, 11, 11, "Works Superblock");
/* Market Superblock: 2 x 1 tiles, blocks (8..9, 8). */
closeV(9, 8, 8, "Market Superblock");
/* Northside Superblock: 1 x 2 tiles, blocks (10, 1..2). */
closeH(10, 10, 2, "Northside Superblock");
/* Westgate Superblock: 1 x 2 tiles, blocks (1, 7..8). */
closeH(1, 1, 8, "Westgate Superblock");
/* Eastgate Superblock: 2 x 1 tiles, blocks (12..13, 8). */
closeV(13, 8, 8, "Eastgate Superblock");

/** Segments that belong to a landmark or superblock: the blocks either side become one site. */
const mergeSet = new Set(closedTmp.map((c) => `${c.axis},${c.i},${c.j}`));

/**
 * One line of the tunnel network. An end is either a ramp up to a street, or it runs deep into
 * another line and makes a junction with it. Everything between the ramps is covered.
 */
export interface Underpass {
  id: string;
  name: string;
  /** Direction it runs in, and the street line it sits under. */
  axis: "x" | "z";
  at: number;
  /** Where it starts and ends along the axis, ramps and the far sidewalk of a junction included. */
  a: number;
  b: number;
  rampA: boolean;
  rampB: boolean;
  /** Street lines it runs between. */
  from: number;
  to: number;
  /** Half width wall to wall, and of the road between the two sidewalks. */
  halfW: number;
  roadHalf: number;
  depth: number;
  ramp: number;
}

const DIP = { halfW: 9.4, roadHalf: 7.4, depth: 5.2, ramp: 44 };
const underpass = (id: string, name: string, axis: "x" | "z", at: number, from: number, to: number, rampA: boolean, rampB: boolean): Underpass => ({
  id, name, axis, at, from, to, rampA, rampB,
  a: rampA ? from + ROAD_HALF + WALK_W : from - DIP.halfW,
  b: rampB ? to - ROAD_HALF - WALK_W : to + DIP.halfW,
  ...DIP,
});
export const UNDERPASSES: Underpass[] = [
  underpass("santa-clara", "Santa Clara Tunnel", "x", 0, -512, 256, false, true),
  underpass("jump-yard", "Jump Yard Entrance", "z", 0, 0, 64, false, true),
  underpass("almaden", "Almaden Tunnel", "z", 192, -384, 0, true, false),
  underpass("guadalupe", "Guadalupe Tunnel", "x", 512, -512, 192, false, true),
  underpass("westside", "Westside Tunnel", "z", -512, -256, 512, false, false),
  underpass("northline", "Northline Tunnel", "x", -256, -512, 448, false, true),
  underpass("park", "Park Avenue Tunnel", "z", 128, 0, 576, false, true),
  underpass("eastgate", "Eastgate Tunnel", "z", 320, -256, 256, false, false),
  underpass("southline", "Southline Tunnel", "x", 256, 128, 384, false, true),
  underpass("clock-tower", "Clock Tower Entrance", "z", -256, -64, 0, true, false),
  underpass("stadium", "Stadium Entrance", "x", 256, -576, -512, true, false),
  underpass("saigon", "Little Saigon Entrance", "z", -256, 448, 512, true, false),
  underpass("tower", "Amp Tower Entrance", "z", -64, -320, -256, true, false),
  underpass("hospital", "Hospital Entrance", "x", 64, 320, 384, false, true),
];

/** Where two lines meet underground, and which ways lead out of it. */
export interface UnderJunction {
  x: number;
  z: number;
  /** The line running along x and the one along z. */
  h: Underpass;
  v: Underpass;
  west: boolean;
  east: boolean;
  north: boolean;
  south: boolean;
}
export const UNDER_JUNCTIONS: UnderJunction[] = UNDERPASSES.filter((u) => u.axis === "x").flatMap((h) =>
  UNDERPASSES.filter((v) => v.axis === "z" && v.at >= h.from && v.at <= h.to && h.at >= v.from && h.at <= v.to).map((v) => ({
    x: v.at, z: h.at, h, v,
    west: h.from < v.at, east: h.to > v.at, north: v.from < h.at, south: v.to > h.at,
  })),
);

/* Streets a tunnel replaces: every ramp, and four stretches with a plaza on the roof. */
const PLAZAS: [string, number, number][] = [["santa-clara", -256, 256], ["almaden", -384, -64], ["guadalupe", -256, 192], ["westside", -128, 256]];
const plazaOf = (u: Underpass) => PLAZAS.find((p) => p[0] === u.id);
for (const u of UNDERPASSES) {
  const line = Math.round((u.at - GRID_MIN) / CHUNK_SIZE);
  const plaza = plazaOf(u);
  for (let k = Math.round((u.from - GRID_MIN) / CHUNK_SIZE); k < Math.round((u.to - GRID_MIN) / CHUNK_SIZE); k++) {
    const at = GRID_MIN + k * CHUNK_SIZE;
    const ramp = (u.rampA && at === u.from) || (u.rampB && at + CHUNK_SIZE === u.to);
    if (!ramp && !(plaza && at >= plaza[1] && at < plaza[2])) continue;
    closedTmp.push(u.axis === "x" ? { axis: "h", i: k, j: line, reason: u.name } : { axis: "v", i: line, j: k, reason: u.name });
  }
}
/* Greenways: fewer cross streets on the outer roads, for longer runs between junctions. */
closeV(8, 0, 1, "Maple greenway");
closeV(5, 0, 2, "Northside greenway");
closeH(11, 12, 9, "Eastgate greenway");
closeH(11, 12, 4, "Hillside greenway");
closeV(6, 12, 13, "Southbank greenway");

/** Closed grid street segments (removed from the network). */
export const CLOSED_STREETS: ClosedStreet[] = closedTmp;
const closedSet = new Set(closedTmp.map((c) => `${c.axis},${c.i},${c.j}`));

/** True when the horizontal grid edge (i, j) exists: x from line i to i+1 on z line j. */
export function hEdgeOpen(i: number, j: number): boolean {
  if (i < 0 || i >= BLOCKS || j < 0 || j >= GRID_N) return false;
  return !closedSet.has(`h,${i},${j}`);
}

/** True when the vertical grid edge (i, j) exists: z from line j to j+1 on x line i. */
export function vEdgeOpen(i: number, j: number): boolean {
  if (i < 0 || i >= GRID_N || j < 0 || j >= BLOCKS) return false;
  return !closedSet.has(`v,${i},${j}`);
}

/** True when a junction has at least one open street edge. */
export function junctionOpen(ix: number, iz: number): boolean {
  if (ix < 0 || ix >= GRID_N || iz < 0 || iz >= GRID_N) return false;
  return (
    (ix > 0 && hEdgeOpen(ix - 1, iz)) ||
    (ix < GRID_N - 1 && hEdgeOpen(ix, iz)) ||
    (iz > 0 && vEdgeOpen(ix, iz - 1)) ||
    (iz < GRID_N - 1 && vEdgeOpen(ix, iz))
  );
}

export interface StreetEdge {
  axis: "h" | "v";
  i: number;
  j: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

/** Every open grid street segment (64 m each), in world coordinates. */
export const OPEN_STREET_EDGES: StreetEdge[] = (() => {
  const out: StreetEdge[] = [];
  for (let j = 0; j < GRID_N; j++) {
    for (let i = 0; i < BLOCKS; i++) {
      if (hEdgeOpen(i, j)) {
        out.push({ axis: "h", i, j, x1: CITY_LINES[i], z1: CITY_LINES[j], x2: CITY_LINES[i + 1], z2: CITY_LINES[j] });
      }
    }
  }
  for (let i = 0; i < GRID_N; i++) {
    for (let j = 0; j < BLOCKS; j++) {
      if (vEdgeOpen(i, j)) {
        out.push({ axis: "v", i, j, x1: CITY_LINES[i], z1: CITY_LINES[j], x2: CITY_LINES[i], z2: CITY_LINES[j + 1] });
      }
    }
  }
  return out;
})();

/** Open grid streets merged into straight runs (long straights where cross streets are closed). */
export interface StreetRun {
  axis: "h" | "v";
  /** Grid line index. */
  line: number;
  /** First and last edge index (inclusive). */
  from: number;
  to: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export const STREET_RUNS: StreetRun[] = (() => {
  const out: StreetRun[] = [];
  for (let j = 0; j < GRID_N; j++) {
    let start = -1;
    for (let i = 0; i <= BLOCKS; i++) {
      const open = i < BLOCKS && hEdgeOpen(i, j);
      if (open && start < 0) start = i;
      if (!open && start >= 0) {
        out.push({ axis: "h", line: j, from: start, to: i - 1, x1: CITY_LINES[start], z1: CITY_LINES[j], x2: CITY_LINES[i], z2: CITY_LINES[j] });
        start = -1;
      }
    }
  }
  for (let i = 0; i < GRID_N; i++) {
    let start = -1;
    for (let j = 0; j <= BLOCKS; j++) {
      const open = j < BLOCKS && vEdgeOpen(i, j);
      if (open && start < 0) start = j;
      if (!open && start >= 0) {
        out.push({ axis: "v", line: i, from: start, to: j - 1, x1: CITY_LINES[i], z1: CITY_LINES[start], x2: CITY_LINES[i], z2: CITY_LINES[j] });
        start = -1;
      }
    }
  }
  return out;
})();

/** True when a cross street exists on one side of a run node: side +1 is +z for a
 * horizontal run and +x for a vertical run. */
function crossRoadAtNode(axis: "h" | "v", line: number, k: number, side: 1 | -1): boolean {
  if (axis === "h") {
    return side > 0 ? (line < GRID_N - 1 && vEdgeOpen(k, line)) : (line > 0 && vEdgeOpen(k, line - 1));
  }
  return side > 0 ? (line < GRID_N - 1 && hEdgeOpen(line, k)) : (line > 0 && hEdgeOpen(line - 1, k));
}

/** One continuous sidewalk/curb run along one side of a street run. `p0`/`p1` are track
 * coordinates (x for a horizontal run, z for a vertical run); `open0`/`open1` mark an end
 * that terminates at a crossing street road edge (the other end is a clean dead-end). */
export interface SidewalkSegment {
  axis: "h" | "v";
  line: number;
  side: 1 | -1;
  p0: number;
  p1: number;
  open0: boolean;
  open1: boolean;
}

/** Sidewalk runs for every street. A side only breaks where a cross street actually
 * exists on that side, so T-junctions and closed cross streets keep a continuous walk
 * instead of cutting off at the kerb line. */
export function sidewalkSegments(): SidewalkSegment[] {
  const out: SidewalkSegment[] = [];
  for (const run of STREET_RUNS) {
    for (const side of [-1, 1] as const) {
      const first = run.from;
      const last = run.to + 1;
      const startOpen = crossRoadAtNode(run.axis, run.line, first, side);
      let segStart = CITY_LINES[first] + (startOpen ? ROAD_HALF : 0);
      let open0 = startOpen;
      for (let k = first + 1; k <= last; k++) {
        const isEnd = k === last;
        const cross = crossRoadAtNode(run.axis, run.line, k, side);
        if (cross || isEnd) {
          const segEnd = CITY_LINES[k] - (cross ? ROAD_HALF : 0);
          if (segEnd - segStart >= 1.2) {
            out.push({ axis: run.axis, line: run.line, side, p0: segStart, p1: segEnd, open0, open1: cross });
          }
          if (!isEnd) {
            segStart = CITY_LINES[k] + ROAD_HALF;
            open0 = true;
          }
        }
      }
    }
  }
  return out;
}

/** Junction corner pads: one per quadrant where a horizontal and vertical road arm meet,
 * so the two sidewalk arms join around the corner instead of ending in a gap. */
export function sidewalkCornerPads(): { ix: number; iz: number; qx: 1 | -1; qz: 1 | -1 }[] {
  const out: { ix: number; iz: number; qx: 1 | -1; qz: 1 | -1 }[] = [];
  for (let ix = 0; ix < GRID_N; ix++) {
    for (let iz = 0; iz < GRID_N; iz++) {
      for (const qx of [-1, 1] as const) {
        for (const qz of [-1, 1] as const) {
          const hArm = qx > 0 ? ix < BLOCKS && hEdgeOpen(ix, iz) : ix > 0 && hEdgeOpen(ix - 1, iz);
          const vArm = qz > 0 ? iz < BLOCKS && vEdgeOpen(ix, iz) : iz > 0 && vEdgeOpen(ix, iz - 1);
          if (hArm && vArm) out.push({ ix, iz, qx, qz });
        }
      }
    }
  }
  return out;
}

/** True when the horizontal street at z line j exists at coordinate x. */
function hStreetOpenAt(x: number, j: number): boolean {
  const lineIdx = Math.round((x - GRID_MIN) / CHUNK_SIZE);
  const nearV = lineIdx >= 0 && lineIdx < GRID_N && Math.abs(x - CITY_LINES[lineIdx]) <= ROAD_HALF;
  if (nearV) return junctionOpen(lineIdx, j);
  const i = clamp(Math.floor((x - GRID_MIN) / CHUNK_SIZE), 0, BLOCKS - 1);
  return hEdgeOpen(i, j);
}

/** True when the vertical street at x line i exists at coordinate z. */
function vStreetOpenAt(z: number, i: number): boolean {
  const lineIdx = Math.round((z - GRID_MIN) / CHUNK_SIZE);
  const nearH = lineIdx >= 0 && lineIdx < GRID_N && Math.abs(z - CITY_LINES[lineIdx]) <= ROAD_HALF;
  if (nearH) return junctionOpen(i, lineIdx);
  const j = clamp(Math.floor((z - GRID_MIN) / CHUNK_SIZE), 0, BLOCKS - 1);
  return vEdgeOpen(i, j);
}

/** Grid line index (0..GRID_N-1) nearest to a coordinate. */
export function nearestLineIndex(v: number): number {
  return clamp(Math.round((v - GRID_MIN) / CHUNK_SIZE), 0, GRID_N - 1);
}

/* ------------------------------------------------------------------ terrain */

const HILLS = [
  { id: "foothills", cx: -400, cz: -400, rad: 150, h: 5.0 },
  { id: "southbank", cx: 400, cz: 400, rad: 150, h: 3.5 },
];

/** Gentle analytic hill height (metres). Zero across the centre and flat at every ramp. */
export function terrainHeight(x: number, z: number): number {
  let y = 0;
  for (const h of HILLS) {
    const r = Math.hypot((x - h.cx) / h.rad, (z - h.cz) / h.rad);
    if (r < 1) y += h.h * smooth(1 - r);
  }
  return y + hillHeight(x, z);
}

/* ------------------------------------------------------------------ street tunnels */

/** The plaza on a tunnel's roof, one stretch between each pair of cross streets. */
export function plazaRuns(u: Underpass): [number, number][] {
  const out: [number, number][] = [];
  const edge = ROAD_HALF + WALK_W;
  const plaza = plazaOf(u);
  if (!plaza) return out;
  for (const line of CITY_LINES) {
    if (line < plaza[1] || line >= plaza[2]) continue;
    const from = line + edge;
    const to = line + CHUNK_SIZE - edge;
    if ((!u.rampA || from >= u.a + u.ramp - 0.5) && (!u.rampB || to <= u.b - u.ramp + 0.5)) out.push([from, to]);
  }
  return out;
}
/** Two rows of palms along every plaza. */
export const PLAZA_PALMS: { x: number; z: number }[] = UNDERPASSES.flatMap((u) =>
  plazaRuns(u).flatMap(([a, b]) =>
    [0.12, 0.5, 0.88].flatMap((k) => [-5.4, 5.4].map((side) => (u.axis === "x" ? { x: a + (b - a) * k, z: u.at + side } : { x: u.at + side, z: a + (b - a) * k }))),
  ),
);
let palmCache: { x: number; z: number }[] | null = null;
/** Palms down both sidewalks of every street that touches a tower district. */
export function streetPalms(): { x: number; z: number }[] {
  if (palmCache) return palmCache;
  const out: { x: number; z: number }[] = [];
  const off = ROAD_HALF + WALK_W - 0.35;
  for (let i = 0; i < BLOCKS; i++)
    for (let j = 1; j < GRID_N - 1; j++) {
      const from = CITY_LINES[i];
      const line = CITY_LINES[j];
      for (const [open, blockA, blockB, at] of [
        [hEdgeOpen(i, j), skylineAt(i, j - 1), skylineAt(i, j), (t: number, side: number) => ({ x: from + t, z: line + side * off })],
        [vEdgeOpen(j, i), skylineAt(j - 1, i), skylineAt(j, i), (t: number, side: number) => ({ x: line + side * off, z: from + t })],
      ] as const) {
        if (!open || Math.max(blockA, blockB) < 58) continue;
        for (const t of [21, 43]) for (const side of [-1, 1]) {
          const p = at(t, side);
          if (baseSurface(p.x, p.z) === "walk" && !openCutAt(p.x, p.z, 3)) out.push(p);
        }
      }
    }
  palmCache = out;
  return out;
}
/** Light-rail train stopped at its platform over the Santa Clara Tunnel. */
export const TRAM = { x: 32, z: 0, hx: 14, hz: 1.35 };

export interface UnderpassHit {
  u: Underpass;
  s: number;
  side: number;
  covered: boolean;
}

/** Where (x, z) is in a tunnel: `s` along it, `side` across it. Null outside every tunnel. An
 * open ramp wins over a covered line, and a line you are in over one you are only beside. */
export function underpassAt(x: number, z: number, pad = 0): UnderpassHit | null {
  let best: UnderpassHit | null = null;
  let rank = -1;
  for (const u of UNDERPASSES) {
    const s = u.axis === "x" ? x : z;
    const side = (u.axis === "x" ? z : x) - u.at;
    if (Math.abs(side) > u.halfW + pad || s < u.a - pad || s > u.b + pad) continue;
    const covered = !((u.rampA && s <= u.a + u.ramp) || (u.rampB && s >= u.b - u.ramp));
    const r = (covered ? 0 : 1) + (Math.abs(side) <= u.halfW && s >= u.a && s <= u.b ? 2 : 0);
    if (r > rank) {
      rank = r;
      best = { u, s, side, covered };
    }
  }
  return best;
}

/** True where a ramp cuts the street open, or within `pad` of it. */
export function openCutAt(x: number, z: number, pad = 0): boolean {
  const hit = underpassAt(x, z, pad);
  return !!hit && !hit.covered;
}

/** Tunnel floor below the street at distance `s` along it (0 at the mouths, negative inside). */
export const underpassDrop = (u: Underpass, s: number): number =>
  -u.depth * smooth(clamp(Math.min(u.rampA ? s - u.a : Infinity, u.rampB ? u.b - s : Infinity) / u.ramp, 0, 1));

/** Below this a rider is in the tunnel, above it on the street over the tunnel. */
const UNDER_Y = -1.6;

/** True inside the network's walls, `r` clear of them, whichever line that is. */
function insideTunnels(x: number, z: number, r: number): boolean {
  return UNDERPASSES.some((u) => {
    const s = u.axis === "x" ? x : z;
    const side = Math.abs((u.axis === "x" ? z : x) - u.at);
    return side <= u.halfW - r && s >= u.a + (u.rampA ? 0 : r) && s <= u.b - (u.rampB ? 0 : r);
  });
}

/** True on the raised sidewalk of a tunnel: inside the walls, outside every line's road. */
function tunnelWalkAt(x: number, z: number): boolean {
  return !UNDERPASSES.some((u) => {
    const s = u.axis === "x" ? x : z;
    const kerb = u.halfW - u.roadHalf;
    return (
      Math.abs((u.axis === "x" ? z : x) - u.at) <= u.roadHalf && s >= u.a + (u.rampA ? 0 : kerb) && s <= u.b - (u.rampB ? 0 : kerb)
    );
  });
}

/** Floor height in a tunnel, or null on the street (including the street over the roof). */
function underpassFloor(x: number, z: number, hintY?: number): number | null {
  const hit = underpassAt(x, z);
  if (!hit) return null;
  if (hit.covered && (hintY === undefined || !Number.isFinite(hintY) || hintY > UNDER_Y)) return null;
  return ROAD_TOP + underpassDrop(hit.u, hit.s) + (tunnelWalkAt(x, z) ? WALK_TOP - ROAD_TOP : 0);
}

/** Walls around the open ramps and all along the network underground. */
function underpassWallAt(x: number, z: number, radius: number, y: number): boolean {
  if (y > 1.6) return false;
  if (y < UNDER_Y) {
    const sandTunnel = Math.abs(x - TRENCH.x) < TRENCH.halfW + 2 && z > TRENCH.z0 - 2 && z < TRENCH.z1 + 2;
    return !sandTunnel && !insideTunnels(x, z, radius);
  }
  const hit = underpassAt(x, z, radius + 0.3);
  if (!hit || (hit.covered && !openCutAt(x, z, radius + 0.6))) return false;
  const { u, s } = hit;
  const side = Math.abs(hit.side);
  if (side < u.halfW && !hit.covered && y < underpassDrop(u, s) + 0.8) return side > u.halfW - radius && underpassDrop(u, s) < -0.7;
  const cover = Math.min(u.rampA ? Math.abs(s - u.a - u.ramp) : Infinity, u.rampB ? Math.abs(s - u.b + u.ramp) : Infinity);
  if (cover < radius + 0.3 && side < u.halfW + 0.3) return true;
  return !hit.covered && underpassDrop(u, s) < -0.7 && Math.abs(side - u.halfW) < radius + 0.25;
}

/* ------------------------------------------------------------------ surface extras */

export interface CurvedRoad {
  id: string;
  name: string;
  cx: number;
  cz: number;
  r: number;
  a0: number;
  a1: number;
  halfW: number;
}

/** Rounded corners of the perimeter boulevard plus the Maple Crescent sweep in the NE. */
export const CURVED_ROADS: CurvedRoad[] = [
  { id: "corner-ne", name: "Eastgate Corner", cx: 640, cz: -640, r: 128, a0: -Math.PI / 2, a1: 0, halfW: ROAD_HALF },
  { id: "corner-se", name: "Southbank Corner", cx: 640, cz: 640, r: 128, a0: 0, a1: Math.PI / 2, halfW: ROAD_HALF },
  { id: "corner-sw", name: "Stadium Corner", cx: -640, cz: 640, r: 128, a0: Math.PI / 2, a1: Math.PI, halfW: ROAD_HALF },
  { id: "corner-nw", name: "Foothills Corner", cx: -640, cz: -640, r: 128, a0: Math.PI, a1: (3 * Math.PI) / 2, halfW: ROAD_HALF },
  { id: "maple-crescent", name: "Maple Crescent", cx: 128, cz: -128, r: 320, a0: -Math.PI / 2, a1: 0, halfW: ROAD_HALF },
];

/** Straight non-grid boulevards (the Southbank Diagonal cuts across the SW blocks). */
export interface StraightRoad {
  id: string;
  name: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfW: number;
}

export const STRAIGHT_ROADS: StraightRoad[] = [
  { id: "southbank-diagonal", name: "Southbank Diagonal", x1: -448, z1: 192, x2: -128, z2: 448, halfW: ROAD_HALF },
];

/** True inside a straight boulevard corridor plus `pad`; `part` picks road or walk band. */
export function straightRoadAt(x: number, z: number, pad = 0): { road: boolean; walk: boolean; id: string } | null {
  for (const s of STRAIGHT_ROADS) {
    const dx = s.x2 - s.x1;
    const dz = s.z2 - s.z1;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 1e-9 ? ((x - s.x1) * dx + (z - s.z1) * dz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = s.x1 + dx * t;
    const pz = s.z1 + dz * t;
    const d = Math.hypot(x - px, z - pz);
    /* Round the two end caps into the grid junctions. */
    if (t <= 0 && Math.hypot(x - s.x1, z - s.z1) > s.halfW + WALK_W + pad) continue;
    if (t >= 1 && Math.hypot(x - s.x2, z - s.z2) > s.halfW + WALK_W + pad) continue;
    if (d <= s.halfW + pad) return { road: true, walk: true, id: s.id };
    if (d <= s.halfW + WALK_W + pad) return { road: false, walk: true, id: s.id };
  }
  return null;
}

export function inStraightRoadCorridor(x: number, z: number, pad = 0): boolean {
  return straightRoadAt(x, z, pad) !== null;
}

/** Every non-grid surface road (rounded corners, Maple Crescent, Southbank Diagonal). */
export interface SurfaceRoad {
  id: string;
  name: string;
  kind: "arc" | "straight";
  halfW: number;
  pts: { x: number; z: number }[];
}

export const SURFACE_ROADS: SurfaceRoad[] = [
  ...CURVED_ROADS.map((c) => {
    const steps = c.id === "maple-crescent" ? 36 : 20;
    const pts: { x: number; z: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = c.a0 + ((c.a1 - c.a0) * i) / steps;
      pts.push({ x: +(c.cx + Math.cos(a) * c.r).toFixed(2), z: +(c.cz + Math.sin(a) * c.r).toFixed(2) });
    }
    return { id: c.id, name: c.name, kind: "arc" as const, halfW: c.halfW, pts };
  }),
  ...STRAIGHT_ROADS.map((s) => {
    const steps = Math.max(2, Math.ceil(Math.hypot(s.x2 - s.x1, s.z2 - s.z1) / 16));
    const pts: { x: number; z: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      pts.push({ x: +(s.x1 + ((s.x2 - s.x1) * i) / steps).toFixed(2), z: +(s.z1 + ((s.z2 - s.z1) * i) / steps).toFixed(2) });
    }
    return { id: s.id, name: s.name, kind: "straight" as const, halfW: s.halfW, pts };
  }),
];

/** True inside a curved boulevard corridor plus `pad`; `part` picks the road or its walk band. */
export function curvedRoadAt(x: number, z: number, pad = 0): { road: boolean; walk: boolean; id: string } | null {
  for (const c of CURVED_ROADS) {
    const d = Math.hypot(x - c.cx, z - c.cz);
    let ang = Math.atan2(z - c.cz, x - c.cx);
    const mid = (c.a0 + c.a1) / 2;
    while (ang - mid > Math.PI) ang -= Math.PI * 2;
    while (ang - mid < -Math.PI) ang += Math.PI * 2;
    const tol = (c.halfW + WALK_W + pad + 1) / c.r;
    if (ang < c.a0 - tol || ang > c.a1 + tol) continue;
    const radial = Math.abs(d - c.r);
    if (radial <= c.halfW + pad) return { road: true, walk: true, id: c.id };
    if (radial <= c.halfW + WALK_W + pad) return { road: false, walk: true, id: c.id };
  }
  return null;
}

export function inCurvedRoadCorridor(x: number, z: number, pad = 0): boolean {
  return curvedRoadAt(x, z, pad) !== null;
}

/** Foothills Raceway: an oval circuit on a 3 x 2 tile site, blocks (0..2, 3..4). */
export const RACETRACK = {
  x: -352, z: -192, rx: 75, rz: 43, halfW: 6.5, name: "Foothills Raceway",
  /** Signed gateway on the perimeter street (x = -320, z = -128), north-east of the oval. */
  entrance: { x: -320, z: -128 },
};

/** True on the racetrack asphalt band (its own surface; the infield is separate). */
export function inRacetrackBand(x: number, z: number, pad = 0): boolean {
  const e = Math.hypot((x - RACETRACK.x) / RACETRACK.rx, (z - RACETRACK.z) / RACETRACK.rz);
  return Math.abs(e - 1) * Math.min(RACETRACK.rx, RACETRACK.rz) <= RACETRACK.halfW + pad;
}

/** Raceway centre line, 64 samples, starting east of the oval and running clockwise. */
export const RACETRACK_PATH: { x: number; z: number }[] = Array.from({ length: 64 }, (_, i) => {
  const a = (i / 64) * Math.PI * 2;
  return { x: +(RACETRACK.x + Math.cos(a) * RACETRACK.rx).toFixed(2), z: +(RACETRACK.z + Math.sin(a) * RACETRACK.rz).toFixed(2) };
});

/* ------------------------------------------------------------------ dirt lots and sand ramps */

export type SurfaceKind = "road" | "dirt" | "walk" | "grass";

export interface DirtMound {
  x: number;
  z: number;
  r: number;
  h: number;
}

export interface DirtLot {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  mounds: DirtMound[];
}

/** Jump Yard: a 3 x 3 tile (192 x 192 m) sand launch park on blocks (5..7, 8..10). */
export const JUMP_YARD = {
  id: "jump-yard", name: "Jump Yard",
  x1: -128, z1: 64, x2: 64, z2: 256,
  x: -32, z: 160,
  /** Signed gateway on the north edge street (z = 64). */
  entrance: { x: -32, z: 64 },
};

/** The whole Jump Yard is a dirt lot with landing mounds and six sand launch ramps. */
const DIRT_LOT: DirtLot = {
  id: "jump-yard",
  /* Inset from the block edge so the sand never overlaps the sidewalks around it. */
  x1: -116.8,
  z1: 75.2,
  x2: 52.8,
  z2: 244.8,
  mounds: [
    { x: -30, z: 156, r: 12, h: 3.6 },
    { x: -90, z: 152, r: 9, h: 2.6 },
    { x: 38, z: 178, r: 7, h: 1.7 },
    { x: -30, z: 232, r: 9, h: 2.6 },
    { x: 48, z: 230, r: 5, h: 0.8 },
    /* Landing mounds for the east step-up and the centre-north kicker. */
    { x: 2, z: 150, r: 8, h: 2.2 },
    { x: -58, z: 178, r: 8, h: 2.2 },
  ],
};

export const DIRT_LOTS: DirtLot[] = [DIRT_LOT];

/**
 * A sand jump ramp: curves up along `yaw` to `height` at the lip, then drops. The top
 * plateau is `width` wide and carries a sloped sand shoulder on each side (rampSideRun),
 * so a rider can climb the side from a shallow angle instead of popping onto the deck.
 */
export interface SandRamp {
  x: number;
  z: number;
  /** Direction of travel at the lip: forward is (cos yaw, sin yaw) on the x/z plane. */
  yaw: number;
  length: number;
  width: number;
  height: number;
}

/** Jump Yard launch ramps (up to 4.2 m) plus a kicker in each ramp park. */
export const RAMPS: SandRamp[] = [
  /* Jump Yard: Big Air north, north kicker (clear of the Southbank exit), east step-up,
     east kicker, west-south kicker, south kicker, centre-north kicker. */
  { x: -30, z: 196, yaw: -Math.PI / 2, length: 26, width: 9.0, height: 4.2 },
  { x: -92, z: 236, yaw: 0, length: 18, width: 6.5, height: 2.8 },
  { x: 32, z: 150, yaw: Math.PI, length: 22, width: 7.5, height: 3.4 },
  { x: 34, z: 226, yaw: -Math.PI / 2, length: 18, width: 5.5, height: 2.0 },
  { x: -92, z: 108, yaw: Math.PI / 2, length: 20, width: 6.0, height: 2.2 },
  { x: -30, z: 96, yaw: 0, length: 20, width: 6.5, height: 1.8 },
  { x: -58, z: 205, yaw: -Math.PI / 2, length: 18, width: 6.0, height: 2.6 },
  /* Ramp parks: blocks (12,5) in Eastgate and (0,6) in Westgate. */
  { x: 352, z: -96, yaw: 0, length: 14, width: 5.0, height: 1.8 },
  { x: -416, z: -32, yaw: 0, length: 14, width: 5.0, height: 1.7 },
];

/** A flat-topped sand tabletop jump: rise, flat top, landing ramp, all on one mound. */
export interface SandTabletop {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  height: number;
  /** Flat top length along the run; the two ramps share the rest. */
  topLength: number;
}

/** Jump Yard tabletop at the north-east of the lot (approach from z = 239, lands toward z = 210). */
export const TABLETOPS: SandTabletop[] = [
  { x: 6, z: 228, yaw: -Math.PI / 2, length: 22, width: 7.0, height: 1.8, topLength: 6.0 },
];

/** A line of rolling sand whoops: `count` smooth bumps along `yaw`. */
export interface SandRollers {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  height: number;
  count: number;
}

/** Rhythm section in the east-centre of the Jump Yard (ride along +x through six rollers). */
export const ROLLERS: SandRollers[] = [
  { x: 6, z: 190, yaw: 0, length: 32.0, width: 7.0, height: 0.6, count: 6 },
];

/** A curved banked berm: rises from the inside of an arc, peaks at 70% of the width, settles at the outside. */
export interface BankedTurn {
  cx: number;
  cz: number;
  r: number;
  halfW: number;
  bank: number;
  a0: number;
  a1: number;
}

/** East-centre banked turn (an arc of r = 13 m, 1.5 m tall, angles 90..270 degrees). */
export const BANKED_TURNS: BankedTurn[] = [
  { cx: 32, cz: 112, r: 13.0, halfW: 3.5, bank: 1.5, a0: Math.PI / 2, a1: (3 * Math.PI) / 2 },
];

/** A recessed underpass line: sloped entry, sunken floor, a rock bridge over the middle, sloped exit. */
export interface SandTrench {
  x: number;
  halfW: number;
  z0: number;
  z1: number;
  depth: number;
  rampLen: number;
  bridgeZ0: number;
  bridgeZ1: number;
}

/** West-side tunnel: ride down the south ramp (z 78), under Tunnel Hill (z 104..146) and up the
 * north ramp (z 176). */
export const TRENCH: SandTrench = {
  x: -110, halfW: 4, z0: 78, z1: 176, depth: 3.5, rampLen: 24, bridgeZ0: 104, bridgeZ1: 146,
};

/** The hill the tunnel runs through: flat on top, sloped to the sides, sheer at both portals. */
export const TUNNEL_HILL = { height: 2.4, topHalf: 4.6, side: 4.4 };

function tunnelHillAt(x: number, z: number): number {
  if (z < TRENCH.bridgeZ0 || z > TRENCH.bridgeZ1) return 0;
  return TUNNEL_HILL.height * lateralK(x - TRENCH.x, TUNNEL_HILL.topHalf, TUNNEL_HILL.side);
}

/** True inside the covered part of the tunnel, below the roof. */
export function inTunnel(x: number, z: number, y: number): boolean {
  const street = underpassAt(x, z);
  if (street) return street.covered && y < UNDER_Y;
  const tr = TRENCH;
  return Math.abs(x - tr.x) <= tr.halfW && z >= tr.bridgeZ0 && z <= tr.bridgeZ1 && y < terrainHeight(x, z) - 0.3;
}

/** Hold a chase camera inside the tunnel cut: off its walls and below the roof. */
export function keepCameraInTunnel(x: number, z: number, y: number, cam: { x: number; y: number; z: number }): void {
  const street = underpassAt(x, z);
  if (street && y < -0.9) {
    const { u } = street;
    const across = u.axis === "x" ? "z" : "x";
    /* Round an underground corner the camera is still in the line behind. */
    if (!insideTunnels(cam.x, cam.z, 0.6)) {
      cam[across] = clamp(cam[across], u.at - u.halfW + 0.6, u.at + u.halfW - 0.6);
      const k = u.axis;
      if (!u.rampA) cam[k] = Math.max(cam[k], u.a + 0.6);
      if (!u.rampB) cam[k] = Math.min(cam[k], u.b - 0.6);
    }
    const over = underpassAt(cam.x, cam.z, 3);
    if (street.covered || over?.covered) cam.y = Math.min(cam.y, -1.1);
    return;
  }
  const tr = TRENCH;
  if (Math.abs(x - tr.x) > tr.halfW || z < tr.z0 || z > tr.z1 || y > terrainHeight(x, z) - 0.6) return;
  cam.x = clamp(cam.x, tr.x - tr.halfW + 0.5, tr.x + tr.halfW - 0.5);
  const covered = (v: number) => v > tr.bridgeZ0 - 3 && v < tr.bridgeZ1 + 3;
  if (covered(z) || covered(cam.z)) cam.y = Math.min(cam.y, y + 2.3);
}

/** Spawn: on the street along the north edge of Jump Yard, facing west toward downtown. */
export const SPAWN = { x: 16, z: 64, yaw: -Math.PI / 2 };

/** Named places for signs, the map and navigation. */
export const LANDMARKS: { id: string; name: string; kind: string; x: number; z: number }[] = [
  { id: "amp-tower", name: "Amp Tower", kind: "tower", x: -32, z: -160 },
  { id: "clock-tower", name: "Clock Tower Park", kind: "clocktower", x: -160, z: -32 },
  { id: "campus-hall", name: "Campus Hall", kind: "hall", x: -288, z: -288 },
  { id: "stadium", name: "Amp Stadium", kind: "stadium", x: -352, z: 352 },
  { id: "racetrack", name: "Foothills Raceway", kind: "racetrack", x: RACETRACK.x, z: RACETRACK.z },
  { id: "jump-yard", name: "Jump Yard", kind: "jumppark", x: JUMP_YARD.x, z: JUMP_YARD.z },
  { id: "brick-works", name: "Brick Works", kind: "works", x: 352, z: 288 },
  { id: "hospital", name: "St. Amp Hospital", kind: "hospital", x: 288, z: 96 },
  { id: "market", name: "Market Hall", kind: "market", x: 96, z: 96 },
  { id: "junkyard", name: "Junkyard", kind: "works", x: 32, z: 32 },
  { id: "civic-park", name: "Civic Park", kind: "park", x: -96, z: 32 },
];

/* ------------------------------------------------------------------ layout queries */

/** Block index 0..BLOCKS-1 for a world coordinate. */
export function blockIndex(v: number): number {
  return clamp(Math.floor((v - GRID_MIN) / CHUNK_SIZE), 0, BLOCKS - 1);
}

/** Nearest street grid line to v (distance and line coordinate). */
export function nearestLine(v: number): { dist: number; line: number } {
  const idx = Math.round((v - GRID_MIN) / CHUNK_SIZE);
  if (idx < 0 || idx >= GRID_N) {
    const line = idx < 0 ? CITY_LINES[0] : CITY_LINES[GRID_N - 1];
    return { dist: Math.abs(v - line), line };
  }
  const line = CITY_LINES[idx];
  return { dist: Math.abs(v - line), line };
}

function moundLift(m: DirtMound, x: number, z: number): number {
  const dx = x - m.x;
  const dz = z - m.z;
  const d2 = (dx * dx + dz * dz) / (m.r * m.r);
  if (d2 >= 1) return 0;
  const k = 1 - d2;
  return m.h * k * k;
}

/** Sand shoulder width each side of a ramp or tabletop top. 1.6 x height keeps the side
 * slope at about 32 degrees, gentle enough to climb from a shallow side angle. */
export function rampSideRun(r: { height: number }): number {
  return Math.max(2.0, r.height * 1.6);
}

/** Half-width of the whole ramp footprint (top plateau plus both sloped shoulders). */
export function rampBaseHalf(r: { width: number; height: number }): number {
  return r.width / 2 + rampSideRun(r);
}

function lateralK(v: number, topHalf: number, side: number): number {
  const av = Math.abs(v);
  if (av <= topHalf) return 1;
  if (av >= topHalf + side) return 0;
  return 1 - (av - topHalf) / side;
}

/** Ramp face, 0..1 along its length: it curves up, so the lip throws the bike skyward. */
export const rampRise = (t: number): number => Math.pow(clamp(t, 0, 1), 1.6);

function rampHeightAt(r: SandRamp, x: number, z: number): number {
  const dx = x - r.x;
  const dz = z - r.z;
  const cs = Math.cos(r.yaw);
  const sn = Math.sin(r.yaw);
  const u = dx * cs + dz * sn;
  const hl = r.length / 2;
  if (u < -hl || u > hl) return 0;
  const v = -dx * sn + dz * cs;
  const k = lateralK(v, r.width / 2, rampSideRun(r));
  if (k <= 0) return 0;
  return r.height * rampRise((u + hl) / r.length) * k;
}

function tabletopHeightAt(t: SandTabletop, x: number, z: number): number {
  const dx = x - t.x;
  const dz = z - t.z;
  const cs = Math.cos(t.yaw);
  const sn = Math.sin(t.yaw);
  const u = dx * cs + dz * sn;
  const hl = t.length / 2;
  if (u < -hl || u > hl) return 0;
  const v = -dx * sn + dz * cs;
  const k = lateralK(v, t.width / 2, rampSideRun(t));
  if (k <= 0) return 0;
  const slopeLen = Math.max(0.1, (t.length - t.topLength) / 2);
  const a = -hl;
  const b = a + slopeLen;
  const c = hl - slopeLen;
  const along = u <= b ? (u - a) / slopeLen : u <= c ? 1 : (hl - u) / slopeLen;
  return t.height * clamp(along, 0, 1) * k;
}

function rollerHeightAt(r: SandRollers, x: number, z: number): number {
  const dx = x - r.x;
  const dz = z - r.z;
  const cs = Math.cos(r.yaw);
  const sn = Math.sin(r.yaw);
  const u = dx * cs + dz * sn;
  const hl = r.length / 2;
  if (u < -hl || u > hl) return 0;
  const v = -dx * sn + dz * cs;
  const ek = clamp((r.width / 2 - Math.abs(v)) / 1.4, 0, 1);
  if (ek <= 0) return 0;
  const phase = ((u + hl) / r.length) * r.count * Math.PI * 2;
  const prof = 0.5 - 0.5 * Math.cos(phase);
  return r.height * prof * smooth(ek);
}

function bankHeightAt(b: BankedTurn, x: number, z: number): number {
  const dx = x - b.cx;
  const dz = z - b.cz;
  const d = Math.hypot(dx, dz);
  const t = (d - (b.r - b.halfW)) / (2 * b.halfW);
  if (t <= 0 || t >= 1) return 0;
  let ang = Math.atan2(dz, dx);
  if (ang < b.a0 - 1e-9) ang += Math.PI * 2;
  if (ang > b.a1 + 1e-9) return 0;
  const s = (ang - b.a0) / (b.a1 - b.a0);
  const arcLen = (b.a1 - b.a0) * b.r;
  const edge = smooth(clamp((Math.min(s, 1 - s) * arcLen) / 3, 0, 1));
  const prof =
    t <= 0.7
      ? Math.sin((Math.PI / 2) * (t / 0.7))
      : Math.cos((Math.PI / 2) * ((t - 0.7) / 0.3));
  return b.bank * prof * edge;
}

/** Trench lift below the lot top, or null outside the underpass footprint. */
function trenchLift(x: number, z: number, hintY?: number): number | null {
  const tr = TRENCH;
  if (Math.abs(x - tr.x) > tr.halfW || z < tr.z0 || z > tr.z1) return null;
  if (z >= tr.bridgeZ0 && z <= tr.bridgeZ1) {
    /* Two levels here: a rider above ground is on Tunnel Hill, a rider in the cut is under it. */
    const ground = terrainHeight(x, z) + LOT_TOP;
    if (hintY === undefined || !Number.isFinite(hintY) || hintY > ground + 0.25) return null;
  }
  if (z < tr.z0 + tr.rampLen) return -tr.depth * ((z - tr.z0) / tr.rampLen);
  if (z > tr.z1 - tr.rampLen) return -tr.depth * ((tr.z1 - z) / tr.rampLen);
  return -tr.depth;
}

/** Soft terrain lift (tunnel hill, ramps, tabletops, rollers, banked turn) above the local
 * ground. `ramps: false` leaves out the launch ramps, which are drawn as their own meshes. */
export function terrainFeatureLift(x: number, z: number, ramps = true): number {
  let lift = tunnelHillAt(x, z);
  if (ramps) for (const r of RAMPS) {
    const h = rampHeightAt(r, x, z);
    if (h > lift) lift = h;
  }
  for (const t of TABLETOPS) {
    const h = tabletopHeightAt(t, x, z);
    if (h > lift) lift = h;
  }
  for (const r of ROLLERS) {
    const h = rollerHeightAt(r, x, z);
    if (h > lift) lift = h;
  }
  for (const b of BANKED_TURNS) {
    const h = bankHeightAt(b, x, z);
    if (h > lift) lift = h;
  }
  return lift;
}

/** Sand-ramp lift above the local ground, 0 outside every ramp footprint. */
export function rampLift(x: number, z: number): number {
  let lift = 0;
  for (const r of RAMPS) {
    const h = rampHeightAt(r, x, z);
    if (h > lift) lift = h;
  }
  return lift;
}

/** True when (x, z) is inside the Jump Yard sand. */
export function jumpYardSandAt(x: number, z: number): boolean {
  return lotAt(x, z) !== null;
}

/** Jump Yard sand lift (mounds + soft features) above the lot top, 0 on flat sand. */
export function jumpParkLift(x: number, z: number, ramps = true): number {
  let lift = terrainFeatureLift(x, z, ramps);
  const lot = lotAt(x, z);
  if (lot) {
    for (const m of lot.mounds) {
      const l = moundLift(m, x, z);
      if (l > lift) lift = l;
    }
  }
  return lift;
}

function lotAt(x: number, z: number): DirtLot | null {
  for (const lot of DIRT_LOTS) {
    if (x >= lot.x1 && x <= lot.x2 && z >= lot.z1 && z <= lot.z2) {
      return lot;
    }
  }
  return null;
}

function lotHeightAt(x: number, z: number, hintY?: number): number | null {
  const lot = lotAt(x, z);
  if (!lot) return null;
  const tr = trenchLift(x, z, hintY);
  if (tr !== null) return LOT_TOP + tr;
  return LOT_TOP + jumpParkLift(x, z);
}

/** True inside a ramp or jump-park feature footprint plus a margin (keeps trees and props off). */
export function inRampPad(x: number, z: number, pad = 2): boolean {
  for (const r of RAMPS) {
    const dx = x - r.x;
    const dz = z - r.z;
    const cs = Math.cos(r.yaw);
    const sn = Math.sin(r.yaw);
    const u = dx * cs + dz * sn;
    const v = -dx * sn + dz * cs;
    if (Math.abs(v) <= r.width / 2 + rampSideRun(r) + pad && Math.abs(u) <= r.length / 2 + pad) return true;
  }
  for (const t of TABLETOPS) {
    const dx = x - t.x;
    const dz = z - t.z;
    const cs = Math.cos(t.yaw);
    const sn = Math.sin(t.yaw);
    const u = dx * cs + dz * sn;
    const v = -dx * sn + dz * cs;
    if (Math.abs(v) <= t.width / 2 + rampSideRun(t) + pad && Math.abs(u) <= t.length / 2 + pad) return true;
  }
  for (const r of ROLLERS) {
    const dx = x - r.x;
    const dz = z - r.z;
    const cs = Math.cos(r.yaw);
    const sn = Math.sin(r.yaw);
    const u = dx * cs + dz * sn;
    const v = -dx * sn + dz * cs;
    if (Math.abs(v) <= r.width / 2 + pad && Math.abs(u) <= r.length / 2 + pad) return true;
  }
  for (const b of BANKED_TURNS) {
    const d = Math.hypot(x - b.cx, z - b.cz);
    if (Math.abs(d - b.r) <= b.halfW + pad) {
      let ang = Math.atan2(z - b.cz, x - b.cx);
      if (ang < b.a0 - 1e-9) ang += Math.PI * 2;
      if (ang <= b.a1 + (pad + 2) / b.r) return true;
    }
  }
  const tr = TRENCH;
  if (Math.abs(x - tr.x) <= tr.halfW + pad && z >= tr.z0 - pad && z <= tr.z1 + pad) return true;
  return false;
}

export function outOfBounds(x: number, z: number): boolean {
  return cliffAt(x, z) > 0.5;
}

/** True where the tunnel's roof is a plaza in place of a street. */
function plazaOverAt(hit: UnderpassHit): boolean {
  const p = plazaOf(hit.u);
  return !!p && hit.s >= p[1] && hit.s <= p[2];
}

/** Ground-level surface at (x, z), before choosing a layer. */
function baseSurface(x: number, z: number): SurfaceKind {
  if (outBy(x, z) > 0) return pathGap(x, z) < 0 ? "dirt" : "grass";
  const dip = underpassAt(x, z, 0);
  if (dip && !dip.covered) return tunnelWalkAt(x, z) ? "walk" : "road";
  if (lotAt(x, z)) return "dirt";
  if (inRacetrackBand(x, z)) return "road";
  const ix = nearestLineIndex(x);
  const jz = nearestLineIndex(z);
  const nx = Math.abs(x - CITY_LINES[ix]);
  const nz = Math.abs(z - CITY_LINES[jz]);
  const insideX = Math.abs(x) <= CITY_LINES[GRID_N - 1] + ROAD_HALF + WALK_W;
  const insideZ = Math.abs(z) <= CITY_LINES[GRID_N - 1] + ROAD_HALF + WALK_W;
  const hOpen = nz <= ROAD_HALF && insideX && hStreetOpenAt(x, jz);
  const vOpen = nx <= ROAD_HALF && insideZ && vStreetOpenAt(z, ix);
  const sr = straightRoadAt(x, z, 0);
  const cr = curvedRoadAt(x, z, 0);
  if (hOpen || vOpen || sr?.road || cr?.road) return "road";
  const hWalk = nz > ROAD_HALF && nz <= ROAD_HALF + WALK_W && insideX && hStreetOpenAt(x, jz);
  const vWalk = nx > ROAD_HALF && nx <= ROAD_HALF + WALK_W && insideZ && vStreetOpenAt(z, ix);
  if (hWalk || vWalk || sr?.walk || cr?.walk || (dip && plazaOverAt(dip)) || openCutAt(x, z, 2)) return "walk";
  return "grass";
}

/** Ground-level height at (x, z), including hills, sidewalks, dirt mounds and sand ramps. */
export function baseHeightAt(x: number, z: number, hintY?: number): number {
  const t = terrainHeight(x, z);
  const dip = underpassFloor(x, z, hintY);
  if (dip !== null) return t + dip;
  const lot = lotHeightAt(x, z, hintY);
  if (lot !== null) return t + lot;
  const surface = baseSurface(x, z);
  const lift = rampLift(x, z);
  return t + (surface === "walk" ? WALK_TOP : 0) + lift;
}

/** Height at (x, z). With `hintY` (the rider's height) a rider in a tunnel gets its floor and
 * a rider on the street above gets the street; without it the answer is always the street. */
export function heightAtPoint(x: number, z: number, hintY?: number): number {
  const base = baseHeightAt(x, z, hintY);
  const deck = hintY === undefined ? null : skywayAt(x, z, hintY);
  return deck !== null && deck > base ? deck : base;
}

export function surfaceAtPoint(x: number, z: number, hintY?: number): SurfaceKind {
  if (hintY !== undefined && hintY < UNDER_Y && underpassAt(x, z)) return tunnelWalkAt(x, z) ? "walk" : "road";
  if (hintY !== undefined) {
    const deck = skywayAt(x, z, hintY);
    if (deck !== null && deck > terrainHeight(x, z) - 0.1) return "road";
  }
  if (rampLift(x, z) > 0.001) return "dirt";
  return baseSurface(x, z);
}

/** No open water in revision 2; kept for FreeWorld compatibility. */
export function inWaterAt(_x: number, _z: number, _hintY?: number): boolean {
  return false;
}

/* ------------------------------------------------------------------ districts */

export function districtAt(x: number, z: number): string {
  if (Math.max(Math.abs(x), Math.abs(z)) > 640) return z < -Math.abs(x) ? "Rose Garden" : z > Math.abs(x) ? "Willow Glen" : x > 0 ? "Alum Rock" : "Burbank";
  if (Math.abs(x) <= 192 && Math.abs(z) <= 192) return "Downtown Core";
  if (x >= 256 && z <= -192) return "Neon Heights";
  if (x <= -192 && z >= 448) return "Little Saigon";
  if (Math.abs(x) < 300 && Math.abs(z) < 300) return "Midtown";
  if (x < -128 && z < -128) return "Foothills";
  if (x < -160 && z >= 128) return "Stadium Quarter";
  if (x >= 256 && z >= 128) return "Works District";
  if (x >= 256 && z < 128) return "Eastgate";
  if (z < -128 && x >= -128) return "Maple Heights";
  if (z >= 128 && x >= -160) return "Southbank";
  if (x < -128) return "Westgate";
  return "Northside";
}

/* ------------------------------------------------------------------ blocks */

export type BlockKind =
  | "core"
  | "mid"
  | "homes"
  | "industrial"
  | "campus"
  | "park"
  | "ramp-park"
  | "dirt"
  | "tower"
  | "stadium"
  | "parking"
  | "clockpark"
  | "hall"
  | "works"
  | "racetrack"
  | "hospital"
  | "market"
  | "junkyard"
  | "superblock";

/** A painted parking bay in a surface parking lot. */
export interface ParkingBay {
  x: number;
  z: number;
  yaw: number;
}

/** A static car parked in a bay (drawn by the chunk streamer, never simulated). */
export interface ParkedCarSpot {
  x: number;
  z: number;
  yaw: number;
  color: number;
  variant: number;
}

export interface Parcel {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  mat: number;
  /** Houses only: which way the front door looks along z, and where the garage stands. */
  front?: 1 | -1;
  garage?: { x: number; z: number; w: number; d: number };
}

export interface TreeSpot {
  x: number;
  z: number;
  scale: number;
  salt: number;
}

export interface LampSpot {
  x: number;
  z: number;
  /** Corner sign: arm points toward the street junction. */
  sx: number;
  sz: number;
}

export interface RockSpot {
  x: number;
  z: number;
  scale: number;
}

export interface BlockPlan {
  bx: number;
  bz: number;
  kind: BlockKind;
  parcels: Parcel[];
  trees: TreeSpot[];
  lamps: LampSpot[];
  rocks: RockSpot[];
  colliders: Collider[];
  /** Surface parking lot rectangle (ground + painted bays), when the block has one. */
  parking?: { x1: number; z1: number; x2: number; z2: number };
  bays: ParkingBay[];
  parkedCars: ParkedCarSpot[];
  /** Houses only: concrete from the garage to the street, fence panels 2.4 m long, and mailboxes. */
  drives?: { x: number; z: number; w: number; d: number }[];
  fences?: { x: number; z: number; yaw: number; color: number }[];
  mailboxes?: { x: number; z: number; yaw: number }[];
}

const inner = (...keys: string[]) => new Set(keys.map((k) => k.split(",").map((n) => Number(n) + IN).join(",")));
const PARKS = new Set([...inner("5,7", "6,7", "3,5", "3,9", "11,4", "4,1", "3,3", "10,3", "3,10", "10,10", "-2,5", "15,9", "7,-2", "5,15"), "0,0", "23,0", "0,23", "23,23", "2,2", "21,2", "2,21", "21,21"]);
const RAMP_PARKS = inner("12,5", "0,6");
const CAMPUS = inner("2,2", "3,2", "3,1");
const PARKING_BLOCKS = inner("11,3", "12,9", "1,5", "12,3", "8,9", "11,9", "15,2", "-2,12");
const CLOCK_BLOCK = inner("4,6");
const HALL_BLOCK = inner("2,2");
const WORKS_BLOCK = inner("12,11");
const TOWER_BLOCK = inner("6,4");
const STADIUM_BLOCK = inner("1,12");
const MARKET_BLOCK = inner("8,8");
const HOSPITAL_BLOCK = inner("11,8");
const RACETRACK_BLOCKS = inner("0,3", "1,3", "2,3", "0,4", "1,4", "2,4");
const JUMP_YARD_BLOCKS = inner("5,8", "6,8", "7,8", "5,9", "6,9", "7,9", "5,10", "6,10", "7,10");

/** Landmark centres, metres. */
export const TOWER_SPOT = { x: -32, z: -160 };
export const STADIUM_SPOT = { x: -352, z: 352 };
export const HALL_SPOT = { x: -288, z: -288 };
export const WORKS_SPOT = { x: 352, z: 288 };
export const MARKET_SPOT = { x: 96, z: 96 };
/** Where found parts are turned in: the block beside the start, open to the street on its south side. */
export const JUNKYARD = { name: "Junkyard", x: 32, z: 32, gateZ: 51.6, drop: { x: 32, z: 34, r: 7 }, crusher: { x: 32, z: 19 } };
/** Stacks of wrecked cars round the edge of the yard, `n` high. */
export const JUNK_STACKS: { x: number; z: number; yaw: number; n: number }[] = [
  ...[20, 26, 32, 38, 44].map((z, i) => ({ x: 13.6, z, yaw: Math.PI / 2, n: 2 + ((i * 2) % 3) })),
  ...[20, 26, 32, 38, 44].map((z, i) => ({ x: 50.4, z, yaw: Math.PI / 2, n: 3 + (i % 2) })),
  ...[20, 25.4].map((x, i) => ({ x, z: 13.4, yaw: 0, n: 3 - i })),
  ...[39, 44.4].map((x, i) => ({ x, z: 13.4, yaw: 0, n: 2 + i })),
];
export const HOSPITAL_SPOT = { x: 288, z: 96 };

function insideRing(bx: number, bz: number): boolean {
  return bx >= 6 && bx <= 17 && bz >= 6 && bz <= 17;
}

/** Tower districts: downtown, Neon Heights in the north-east and Little Saigon in the south-west. */
const SKYLINE = [
  { bx: 11.5, bz: 11.5, reach: 4.6, h: 118 },
  { bx: 17.5, bz: 6, reach: 3.4, h: 104 },
  { bx: 6, bz: 18.5, reach: 2.8, h: 82 },
  { bx: 18, bz: 13.5, reach: 2.2, h: 66 },
];
/** How tall buildings may be on a block, metres: 0 out in the low neighborhoods. */
export function skylineAt(bx: number, bz: number): number {
  let top = 0;
  for (const c of SKYLINE) top = Math.max(top, c.h * Math.exp(-(((bx - c.bx) ** 2 + (bz - c.bz) ** 2) / (2 * c.reach * c.reach))));
  return top;
}
/** Building height for a tower lot: a few landmarks, many mid-rises. `r` is 0 to 1. */
const towerHeight = (bx: number, bz: number, r: number): number => 13 + r * 10 + skylineAt(bx, bz) * (0.28 + 0.72 * r * r);

/** A superblock is a group of blocks merged by closed street segments. */
export interface BlockGroup {
  bx0: number;
  bx1: number;
  bz0: number;
  bz1: number;
  /** Number of merged 64 m tiles. */
  tiles: number;
  rootBx: number;
  rootBz: number;
}

const BLOCK_GROUPS: BlockGroup[] = [];
const blockGroupId = new Int16Array(BLOCKS * BLOCKS).fill(-1);
(() => {
  const key = (bx: number, bz: number) => bz * BLOCKS + bx;
  for (let bz = 0; bz < BLOCKS; bz++) {
    for (let bx = 0; bx < BLOCKS; bx++) {
      if (blockGroupId[key(bx, bz)] >= 0) continue;
      const gid = BLOCK_GROUPS.length;
      const g = { bx0: bx, bx1: bx, bz0: bz, bz1: bz, tiles: 1, rootBx: bx, rootBz: bz };
      const queue: [number, number][] = [[bx, bz]];
      blockGroupId[key(bx, bz)] = gid;
      while (queue.length) {
        const [cx, cz] = queue.pop() as [number, number];
        const add = (nx: number, nz: number) => {
          if (nx < 0 || nx >= BLOCKS || nz < 0 || nz >= BLOCKS) return;
          if (blockGroupId[key(nx, nz)] >= 0) return;
          blockGroupId[key(nx, nz)] = gid;
          g.bx0 = Math.min(g.bx0, nx);
          g.bx1 = Math.max(g.bx1, nx);
          g.bz0 = Math.min(g.bz0, nz);
          g.bz1 = Math.max(g.bz1, nz);
          g.tiles += 1;
          queue.push([nx, nz]);
        };
        const joined = (axis: "h" | "v", i: number, j: number) => mergeSet.has(`${axis},${i},${j}`);
        if (cx > 0 && joined("v", cx, cz)) add(cx - 1, cz);
        if (cx < BLOCKS - 1 && joined("v", cx + 1, cz)) add(cx + 1, cz);
        if (cz > 0 && joined("h", cx, cz)) add(cx, cz - 1);
        if (cz < BLOCKS - 1 && joined("h", cx, cz + 1)) add(cx, cz + 1);
      }
      g.rootBx = g.bx0;
      g.rootBz = g.bz0;
      BLOCK_GROUPS.push(g);
    }
  }
})();

/** The merged-block group that contains block (bx, bz), or null when it is a plain 1x1 block. */
export function superblockAt(bx: number, bz: number): BlockGroup | null {
  if (bx < 0 || bx >= BLOCKS || bz < 0 || bz >= BLOCKS) return null;
  const g = BLOCK_GROUPS[blockGroupId[bz * BLOCKS + bx]];
  return g && g.tiles > 1 ? g : null;
}

/** Every merged-block group (superblocks, Jump Yard, Foothills Raceway). */
export function allSuperblocks(): BlockGroup[] {
  return BLOCK_GROUPS.filter((g) => g.tiles > 1).map((g) => ({ ...g }));
}

function singleKindOf(bx: number, bz: number): BlockKind {
  const k = `${bx},${bz}`;
  if (RAMP_PARKS.has(k)) return "ramp-park";
  if (CLOCK_BLOCK.has(k)) return "clockpark";
  if (bx === blockIndex(JUNKYARD.x) && bz === blockIndex(JUNKYARD.z)) return "junkyard";
  if (HALL_BLOCK.has(k)) return "hall";
  if (HOSPITAL_BLOCK.has(k)) return "hospital";
  if (TOWER_BLOCK.has(k)) return "tower";
  if (STADIUM_BLOCK.has(k)) return "stadium";
  if (PARKING_BLOCKS.has(k)) return "parking";
  if (PARKS.has(k)) return "park";
  if (CAMPUS.has(k)) return "campus";
  if (bx < SUBURB || bz < SUBURB || bx >= BLOCKS - SUBURB || bz >= BLOCKS - SUBURB) return "homes";
  if (skylineAt(bx, bz) > 42) return "core";
  if (insideRing(bx, bz) || skylineAt(bx, bz) > 12) return "mid";
  if (bx >= 16 && bz >= 15) return "industrial";
  return "homes";
}

/** Kind for the root block of a merged group (or the only block of a plain block). */
function kindOfGroup(g: BlockGroup): BlockKind {
  let dirt = 0;
  let race = 0;
  let works = false;
  let market = false;
  for (let bz = g.bz0; bz <= g.bz1; bz++) {
    for (let bx = g.bx0; bx <= g.bx1; bx++) {
      const k = `${bx},${bz}`;
      if (JUMP_YARD_BLOCKS.has(k)) dirt += 1;
      if (RACETRACK_BLOCKS.has(k)) race += 1;
      if (WORKS_BLOCK.has(k)) works = true;
      if (MARKET_BLOCK.has(k)) market = true;
    }
  }
  if (dirt > 0) return "dirt";
  if (race > 0) return "racetrack";
  if (works) return "works";
  if (market) return "market";
  if (g.tiles > 1) return "superblock";
  return singleKindOf(g.bx0, g.bz0);
}

const plazaRoofAt = (x: number, z: number, pad: number): boolean => {
  const hit = underpassAt(x, z, pad);
  return !!hit && hit.covered && plazaOverAt(hit);
};

/** Sampling grid: true when a rectangle is clear of tunnel cuts, curved and diagonal roads. */
function rectClear(x: number, z: number, w: number, d: number, pad = 1.2): boolean {
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const sx = x - w / 2 + (w * i) / 4;
      const sz = z - d / 2 + (d * j) / 4;
      if (openCutAt(sx, sz, pad) || plazaRoofAt(sx, sz, pad) || inCurvedRoadCorridor(sx, sz, pad) || inStraightRoadCorridor(sx, sz, pad)) {
        return false;
      }
    }
  }
  return true;
}

function pointClear(x: number, z: number, pad: number): boolean {
  return !openCutAt(x, z, pad) && !plazaRoofAt(x, z, pad) && !inCurvedRoadCorridor(x, z, pad) && !inStraightRoadCorridor(x, z, pad);
}

/** Fit a parcel inside the block, shrinking it if a corridor clips a corner. */
function fitParcel(par: { x: number; z: number; w: number; d: number }): { x: number; z: number; w: number; d: number } | null {
  const ws = [1, 0.82, 0.64, 0.48, 0.34];
  const ds = [1, 0.86, 0.72, 0.58];
  for (const fw of ws) {
    for (const fd of ds) {
      const w = par.w * fw;
      const d = par.d * fd;
      if (w < 4.5 || d < 4.5) continue;
      if (rectClear(par.x, par.z, w, d, 1.3)) return { x: par.x, z: par.z, w, d };
    }
  }
  return null;
}

const planCache = new Map<number, BlockPlan>();

export function blockPlan(bxIn: number, bzIn: number): BlockPlan {
  const bx = clamp(bxIn, 0, BLOCKS - 1);
  const bz = clamp(bzIn, 0, BLOCKS - 1);
  const key = bx * 100 + bz;
  const hit = planCache.get(key);
  if (hit) return hit;

  /* A block merged into a superblock returns a fragment: the root block holds the
     parcels, trees, parking and parked cars; fragments re-export the root colliders so
     collisions work anywhere in a long merged block. */
  const group = BLOCK_GROUPS[blockGroupId[bz * BLOCKS + bx]];
  if (bx !== group.rootBx || bz !== group.rootBz) {
    const root = blockPlan(group.rootBx, group.rootBz);
    const frag: BlockPlan = {
      bx, bz, kind: root.kind,
      parcels: [], trees: [], lamps: [], rocks: [],
      colliders: root.colliders,
      bays: [], parkedCars: [],
    };
    planCache.set(key, frag);
    return frag;
  }

  const wx0 = CITY_LINES[bx];
  const wz0 = CITY_LINES[bz];
  const cx = wx0 + CHUNK_SIZE / 2;
  const cz = wz0 + CHUNK_SIZE / 2;
  /** Block numbers as the look of a block knows them, so growing the city redraws nothing. */
  const kx = bx - SUBURB;
  const kz = bz - SUBURB;
  const declared = kindOfGroup(group);
  const parcels: Parcel[] = [];
  const trees: TreeSpot[] = [];
  const lamps: LampSpot[] = [];
  const rocks: RockSpot[] = [];
  const colliders: Collider[] = [];
  const bays: ParkingBay[] = [];
  const parkedCars: ParkedCarSpot[] = [];
  let parking: BlockPlan["parking"];

  const innerLo = SETBACK;
  const innerHi = CHUNK_SIZE - SETBACK;
  const ax0 = wx0 + innerLo;
  const ax1 = wx0 + innerHi;
  const az0 = wz0 + innerLo;
  const az1 = wz0 + innerHi;

  /* Blocks clipped by a curved corner road cannot hold a parking lot: they fall
     back to the ordinary building kind for their district. */
  let corridorHit = false;
  for (let i = 0; i <= 6 && !corridorHit; i++) {
    for (let j = 0; j <= 6 && !corridorHit; j++) {
      const sx = wx0 + (CHUNK_SIZE * i) / 6;
      const sz = wz0 + (CHUNK_SIZE * j) / 6;
      if (!pointClear(sx, sz, 2.2)) corridorHit = true;
    }
  }
  const kind: BlockKind =
    declared === "parking" && corridorHit ? (insideRing(bx, bz) ? "mid" : "homes") : declared;

  const addCornerTrees = (chance: number) => {
    for (let t = 0; t < 2; t++) {
      const tx = t === 0 ? wx0 + ROAD_HALF + WALK_W + 1.0 : wx0 + CHUNK_SIZE - ROAD_HALF - WALK_W - 1.0;
      const tz = t === 0 ? wz0 + CHUNK_SIZE - ROAD_HALF - WALK_W - 1.0 : wz0 + ROAD_HALF + WALK_W + 1.0;
      if (hash(7, kx * 7 + t, kz, 341) < chance && !inRampPad(tx, tz, 1) && pointClear(tx, tz, 0.8)) {
        trees.push({ x: tx, z: tz, scale: 0.55 + hash(7, kx, kz + t, 342) * 0.3, salt: bx + t });
      }
    }
  };

  /* Trees along the outer edge of a merged group (offset inside the sidewalk). */
  const addEdgeTrees = (grp: BlockGroup, chance: number) => {
    const x0 = CITY_LINES[grp.bx0] + ROAD_HALF + WALK_W + 0.9;
    const x1 = CITY_LINES[grp.bx1 + 1] - ROAD_HALF - WALK_W - 0.9;
    const z0 = CITY_LINES[grp.bz0] + ROAD_HALF + WALK_W + 0.9;
    const z1 = CITY_LINES[grp.bz1 + 1] - ROAD_HALF - WALK_W - 0.9;
    const step = 10;
    const add = (tx: number, tz: number, salt: number) => {
      if (hash(7, Math.round(tx), Math.round(tz), 395 + salt) > chance) return;
      if (inRampPad(tx, tz, 1)) return;
      if (!pointClear(tx, tz, 1.0)) return;
      for (const t of trees) if (Math.abs(t.x - tx) < 2.5 && Math.abs(t.z - tz) < 2.5) return;
      trees.push({ x: tx, z: tz, scale: 0.6 + hash(7, salt, Math.round(tx), 396) * 0.32, salt });
    };
    for (let t = x0; t <= x1 + 0.01; t += step) {
      add(t, z0, 1);
      add(t, z1, 2);
    }
    for (let t = z0 + step; t <= z1 - step; t += step) {
      add(x0, t, 3);
      add(x1, t, 4);
    }
  };

  /* Six lots to a block, three facing each street: a house, a garage with a driveway, a lawn
     with a tree, and fences between the yards. */
  const drives: NonNullable<BlockPlan["drives"]> = [];
  const fences: NonNullable<BlockPlan["fences"]> = [];
  const mailboxes: NonNullable<BlockPlan["mailboxes"]> = [];
  const buildHomes = () => {
    const lot = (ax1 - ax0) / 3;
    const tint = [0xf4f0e6, 0xc9a87a, 0xe6e9ec][Math.floor(hash(7, bx, bz, 401) * 3)];
    const fence = (x: number, z: number, yaw: number) => {
      if (rectClear(x, z, 2.4, 2.4, 0.6)) fences.push({ x, z, yaw, color: tint });
    };
    for (const face of [-1, 1] as const)
      for (let i = 0; i < 3; i++) {
        const lx = ax0 + lot * (i + 0.5);
        const kerb = face < 0 ? az0 : az1;
        if (!rectClear(lx, kerb - face * 6, lot - 0.4, 15, 0.8)) continue;
        const r = hash(7, bx * 9 + i, bz * 11 + face, 402);
        /* The garage swaps sides from lot to lot. */
        const hand = hash(7, bx + i, bz * 5 + face, 403) < 0.5 ? -1 : 1;
        const w = 7.4 + r * 0.9;
        const d = 8.4 + hash(7, bx + i, bz + face, 404) * 1.6;
        const hx = lx - hand * 1.9;
        const hz = kerb - face * (2.6 + d / 2);
        const garage = { x: lx + hand * 4, z: kerb - face * (4.4 + 3), w: 3.9, d: 6 };
        parcels.push({ x: hx, z: hz, w, d, h: r < 0.55 ? 3.3 : 6.1, mat: bx * 3 + bz + i * 2 + face, front: face, garage });
        colliders.push({ x: hx, z: hz, hx: w / 2, hz: d / 2 }, { x: garage.x, z: garage.z, hx: garage.w / 2, hz: garage.d / 2 });
        const street = face < 0 ? wz0 + ROAD_HALF + WALK_W : wz0 + CHUNK_SIZE - ROAD_HALF - WALK_W;
        const door = garage.z + (face * garage.d) / 2;
        drives.push({ x: garage.x, z: (street + door) / 2, w: 3.3, d: Math.abs(door - street) });
        if (hash(7, bx * 3 + i, bz + face, 405) < 0.78) {
          const cz = door + face * 2.7;
          parkedCars.push({ x: garage.x, z: cz, yaw: (face * Math.PI) / 2, color: Math.floor(r * 97) % 8, variant: [0, 1, 5][Math.floor(r * 53) % 3] });
          colliders.push({ x: garage.x, z: cz, hx: 1.05, hz: 2.2 });
        }
        trees.push({ x: lx - hand * 4.6, z: kerb + face * 0.6, scale: 0.55 + r * 0.35, salt: i + bx });
        mailboxes.push({ x: garage.x - hand * 2.4, z: street + face * (WALK_W - 0.4), yaw: face > 0 ? 0 : Math.PI });
        for (let k = 0; k < 3; k++) if (i < 2) fence(ax0 + lot * (i + 1), kerb - face * (6.2 + k * 2.4), Math.PI / 2);
      }
    for (let x = ax0 + 1.2; x < ax1 - 1; x += 2.42) fence(x, cz, 0);
  };

  if (kind === "dirt") {
    rocks.push({ x: -98, z: 79, scale: 0.9 });
    rocks.push({ x: 50, z: 241, scale: 1.05 });
  } else if (kind === "racetrack") {
    /* The pit garage stands on the infield, clear of the oval band.
       The grass around it is open: riders can cut across it. */
    parcels.push({ x: -352, z: -204, w: 34, d: 7, h: 7, mat: 62 });
    colliders.push({ x: -352, z: -204, hx: 17, hz: 3.5 });
    /* A ring of trees around the outside of the oval, inside the site's corners. */
    const rtTrees: [number, number][] = [
      [-435, -243], [-435, -141], [-269, -243], [-269, -141],
      [-435, -160], [-269, -224], [-408, -243], [-296, -141],
      [-435, -224], [-269, -160],
    ];
    for (const [tx, tz] of rtTrees) {
      if (inRacetrackBand(tx, tz, 3)) continue;
      if (Math.abs(tx + 320) < 11 && Math.abs(tz + 128) < 9) continue;
      if (!pointClear(tx, tz, 1.0)) continue;
      trees.push({
        x: tx, z: tz,
        scale: 0.72 + hash(7, Math.round(tx), Math.round(tz), 381) * 0.3,
        salt: Math.round(tx + tz),
      });
    }
  } else if (kind === "works") {
    /* Brick Works on the merged 2 x 1 site: landmark colliders plus one big shed. */
    colliders.push({ x: WORKS_SPOT.x - 4, z: WORKS_SPOT.z + 2, hx: 17, hz: 12 });
    colliders.push({ x: WORKS_SPOT.x + 15, z: WORKS_SPOT.z - 9, hx: 2.4, hz: 2.4 });
    const wsx = CITY_LINES[group.bx0] + 32;
    const wfit = fitParcel({ x: wsx, z: WORKS_SPOT.z + 4, w: 42, d: 38 });
    if (wfit) {
      parcels.push({ x: wfit.x, z: wfit.z, w: wfit.w, d: wfit.d, h: 9.5, mat: 71 });
      colliders.push({ x: wfit.x, z: wfit.z, hx: wfit.w / 2, hz: wfit.d / 2 });
    }
    addEdgeTrees(group, 0.4);
  } else if (kind === "junkyard") {
    colliders.push({ x: JUNKYARD.crusher.x, z: JUNKYARD.crusher.z, hx: 4.9, hz: 2.8 });
    for (const s of JUNK_STACKS) colliders.push({ x: s.x, z: s.z, hx: s.yaw ? 1.1 : 2.6, hz: s.yaw ? 2.6 : 1.1 });
    for (const s of [-1, 1]) colliders.push({ x: JUNKYARD.x + s * 9, z: JUNKYARD.gateZ, hx: 0.4, hz: 0.4 });
  } else if (kind === "market") {
    colliders.push({ x: MARKET_SPOT.x, z: MARKET_SPOT.z, hx: 16, hz: 11 });
    colliders.push({ x: MARKET_SPOT.x - 16, z: MARKET_SPOT.z - 14, hx: 5, hz: 5 });
    /* Arcade sheds fill the other half of the merged market block. */
    const sheds: [number, number, number, number, number][] = [
      [156, 82, 42, 12, 6], [156, 112, 38, 13, 5.5],
    ];
    for (const [sx, sz, sw, sd, sh] of sheds) {
      const sfit = fitParcel({ x: sx, z: sz, w: sw, d: sd });
      if (!sfit) continue;
      parcels.push({ x: sfit.x, z: sfit.z, w: sfit.w, d: sfit.d, h: sh, mat: 72 });
      colliders.push({ x: sfit.x, z: sfit.z, hx: sfit.w / 2, hz: sfit.d / 2 });
    }
    addEdgeTrees(group, 0.55);
  } else if (kind === "superblock") {
    /* Merged 2x1 / 1x2 / 2x2 / 2x3 site: one big footprint per tile plus plaza trees. */
    const inRing = insideRing(group.bx0, group.bz0) || insideRing(group.bx1, group.bz1);
    const cells: [number, number][] = [];
    for (let sbx = group.bx0; sbx <= group.bx1; sbx++) {
      for (let sbz = group.bz0; sbz <= group.bz1; sbz++) cells.push([sbx, sbz]);
    }
    cells.forEach(([sbx, sbz], ci) => {
      const ccx2 = CITY_LINES[sbx] + 32;
      const ccz2 = CITY_LINES[sbz] + 32;
      const r = hash(7, (sbx - SUBURB) * 7 + ci, (sbz - SUBURB) * 5, 391);
      /* Up to 23 m each way from the middle, but never past the setback on an outer street. */
      const half = 18 + r * 5;
      const x0 = Math.max(ccx2 - half, CITY_LINES[group.bx0] + SETBACK);
      const x1 = Math.min(ccx2 + half, CITY_LINES[group.bx1 + 1] - SETBACK);
      const z0 = Math.max(ccz2 - half, CITY_LINES[group.bz0] + SETBACK);
      const z1 = Math.min(ccz2 + half, CITY_LINES[group.bz1 + 1] - SETBACK);
      const fit = fitParcel({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 });
      if (!fit) return;
      let h: number;
      if (inRing || skylineAt(sbx, sbz) > 12) h = towerHeight(sbx, sbz, r);
      else if (sbx >= 16 && sbz >= 15) h = 8 + r * 5;
      else h = 7 + r * 9;
      parcels.push({ x: fit.x, z: fit.z, w: fit.w, d: fit.d, h, mat: 32 + sbx * 3 + sbz + ci });
      colliders.push({ x: fit.x, z: fit.z, hx: fit.w / 2, hz: fit.d / 2 });
    });
    addEdgeTrees(group, 0.5);
    /* Plaza trees in the gaps where the closed streets used to run. */
    for (let sbx = group.bx0; sbx < group.bx1; sbx++) {
      for (let sbz = group.bz0; sbz <= group.bz1; sbz++) {
        const tx = CITY_LINES[sbx + 1];
        const tz = CITY_LINES[sbz] + 14 + hash(7, (sbx - SUBURB), (sbz - SUBURB), 397) * 36;
        if (pointClear(tx, tz, 1.2)) trees.push({ x: tx, z: tz, scale: 0.7, salt: sbx + sbz + 70 });
      }
    }
  } else if (kind === "park" || kind === "ramp-park") {
    const total = kind === "park" ? 11 : 6;
    const avoidRamp = kind === "ramp-park";
    let placed = 0;
    let tries = 0;
    while (placed < total && tries < total * 12) {
      tries += 1;
      const tx = ax0 + 1.5 + hash(7, kx * 13 + placed + tries, kz, 311) * (ax1 - ax0 - 3);
      const tz = az0 + 1.5 + hash(7, kx, kz * 17 + placed + tries, 312) * (az1 - az0 - 3);
      if (avoidRamp && inRampPad(tx, tz, 2.5)) continue;
      if (!pointClear(tx, tz, 1.4)) continue;
      let clash = false;
      for (const t of trees) {
        if (Math.abs(t.x - tx) < 3 && Math.abs(t.z - tz) < 3) clash = true;
      }
      if (clash) continue;
      trees.push({ x: tx, z: tz, scale: 0.85 + hash(7, kx + placed, kz + tries, 313) * 0.7, salt: placed + tries });
      placed += 1;
    }
  } else if (kind === "tower") {
    colliders.push({ x: TOWER_SPOT.x, z: TOWER_SPOT.z, hx: 9, hz: 9 });
    addCornerTrees(0.9);
    trees.push({ x: wx0 + 11.4, z: wz0 + 11.4, scale: 0.72, salt: 11 });
    trees.push({ x: wx0 + 52.6, z: wz0 + 52.6, scale: 0.7, salt: 12 });
  } else if (kind === "stadium") {
    colliders.push({ x: STADIUM_SPOT.x, z: STADIUM_SPOT.z, hx: 17.5, hz: 17.5 });
    for (const [ox, oz] of [
      [-20.5, -20.5], [20.5, -20.5], [-20.5, 20.5], [20.5, 20.5],
    ] as [number, number][]) {
      trees.push({ x: cx + ox, z: cz + oz, scale: 0.8, salt: ox + oz });
    }
  } else if (kind === "clockpark") {
    colliders.push({ x: cx, z: cz, hx: 3.2, hz: 3.2 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.35;
      const rad = 14 + hash(7, kx, i, 361) * 8;
      trees.push({ x: cx + Math.cos(a) * rad, z: cz + Math.sin(a) * rad, scale: 0.85 + hash(7, kx, i, 362) * 0.35, salt: i });
    }
    trees.push({ x: cx - 8, z: cz + 5, scale: 0.8, salt: 21 });
    trees.push({ x: cx + 9, z: cz - 6, scale: 0.85, salt: 22 });
  } else if (kind === "hall") {
    colliders.push({ x: HALL_SPOT.x, z: HALL_SPOT.z, hx: 17, hz: 11.5 });
    addCornerTrees(0.85);
    trees.push({ x: cx - 21, z: cz, scale: 0.8, salt: 31 });
    trees.push({ x: cx + 21, z: cz, scale: 0.8, salt: 32 });
  } else if (kind === "hospital") {
    colliders.push({ x: HOSPITAL_SPOT.x, z: HOSPITAL_SPOT.z, hx: 18, hz: 13 });
    addCornerTrees(0.75);
    trees.push({ x: cx - 20.6, z: cz + 18, scale: 0.78, salt: 52 });
    trees.push({ x: cx + 20.6, z: cz - 18, scale: 0.78, salt: 53 });
  } else if (kind === "parking") {
    /* Surface parking lot with a storefront strip along the street-side edge. */
    const storeD = 8.6;
    const parR = hash(7, kx, kz, 351);
    const pw = ax1 - ax0 - 1.5;
    const ph = 5.2 + parR * 3.6;
    const pz = az0 + storeD / 2;
    parcels.push({ x: cx, z: pz, w: pw, d: storeD, h: ph, mat: kx * 5 + kz });
    colliders.push({ x: cx, z: pz, hx: pw / 2, hz: storeD / 2 });
    const lotX0 = ax0 + 1.2;
    const lotX1 = ax1 - 1.2;
    const lotZ0 = az0 + storeD + 2.6;
    const lotZ1 = az1 - 1.2;
    parking = { x1: lotX0, z1: lotZ0, x2: lotX1, z2: lotZ1 };
    for (let r = 0; r < 3; r++) {
      const rz = lotZ0 + 3.5 + r * 10.6;
      if (rz > lotZ1 - 1.0) continue;
      const yaw = r % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
      for (let sx = lotX0 + 2.4; sx <= lotX1 - 2.4; sx += 2.9) {
        bays.push({ x: sx, z: rz, yaw });
        if (hash(7, kx * 31 + Math.round(sx * 10), kz * 17 + r, 352) < 0.93) {
          parkedCars.push({
            x: sx,
            z: rz,
            yaw,
            color: Math.floor(hash(7, kx + Math.round(sx * 10), kz + r, 353) * 8),
            variant: Math.floor(hash(7, kx + Math.round(sx * 10), kz * 3 + r, 354) * 7),
          });
          colliders.push({ x: sx, z: rz, hx: 1.05, hz: 2.2 });
        }
      }
    }
    addCornerTrees(0.6);
  } else {
    /* A building block: split the interior into 1, 2 or 4 parcels. */
    const split = hash(7, kx, kz, 321);
    const parts: { x: number; z: number; w: number; d: number }[] = [];
    if (kind === "homes") buildHomes();
    else if (kind === "industrial") {
      if (split < 0.5) {
        parts.push({ x: cx, z: cz, w: (ax1 - ax0) * 0.88, d: (az1 - az0) * 0.8 });
      } else {
        const gap = 4;
        const w = (ax1 - ax0 - gap) / 2;
        parts.push({ x: ax0 + w / 2, z: cz, w: w - 1.5, d: (az1 - az0) * 0.82 });
        parts.push({ x: ax1 - w / 2, z: cz, w: w - 1.5, d: (az1 - az0) * 0.82 });
      }
    } else if (kind === "campus") {
      const gap = 4;
      const w = (ax1 - ax0 - gap) / 2;
      parts.push({ x: ax0 + w / 2, z: cz, w: w - 2, d: (az1 - az0) * 0.7 });
      parts.push({ x: ax1 - w / 2, z: cz, w: w - 2, d: (az1 - az0) * 0.7 });
    } else if (split < 0.3) {
      parts.push({ x: cx, z: cz, w: ax1 - ax0 - 1, d: az1 - az0 - 1 });
    } else if (split < 0.72) {
      if (hash(7, kx, kz, 322) > 0.5) {
        const gap = 2.4;
        const w = (ax1 - ax0 - gap) / 2;
        parts.push({ x: ax0 + w / 2, z: cz, w: w - 1, d: az1 - az0 - 1 });
        parts.push({ x: ax1 - w / 2, z: cz, w: w - 1, d: az1 - az0 - 1 });
      } else {
        const gap = 2.4;
        const d = (az1 - az0 - gap) / 2;
        parts.push({ x: cx, z: az0 + d / 2, w: ax1 - ax0 - 1, d: d - 1 });
        parts.push({ x: cx, z: az1 - d / 2, w: ax1 - ax0 - 1, d: d - 1 });
      }
    } else {
      const gap = 2.0;
      const w = (ax1 - ax0 - gap) / 2;
      const d = (az1 - az0 - gap) / 2;
      parts.push({ x: ax0 + w / 2, z: az0 + d / 2, w: w - 1.5, d: d - 1.5 });
      parts.push({ x: ax1 - w / 2, z: az0 + d / 2, w: w - 1.5, d: d - 1.5 });
      parts.push({ x: ax0 + w / 2, z: az1 - d / 2, w: w - 1.5, d: d - 1.5 });
      parts.push({ x: ax1 - w / 2, z: az1 - d / 2, w: w - 1.5, d: d - 1.5 });
    }
    parts.forEach((par, pi) => {
      const shrink = 0.7 + hash(7, kx * 5 + pi, kz * 3, 331) * 0.25;
      const w = par.w * shrink;
      const d = par.d * (0.75 + hash(7, kx + pi, kz * 7, 332) * 0.2);
      const r = hash(7, kx * 9 + pi, kz * 11, 333);
      let h: number;
      if (kind === "core" || kind === "mid") h = towerHeight(bx, bz, r);
      else if (kind === "campus") h = 9 + r * 7;
      else h = 7.5 + r * 4.5;
      const fit = fitParcel({ x: par.x, z: par.z, w, d });
      if (!fit) return;
      parcels.push({ x: fit.x, z: fit.z, w: fit.w, d: fit.d, h, mat: kx * 3 + kz + pi });
      colliders.push({ x: fit.x, z: fit.z, hx: fit.w / 2, hz: fit.d / 2 });
    });
    addCornerTrees(kind === "homes" ? 0.4 : 0.55);
    /* Two extra street trees along the block edge so every block has canopy. */
    for (let t = 0; t < 2; t++) {
      const along = 12 + hash(7, kx * 13 + t, kz, 371) * 40;
      const west = hash(7, kx, kz * 13 + t, 372) < 0.5;
      const tx = west ? wx0 + ROAD_HALF + WALK_W + 0.7 : wx0 + CHUNK_SIZE - ROAD_HALF - WALK_W - 0.7;
      trees.push({ x: tx, z: wz0 + along, scale: 0.62 + hash(7, kx + t, kz, 373) * 0.32, salt: t + 40 });
    }
  }

  /* Nothing grows up through the corkscrew. */
  const offHelix = (t: { x: number; z: number }) => Math.abs(Math.hypot(t.x - HELIX.x, t.z - HELIX.z) - HELIX.r) > HELIX.halfW + 2.5;
  const cleanTrees = trees.filter((t) => pointClear(t.x, t.z, 1.8) && !inRampPad(t.x, t.z, 0.8) && offHelix(t));
  const plan: BlockPlan = {
    bx,
    bz,
    kind,
    parcels,
    trees: cleanTrees,
    lamps: lamps.filter(offHelix),
    rocks: rocks.filter(offHelix),
    colliders,
    parking,
    bays,
    parkedCars,
    drives,
    fences,
    mailboxes,
  };
  planCache.set(key, plan);
  return plan;
}

/* ------------------------------------------------------------------ signals, colliders, obstacles */

export interface Collider {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

export interface Junction {
  ix: number;
  iz: number;
  x: number;
  z: number;
}

function buildJunctions(): { signals: Junction[]; stops: Junction[] } {
  const sig = new Set<string>();
  const add = (ix: number, iz: number) => {
    if (ix < 0 || ix >= GRID_N || iz < 0 || iz >= GRID_N) return;
    if (!junctionOpen(ix, iz)) return;
    sig.add(`${ix},${iz}`);
  };
  /* Downtown and the streets into the tower districts are signalised; the rest are stop signs. */
  for (let ix = 8; ix <= 16; ix++) for (let iz = 8; iz <= 16; iz++) add(ix, iz);
  for (let ix = 0; ix < GRID_N; ix++) add(ix, 12);
  for (const ix of [6, 18]) for (let iz = 4; iz <= 20; iz += 2) add(ix, iz);
  for (const iz of [6, 18]) for (let ix = 4; ix <= 20; ix += 2) add(ix, iz);
  const signals: Junction[] = [];
  const stops: Junction[] = [];
  for (let ix = 0; ix < GRID_N; ix++) {
    for (let iz = 0; iz < GRID_N; iz++) {
      if (!junctionOpen(ix, iz)) continue;
      const j: Junction = { ix, iz, x: CITY_LINES[ix], z: CITY_LINES[iz] };
      if (sig.has(`${ix},${iz}`)) signals.push(j);
      else stops.push(j);
    }
  }
  return { signals, stops };
}

const JUNCTIONS = buildJunctions();
/** Junctions with working traffic lights. */
export const SIGNAL_JUNCTIONS: Junction[] = JUNCTIONS.signals;
/** Junctions controlled by stop signs. */
export const STOP_JUNCTIONS: Junction[] = JUNCTIONS.stops;

/** Corner lamp posts for a signalised junction: NE and SW corners. */
export function coreJunctionLamps(ix: number, iz: number): LampSpot[] {
  if (ix < 1 || ix >= GRID_N - 1 || iz < 1 || iz >= GRID_N - 1) return [];
  if (!SIGNAL_JUNCTIONS.some((j) => j.ix === ix && j.iz === iz)) return [];
  const x = CITY_LINES[ix];
  const z = CITY_LINES[iz];
  const off = ROAD_HALF + WALK_W + 0.35;
  return [
    { x: x + off, z: z + off, sx: 1, sz: 1 },
    { x: x - off, z: z - off, sx: -1, sz: -1 },
  ];
}

/* ------------------------------------------------------------------ buses */

/** A bus stop: the shelter on the pavement, and the lane whose buses pull up there. */
export interface BusStop {
  x: number;
  z: number;
  /** Way the bus is heading, on the same axis convention as the lanes. */
  yaw: number;
  laneId: string;
}
export const BUS_STOP_S = 34;
export const BUS_STOPS: BusStop[] = OPEN_STREET_EDGES.filter((e) => (e.i * 5 + e.j * 3) % 8 === 0 && Math.max(Math.abs(e.x1), Math.abs(e.z1)) < 520).flatMap((e) => {
  const flip = (e.i + e.j) % 2 === 1;
  const s = flip ? CHUNK_SIZE - BUS_STOP_S : BUS_STOP_S;
  const off = ROAD_HALF + WALK_W + 0.75;
  const stop: BusStop =
    e.axis === "h"
      ? { x: e.x1 + s, z: e.z1 + (flip ? -off : off), yaw: flip ? Math.PI : 0, laneId: `h:${e.i}:${e.j}:${flip ? "w" : "e"}` }
      : { x: e.x1 + (flip ? off : -off), z: e.z1 + s, yaw: flip ? Math.PI / 2 : -Math.PI / 2, laneId: `v:${e.i}:${e.j}:${flip ? "n" : "s"}` };
  const along = e.axis === "h" ? [3, 0] : [0, 3];
  const clear = [-1, 0, 1].every((k) => pointClear(stop.x + along[0] * k, stop.z + along[1] * k, 1.5) && baseSurface(stop.x + along[0] * k, stop.z + along[1] * k) === "grass" && !solidAt(stop.x + along[0] * k, stop.z + along[1] * k, 1.2));
  return clear ? [stop] : [];
});

/* ------------------------------------------------------------------ elevated train
 *
 * One loop on pillars down the middle of four streets, clear of every tunnel ramp. */
export const RAIL = { x0: -192, x1: 256, z0: -128, z1: 256, r: 24, y: 8, halfW: 3.4 };
export const RAIL_LENGTH = 2 * (RAIL.x1 - RAIL.x0 + RAIL.z1 - RAIL.z0 - 4 * RAIL.r) + 2 * Math.PI * RAIL.r;
/** Point and heading `s` metres round the loop, clockwise on the map from the north side. */
export function railAt(sIn: number): { x: number; z: number; yaw: number } {
  let s = ((sIn % RAIL_LENGTH) + RAIL_LENGTH) % RAIL_LENGTH;
  const { x0, x1, z0, z1, r } = RAIL;
  const arc = (Math.PI / 2) * r;
  const w = x1 - x0 - 2 * r;
  const d = z1 - z0 - 2 * r;
  const legs = [
    { x: x0 + r, z: z0, dx: 1, dz: 0, len: w, cx: x1 - r, cz: z0 + r },
    { x: x1, z: z0 + r, dx: 0, dz: 1, len: d, cx: x1 - r, cz: z1 - r },
    { x: x1 - r, z: z1, dx: -1, dz: 0, len: w, cx: x0 + r, cz: z1 - r },
    { x: x0, z: z1 - r, dx: 0, dz: -1, len: d, cx: x0 + r, cz: z0 + r },
  ];
  for (const [i, l] of legs.entries()) {
    if (s <= l.len) return { x: l.x + l.dx * s, z: l.z + l.dz * s, yaw: Math.atan2(-l.dz, l.dx) };
    s -= l.len;
    if (s <= arc) {
      const a = -Math.PI / 2 + (i * Math.PI) / 2 + s / r;
      return { x: l.cx + Math.cos(a) * r, z: l.cz + Math.sin(a) * r, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) };
    }
    s -= arc;
  }
  return { x: x0 + r, z: z0, yaw: 0 };
}
const railLeg = (RAIL.x1 - RAIL.x0 - 2 * RAIL.r) + (Math.PI / 2) * RAIL.r;
/** Station centers, as metres round the loop, each in the middle of a block. */
export const RAIL_STATIONS: { name: string; s: number }[] = [
  { name: "Civic Center", s: 200 },
  { name: "Eastgate", s: railLeg + 136 },
  { name: "Southbank", s: RAIL_LENGTH / 2 + 200 },
  { name: "Jump Yard", s: RAIL_LENGTH / 2 + railLeg + 200 },
];
/** Pillars every 16 m, left out wherever one would stand in a junction. */
export const RAIL_PILLARS: { x: number; z: number; yaw: number }[] = Array.from({ length: Math.floor(RAIL_LENGTH / 16) }, (_, i) => railAt(i * 16 + 8)).filter(
  (p) => {
    const nx = nearestLine(p.x).dist;
    const nz = nearestLine(p.z).dist;
    return (nx < 0.1 || nz < 0.1) && Math.max(nx, nz) > ROAD_HALF + 5 && !openCutAt(p.x, p.z, 3);
  },
);

/* ------------------------------------------------------------------ collisions */

/** Buildings and other solid blocks at street level. */
function solidAt(x: number, z: number, radius: number): boolean {
  const bx = blockIndex(x);
  const bz = blockIndex(z);
  for (let nx = Math.max(0, bx - 1); nx <= Math.min(BLOCKS - 1, bx + 1); nx++)
    for (let nz = Math.max(0, bz - 1); nz <= Math.min(BLOCKS - 1, bz + 1); nz++)
      for (const c of blockPlan(nx, nz).colliders) if (Math.abs(x - c.x) < c.hx + radius && Math.abs(z - c.z) < c.hz + radius) return true;
  return false;
}

/** The top of the building standing here: flat on a block, a ridge on a house, and the setbacks of a tower. */
export function roofAt(x: number, z: number): number | null {
  const bx = blockIndex(x);
  const bz = blockIndex(z);
  for (let nx = Math.max(0, bx - 1); nx <= Math.min(BLOCKS - 1, bx + 1); nx++)
    for (let nz = Math.max(0, bz - 1); nz <= Math.min(BLOCKS - 1, bz + 1); nz++)
      for (const p of blockPlan(nx, nz).parcels) {
        const [dx, dz] = [Math.abs(x - p.x), Math.abs(z - p.z)];
        if (dx < p.w / 2 + 0.3 && dz < p.d / 2 + 0.3) {
          const base = terrainHeight(p.x, p.z) + p.h;
          if (p.front) {
            const half = Math.min(p.w, p.d) / 2;
            return base + 0.16 + Math.min(3.2, half * 0.62) * Math.max(0, 1 - (p.w >= p.d ? dz : dx) / half);
          }
          let top = base + 0.46;
          if (p.h > 17 && dx < p.w * 0.34 && dz < p.d * 0.34) top = base + p.h * 0.2 + 0.3;
          if (p.h > 34 && dx < p.w * 0.231 && dz < p.d * 0.231) top += p.h * 0.13;
          return top;
        }
        const g = p.garage;
        if (g && Math.abs(x - g.x) < g.w / 2 + 0.3 && Math.abs(z - g.z) < g.d / 2 + 0.3) return terrainHeight(g.x, g.z) + 3.11;
      }
  return null;
}

/** The closest open street, in its right-hand lane, looking along it. */
export function roadNear(x: number, z: number): { x: number; z: number; yaw: number } {
  const lane = 3.2;
  const in_ = (v: number) => clamp(v, -CITY_BOUND + 30, CITY_BOUND - 30);
  return CITY_LINES.flatMap((line) => [
    { x: line + lane, z: in_(z), yaw: 0 },
    { x: in_(x), z: line + lane, yaw: Math.PI / 2 },
  ])
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
    .find((p) => !openCutAt(p.x, p.z, 3) && !collidesAt(p.x, p.z, 1)) ?? { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw };
}

export function collidesAt(x: number, z: number, radius: number, hintY?: number): boolean {
  if (outOfBounds(x, z)) return true;
  if (inWaterAt(x, z, hintY)) return true;
  /* Up on the skyway there is nothing but its own parapets; below, its ramps stand in the way. */
  if (hintY !== undefined && hintY > 1.6 && (skywayAt(x, z, hintY) ?? 0) > 1) return false;
  if (skywayBlocks(x, z, radius, hintY ?? 0.6)) return true;
  if (underpassWallAt(x, z, radius, hintY ?? 0)) return true;
  if (hintY !== undefined && hintY < UNDER_Y && underpassAt(x, z)) return false;
  if (Math.abs(x - TRAM.x) < TRAM.hx + radius && Math.abs(z - TRAM.z) < TRAM.hz + radius) return true;
  return solidAt(x, z, radius);
}

/* ------------------------------------------------------------------ obstacles */

const obstacleGrid = new Map<number, Obstacle[]>();
let obstacleAll: Obstacle[] | null = null;

const addObstacle = (x: number, z: number, r: number, kind: Obstacle["kind"], h?: number) => {
  if (outOfBounds(x, z)) return;
  const o: Obstacle = { x, z, r, kind, h };
  const key = blockIndex(x) * 100 + blockIndex(z);
  const bucket = obstacleGrid.get(key);
  if (bucket) bucket.push(o);
  else obstacleGrid.set(key, [o]);
};

function ensureObstacles(): Obstacle[] {
  if (obstacleAll) return obstacleAll;
  for (let bx = 0; bx < BLOCKS; bx++) {
    for (let bz = 0; bz < BLOCKS; bz++) {
      const plan = blockPlan(bx, bz);
      for (const t of plan.trees) addObstacle(t.x, t.z, 0.34 * t.scale, "tree", 3.2 * t.scale);
      for (const rk of plan.rocks) addObstacle(rk.x, rk.z, 0.42 * rk.scale, "prop", 0.7 * rk.scale);
    }
  }
  for (const t of hillTrees()) addObstacle(t.x, t.z, 0.34 * t.scale, "tree", 3.2 * t.scale);
  for (const t of PLAZA_PALMS) addObstacle(t.x, t.z, 0.3, "tree", 4);
  for (const t of streetPalms()) addObstacle(t.x, t.z, 0.28, "tree", 4);
  for (const u of UNDERPASSES)
    for (const s of [...(u.rampA ? [u.a] : []), ...(u.rampB ? [u.b] : [])])
      for (const side of [-1, 1]) {
        const across = u.at + side * (u.halfW + 0.9);
        addObstacle(u.axis === "x" ? s : across, u.axis === "x" ? across : s, 0.24, "prop", 6);
      }
  for (const b of BUS_STOPS) for (const k of [-1.9, 1.9]) addObstacle(b.x + Math.cos(b.yaw) * k, b.z - Math.sin(b.yaw) * k, 0.4, "prop", 2.6);
  for (const p of RAIL_PILLARS) addObstacle(p.x, p.z, 0.6, "prop", 7);
  for (const c of COLUMNS) addObstacle(c.x, c.z, 0.85, "prop", c.y - 1.4);
  for (const z of BRIDGE.towers) for (const side of [-1, 1]) addObstacle(BRIDGE.x + side * 8.7, z, 1.1, "prop", 12.5);
  /* Signalised junction lamp posts. */
  for (const j of SIGNAL_JUNCTIONS) {
    for (const l of coreJunctionLamps(j.ix, j.iz)) addObstacle(l.x, l.z, 0.18, "prop", 5.2);
  }
  obstacleAll = [];
  for (const bucket of obstacleGrid.values()) for (const o of bucket) obstacleAll.push(o);
  return obstacleAll;
}

export function allObstacles(): Obstacle[] {
  return ensureObstacles();
}

export function obstaclesNear(x: number, z: number, r: number): Obstacle[] {
  ensureObstacles();
  const out: Obstacle[] = [];
  const bx = blockIndex(x);
  const bz = blockIndex(z);
  const span = Math.max(1, Math.ceil((r + 4) / CHUNK_SIZE));
  for (let dbx = -span; dbx <= span; dbx++) {
    for (let dbz = -span; dbz <= span; dbz++) {
      const nx = bx + dbx;
      const nz = bz + dbz;
      if (nx < 0 || nx >= BLOCKS || nz < 0 || nz >= BLOCKS) continue;
      const bucket = obstacleGrid.get(nx * 100 + nz);
      if (!bucket) continue;
      for (const o of bucket) {
        const dx = o.x - x;
        const dz = o.z - z;
        if (dx * dx + dz * dz <= (r + o.r) * (r + o.r)) out.push(o);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ shared world types */

export interface Obstacle {
  x: number;
  z: number;
  r: number;
  kind: "tree" | "prop" | "building";
  h?: number;
  /** A parked car, a tire wall that gives, or a solid at sea or on the sand. */
  what?: "car" | "tires" | "boat" | "ship" | "island" | "rock" | "log";
  /** A log: the way it points, and half its length and width. */
  ax?: number;
  az?: number;
  long?: number;
  wide?: number;
}

export interface TrafficNear {
  id: number;
  kind: "car" | "cyclist";
  variant?: string;
  x: number;
  z: number;
  /** Road height of the vehicle: street level, hills included. */
  y: number;
  yaw: number;
  speed: number;
  radius: number;
  halfLen: number;
  vx: number;
  vz: number;
  /** Lane graph index and id (used by the traffic audit to name crossing lanes). */
  lane?: number;
  laneId?: string;
  /** Arc length along the lane, m. */
  laneS?: number;
}

export interface TrafficCounts {
  cyclists: number;
  cars: number;
}

export interface FreeWorld {
  /** How far there is anything to see, for a map with an open horizon. */
  readonly far?: number;
  /** Settles once everything that loads late, like the bikes in traffic, is standing in the world. */
  readonly ready?: Promise<void>;
  /** Metres to the nearest train, heard through the air rather than a tunnel roof. */
  trainGap?(x: number, z: number, y: number): number;
  readonly spawn: { x: number; z: number; yaw: number };
  readonly activeChunks: number;
  readonly totalChunks: number;
  readonly trafficCounts: TrafficCounts;
  readonly roadHalf: number;
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  readonly ramps: SandRamp[];
  readonly obstacles: Obstacle[];
  /** `py` is the rider's height, so the lights know which level to keep to. `eye` is the camera. */
  update(px: number, pz: number, now: number, py?: number, eye?: { x: number; y: number; z: number }): void;
  /** `hintY` (optional) selects the layer: the street, or the tunnel under it. */
  collides(x: number, z: number, radius: number, hintY?: number): boolean;
  /** True when (x, z) is in water (always false in revision 2). */
  inWater(x: number, z: number, hintY?: number): boolean;
  /** True when (x, z) is up the cliffs round the map. */
  outOfBounds(x: number, z: number): boolean;
  /** True in a covered tunnel, where the camera has to stay under the roof. */
  inTunnel?(x: number, z: number, y: number): boolean;
  /** `hintY` (optional) picks the layer: the tunnel floor when in one, the street otherwise. */
  heightAt(x: number, z: number, hintY?: number): number;
  surfaceAt(x: number, z: number, hintY?: number): SurfaceKind;
  sampleMinimap(px: number, pz: number, radius: number): MinimapData;
  /** Static solid obstacles (trees, rocks, lamps) within `r` of (x, z). */
  obstaclesNear(x: number, z: number, r: number): Obstacle[];
  /** How thick the bushes are at (x, z): 0 outside, up to 1 in the middle of one. */
  brushAt?(x: number, z: number): number;
  /** Tip over one of the city's e-bikes. */
  knock?(id: number): void;
  /** The rider hit a car: shove it, crumple it. False when there is no such car. */
  ram?(id: number, x: number, z: number, dx: number, dz: number, speed: number, roll?: number): boolean;
  /** Take the tree at this spot out of the forest, so it can be drawn snapping in two. */
  fellTree?(o: Obstacle): FelledTree | null;
  /** Lamps and signs that flare after dark. */
  glows?: { x: number; y: number; z: number; color: number; size: number }[];
  /** How loud the surf is here, 0 to 1. */
  roar?(z?: number): number;
  /** The wave breaking on the beach: a number that goes up by one with each, and how close the water is, 0 to 1. */
  breaker?(x: number, z: number): { wave: number; near: number };
  /** Water thrown up where a bike goes in, at (x, z). `power` is 0 to 1. */
  splash?(x: number, z: number, power?: number): void;
  /** Height of the water surface, where a world has rideable water. */
  waterTop?: number;
  /** The same at one spot right now, swell and all. */
  waterAt?(x: number, z: number): number;
  /** The top of the building at a point, for somebody climbing it. */
  roofAt?(x: number, z: number): number | null;
  /** The nearest place on a road, and the way it runs there. */
  roadNear?(x: number, z: number): { x: number; z: number; yaw: number };
  /** Tell the world the camera has gone under the water (or come back up). */
  setUnderwater?(on: boolean): void;
  /** Benches within `r` of a point, for sitting on. */
  seatsNear?(x: number, z: number, r: number): Seat[];
  /** The bin, bench, fence or lamp at a point, and taking it off its spot: its shape is handed over. */
  propAt?(x: number, y: number, z: number, pad: number): StreetProp | null;
  breakProp?(p: StreetProp): { geo: THREE.BufferGeometry; mat: THREE.Material };
  /** Parked cars within a few meters. `ax, az` is the way the nose points. */
  parkedNear?(x: number, z: number): { key: string; variant: string; x: number; y: number; z: number; ax: number; az: number }[];
  /** Gold rush: takes away the parked car at this spot. Null when there is none. */
  smashParked?(x: number, z: number): { x: number; y: number; z: number } | null;
  /** Gold rush: cars turn to gold and break when the bike hits them. */
  setGold?(on: boolean): void;
  smash?(id: number, px: number, pz: number): void;
  /** The bike ran into a tire wall at (x, z), heading (dx, dz). */
  hitTires?(x: number, z: number, dx: number, dz: number, speed: number): void;
  /** This driver flashes the high beams. */
  beam?(id: number): void;
  /** Moving traffic near (x, z) for vehicle collisions and deflection. */
  trafficNear(x: number, z: number, r: number): TrafficNear[];
  /** Scale the moving population 0..1: actors in front of the player are never hidden. */
  setTrafficDensity(scale: number): void;
  /** Brings up to `n` cars from elsewhere to the road round (x, z). Returns how many came. */
  bringTraffic?(x: number, z: number, n: number): number;
  /** Riding together. The other people here: cars keep near them too, and aircraft circle `lead`, the host. */
  crowd?(others: { x: number; y: number; z: number }[], lead: { x: number; y: number; z: number } | null): void;
  /** What everything that moves is doing, in whole numbers, for the other pages in the room. */
  share?(): number[];
  /** Do what the host's streets did `age` seconds ago, or null to run them here. */
  follow?(words: number[] | null, age: number): void;
  /** Clears the streets for a race, and gives them back. */
  holdTraffic?(on: boolean): void;
  /** Metres to the nearest plane and helicopter. */
  aircraft?(): { plane: number; heli: number };
  /** Paint the sky, the fog and the lamps for the hour. */
  setDaylight(time: TimeOfDay, rain?: boolean): void;
  districtAt(x: number, z: number): string;
  dispose(): void;
}

/* ------------------------------------------------------------------ minimap data */

export interface MinimapRoad {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface MinimapIntersection {
  x: number;
  z: number;
  arms: string[];
}

export interface MinimapData {
  roads: MinimapRoad[];
  bridges: MinimapRoad[];
  tunnels: MinimapRoad[];
  intersections: MinimapIntersection[];
  lots: { x1: number; z1: number; x2: number; z2: number }[];
  mounds: DirtMound[];
  water: { x1: number; z1: number; x2: number; z2: number };
  bounds: { x1: number; z1: number; x2: number; z2: number };
  /** The raised roads. */
  decks?: MinimapRoad[];
  /** The ramps up to them. */
  slips?: MinimapRoad[];
  /** Sand ramps, one short line each pointing up the ramp. */
  ramps?: MinimapRoad[];
}

let minimapCache: MinimapData | null = null;
const deckLines = (d: (typeof DECKS)[number]): MinimapRoad[] => d.pts.slice(1).map((p, i) => ({ x1: d.pts[i].x, z1: d.pts[i].z, x2: p.x, z2: p.z }));

export function minimapData(): MinimapData {
  if (minimapCache) return minimapCache;
  const roads: MinimapRoad[] = [];
  const bridges: MinimapRoad[] = [];
  for (const run of STREET_RUNS) roads.push({ x1: run.x1, z1: run.z1, x2: run.x2, z2: run.z2 });
  /* Curved roads (perimeter corners, Maple Crescent) and the Southbank Diagonal. */
  for (const c of CURVED_ROADS) {
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const a0 = c.a0 + ((c.a1 - c.a0) * i) / steps;
      const a1 = c.a0 + ((c.a1 - c.a0) * (i + 1)) / steps;
      bridges.push({
        x1: c.cx + Math.cos(a0) * c.r, z1: c.cz + Math.sin(a0) * c.r,
        x2: c.cx + Math.cos(a1) * c.r, z2: c.cz + Math.sin(a1) * c.r,
      });
    }
  }
  for (const s of STRAIGHT_ROADS) roads.push({ x1: s.x1, z1: s.z1, x2: s.x2, z2: s.z2 });
  const ramps: MinimapRoad[] = RAMPS.map((r) => ({
    x1: r.x - Math.cos(r.yaw) * r.length * 0.5,
    z1: r.z - Math.sin(r.yaw) * r.length * 0.5,
    x2: r.x + Math.cos(r.yaw) * r.length * 0.5,
    z2: r.z + Math.sin(r.yaw) * r.length * 0.5,
  }));
  const intersections: MinimapIntersection[] = [];
  for (let ix = 0; ix < GRID_N; ix++) {
    for (let iz = 0; iz < GRID_N; iz++) {
      if (!junctionOpen(ix, iz)) continue;
      const arms: string[] = [];
      if (ix < GRID_N - 1 && hEdgeOpen(ix, iz)) arms.push("+x");
      if (ix > 0 && hEdgeOpen(ix - 1, iz)) arms.push("-x");
      if (iz < GRID_N - 1 && vEdgeOpen(ix, iz)) arms.push("+z");
      if (iz > 0 && vEdgeOpen(ix, iz - 1)) arms.push("-z");
      intersections.push({ x: CITY_LINES[ix], z: CITY_LINES[iz], arms });
    }
  }
  minimapCache = {
    roads,
    bridges,
    tunnels: UNDERPASSES.map((u) => (u.axis === "x" ? { x1: u.a, z1: u.at, x2: u.b, z2: u.at } : { x1: u.at, z1: u.a, x2: u.at, z2: u.b })),
    intersections,
    lots: DIRT_LOTS.map((l) => ({ x1: l.x1, z1: l.z1, x2: l.x2, z2: l.z2 })),
    mounds: DIRT_LOTS.flatMap((l) => l.mounds.map((m) => ({ ...m }))),
    water: { x1: 0, z1: 0, x2: 0, z2: 0 },
    bounds: { x1: -HILLS_TO, z1: -HILLS_TO, x2: HILLS_TO, z2: HILLS_TO },
    ramps,
    decks: DECKS.filter((d) => !isRamp(d.id)).flatMap(deckLines),
    slips: DECKS.filter((d) => isRamp(d.id)).flatMap(deckLines),
  };
  return minimapCache;
}

