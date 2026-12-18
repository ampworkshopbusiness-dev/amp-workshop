/**
 * City layout rules for the expanded free-roam city.
 *
 * Pure functions only (no three.js): the ride physics, the traffic simulation, the chunk
 * streamer and the minimap all read the same rules from here, so collision shapes,
 * visible meshes and map lines cannot drift apart.
 *
 * Footprint: 30 x 30 tiles of 64 m (a 31 x 31 street grid from -960 m to +960 m) plus a
 * half-block verge to the city-limit barrier at +/-980 m: 1960 m x 1960 m (3.84 km2).
 *
 * Features layered on the grid:
 * - Downtown core (blocks 12..17 on both axes) with a landmark tower and tall blocks;
 * - Canal District along the z = 144..176 cut (all 31 north-south streets bridge it, the
 *   central street keeps its arched bridge); sunken tunnel at x = 64, z = 76..116;
 * - Freeway East: an elevated viaduct on the x = 512 street from z = -448 to z = +512,
 *   at grade at both ends (entries/exits onto the cross streets there), climbing 8 m over
 *   128 m ramps to a 704 m deck. The street and the cross streets below stay playable at
 *   grade (see heightAtPoint's optional height hint);
 * - sand ramps in the dirt lot near spawn and in two ramp parks;
 * - neighbourhoods: core, mid-rise, homes, campus, industrial, parks, canal parkland,
 *   stadium quarter.
 */
export const CHUNK_SIZE = 64;
export const ROAD_HALF = 4.2;
export const WALK_W = 2.0;
export const SETBACK = 8.5;
export const WALK_TOP = 0.16;
export const LOT_TOP = 0.04;
export const ROAD_TOP = 0.03;
export const COIN_R = 1.25;

/** One tile is one 64 m block. 30 x 30 blocks across. */
export const BLOCKS = 30;
export const GRID_N = BLOCKS + 1;
export const GRID_MIN = -960;
/** Street grid lines, metres: 31 lines on each axis, 64 m apart. */
export const CITY_LINES: number[] = Array.from({ length: GRID_N }, (_, i) => GRID_MIN + i * CHUNK_SIZE);
/** Reachable limits: the barrier sits at BOUND, a half block beyond the outer street. */
export const CITY_BOUND = 980;

/* Canal runs east-west across the whole city between street rows z = 128 and z = 192. */
export const CANAL_Z1 = 144;
export const CANAL_Z2 = 176;
export const CANAL_ROW = 17;
export const WATER_Y = -1.5;
/* Sunken tunnel on the x = 64 street, z = 76..116, under a plaza deck. */
export const TUNNEL_X = 64;
export const TUNNEL_Z1 = 76;
export const TUNNEL_Z2 = 116;
export const TUNNEL_FLAT1 = 84;
export const TUNNEL_FLAT2 = 108;
export const TUNNEL_DEPTH = 3.2;
export const TUNNEL_RAMP = 8;
/* The state highway climbs 8 m from grade to a viaduct over the x = 512 street. */
export const FREEWAY = {
  x: 512,
  halfW: 7.6,
  /** At-grade merge starts. */
  z0: -448,
  /** Deck is at full height between flat0 and flat1. */
  flat0: -320,
  flat1: 384,
  z1: 512,
  height: 8.0,
};

export type SurfaceKind = "road" | "dirt" | "walk" | "grass";

export interface Collider {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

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

const DIRT_LOT: DirtLot = {
  id: "dirt-core",
  x1: 8.5,
  z1: 8.5,
  x2: 56,
  z2: 56,
  mounds: [
    { x: 18, z: 16.5, r: 7.0, h: 1.8 },
    { x: 36, z: 34, r: 6.0, h: 1.5 },
    { x: 20, z: 42, r: 4.4, h: 1.05 },
  ],
};

export const DIRT_LOTS: DirtLot[] = [DIRT_LOT];

/** A sand jump ramp: rises linearly along `yaw` to `height` at the lip, then drops. */
export interface SandRamp {
  x: number;
  z: number;
  /** Direction of travel at the lip: forward is (cos yaw, sin yaw) on the x/z plane. */
  yaw: number;
  length: number;
  width: number;
  height: number;
}

/** Four sand ramps: two in the dirt practice lot near spawn, one in each ramp park. */
export const RAMPS: SandRamp[] = [
  { x: 44, z: 16, yaw: Math.PI, length: 12, width: 4.6, height: 1.5 },
  { x: 26, z: 50, yaw: 0, length: 12, width: 4.6, height: 1.4 },
  { x: 148, z: -32, yaw: 0, length: 14, width: 5.0, height: 1.9 },
  { x: -160, z: 344, yaw: Math.PI / 2, length: 14, width: 5.0, height: 1.7 },
];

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
  /** Bridge decks and tunnel bores, drawn in their own colour. */
  bridges: MinimapRoad[];
  tunnels: MinimapRoad[];
  intersections: MinimapIntersection[];
  lots: { x1: number; z1: number; x2: number; z2: number }[];
  mounds: DirtMound[];
  water: { x1: number; z1: number; x2: number; z2: number };
  bounds: { x1: number; z1: number; x2: number; z2: number };
  /** Elevated freeway deck and its ramps (also listed in `bridges` so old maps show it). */
  freeway?: MinimapRoad[];
  /** Sand ramps, one short line each pointing up the ramp. */
  ramps?: MinimapRoad[];
}

export interface TrafficCounts {
  peds: number;
  cyclists: number;
  cars: number;
}

export interface FreeWorld {
  readonly spawn: { x: number; z: number; yaw: number };
  readonly activeChunks: number;
  readonly totalChunks: number;
  readonly trafficCounts: TrafficCounts;
  readonly roadHalf: number;
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  readonly ramps: SandRamp[];
  readonly obstacles: Obstacle[];
  update(px: number, pz: number, now: number): void;
  /** `hintY` (optional) selects the layer: deck above, street at grade below. */
  collides(x: number, z: number, radius: number, hintY?: number): boolean;
  /** True when (x, z) is in the canal (not on a bridge or the freeway deck). */
  inWater(x: number, z: number, hintY?: number): boolean;
  /** True when (x, z) is outside the city barrier. */
  outOfBounds(x: number, z: number): boolean;
  collectCoins(x: number, z: number, radius: number): number;
  spinCoins(t: number): void;
  /** `hintY` (optional) picks the layer: the freeway deck when on it, ground otherwise. */
  heightAt(x: number, z: number, hintY?: number): number;
  surfaceAt(x: number, z: number, hintY?: number): SurfaceKind;
  sampleMinimap(px: number, pz: number, radius: number): MinimapData;
  /** Static solid obstacles (trees, rocks, lamps, freeway columns) within `r` of (x, z). */
  obstaclesNear(x: number, z: number, r: number): Obstacle[];
  /** Moving traffic near (x, z) for vehicle collisions and deflection. */
  trafficNear(x: number, z: number, r: number): TrafficNear[];
  /** Scale the moving population 0..1: actors in front of the player are never hidden. */
  setTrafficDensity(scale: number): void;
  /** Switch the sky between the default night look and a readable day look. */
  setDaylight(day: boolean): void;
  districtAt(x: number, z: number): string;
  dispose(): void;
}

export interface Obstacle {
  x: number;
  z: number;
  r: number;
  kind: "tree" | "prop" | "building";
  h?: number;
}

export interface TrafficNear {
  id: number;
  kind: "car" | "cyclist";
  x: number;
  z: number;
  yaw: number;
  speed: number;
  radius: number;
  halfLen: number;
  vx: number;
  vz: number;
}

const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/* ------------------------------------------------------------------ layout queries */

/** Block index 0..BLOCKS-1 for a world coordinate. */
export function blockIndex(v: number): number {
  return clamp(Math.floor((v - GRID_MIN) / CHUNK_SIZE), 0, BLOCKS - 1);
}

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

function lotAt(x: number, z: number): DirtLot | null {
  for (const lot of DIRT_LOTS) {
    if (x >= lot.x1 && x <= lot.x2 && z >= lot.z1 && z <= lot.z2) return lot;
  }
  return null;
}

function lotHeightAt(x: number, z: number): number | null {
  const lot = lotAt(x, z);
  if (!lot) return null;
  let h = LOT_TOP;
  for (const m of lot.mounds) {
    const lift = moundLift(m, x, z);
    if (LOT_TOP + lift > h) h = LOT_TOP + lift;
  }
  return h;
}

export const inCanalZ = (z: number) => z > CANAL_Z1 && z < CANAL_Z2;

/** Deck height of the canal bridges: an arch on the central street, gentle humps elsewhere. */
export function bridgeHeight(lineX: number, z: number): number {
  const t = clamp((z - CANAL_Z1) / (CANAL_Z2 - CANAL_Z1), 0, 1);
  if (lineX === 0) return ROAD_TOP + 2.2 * Math.pow(Math.sin(Math.PI * t), 1.15);
  return ROAD_TOP + 0.55 * Math.sin(Math.PI * t);
}

export function inTunnelCorridor(x: number, z: number): boolean {
  return Math.abs(x - TUNNEL_X) <= ROAD_HALF && z >= TUNNEL_Z1 && z <= TUNNEL_Z2;
}

function tunnelDepthAt(z: number): number {
  if (z <= TUNNEL_FLAT1) return TUNNEL_DEPTH * smooth((z - TUNNEL_Z1) / TUNNEL_RAMP);
  if (z >= TUNNEL_FLAT2) return TUNNEL_DEPTH * smooth((TUNNEL_Z2 - z) / TUNNEL_RAMP);
  return TUNNEL_DEPTH;
}

/** Height of the elevated freeway deck line at z, or null outside its footprint. */
export function freewayY(z: number): number | null {
  const F = FREEWAY;
  if (z < F.z0 || z > F.z1) return null;
  if (z < F.flat0) return ROAD_TOP + F.height * smooth((z - F.z0) / (F.flat0 - F.z0));
  if (z > F.flat1) return ROAD_TOP + F.height * smooth((F.z1 - z) / (F.z1 - F.flat1));
  return ROAD_TOP + F.height;
}

/** Sand-ramp lift above the local ground, 0 outside every ramp footprint. */
export function rampLift(x: number, z: number): number {
  let lift = 0;
  for (const r of RAMPS) {
    const dx = x - r.x;
    const dz = z - r.z;
    const cs = Math.cos(r.yaw);
    const sn = Math.sin(r.yaw);
    const u = dx * cs + dz * sn;
    const v = -dx * sn + dz * cs;
    if (Math.abs(v) > r.width / 2 || u < -r.length / 2 || u > r.length / 2) continue;
    const h = r.height * ((u + r.length / 2) / r.length);
    if (h > lift) lift = h;
  }
  return lift;
}

/** True inside a ramp footprint plus a margin (used to keep trees off the ramps). */
export function inRampPad(x: number, z: number, pad = 2): boolean {
  for (const r of RAMPS) {
    const dx = x - r.x;
    const dz = z - r.z;
    const cs = Math.cos(r.yaw);
    const sn = Math.sin(r.yaw);
    const u = dx * cs + dz * sn;
    const v = -dx * sn + dz * cs;
    if (Math.abs(v) <= r.width / 2 + pad && Math.abs(u) <= r.length / 2 + pad) return true;
  }
  return false;
}

/** Ground-level surface at (x, z), before choosing a layer. */
function baseSurface(x: number, z: number): SurfaceKind {
  if (lotAt(x, z)) return "dirt";
  if (inTunnelCorridor(x, z)) return "road";
  if (inCanalZ(z)) {
    const nx = nearestLine(x);
    if (nx.dist <= ROAD_HALF) return "road";
    if (nx.dist <= ROAD_HALF + WALK_W) return "walk";
    return "grass";
  }
  if (outOfBounds(x, z)) return "grass";
  const nx = nearestLine(x);
  const nz = nearestLine(z);
  const insideX = Math.abs(x) <= CITY_LINES[GRID_N - 1] + ROAD_HALF + WALK_W;
  const insideZ = Math.abs(z) <= CITY_LINES[GRID_N - 1] + ROAD_HALF + WALK_W;
  if (nz.dist <= ROAD_HALF && insideX) return "road";
  if (nx.dist <= ROAD_HALF && insideZ) return "road";
  if (nz.dist > ROAD_HALF && nz.dist <= ROAD_HALF + WALK_W && insideX) return "walk";
  if (nx.dist > ROAD_HALF && nx.dist <= ROAD_HALF + WALK_W && insideZ) return "walk";
  return "grass";
}

/** Ground-level height at (x, z), including canal bridges, tunnel cut and ramps. */
export function baseHeightAt(x: number, z: number): number {
  const lot = lotHeightAt(x, z);
  if (lot !== null) return lot + rampLift(x, z);
  if (inTunnelCorridor(x, z)) return ROAD_TOP - tunnelDepthAt(z);
  if (inCanalZ(z)) {
    const nx = nearestLine(x);
    if (nx.dist <= ROAD_HALF) return bridgeHeight(nx.line, z) + ROAD_TOP;
    if (nx.dist <= ROAD_HALF + WALK_W) return bridgeHeight(nx.line, z) + WALK_TOP;
    return WATER_Y;
  }
  const lift = rampLift(x, z);
  if (Math.abs(x) > CITY_BOUND || Math.abs(z) > CITY_BOUND) return lift;
  return (baseSurface(x, z) === "walk" ? WALK_TOP : 0) + lift;
}

export function outOfBounds(x: number, z: number): boolean {
  return Math.abs(x) > CITY_BOUND || Math.abs(z) > CITY_BOUND;
}

/**
 * Height at (x, z).
 *
 * Without `hintY` this is the ground level (streets, bridges, tunnel, dirt lot, ramps),
 * which keeps the street under the freeway viaduct playable at grade. With `hintY` (the
 * rider's current height) the query picks the layer: on the freeway deck it follows the
 * deck and its ramps, while a rider at grade stays under the viaduct.
 */
export function heightAtPoint(x: number, z: number, hintY?: number): number {
  const base = baseHeightAt(x, z);
  const fw = Math.abs(x - FREEWAY.x) <= FREEWAY.halfW ? freewayY(z) : null;
  if (fw === null) return base;
  if (hintY === undefined || !Number.isFinite(hintY)) return base;
  const tol = 1.25;
  const fwOk = fw <= hintY + tol;
  const baseOk = base <= hintY + tol;
  if (fwOk && baseOk) return Math.max(base, fw);
  if (fwOk) return fw;
  return base;
}

export function surfaceAtPoint(x: number, z: number, hintY?: number): SurfaceKind {
  const fw = Math.abs(x - FREEWAY.x) <= FREEWAY.halfW ? freewayY(z) : null;
  if (hintY !== undefined && fw !== null && hintY > 3.5 && Math.abs(hintY - fw) < 2.6) return "road";
  if (rampLift(x, z) > 0.001) return "dirt";
  return baseSurface(x, z);
}

export function inWaterAt(x: number, z: number, hintY?: number): boolean {
  if (!inCanalZ(z)) return false;
  if (hintY !== undefined && Number.isFinite(hintY) && hintY > 2) {
    const fw = Math.abs(x - FREEWAY.x) <= FREEWAY.halfW ? freewayY(z) : null;
    if (fw !== null && Math.abs(hintY - fw) < 2.6) return false;
  }
  return nearestLine(x).dist > ROAD_HALF + 0.05;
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
  | "canal"
  | "dirt"
  | "tower"
  | "stadium";

export interface Parcel {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  mat: number;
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
}

const PARKS = new Set([
  "13,16", "16,13", "13,13", "19,16", "16,19", "10,15", "21,12", "8,13", "22,20", "9,22", "5,10", "24,8",
]);
const RAMP_PARKS = new Set(["17,14", "12,20"]);
const CAMPUS = new Set(["19,14", "19,15"]);
const TOWER_BLOCK = "15,14";
const STADIUM_BLOCK = "11,19";
const DIRT_BLOCK = "15,15";
/** The landmark tower and stadium are centred in their blocks. */
export const TOWER_SPOT = { x: 32, z: -32 };
export const STADIUM_SPOT = { x: -224, z: 288 };

function kindOf(bx: number, bz: number): BlockKind {
  const k = `${bx},${bz}`;
  if (k === DIRT_BLOCK) return "dirt";
  if (bz === CANAL_ROW) return "canal";
  if (RAMP_PARKS.has(k)) return "ramp-park";
  if (PARKS.has(k)) return "park";
  if (k === TOWER_BLOCK) return "tower";
  if (k === STADIUM_BLOCK) return "stadium";
  if (CAMPUS.has(k)) return "campus";
  if (bx >= 12 && bx < 18 && bz >= 12 && bz < 18) return "core";
  if (bx >= 8 && bx < 23 && bz >= 8 && bz < 23) return "mid";
  if (bx >= 20 && bz >= 19) return "industrial";
  return "homes";
}

const planCache = new Map<number, BlockPlan>();

export function blockPlan(bxIn: number, bzIn: number): BlockPlan {
  const bx = clamp(bxIn, 0, BLOCKS - 1);
  const bz = clamp(bzIn, 0, BLOCKS - 1);
  const key = bx * 100 + bz;
  const hit = planCache.get(key);
  if (hit) return hit;

  const wx0 = CITY_LINES[bx];
  const wz0 = CITY_LINES[bz];
  const cx = wx0 + CHUNK_SIZE / 2;
  const cz = wz0 + CHUNK_SIZE / 2;
  const kind = kindOf(bx, bz);
  const parcels: Parcel[] = [];
  const trees: TreeSpot[] = [];
  const lamps: LampSpot[] = [];
  const rocks: RockSpot[] = [];
  const colliders: Collider[] = [];

  const innerLo = SETBACK;
  const innerHi = CHUNK_SIZE - SETBACK;
  const ax0 = wx0 + innerLo;
  const ax1 = wx0 + innerHi;
  const az0 = wz0 + innerLo;
  const az1 = wz0 + innerHi;

  const addCornerTrees = (chance: number) => {
    for (let t = 0; t < 2; t++) {
      const tx = t === 0 ? wx0 + ROAD_HALF + WALK_W + 1.0 : wx0 + CHUNK_SIZE - ROAD_HALF - WALK_W - 1.0;
      const tz = t === 0 ? wz0 + CHUNK_SIZE - ROAD_HALF - WALK_W - 1.0 : wz0 + ROAD_HALF + WALK_W + 1.0;
      if (hash(7, bx * 7 + t, bz, 341) < chance && !inRampPad(tx, tz, 1)) {
        trees.push({ x: tx, z: tz, scale: 0.55 + hash(7, bx, bz + t, 342) * 0.3, salt: bx + t });
      }
    }
  };

  if (kind === "dirt") {
    /* Two boulders sit clear of the mounds and the sand ramps. */
    rocks.push({ x: 12.5, z: 30, scale: 0.9 });
    rocks.push({ x: 52, z: 45, scale: 1.12 });
  } else if (kind === "canal") {
    for (let t = 0; t < 4; t++) {
      const tx = wx0 + innerLo + hash(7, bx, t, 301 + bz) * (innerHi - innerLo);
      const tz1 = CANAL_Z1 - 10;
      const tz = (t % 2 === 0 ? wz0 + innerLo : CANAL_Z2 + 2) + hash(7, bx, t, 302) * 10;
      const tzc = t % 2 === 0 ? Math.min(tz, tz1) : tz;
      if (tzc > wz0 + 4 && tzc < wz0 + CHUNK_SIZE - 4 && Math.abs(tx - TUNNEL_X) > 8) {
        trees.push({ x: tx, z: tzc, scale: 0.8 + hash(7, bx, t, 303) * 0.4, salt: t });
      }
    }
  } else if (kind === "park" || kind === "ramp-park") {
    const total = kind === "park" ? 7 : 4;
    const avoidRamp = kind === "ramp-park";
    let placed = 0;
    let tries = 0;
    while (placed < total && tries < total * 8) {
      tries += 1;
      const tx = ax0 + 1.5 + hash(7, bx * 13 + placed + tries, bz, 311) * (ax1 - ax0 - 3);
      const tz = az0 + 1.5 + hash(7, bx, bz * 17 + placed + tries, 312) * (az1 - az0 - 3);
      if (avoidRamp && inRampPad(tx, tz, 2.5)) continue;
      let clash = false;
      for (const t of trees) {
        if (Math.abs(t.x - tx) < 3 && Math.abs(t.z - tz) < 3) clash = true;
      }
      if (clash) continue;
      trees.push({ x: tx, z: tz, scale: 0.8 + hash(7, bx + placed, bz + tries, 313) * 0.55, salt: placed + tries });
      placed += 1;
    }
  } else if (kind === "tower") {
    colliders.push({ x: TOWER_SPOT.x, z: TOWER_SPOT.z, hx: 9, hz: 9 });
    addCornerTrees(0.9);
    /* Plaza trees on the other two corners. */
    trees.push({ x: wx0 + 7.4, z: wz0 + 7.4, scale: 0.72, salt: 11 });
    trees.push({ x: wx0 + 56.6, z: wz0 + 56.6, scale: 0.7, salt: 12 });
  } else if (kind === "stadium") {
    colliders.push({ x: STADIUM_SPOT.x, z: STADIUM_SPOT.z, hx: 22, hz: 22 });
    for (const [ox, oz] of [
      [-26, -26], [26, -26], [-26, 26], [26, 26], [0, -27], [0, 27], [-27, 0], [27, 0],
    ] as [number, number][]) {
      trees.push({ x: cx + ox, z: cz + oz, scale: 0.8, salt: ox + oz });
    }
  } else {
    /* A building block: split the interior into 1, 2 or 4 parcels. */
    const split = hash(7, bx, bz, 321);
    const parts: { x: number; z: number; w: number; d: number }[] = [];
    if (kind === "homes") {
      const gap = 4.2;
      const w = (ax1 - ax0 - gap) / 2;
      const d = (az1 - az0 - gap) / 2;
      parts.push({ x: ax0 + w / 2, z: az0 + d / 2, w: w - 1.2, d: d - 1.2 });
      parts.push({ x: ax1 - w / 2, z: az0 + d / 2, w: w - 1.2, d: d - 1.2 });
      parts.push({ x: ax0 + w / 2, z: az1 - d / 2, w: w - 1.2, d: d - 1.2 });
      parts.push({ x: ax1 - w / 2, z: az1 - d / 2, w: w - 1.2, d: d - 1.2 });
    } else if (kind === "industrial") {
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
      if (hash(7, bx, bz, 322) > 0.5) {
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
      const shrink = 0.7 + hash(7, bx * 5 + pi, bz * 3, 331) * 0.25;
      const w = par.w * shrink;
      const d = par.d * (0.75 + hash(7, bx + pi, bz * 7, 332) * 0.2);
      const r = hash(7, bx * 9 + pi, bz * 11, 333);
      let h: number;
      if (kind === "core") h = 22 + r * 30;
      else if (kind === "mid") h = 10 + r * 14;
      else if (kind === "campus") h = 9 + r * 7;
      else if (kind === "homes") h = 4.2 + r * 2.8;
      else h = 7.5 + r * 4.5;
      parcels.push({ x: par.x, z: par.z, w, d, h, mat: bx * 3 + bz + pi });
      colliders.push({ x: par.x, z: par.z, hx: w / 2, hz: d / 2 });
    });
    addCornerTrees(kind === "homes" ? 0.4 : 0.55);
  }

  const plan: BlockPlan = { bx, bz, kind, parcels, trees, lamps, rocks, colliders };
  planCache.set(key, plan);
  return plan;
}

/** Core junction lamps: two per junction, at the NE and SW corners. */
export function coreJunctionLamps(ix: number, iz: number): LampSpot[] {
  if (ix < 11 || ix > 19 || iz < 11 || iz > 19) return [];
  const x = CITY_LINES[ix];
  const z = CITY_LINES[iz];
  const off = ROAD_HALF + WALK_W + 0.35;
  return [
    { x: x + off, z: z + off, sx: 1, sz: 1 },
    { x: x - off, z: z - off, sx: -1, sz: -1 },
  ];
}

/* ------------------------------------------------------------------ collisions */

export function collidesAt(x: number, z: number, radius: number, hintY?: number): boolean {
  if (outOfBounds(x, z)) return true;
  if (inWaterAt(x, z, hintY)) return true;
  const fw = Math.abs(x - FREEWAY.x) <= FREEWAY.halfW ? freewayY(z) : null;
  if (hintY !== undefined && Number.isFinite(hintY) && fw !== null && hintY > 3.5 && Math.abs(hintY - fw) < 2.6) {
    /* On the deck: the guardrails keep the rider on the viaduct. */
    return Math.abs(x - FREEWAY.x) > FREEWAY.halfW - 0.9;
  }
  const bx = blockIndex(x);
  const bz = blockIndex(z);
  for (let dbx = -1; dbx <= 1; dbx++) {
    for (let dbz = -1; dbz <= 1; dbz++) {
      const nx = bx + dbx;
      const nz = bz + dbz;
      if (nx < 0 || nx >= BLOCKS || nz < 0 || nz >= BLOCKS) continue;
      const plan = blockPlan(nx, nz);
      for (const c of plan.colliders) {
        if (Math.abs(x - c.x) < c.hx + radius && Math.abs(z - c.z) < c.hz + radius) return true;
      }
    }
  }
  return false;
}

/* ------------------------------------------------------------------ districts */

export function districtAt(x: number, z: number): string {
  if (z > 100 && z < 214 && Math.abs(x) < CITY_BOUND) return "Canal District";
  if (Math.abs(x - FREEWAY.x) < 96 && z > FREEWAY.z0 - 64 && z < FREEWAY.z1 + 64) return "Freeway East";
  if (Math.abs(x) < 200 && Math.abs(z) < 200) return "Downtown Core";
  if (x < -180 && z > 200) return "Stadium Quarter";
  if (x > 200 && z > 180) return "Warehouse Row";
  if (x < -200 && z < -180) return "Foothills";
  if (z < -200) return "Northside";
  if (x > 180) return "Eastside";
  return "Midtown";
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
  /* Core junction lamp posts. */
  for (let ix = 11; ix <= 19; ix++) {
    for (let iz = 11; iz <= 19; iz++) {
      for (const l of coreJunctionLamps(ix, iz)) addObstacle(l.x, l.z, 0.18, "prop", 5.2);
    }
  }
  /* Freeway columns under the elevated deck. */
  for (let z = FREEWAY.flat0 + 32; z <= FREEWAY.flat1 - 32; z += 48) {
    addObstacle(FREEWAY.x - (FREEWAY.halfW - 1.2), z, 0.6, "prop", 3.2);
    addObstacle(FREEWAY.x + (FREEWAY.halfW - 1.2), z, 0.6, "prop", 3.2);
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

/* ------------------------------------------------------------------ minimap */

export function minimapData(): MinimapData {
  const roads: MinimapRoad[] = [];
  const bridges: MinimapRoad[] = [];
  const tunnels: MinimapRoad[] = [];
  const intersections: MinimapIntersection[] = [];
  const lo = CITY_LINES[0];
  const hi = CITY_LINES[GRID_N - 1];
  for (const z of CITY_LINES) roads.push({ x1: lo, z1: z, x2: hi, z2: z });
  for (const x of CITY_LINES) {
    roads.push({ x1: x, z1: lo, x2: x, z2: hi });
    bridges.push({ x1: x, z1: CANAL_Z1, x2: x, z2: CANAL_Z2 });
  }
  tunnels.push({ x1: TUNNEL_X, z1: TUNNEL_Z1, x2: TUNNEL_X, z2: TUNNEL_Z2 });
  const freeway: MinimapRoad[] = [{ x1: FREEWAY.x, z1: FREEWAY.z0, x2: FREEWAY.x, z2: FREEWAY.z1 }];
  bridges.push({ x1: FREEWAY.x, z1: FREEWAY.flat0, x2: FREEWAY.x, z2: FREEWAY.flat1 });
  const ramps: MinimapRoad[] = RAMPS.map((r) => ({
    x1: r.x - Math.cos(r.yaw) * r.length * 0.5,
    z1: r.z - Math.sin(r.yaw) * r.length * 0.5,
    x2: r.x + Math.cos(r.yaw) * r.length * 0.5,
    z2: r.z + Math.sin(r.yaw) * r.length * 0.5,
  }));
  for (const x of CITY_LINES) {
    for (const z of CITY_LINES) intersections.push({ x, z, arms: ["+x", "-x", "+z", "-z"] });
  }
  return {
    roads,
    bridges,
    tunnels,
    intersections,
    lots: DIRT_LOTS.map((l) => ({ x1: l.x1, z1: l.z1, x2: l.x2, z2: l.z2 })),
    mounds: DIRT_LOTS.flatMap((l) => l.mounds.map((m) => ({ ...m }))),
    water: { x1: -CITY_BOUND, z1: CANAL_Z1, x2: CITY_BOUND, z2: CANAL_Z2 },
    bounds: { x1: -CITY_BOUND, z1: -CITY_BOUND, x2: CITY_BOUND, z2: CITY_BOUND },
    freeway,
    ramps,
  };
}

/** Freeway support column positions along z (shared by the visuals and the obstacles). */
export function freewayColumnZs(): number[] {
  const out: number[] = [];
  for (let z = FREEWAY.flat0 + 32; z <= FREEWAY.flat1 - 32; z += 48) out.push(z);
  return out;
}
