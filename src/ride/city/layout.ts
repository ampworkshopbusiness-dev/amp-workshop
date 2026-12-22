/**
 * City layout rules for the 15 x 15 tile free-roam city (revision 2).
 *
 * Pure functions only (no three.js): the ride physics, the traffic simulation, the chunk
 * streamer and (in development) the road-plan map all read the same rules from here, so
 * collision shapes, visible meshes and map lines cannot drift apart.
 *
 * Footprint: 15 x 15 tiles of 64 m = 960 m x 960 m. The street grid is 15 lines each way
 * from -448 m to +448 m (one line every 64 m, centre lines at x = 0 and z = 0), with 14 x 14
 * = 196 blocks. A perimeter fence at +/-464 m encloses the playable city (CITY_BOUND 460);
 * non-playable backdrop blocks, trees and skyline sit behind it.
 *
 * Freeway network:
 * - The Belt: a closed rounded-square ring. Straights on x = +/-256 (|z| <= 128) and
 *   z = +/-256 (|x| <= 128); quarter-circle corners of radius 128 centred at (+/-128, +/-128).
 *   Deck at 10.5 m, half width 8 m, two lanes each way. Right-hand traffic: CW lanes are on
 *   the inside of the ring, CCW lanes on the outside (so CCW kerbs face the outer blocks).
 * - I-64 Crosstown: straight along z = 0 from x = -448 (grade) to x = +448 (grade), full
 *   deck 15.5 m for |x| <= 288, bridges over the Belt at (+/-256, 0).
 * - Interchange East (256, 0) and Interchange West (-256, 0): four directional links each,
 *   all right-turn ramps that never cross another carriageway at the same level.
 * - 9 named surface on/off ramps on the Belt and 4 crosstown end ramps. Every ramp joins a
 *   real surface junction at grade (locations in FREEWAY_INFO) and a freeway lane at its nose.
 *
 * Surface features (revision 2b):
 * - Jump Yard: a 3 x 3 tile (192 x 192 m) dirt launch park on blocks (5..7, 8..10), with six
 *   sand ramps up to 4.2 m and landing mounds; its internal streets are closed.
 * - Foothills Raceway: a 3 x 2 tile (192 x 128 m) oval on blocks (0..2, 3..4), infield
 *   grandstand and pit garage, gate at (-320, -128); its internal streets are closed.
 * - Superblocks where grid segments are closed: Southbank 2x3, Works 2x1, Market 2x1,
 *   Eastgate 2x1, Northside 1x2 and Westgate 1x2.
 * - Non-grid roads: four rounded perimeter corners (r = 128 m), Maple Crescent (a long
 *   sweeping arc of r = 320 m in the NE) and the straight Southbank Diagonal in the SW.
 * - Gentle hills in the Foothills (NW, +5 m) and Southbank (SE, +3.5 m), max grade 5%.
 * - Landmarks scattered inside and outside the ring.
 */
export const CHUNK_SIZE = 64;
export const ROAD_HALF = 5.6;
export const WALK_W = 2.0;
export const SETBACK = 9.9;
export const WALK_TOP = 0.16;
export const LOT_TOP = 0.04;
export const ROAD_TOP = 0.03;

/** 15 x 15 tiles of 64 m. */
export const TILES = 15;
export const CITY_SIZE = TILES * CHUNK_SIZE;
/** One tile is one 64 m block. 14 x 14 blocks across (15 street lines). */
export const BLOCKS = 14;
export const GRID_N = 15;
export const GRID_MIN = -448;
/** Street grid lines, metres: 15 lines on each axis, 64 m apart, centre line at 0. */
export const CITY_LINES: number[] = Array.from({ length: GRID_N }, (_, i) => GRID_MIN + i * CHUNK_SIZE);
/** Reachable limits: the perimeter fence sits at FENCE, just outside the outer street. */
export const CITY_BOUND = 460;
export const FENCE = 464;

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
  for (let i = i0; i <= i1; i++) closedTmp.push({ axis: "h", i, j, reason });
};
const closeV = (i: number, j0: number, j1: number, reason: string) => {
  for (let j = j0; j <= j1; j++) closedTmp.push({ axis: "v", i, j, reason });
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

/* A freeway ramp needs the road to itself: the street it lands along ends at the junction and
   the ramp takes its place, so no deck rises out of the middle of a live street. */
closeH(9, 9, 2, "Maple Heights On");
closeH(4, 4, 2, "Campus Off");
closeV(10, 4, 4, "Downtown East On");
closeV(10, 9, 9, "Eastside Off");
closeH(2, 2, 5, "Raceway ramps");
closeV(2, 9, 9, "Foothills Off");
closeH(9, 9, 10, "Stadium On");
closeH(0, 0, 6, "West End Exit");
closeH(0, 0, 8, "West End On");
closeH(13, 13, 8, "East End Exit");
closeH(13, 13, 6, "East End On");
closeH(0, 0, 7, "I-64 west end");
closeH(13, 13, 7, "I-64 east end");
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
  return y;
}

/* ------------------------------------------------------------------ freeway constants */

export const BELT = {
  /** Straight-side centre lines sit on x = +/-straight and z = +/-straight. */
  straight: 256,
  /** Corner circle radius, centres at (+/-cornerAt, +/-cornerAt). */
  cornerAt: 128,
  cornerR: 128,
  halfW: 8.0,
  height: 10.5,
  /** Deck surface height. */
  y: ROAD_TOP + 10.5,
};
export const CROSSTOWN = {
  z: 0,
  halfW: 8.0,
  x0: -448,
  x1: 448,
  /** Full deck height for |x| <= flatHalf; eases to grade at x = +/-x1. */
  flatHalf: 288,
  height: 15.5,
  y: ROAD_TOP + 15.5,
};
/** Crosstown surface height at x. */
export function crosstownY(x: number): number {
  const ax = Math.abs(x);
  if (ax <= CROSSTOWN.flatHalf) return CROSSTOWN.y;
  if (ax >= CROSSTOWN.x1) return ROAD_TOP;
  return ROAD_TOP + CROSSTOWN.height * smooth((CROSSTOWN.x1 - ax) / (CROSSTOWN.x1 - CROSSTOWN.flatHalf));
}

const B = BELT.y;
const C = CROSSTOWN.y;

/* ------------------------------------------------------------------ freeway lanes */

export interface FwyPoint {
  x: number;
  z: number;
  y: number;
}

export type FwyLaneKind = "ring" | "crosstown" | "ramp-on" | "ramp-off" | "ramp-link";

/** One drivable lane centre line, in travel order. Ring lanes are closed loops. */
export interface FwyLane {
  id: string;
  name: string;
  kind: FwyLaneKind;
  laneHalf: number;
  /** Suggested travel speed, m/s. */
  speed: number;
  pts: FwyPoint[];
  /** True for the four Belt loop lanes (last point connects back to the first). */
  closed?: boolean;
  /** Ramps: lane this ramp merges into at the end of its points. */
  mergesInto?: string;
  /** Ramps: lane this ramp leaves at the start of its points. */
  divergesFrom?: string;
  /** Length of the gore taper at the start where this ramp still shares its source lane, m. */
  divergeGore?: number;
  /** Length of the gore taper at the end where this ramp shares its merge target lane, m. */
  mergeGore?: number;
}

export type FwyRampKind = "on" | "off" | "link";
export type FwySystem = "ring" | "crosstown" | "interchange";

/** A freeway on-ramp, off-ramp or interchange link. Points run in travel order. */
export interface FwyRamp {
  id: string;
  name: string;
  kind: FwyRampKind;
  system: FwySystem;
  destination: string;
  halfW: number;
  laneHalf: number;
  speed: number;
  pts: FwyPoint[];
  /** Middle of the ramp (for signs and labels). */
  x: number;
  z: number;
  /** Travel heading at the middle: yaw where forward = (sin yaw, -cos yaw). */
  yaw: number;
  /** Grade end of the ramp (on a street junction) when it has one. */
  surfaceX: number;
  surfaceZ: number;
  /** Interchange ramps: true when the ramp carries traffic between two freeways. */
  divergesFrom?: string;
  mergesInto?: string;
  /** For interchange ramps: freeway lane whose nose is at surfaceX/surfaceZ. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface RampSeed {
  id: string;
  name: string;
  kind: FwyRampKind;
  system: FwySystem;
  destination: string;
  p0: [number, number];
  c1: [number, number];
  c2: [number, number];
  p3: [number, number];
  /** Start / end height; null means grade at that end. */
  y0: number | null;
  y1: number | null;
  divergesFrom?: string;
  mergesInto?: string;
}

const RAMP_SEEDS: RampSeed[] = [
  /* ---- The Belt surface ramps. CCW traffic keeps to the outside of the ring, CW to the
     inside, so every ramp stays on its own side of the carriageway. ---- */
  {
    id: "r-maples-on", name: "Maple Heights On", kind: "on", system: "ring",
    destination: "Maple Heights / Northside",
    p0: [192, -320], c1: [160, -320], c2: [118, -261.6], p3: [64, -261.6],
    y0: null, y1: B, mergesInto: "belt-ccw-outer",
  },
  {
    id: "r-campus-off", name: "Campus Off", kind: "off", system: "ring",
    destination: "Campus / Northside",
    p0: [-16, -261.6], c1: [-58, -261.6], c2: [-100, -320], p3: [-192, -320],
    y0: B, y1: null, divergesFrom: "belt-ccw-outer",
  },
  {
    id: "r-downtown-e-on", name: "Downtown East On", kind: "on", system: "ring",
    destination: "Downtown",
    p0: [192, -192], c1: [192, -150], c2: [250.4, -140], p3: [250.4, -96],
    y0: null, y1: B, mergesInto: "belt-cw-outer",
  },
  {
    id: "r-eastside-off", name: "Eastside Off", kind: "off", system: "ring",
    destination: "Market / Hospital / Works",
    p0: [250.4, 96], c1: [250.4, 130], c2: [192, 150], p3: [192, 192],
    y0: B, y1: null, divergesFrom: "belt-cw-outer",
  },
  {
    id: "r-raceway-off", name: "Raceway Off", kind: "off", system: "ring",
    destination: "Foothills Raceway",
    /* Leaves the outside (CCW) lane on the NW corner so it never crosses the belt
       carriageway, and arrives at the raceway gate from the north-east. */
    p0: [-239.08, -202.22], c1: [-250.2, -185.59], c2: [-288, -136], p3: [-320, -128],
    y0: B, y1: null, divergesFrom: "belt-ccw-outer",
  },
  {
    id: "r-racetrack-on", name: "Racetrack On", kind: "on", system: "ring",
    destination: "Foothills / Raceway",
    /* Merges north of the Interchange West exit (z = -64) so the two ramps never cross. */
    p0: [-320, -128], c1: [-300, -124], c2: [-263, -122], p3: [-261.6, -80],
    y0: null, y1: B, mergesInto: "belt-ccw-outer",
  },
  {
    id: "r-foothills-off", name: "Foothills Off", kind: "off", system: "ring",
    destination: "Foothills / Campus",
    p0: [-261.6, 96], c1: [-261.6, 130], c2: [-320, 150], p3: [-320, 192],
    y0: B, y1: null, divergesFrom: "belt-ccw-outer",
  },
  {
    id: "r-stadium-on", name: "Stadium On", kind: "on", system: "ring",
    destination: "Stadium Quarter",
    p0: [192, 192], c1: [160, 192], c2: [118, 250.4], p3: [64, 250.4],
    y0: null, y1: B, mergesInto: "belt-cw-outer",
  },
  {
    id: "r-southbank-off", name: "Southbank Off", kind: "off", system: "ring",
    destination: "Southbank / Jump Park",
    p0: [-16, 250.4], c1: [-52, 250.4], c2: [-88, 192], p3: [-128, 192],
    y0: B, y1: null, divergesFrom: "belt-cw-outer",
  },
  /* ---- I-64 Crosstown end ramps: leave or join the mainline before it meets the
     perimeter boulevard at grade. ---- */
  {
    id: "r-west-end-off", name: "West End Exit", kind: "off", system: "crosstown",
    destination: "Perimeter Blvd / Westgate",
    /* Leaves the descending viaduct west of the Interchange West merge at x = -288. */
    p0: [-352, -5.6], c1: [-384, -5.6], c2: [-408, -64], p3: [-448, -64],
    y0: crosstownY(-352), y1: null, divergesFrom: "crosstown-wb-outer",
  },
  {
    id: "r-west-end-on", name: "West End On", kind: "on", system: "crosstown",
    destination: "Crosstown East",
    p0: [-448, 64], c1: [-400, 64], c2: [-384, 5.6], p3: [-336, 5.6],
    y0: null, y1: crosstownY(336), mergesInto: "crosstown-eb-outer",
  },
  {
    id: "r-east-end-off", name: "East End Exit", kind: "off", system: "crosstown",
    destination: "Perimeter Blvd / Eastgate",
    /* Leaves the descending viaduct east of the Interchange East merge at x = 288. */
    p0: [352, 5.6], c1: [384, 5.6], c2: [408, 64], p3: [448, 64],
    y0: crosstownY(352), y1: null, divergesFrom: "crosstown-eb-outer",
  },
  {
    id: "r-east-end-on", name: "East End On", kind: "on", system: "crosstown",
    destination: "Crosstown West",
    p0: [448, -64], c1: [400, -64], c2: [384, -5.6], p3: [336, -5.6],
    y0: null, y1: crosstownY(336), mergesInto: "crosstown-wb-outer",
  },
  /* ---- Interchange East (256, 0): right-turn links in all four quadrants. ---- */
  {
    id: "ie-wb-to-ccw", name: "Interchange East: WB Crosstown to Belt North", kind: "link", system: "interchange",
    destination: "Belt North", p0: [332, -5.6], c1: [292, -5.6], c2: [262, -26], p3: [261.6, -88],
    y0: crosstownY(332), y1: B, divergesFrom: "crosstown-wb-outer", mergesInto: "belt-ccw-outer",
  },
  {
    id: "ie-eb-to-cw", name: "Interchange East: EB Crosstown to Belt South", kind: "link", system: "interchange",
    destination: "Belt South", p0: [176, 5.6], c1: [222, 5.6], c2: [249.6, 26], p3: [250.4, 88],
    y0: C, y1: B, divergesFrom: "crosstown-eb-outer", mergesInto: "belt-cw-outer",
  },
  {
    id: "ie-ccw-to-eb", name: "Interchange East: Belt North to EB Crosstown", kind: "link", system: "interchange",
    destination: "Crosstown East", p0: [261.6, 88], c1: [262, 26], c2: [292, 5.6], p3: [332, 5.6],
    y0: B, y1: crosstownY(332), divergesFrom: "belt-ccw-outer", mergesInto: "crosstown-eb-outer",
  },
  {
    id: "ie-cw-to-wb", name: "Interchange East: Belt South to WB Crosstown", kind: "link", system: "interchange",
    destination: "Crosstown West", p0: [250.4, -88], c1: [249.6, -26], c2: [222, -5.6], p3: [176, -5.6],
    y0: B, y1: C, divergesFrom: "belt-cw-outer", mergesInto: "crosstown-wb-outer",
  },
  /* ---- Interchange West (-256, 0). ---- */
  {
    id: "iw-eb-to-ccw", name: "Interchange West: EB Crosstown to Belt South", kind: "link", system: "interchange",
    destination: "Belt South", p0: [-332, 5.6], c1: [-292, 5.6], c2: [-262, 26], p3: [-261.6, 88],
    y0: crosstownY(332), y1: B, divergesFrom: "crosstown-eb-outer", mergesInto: "belt-ccw-outer",
  },
  {
    id: "iw-wb-to-cw", name: "Interchange West: WB Crosstown to Belt North", kind: "link", system: "interchange",
    destination: "Belt North", p0: [-176, -5.6], c1: [-222, -5.6], c2: [-249.6, -26], p3: [-250.4, -88],
    y0: C, y1: B, divergesFrom: "crosstown-wb-outer", mergesInto: "belt-cw-outer",
  },
  {
    id: "iw-cw-to-eb", name: "Interchange West: Belt North to EB Crosstown", kind: "link", system: "interchange",
    destination: "Crosstown East", p0: [-250.4, 88], c1: [-249.6, 26], c2: [-222, 5.6], p3: [-176, 5.6],
    y0: B, y1: C, divergesFrom: "belt-cw-outer", mergesInto: "crosstown-eb-outer",
  },
  {
    id: "iw-ccw-to-wb", name: "Interchange West: Belt South to WB Crosstown", kind: "link", system: "interchange",
    destination: "Crosstown West", p0: [-261.6, -72], c1: [-262, -26], c2: [-292, -5.6], p3: [-332, -5.6],
    y0: B, y1: crosstownY(332), divergesFrom: "belt-ccw-outer", mergesInto: "crosstown-wb-outer",
  },
];

const bez = (p0: number, c1: number, c2: number, p3: number, t: number): number => {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t * t * t * p3;
};

const yawOf = (dx: number, dz: number) => Math.atan2(dx, -dz);

/** Grade height at a surface junction (flat ground + road top). */
function gradeY(x: number, z: number): number {
  return ROAD_TOP + terrainHeight(x, z);
}

function buildRamp(seed: RampSeed): FwyRamp {
  const lenEst = Math.hypot(seed.p3[0] - seed.p0[0], seed.p3[1] - seed.p0[1]) * 1.08;
  const n = clamp(Math.round(lenEst / 3), 12, 64);
  const y0 = seed.y0 === null ? gradeY(seed.p0[0], seed.p0[1]) : seed.y0;
  const y1 = seed.y1 === null ? gradeY(seed.p3[0], seed.p3[1]) : seed.y1;
  const halfW = 2.6;
  const flat = Array.from({ length: n + 1 }, (_, i) => ({
    x: bez(seed.p0[0], seed.c1[0], seed.c2[0], seed.p3[0], i / n),
    z: bez(seed.p0[1], seed.c1[1], seed.c2[1], seed.p3[1], i / n),
  }));
  /* A ramp climbs only on its own ground. While it still shares pavement with the deck it
     leaves or joins it stays at that deck's height, and it lands level on its junction. */
  const deckAt = (lane: string | undefined, x: number, z: number): number | null => {
    if (!lane) return null;
    if (lane.startsWith("belt")) return beltCenterDist(x, z) < BELT.halfW + halfW ? BELT.y : null;
    return Math.abs(z) < CROSSTOWN.halfW + halfW ? crosstownY(x) : null;
  };
  let a = 0;
  let b = n;
  const near = (p: { x: number; z: number }, q: [number, number]) => Math.hypot(p.x - q[0], p.z - q[1]) < ROAD_HALF + 2;
  while (a < n - 4 && (seed.divergesFrom ? deckAt(seed.divergesFrom, flat[a + 1].x, flat[a + 1].z) !== null : near(flat[a + 1], seed.p0))) a += 1;
  while (b > a + 3 && (seed.mergesInto ? deckAt(seed.mergesInto, flat[b - 1].x, flat[b - 1].z) !== null : near(flat[b - 1], seed.p3))) b -= 1;
  const ya = deckAt(seed.divergesFrom, flat[a].x, flat[a].z) ?? y0;
  const yb = deckAt(seed.mergesInto, flat[b].x, flat[b].z) ?? y1;
  const run: number[] = [0];
  for (let i = 1; i <= n; i++) run.push(run[i - 1] + Math.hypot(flat[i].x - flat[i - 1].x, flat[i].z - flat[i - 1].z));
  /* Even grade with short eased ends, so the climb is no steeper than it has to be. */
  const grade = (t: number) => {
    const e = 0.18;
    const k = 1 / (1 - e);
    return t < e ? (k * t * t) / (2 * e) : t > 1 - e ? 1 - (k * (1 - t) * (1 - t)) / (2 * e) : k * (t - e / 2);
  };
  const pts: FwyPoint[] = flat.map((p, i) => ({
    ...p,
    y:
      i <= a
        ? (deckAt(seed.divergesFrom, p.x, p.z) ?? y0)
        : i >= b
          ? (deckAt(seed.mergesInto, p.x, p.z) ?? y1)
          : ya + (yb - ya) * grade((run[i] - run[a]) / (run[b] - run[a])),
  }));
  const mid = pts[Math.floor(n * 0.5)];
  const nxt = pts[Math.min(n, Math.floor(n * 0.5) + 1)];
  const prv = pts[Math.max(0, Math.floor(n * 0.5) - 1)];
  let x = mid.x;
  let z = mid.z;
  const yaw = yawOf(nxt.x - prv.x, nxt.z - prv.z);
  const hasSurface = seed.kind === "on" || seed.kind === "off";
  const surfaceX = hasSurface ? (seed.kind === "on" ? pts[0].x : pts[n].x) : seed.kind === "off" ? pts[n].x : pts[0].x;
  const surfaceZ = hasSurface ? (seed.kind === "on" ? pts[0].z : pts[n].z) : seed.kind === "off" ? pts[n].z : pts[0].z;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return {
    id: seed.id,
    name: seed.name,
    kind: seed.kind,
    system: seed.system,
    destination: seed.destination,
    halfW,
    laneHalf: 1.7,
    speed: seed.kind === "link" ? 16 : 17,
    pts,
    x,
    z,
    yaw,
    surfaceX,
    surfaceZ,
    divergesFrom: seed.divergesFrom,
    mergesInto: seed.mergesInto,
    minX,
    maxX,
    minZ,
    maxZ,
  };
}

/* ------------------------------------------------------------------ The Belt centre line */

interface RingSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

/** Clockwise Belt centre line with tangents, sampled every ~8 m (not closed; wraps). */
function buildRingCenter(): RingSample[] {
  const out: RingSample[] = [];
  const S = BELT.straight;
  const R = BELT.cornerR;
  const a = BELT.cornerAt;
  const step = 8;
  /* North straight: (-S+R, -S) -> (S-R, -S), heading east. */
  for (let x = -a; x <= a - 1e-6; x += step) out.push({ x, z: -S, tx: 1, tz: 0 });
  /* NE arc: centre (a, -a), angle -90deg -> 0deg. */
  const arcN = 16;
  for (let i = 0; i < arcN; i++) {
    const ang = -Math.PI / 2 + (Math.PI / 2) * (i / arcN);
    out.push({ x: a + R * Math.cos(ang), z: -a + R * Math.sin(ang), tx: -Math.sin(ang), tz: Math.cos(ang) });
  }
  /* East straight: (S, -a) -> (S, a), heading south. */
  for (let z = -a; z <= a - 1e-6; z += step) out.push({ x: S, z, tx: 0, tz: 1 });
  /* SE arc: centre (a, a), 0 -> 90deg. */
  for (let i = 0; i < arcN; i++) {
    const ang = (Math.PI / 2) * (i / arcN);
    out.push({ x: a + R * Math.cos(ang), z: a + R * Math.sin(ang), tx: -Math.sin(ang), tz: Math.cos(ang) });
  }
  /* South straight: (a, S) -> (-a, S), heading west. */
  for (let x = a; x >= -a + 1e-6; x -= step) out.push({ x, z: S, tx: -1, tz: 0 });
  /* SW arc: centre (-a, a), 90 -> 180deg. */
  for (let i = 0; i < arcN; i++) {
    const ang = Math.PI / 2 + (Math.PI / 2) * (i / arcN);
    out.push({ x: -a + R * Math.cos(ang), z: a + R * Math.sin(ang), tx: -Math.sin(ang), tz: Math.cos(ang) });
  }
  /* West straight: (-S, a) -> (-S, -a), heading north. */
  for (let z = a; z >= -a + 1e-6; z -= step) out.push({ x: -S, z, tx: 0, tz: -1 });
  /* NW arc: centre (-a, -a), 180 -> 270deg. */
  for (let i = 0; i < arcN; i++) {
    const ang = Math.PI + (Math.PI / 2) * (i / arcN);
    out.push({ x: -a + R * Math.cos(ang), z: -a + R * Math.sin(ang), tx: -Math.sin(ang), tz: Math.cos(ang) });
  }
  return out;
}

/** Clockwise Belt centre line samples (exported for visuals and the map). */
export const BELT_CENTER: { x: number; z: number; tx: number; tz: number }[] = buildRingCenter();

/** Unsigned distance from (x, z) to the Belt centre line. */
export function beltCenterDist(x: number, z: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const a = BELT.cornerAt;
  if (ax <= a && az <= a) return BELT.straight - Math.max(ax, az);
  const cx = Math.min(ax, a);
  const cz = Math.min(az, a);
  return Math.abs(Math.hypot(ax - cx, az - cz) - BELT.cornerR);
}

/**
 * Offset lane centre line around the Belt. `offset` is measured along the right-hand side
 * of clockwise travel: +5.6 / +2.0 are the CW outer / inner lanes, -5.6 / -2.0 are the CCW
 * outer / inner lanes. CCW lanes are returned in reverse (travel) order.
 */
/** Every freeway ramp and interchange link, in travel order. */
export const FWY_RAMPS: FwyRamp[] = RAMP_SEEDS.map(buildRamp);
/** Alias kept for callers that used the full name. */
export const FREEWAY_RAMPS = FWY_RAMPS;

function beltLanePoints(offset: number, ccw: boolean): FwyPoint[] {
  const pts: FwyPoint[] = [];
  for (const s of BELT_CENTER) {
    const rx = -s.tz;
    const rz = s.tx;
    pts.push({ x: s.x + rx * offset, z: s.z + rz * offset, y: BELT.y });
  }
  if (ccw) pts.reverse();
  return pts;
}

/* ------------------------------------------------------------------ FREEWAY_LANES */

function buildFreewayLanes(): FwyLane[] {
  const lanes: FwyLane[] = [];
  lanes.push({
    id: "belt-cw-outer", name: "The Belt CW outer", kind: "ring", laneHalf: 1.8, speed: 26,
    pts: beltLanePoints(5.6, false), closed: true,
  });
  lanes.push({
    id: "belt-cw-inner", name: "The Belt CW inner", kind: "ring", laneHalf: 1.8, speed: 28,
    pts: beltLanePoints(2.0, false), closed: true,
  });
  lanes.push({
    id: "belt-ccw-outer", name: "The Belt CCW outer", kind: "ring", laneHalf: 1.8, speed: 26,
    pts: beltLanePoints(-5.6, true), closed: true,
  });
  lanes.push({
    id: "belt-ccw-inner", name: "The Belt CCW inner", kind: "ring", laneHalf: 1.8, speed: 28,
    pts: beltLanePoints(-2.0, true), closed: true,
  });
  const straightLane = (id: string, name: string, z: number, fromX: number, toX: number, speed: number): FwyLane => {
    const pts: FwyPoint[] = [];
    const dir = Math.sign(toX - fromX);
    const step = 4 * dir;
    for (let x = fromX; dir > 0 ? x <= toX + 1e-6 : x >= toX - 1e-6; x += step) {
      const cx = clamp(x, CROSSTOWN.x0, CROSSTOWN.x1);
      pts.push({ x: cx, z, y: crosstownY(cx) });
    }
    return { id, name, kind: "crosstown", laneHalf: 1.8, speed, pts, closed: false };
  };
  lanes.push(straightLane("crosstown-eb-outer", "I-64 Eastbound outer", 5.6, -448, 448, 29));
  lanes.push(straightLane("crosstown-eb-inner", "I-64 Eastbound inner", 2.0, -448, 448, 31));
  lanes.push(straightLane("crosstown-wb-outer", "I-64 Westbound outer", -5.6, 448, -448, 29));
  lanes.push(straightLane("crosstown-wb-inner", "I-64 Westbound inner", -2.0, 448, -448, 31));
  for (const r of FWY_RAMPS) {
    lanes.push({
      id: r.id,
      name: r.name,
      kind: r.kind === "on" ? "ramp-on" : r.kind === "off" ? "ramp-off" : "ramp-link",
      laneHalf: r.laneHalf,
      speed: r.speed,
      pts: r.pts.map((p) => ({ ...p })),
      closed: false,
      divergesFrom: r.divergesFrom,
      mergesInto: r.mergesInto,
    });
  }
  /* Gore tapers: the arc length at each end of a ramp where the ramp is still one strip of
     pavement with the lane it leaves or joins (centre lines closer than a car width and
     height difference under the traffic layer gap). Traffic uses these lengths as the
     shared-layer mouth, so a short merge taper is one road while a real crossing is not. */
  const GORE_LAT = 3.2;
  const GORE_DY = 2.2;
  const GORE_MARGIN = 2.0;
  const GORE_CAP = 45;
  const nearestOnLane = (pts: FwyPoint[], x: number, z: number): { d: number; y: number } => {
    let bd2 = Infinity;
    let by = pts[0].y;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 1e-9 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1) : 0;
      const qx = a.x + dx * t;
      const qz = a.z + dz * t;
      const d2 = (x - qx) * (x - qx) + (z - qz) * (z - qz);
      if (d2 < bd2) {
        bd2 = d2;
        by = a.y + (b.y - a.y) * t;
      }
    }
    return { d: Math.sqrt(bd2), y: by };
  };
  const goreLen = (ramp: FwyLane, other: FwyLane, fromEnd: boolean): number => {
    const pts = ramp.pts;
    const samples: { x: number; z: number; y: number; s: number }[] = [];
    let s = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const m = Math.max(1, Math.round(len * 2));
      for (let k = 0; k < m; k++) {
        const t = k / m;
        samples.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, s: s + len * t });
      }
      s += len;
    }
    samples.push({ ...pts[pts.length - 1], s });
    let gore = 0;
    if (fromEnd) {
      for (let i = samples.length - 1; i >= 0; i--) {
        const p = samples[i];
        const q = nearestOnLane(other.pts, p.x, p.z);
        if (q.d > GORE_LAT || Math.abs(p.y - q.y) > GORE_DY) break;
        gore = s - p.s;
        if (gore >= GORE_CAP) return GORE_CAP;
      }
    } else {
      for (let i = 0; i < samples.length; i++) {
        const p = samples[i];
        const q = nearestOnLane(other.pts, p.x, p.z);
        if (q.d > GORE_LAT || Math.abs(p.y - q.y) > GORE_DY) break;
        gore = p.s;
        if (gore >= GORE_CAP) return GORE_CAP;
      }
    }
    /* Small margin so a car right at the taper boundary still counts as shared. */
    return gore > 0 ? Math.min(GORE_CAP, gore + GORE_MARGIN) : 0;
  };
  const laneById = new Map(lanes.map((l) => [l.id, l]));
  for (const l of lanes) {
    if (l.divergesFrom) {
      const src = laneById.get(l.divergesFrom);
      if (src) l.divergeGore = goreLen(l, src, false);
    }
    if (l.mergesInto) {
      const tgt = laneById.get(l.mergesInto);
      if (tgt) l.mergeGore = goreLen(l, tgt, true);
    }
  }
  return lanes;
}

/** Every drivable freeway lane and ramp centre line, in travel order. */
export const FREEWAY_LANES: FwyLane[] = buildFreewayLanes();

/* ------------------------------------------------------------------ FREEWAY_INFO */

export interface FwyRampInfo {
  id: string;
  name: string;
  kind: FwyRampKind;
  system: FwySystem;
  destination: string;
  surfaceX: number;
  surfaceZ: number;
  x: number;
  z: number;
  yaw: number;
}

export const FREEWAY_INFO: {
  ring: { name: string; halfW: number; y: number; straight: number; cornerAt: number; cornerR: number; lanes: number };
  crosstown: { name: string; halfW: number; y: number; flatHalf: number; x0: number; x1: number; lanes: number };
  interchanges: { id: string; name: string; x: number; z: number }[];
  ramps: FwyRampInfo[];
} = {
  ring: { name: "The Belt", halfW: BELT.halfW, y: BELT.y, straight: BELT.straight, cornerAt: BELT.cornerAt, cornerR: BELT.cornerR, lanes: 4 },
  crosstown: { name: "I-64 Crosstown", halfW: CROSSTOWN.halfW, y: CROSSTOWN.y, flatHalf: CROSSTOWN.flatHalf, x0: CROSSTOWN.x0, x1: CROSSTOWN.x1, lanes: 4 },
  interchanges: [
    { id: "ix-east", name: "Interchange East", x: 256, z: 0 },
    { id: "ix-west", name: "Interchange West", x: -256, z: 0 },
  ],
  ramps: FWY_RAMPS.map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    system: r.system,
    destination: r.destination,
    surfaceX: r.surfaceX,
    surfaceZ: r.surfaceZ,
    x: r.x,
    z: r.z,
    yaw: r.yaw,
  })),
};

/* ------------------------------------------------------------------ freeway layer queries */

export interface FreewayLayer {
  kind: "belt" | "crosstown" | "ramp";
  id: string;
  y: number;
  /** Metres from the layer edge (>= 0 when the point is on the layer). */
  margin: number;
}

interface RampHit {
  d: number;
  y: number;
}

/** Nearest point on a ramp centre line: distance and interpolated deck height. */
function rampNearest(r: FwyRamp, x: number, z: number): RampHit {
  let bestD2 = Infinity;
  let bestY = r.pts[0].y;
  const pts = r.pts;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 1e-9 ? ((x - a.x) * dx + (z - a.z) * dz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestY = a.y + (b.y - a.y) * t;
    }
  }
  return { d: Math.sqrt(bestD2), y: bestY };
}

/** Every freeway surface (Belt, Crosstown, ramps) covering (x, z). */
export function freewayLayersAt(x: number, z: number): FreewayLayer[] {
  const out: FreewayLayer[] = [];
  const bd = beltCenterDist(x, z);
  if (bd <= BELT.halfW) out.push({ kind: "belt", id: "belt", y: BELT.y, margin: BELT.halfW - bd });
  const az = Math.abs(z);
  const ax = Math.abs(x);
  if (az <= CROSSTOWN.halfW && ax <= CROSSTOWN.x1) {
    out.push({
      kind: "crosstown",
      id: "crosstown",
      y: crosstownY(x),
      margin: Math.min(CROSSTOWN.halfW - az, CROSSTOWN.x1 - ax),
    });
  }
  for (const r of FWY_RAMPS) {
    const pad = r.halfW;
    if (x < r.minX - pad || x > r.maxX + pad || z < r.minZ - pad || z > r.maxZ + pad) continue;
    const hit = rampNearest(r, x, z);
    if (hit.d <= r.halfW) out.push({ kind: "ramp", id: r.id, y: hit.y, margin: r.halfW - hit.d });
  }
  return out;
}

/** Highest elevated freeway surface at (x, z) above 1 m, or null. */
export function elevatedFreewayY(x: number, z: number): number | null {
  let y: number | null = null;
  for (const l of freewayLayersAt(x, z)) {
    if (l.y > 1.0 && (y === null || l.y > y)) y = l.y;
  }
  return y;
}

/** True when (x, z) is on a freeway deck or ramp, inset from its guard rail by `inset`. */
export function onElevatedFootprint(x: number, z: number, inset = 0): boolean {
  for (const l of freewayLayersAt(x, z)) {
    if (l.y > 1.0 && l.margin >= inset) return true;
  }
  return false;
}

/** True inside any freeway ramp corridor plus `pad` (keeps parcels, trees and cars clear). */
export function inFreewayRampZone(x: number, z: number, pad = 0): boolean {
  for (const r of FWY_RAMPS) {
    if (x < r.minX - r.halfW - pad || x > r.maxX + r.halfW + pad || z < r.minZ - r.halfW - pad || z > r.maxZ + r.halfW + pad) continue;
    if (rampNearest(r, x, z).d <= r.halfW + pad) return true;
  }
  return false;
}

/** True inside any freeway ramp corridor except ramp `exceptId`, plus `pad`. */
export function inOtherFreewayRampZone(x: number, z: number, pad: number, exceptId: string): boolean {
  for (const r of FWY_RAMPS) {
    if (r.id === exceptId) continue;
    if (x < r.minX - r.halfW - pad || x > r.maxX + r.halfW + pad || z < r.minZ - r.halfW - pad || z > r.maxZ + r.halfW + pad) continue;
    if (rampNearest(r, x, z).d <= r.halfW + pad) return true;
  }
  return false;
}

/** True inside the Belt deck, the Crosstown deck or any ramp corridor, plus `pad`. */
export function inFreewayCorridor(x: number, z: number, pad = 0): boolean {
  if (beltCenterDist(x, z) <= BELT.halfW + pad) return true;
  if (Math.abs(z) <= CROSSTOWN.halfW + pad && Math.abs(x) <= CROSSTOWN.x1 + pad) return true;
  return inFreewayRampZone(x, z, pad);
}

/** Support columns under the freeway decks and ramps (shared by visuals and obstacles). */
/** True when the ground circle of radius `r` at (x, z) touches a surface street lane. */
function onRoadFootprint(x: number, z: number, r: number): boolean {
  if (baseSurface(x, z) === "road") return true;
  const rr = r + 0.35;
  const pts: [number, number][] = [
    [rr, 0], [-rr, 0], [0, rr], [0, -rr],
    [rr * 0.707, rr * 0.707], [-rr * 0.707, rr * 0.707], [rr * 0.707, -rr * 0.707], [-rr * 0.707, -rr * 0.707],
  ];
  for (const [dx, dz] of pts) if (baseSurface(x + dx, z + dz) === "road") return true;
  return false;
}

/** True when a column at (x, z) at deck height `y` would stand in a drivable lane. */
function columnInLane(x: number, z: number, y: number, skipId: string): boolean {
  for (const lane of FREEWAY_LANES) {
    if (lane.id === skipId) continue;
    const need = lane.laneHalf + 0.29;
    const pts = lane.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-9) continue;
      let t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const py = a.y + (b.y - a.y) * t;
      if (Math.abs(py - y) > 2.0) continue;
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      if (Math.hypot(x - px, z - pz) < need) return true;
    }
  }
  return false;
}

/** Slide a column along the deck axis off any surface street it would stand in. */
function columnOffRoad(x: number, z: number, tx: number, tz: number, conflict: (x: number, z: number) => boolean, r = 0.55): { x: number; z: number; shift: number } | null {
  const blocked = (px: number, pz: number) => conflict(px, pz) || onRoadFootprint(px, pz, r);
  if (!blocked(x, z)) return { x, z, shift: 0 };
  for (const d of [7, -7, 11, -11, 15, -15]) {
    const nx = x + tx * d;
    const nz = z + tz * d;
    if (!blocked(nx, nz)) return { x: nx, z: nz, shift: d };
  }
  return null;
}

export function freewayColumns(): { x: number; z: number; y: number; h: number; r: number }[] {
  const out: { x: number; z: number; y: number; h: number; r: number }[] = [];
  /* Belt: pairs under the deck edge every 32 m, kept clear of ramps and the Crosstown, and
     slid along the deck when a station lands on a surface street below. */
  for (let i = 0; i < BELT_CENTER.length; i += 4) {
    const s = BELT_CENTER[i];
    const rx = -s.tz;
    const rz = s.tx;
    for (const side of [-1, 1]) {
      /* Columns stand in the 0.6 m shoulder strip at the deck edge, outside the 3.6 m travel
         lane (lane edge 7.4 m from the centre line, deck edge 8.0 m). */
      const bx = s.x + rx * side * (BELT.halfW - 0.3);
      const bz = s.z + rz * side * (BELT.halfW - 0.3);
      const spot = columnOffRoad(bx, bz, s.tx, s.tz, (x, z) =>
        (Math.abs(z) <= CROSSTOWN.halfW + 1.5 && Math.abs(x) <= CROSSTOWN.x1) ||
        inFreewayRampZone(x, z, 1.4) ||
        columnInLane(x, z, BELT.y, ""),
      );
      if (!spot) continue;
      const gy = terrainHeight(spot.x, spot.z);
      out.push({ x: spot.x, z: spot.z, y: BELT.y, h: BELT.y - gy, r: 0.3 });
    }
  }
  /* Crosstown: pairs under the deck edges every 48 m where the deck is above 3.5 m. */
  for (let x0 = -432; x0 <= 432; x0 += 48) {
    const y0 = crosstownY(x0);
    if (y0 < 3.5) continue;
    for (const side of [-1, 1]) {
      const bz = side * (CROSSTOWN.halfW - 0.3);
      const spot = columnOffRoad(x0, bz, 1, 0, (x, z) =>
        beltCenterDist(x, z) <= BELT.halfW + 1.5 ||
        inFreewayRampZone(x, z, 1.4) ||
        columnInLane(x, z, crosstownY(x), ""),
      );
      if (!spot) continue;
      const y = crosstownY(spot.x);
      if (y < 3.5) continue;
      const gy = terrainHeight(spot.x, spot.z);
      out.push({ x: spot.x, z: spot.z, y, h: y - gy, r: 0.3 });
    }
  }
  /* Ramps and interchange links: a pair of slender columns every 22 m along the deck,
     wherever the deck is 3.5 m or more above the ground. They stand under the deck edge,
     just outside the 1.7 m travel half-lane, and never on a surface street or under a
     mainline deck that they would poke through. */
  for (const r of FWY_RAMPS) {
    const pts = r.pts;
    let acc = 0;
    let nextAt = 11;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 0.01) continue;
      while (nextAt <= acc + segLen) {
        const t = (nextAt - acc) / segLen;
        const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const l = segLen;
        const rx = -dz / l;
        const rz = dx / l;
        const tx = dx / l;
        const tz = dz / l;
        if (p.y >= 3.5) {
          for (const side of [-1, 1]) {
            const bx = p.x + rx * side * (r.halfW - 0.3);
            const bz = p.z + rz * side * (r.halfW - 0.3);
            const spot = columnOffRoad(
              bx, bz, tx, tz,
              (x, z) => {
                if (beltCenterDist(x, z) <= BELT.halfW + 0.8) return true;
                if (Math.abs(z) <= CROSSTOWN.halfW + 0.8 && Math.abs(x) <= CROSSTOWN.x1) return true;
                /* No other freeway lane or ramp at this height: a column never stands in a lane. */
                return columnInLane(x, z, p.y, r.id);
              },
              0.3,
            );
            if (!spot) continue;
            const here = rampNearest(r, spot.x, spot.z);
            /* Stay under the deck edge, outside the 1.7 m travel half-lane. */
            if (here.d < r.laneHalf + 0.3 || here.d > r.halfW - 0.02) continue;
            const py = here.y;
            const gy = terrainHeight(spot.x, spot.z);
            if (py - gy < 2.5) continue;
            out.push({ x: spot.x, z: spot.z, y: py, h: py - gy, r: 0.3 });
          }
        }
        nextAt += 22;
      }
      acc += segLen;
    }
  }
  return out;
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
  { id: "corner-ne", name: "Eastgate Corner", cx: 320, cz: -320, r: 128, a0: -Math.PI / 2, a1: 0, halfW: ROAD_HALF },
  { id: "corner-se", name: "Southbank Corner", cx: 320, cz: 320, r: 128, a0: 0, a1: Math.PI / 2, halfW: ROAD_HALF },
  { id: "corner-sw", name: "Stadium Corner", cx: -320, cz: 320, r: 128, a0: Math.PI / 2, a1: Math.PI, halfW: ROAD_HALF },
  { id: "corner-nw", name: "Foothills Corner", cx: -320, cz: -320, r: 128, a0: Math.PI, a1: (3 * Math.PI) / 2, halfW: ROAD_HALF },
  { id: "maple-crescent", name: "Maple Crescent", cx: 128, cz: -128, r: 320, a0: -Math.PI / 2, a1: 0, halfW: 6.0 },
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
  { id: "southbank-diagonal", name: "Southbank Diagonal", x1: -448, z1: 192, x2: -128, z2: 448, halfW: 6.2 },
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
  x: -352, z: -192, rx: 80, rz: 47, halfW: 6.5, name: "Foothills Raceway",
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
  /* Inset from the block interior edge (lines + ROAD_HALF + WALK_W = 7.6 m) so the sand
     never overlaps the perimeter sidewalks: x = -128..64, z = 64..256 blocks, inner
     corners at (-120.4, 71.6)..(56.4, 248.4). */
  x1: -119.2,
  z1: 72.8,
  x2: 55.2,
  z2: 247.2,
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

/** West-side tunnel: ride down the south ramp (z 74), under Tunnel Hill (z 104..146) and up the
 * north ramp (z 176). It stops well south of the Southbank exit corridor near z = 195. */
export const TRENCH: SandTrench = {
  x: -110, halfW: 4, z0: 74, z1: 176, depth: 3.5, rampLen: 24, bridgeZ0: 104, bridgeZ1: 146,
};

/** The hill the tunnel runs through: flat on top, sloped to the sides, sheer at both portals. */
export const TUNNEL_HILL = { height: 2.4, topHalf: 4.6, side: 4.4 };

function tunnelHillAt(x: number, z: number): number {
  if (z < TRENCH.bridgeZ0 || z > TRENCH.bridgeZ1) return 0;
  return TUNNEL_HILL.height * lateralK(x - TRENCH.x, TUNNEL_HILL.topHalf, TUNNEL_HILL.side);
}

/** True inside the covered part of the tunnel, below the roof. */
export function inTunnel(x: number, z: number, y: number): boolean {
  const tr = TRENCH;
  return Math.abs(x - tr.x) <= tr.halfW && z >= tr.bridgeZ0 && z <= tr.bridgeZ1 && y < terrainHeight(x, z) - 0.3;
}

/** Hold a chase camera inside the tunnel cut: off its walls and below the roof. */
export function keepCameraInTunnel(x: number, z: number, y: number, cam: { x: number; y: number; z: number }): void {
  const tr = TRENCH;
  if (Math.abs(x - tr.x) > tr.halfW || z < tr.z0 || z > tr.z1 || y > terrainHeight(x, z) - 0.6) return;
  cam.x = clamp(cam.x, tr.x - tr.halfW + 0.5, tr.x + tr.halfW - 0.5);
  const covered = (v: number) => v > tr.bridgeZ0 - 3 && v < tr.bridgeZ1 + 3;
  if (covered(z) || covered(cam.z)) cam.y = Math.min(cam.y, y + 2.3);
}

/** Spawn: on the street along the north edge of Jump Yard, facing west toward downtown. */
export const SPAWN = { x: 16, z: 64, yaw: -Math.PI / 2 };

/**
 * Freeway spawn: The Belt clockwise outer lane on the north straight (z = -250.4, heading
 * east, yaw = +PI/2). It sits 88 m past the NE corner entry and 136 m before the advance
gantry at x = -96, with no ramp merge or diverge on this stretch (Maple Heights and Campus
 * ramps use the opposite CCW carriageway, Downtown East joins the east straight, and both
 * interchanges are at z = 0). Deck margin is 2.4 m inside the lane edge.
 */
export const FREEWAY_SPAWN = { x: 40, z: -256 + 5.6, y: BELT.y, yaw: Math.PI / 2 };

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

/** True when (x, z) is inside the Jump Yard sand (trimmed clear of the freeway exit corridor). */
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
      /* Keep the sand park clear of every freeway ramp corridor, most importantly the
         Southbank exit that descends across the north-west corner of the lot. */
      if (inFreewayRampZone(x, z, 5.0)) continue;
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
  return Math.abs(x) > CITY_BOUND || Math.abs(z) > CITY_BOUND;
}

/** Ground-level surface at (x, z), before choosing a layer. */
function baseSurface(x: number, z: number): SurfaceKind {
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
  if (hWalk || vWalk || sr?.walk || cr?.walk) return "walk";
  return "grass";
}

/** Ground-level height at (x, z), including hills, sidewalks, dirt mounds and sand ramps. */
export function baseHeightAt(x: number, z: number, hintY?: number): number {
  const t = terrainHeight(x, z);
  const lot = lotHeightAt(x, z, hintY);
  if (lot !== null) return t + lot;
  const surface = baseSurface(x, z);
  const lift = rampLift(x, z);
  return t + (surface === "walk" ? WALK_TOP : 0) + lift;
}

/**
 * Height at (x, z).
 *
 * Without `hintY` this is the ground level (streets, sidewalks, hills, Jump Park, ramps),
 * which keeps the street under every viaduct playable at grade. With `hintY` (the rider's
 * current height) the query picks the layer nearest the rider: Belt deck, Crosstown deck,
 * a ramp, or the ground. A rider on the Belt under the Crosstown stays on the Belt; a
 * rider on the Crosstown stays on the Crosstown.
 */
export function heightAtPoint(x: number, z: number, hintY?: number): number {
  const base = baseHeightAt(x, z, hintY);
  if (hintY === undefined || !Number.isFinite(hintY)) return base;
  let best = base;
  let bestD = Math.abs(hintY - base);
  for (const l of freewayLayersAt(x, z)) {
    const d = Math.abs(hintY - l.y);
    if (d < bestD) {
      bestD = d;
      best = l.y;
    }
  }
  if (bestD <= 2.2) return best;
  /* Airborne or just off a deck: prefer the highest surface at or below the rider. */
  let hi: number | null = null;
  for (const l of freewayLayersAt(x, z)) {
    if (l.y <= hintY + 1.25 && (hi === null || l.y > hi)) hi = l.y;
  }
  if (hi !== null && hi - base > 1.25) return hi;
  return base;
}

export function surfaceAtPoint(x: number, z: number, hintY?: number): SurfaceKind {
  if (hintY !== undefined && Number.isFinite(hintY)) {
    for (const l of freewayLayersAt(x, z)) {
      if (l.y > 1.0 && Math.abs(l.y - hintY) < 2.2) return "road";
    }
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
  const insideRing = beltCenterDist(x, z) > BELT.halfW && Math.abs(x) < 300 && Math.abs(z) < 300;
  if (insideRing) {
    if (Math.abs(x) <= 192 && Math.abs(z) <= 192) return "Downtown Core";
    return "Midtown";
  }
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
}

const PARKS = new Set([
  "5,7", "6,7", "3,5", "3,9", "11,4", "4,1",
  "3,3", "10,3", "3,10", "10,10",
  "0,0", "13,0", "0,13", "13,13",
]);
const RAMP_PARKS = new Set(["12,5", "0,6"]);
const CAMPUS = new Set(["2,2", "3,2", "3,1"]);
const PARKING_BLOCKS = new Set(["11,3", "12,9", "1,5", "12,3", "8,9", "11,9"]);
const CLOCK_BLOCK = "4,6";
const HALL_BLOCK = "2,2";
const WORKS_BLOCK = "12,11";
const TOWER_BLOCK = "6,4";
const STADIUM_BLOCK = "1,12";
const MARKET_BLOCK = "8,8";
const HOSPITAL_BLOCK = "11,8";
const RACETRACK_BLOCKS = new Set(["0,3", "1,3", "2,3", "0,4", "1,4", "2,4"]);
const JUMP_YARD_BLOCKS = new Set(["5,8", "6,8", "7,8", "5,9", "6,9", "7,9", "5,10", "6,10", "7,10"]);

/** Landmark centres, metres. */
export const TOWER_SPOT = { x: -32, z: -160 };
export const STADIUM_SPOT = { x: -352, z: 352 };
export const HALL_SPOT = { x: -288, z: -288 };
export const WORKS_SPOT = { x: 352, z: 288 };
export const MARKET_SPOT = { x: 96, z: 96 };
export const HOSPITAL_SPOT = { x: 288, z: 96 };

function insideRing(bx: number, bz: number): boolean {
  return bx >= 3 && bx <= 10 && bz >= 3 && bz <= 10;
}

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
  if (k === CLOCK_BLOCK) return "clockpark";
  if (k === HALL_BLOCK) return "hall";
  if (k === HOSPITAL_BLOCK) return "hospital";
  if (k === TOWER_BLOCK) return "tower";
  if (k === STADIUM_BLOCK) return "stadium";
  if (PARKING_BLOCKS.has(k)) return "parking";
  if (PARKS.has(k)) return "park";
  if (CAMPUS.has(k)) return "campus";
  if (insideRing(bx, bz)) return bx >= 4 && bx <= 9 && bz >= 4 && bz <= 9 ? "core" : "mid";
  if (bx >= 11 && bz >= 10) return "industrial";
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
      if (k === WORKS_BLOCK) works = true;
      if (k === MARKET_BLOCK) market = true;
    }
  }
  if (dirt > 0) return "dirt";
  if (race > 0) return "racetrack";
  if (works) return "works";
  if (market) return "market";
  if (g.tiles > 1) return "superblock";
  return singleKindOf(g.bx0, g.bz0);
}

/** Sampling grid: true when a rectangle is clear of freeway, ramp, curved and diagonal roads. */
function rectClear(x: number, z: number, w: number, d: number, pad = 1.2): boolean {
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const sx = x - w / 2 + (w * i) / 4;
      const sz = z - d / 2 + (d * j) / 4;
      if (inFreewayCorridor(sx, sz, pad) || inCurvedRoadCorridor(sx, sz, pad) || inStraightRoadCorridor(sx, sz, pad)) {
        return false;
      }
    }
  }
  return true;
}

function pointClear(x: number, z: number, pad: number): boolean {
  return !inFreewayCorridor(x, z, pad) && !inCurvedRoadCorridor(x, z, pad) && !inStraightRoadCorridor(x, z, pad);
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

  /* Blocks clipped by a ramp or curved corner road cannot hold a parking lot: they fall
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
      if (hash(7, bx * 7 + t, bz, 341) < chance && !inRampPad(tx, tz, 1) && pointClear(tx, tz, 0.8)) {
        trees.push({ x: tx, z: tz, scale: 0.55 + hash(7, bx, bz + t, 342) * 0.3, salt: bx + t });
      }
    }
  };

  /* Trees along the outer edge of a merged group (offset inside the sidewalk). */
  const addEdgeTrees = (grp: BlockGroup, chance: number) => {
    const x0 = CITY_LINES[grp.bx0] + ROAD_HALF + WALK_W + 0.9;
    const x1 = CITY_LINES[grp.bx1 + 1] - ROAD_HALF - WALK_W - 0.9;
    const z0 = CITY_LINES[grp.bz0] + ROAD_HALF + WALK_W + 0.9;
    const z1 = CITY_LINES[grp.bz1 + 1] - ROAD_HALF - WALK_W - 0.9;
    const step = 15;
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

  if (kind === "dirt") {
    rocks.push({ x: -117, z: 75, scale: 0.9 });
    rocks.push({ x: 53, z: 244, scale: 1.05 });
  } else if (kind === "racetrack") {
    /* Grandstand and pit garage stand on the infield, clear of the oval band.
       The grass around them is open: riders can cut across it. */
    parcels.push({ x: -352, z: -181, w: 46, d: 8, h: 10, mat: 61 });
    colliders.push({ x: -352, z: -181, hx: 23, hz: 4 });
    parcels.push({ x: -352, z: -204, w: 34, d: 7, h: 7, mat: 62 });
    colliders.push({ x: -352, z: -204, hx: 17, hz: 3.5 });
    /* A ring of trees around the outside of the oval, inside the site's corners. */
    const rtTrees: [number, number][] = [
      [-440, -248], [-440, -136], [-262, -248], [-262, -136],
      [-440, -160], [-262, -224], [-408, -248], [-296, -136],
      [-440, -224], [-262, -160],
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
  } else if (kind === "market") {
    colliders.push({ x: MARKET_SPOT.x, z: MARKET_SPOT.z, hx: 16, hz: 11 });
    colliders.push({ x: MARKET_SPOT.x - 19, z: MARKET_SPOT.z - 14, hx: 5, hz: 5 });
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
      const r = hash(7, sbx * 7 + ci, sbz * 5, 391);
      const w = 36 + r * 10;
      const d = 36 + hash(7, sbx + ci, sbz, 392) * 10;
      const fit = fitParcel({
        x: ccx2 + (r - 0.5) * 4,
        z: ccz2 + (hash(7, sbx, sbz + ci, 393) - 0.5) * 4,
        w, d,
      });
      if (!fit) return;
      let h: number;
      if (inRing) h = 16 + r * 18;
      else if (sbx >= 11 && sbz >= 10) h = 8 + r * 5;
      else h = 7 + r * 9;
      parcels.push({ x: fit.x, z: fit.z, w: fit.w, d: fit.d, h, mat: 40 + sbx * 3 + sbz + ci });
      colliders.push({ x: fit.x, z: fit.z, hx: fit.w / 2, hz: fit.d / 2 });
    });
    addEdgeTrees(group, 0.5);
    /* Plaza trees in the gaps where the closed streets used to run. */
    for (let sbx = group.bx0; sbx < group.bx1; sbx++) {
      for (let sbz = group.bz0; sbz <= group.bz1; sbz++) {
        const tx = CITY_LINES[sbx + 1];
        const tz = CITY_LINES[sbz] + 14 + hash(7, sbx, sbz, 397) * 36;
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
      const tx = ax0 + 1.5 + hash(7, bx * 13 + placed + tries, bz, 311) * (ax1 - ax0 - 3);
      const tz = az0 + 1.5 + hash(7, bx, bz * 17 + placed + tries, 312) * (az1 - az0 - 3);
      if (avoidRamp && inRampPad(tx, tz, 2.5)) continue;
      if (!pointClear(tx, tz, 1.4)) continue;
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
    trees.push({ x: wx0 + 7.4, z: wz0 + 7.4, scale: 0.72, salt: 11 });
    trees.push({ x: wx0 + 56.6, z: wz0 + 56.6, scale: 0.7, salt: 12 });
  } else if (kind === "stadium") {
    colliders.push({ x: STADIUM_SPOT.x, z: STADIUM_SPOT.z, hx: 22, hz: 22 });
    for (const [ox, oz] of [
      [-26, -26], [26, -26], [-26, 26], [26, 26], [0, -27], [0, 27], [-27, 0], [27, 0],
    ] as [number, number][]) {
      trees.push({ x: cx + ox, z: cz + oz, scale: 0.8, salt: ox + oz });
    }
  } else if (kind === "clockpark") {
    colliders.push({ x: cx, z: cz, hx: 3.2, hz: 3.2 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.35;
      const rad = 14 + hash(7, bx, i, 361) * 8;
      trees.push({ x: cx + Math.cos(a) * rad, z: cz + Math.sin(a) * rad, scale: 0.85 + hash(7, bx, i, 362) * 0.35, salt: i });
    }
    trees.push({ x: cx - 8, z: cz + 5, scale: 0.8, salt: 21 });
    trees.push({ x: cx + 9, z: cz - 6, scale: 0.85, salt: 22 });
  } else if (kind === "hall") {
    colliders.push({ x: HALL_SPOT.x, z: HALL_SPOT.z, hx: 17, hz: 11.5 });
    addCornerTrees(0.85);
    trees.push({ x: cx - 22, z: cz, scale: 0.8, salt: 31 });
    trees.push({ x: cx + 22, z: cz, scale: 0.8, salt: 32 });
  } else if (kind === "hospital") {
    colliders.push({ x: HOSPITAL_SPOT.x, z: HOSPITAL_SPOT.z, hx: 18, hz: 13 });
    addCornerTrees(0.75);
    trees.push({ x: cx - 24, z: cz + 18, scale: 0.78, salt: 52 });
    trees.push({ x: cx + 24, z: cz - 18, scale: 0.78, salt: 53 });
  } else if (kind === "parking") {
    /* Surface parking lot with a storefront strip along the street-side edge. */
    const storeD = 8.6;
    const parR = hash(7, bx, bz, 351);
    const pw = ax1 - ax0 - 1.5;
    const ph = 5.2 + parR * 3.6;
    const pz = az0 + storeD / 2;
    parcels.push({ x: cx, z: pz, w: pw, d: storeD, h: ph, mat: bx * 5 + bz });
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
        if (hash(7, bx * 31 + Math.round(sx * 10), bz * 17 + r, 352) < 0.7) {
          parkedCars.push({
            x: sx,
            z: rz,
            yaw,
            color: Math.floor(hash(7, bx + Math.round(sx * 10), bz + r, 353) * 8),
            variant: Math.floor(hash(7, bx + Math.round(sx * 10), bz * 3 + r, 354) * 7),
          });
          colliders.push({ x: sx, z: rz, hx: 1.05, hz: 2.2 });
        }
      }
    }
    addCornerTrees(0.6);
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
      const fit = fitParcel({ x: par.x, z: par.z, w, d });
      if (!fit) return;
      parcels.push({ x: fit.x, z: fit.z, w: fit.w, d: fit.d, h, mat: bx * 3 + bz + pi });
      colliders.push({ x: fit.x, z: fit.z, hx: fit.w / 2, hz: fit.d / 2 });
    });
    addCornerTrees(kind === "homes" ? 0.4 : 0.55);
    /* Two extra street trees along the block edge so every block has canopy. */
    for (let t = 0; t < 2; t++) {
      const along = 12 + hash(7, bx * 13 + t, bz, 371) * 40;
      const west = hash(7, bx, bz * 13 + t, 372) < 0.5;
      const tx = west ? wx0 + ROAD_HALF + WALK_W + 0.7 : wx0 + CHUNK_SIZE - ROAD_HALF - WALK_W - 0.7;
      trees.push({ x: tx, z: wz0 + along, scale: 0.62 + hash(7, bx + t, bz, 373) * 0.32, salt: t + 40 });
    }
  }

  const cleanTrees = trees.filter((t) => pointClear(t.x, t.z, 1.8) && !inRampPad(t.x, t.z, 0.8));
  const plan: BlockPlan = {
    bx,
    bz,
    kind,
    parcels,
    trees: cleanTrees,
    lamps,
    rocks,
    colliders,
    parking,
    bays,
    parkedCars,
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
  /* Downtown core: every open junction is signalised. */
  for (let ix = 4; ix <= 10; ix++) for (let iz = 4; iz <= 10; iz++) add(ix, iz);
  /* The whole Crosstown street (iz = 7) and the streets along the Belt ring. */
  for (let ix = 0; ix < GRID_N; ix++) add(ix, 7);
  for (const ix of [3, 11]) for (let iz = 5; iz <= 9; iz++) add(ix, iz);
  for (const iz of [3, 11]) for (let ix = 5; ix <= 9; ix++) add(ix, iz);
  /* Every surface ramp landing junction and the two crosstown end junctions. */
  for (const [ix, iz] of [
    [10, 2], [4, 2], [10, 4], [10, 10], [2, 5], [2, 10], [5, 10],
    [0, 6], [0, 8], [14, 8], [14, 6],
  ] as [number, number][]) add(ix, iz);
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
  if (ix < 1 || ix > 13 || iz < 1 || iz > 13) return [];
  if (!SIGNAL_JUNCTIONS.some((j) => j.ix === ix && j.iz === iz)) return [];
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
  if (hintY !== undefined && Number.isFinite(hintY) && hintY > 3.5) {
    const layers = freewayLayersAt(x, z);
    let matched: FreewayLayer | null = null;
    let bestD = 2.2;
    for (const l of layers) {
      if (l.y <= 3.0) continue;
      const d = Math.abs(l.y - hintY);
      if (d < bestD) {
        bestD = d;
        matched = l;
      }
    }
    if (matched) {
      /* On a deck or ramp: only the guard rail limits the rider. The wall sits at the rail's
         inner face (the rail is 0.10 m thick at halfW + 0.05), and where a ramp joins or
         leaves the rail is cut, so the ramp layer carries the rider through the opening
         instead of an invisible wall 0.9 m inside the deck edge. */
      for (const l of layers) {
        if (l.y > 3.0 && Math.abs(l.y - hintY) <= 2.2 && l.margin >= 0.15) return false;
      }
      return true;
    }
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

/** Clear height a bike needs under a deck, and how much of the deck is solid below its surface. */
const HEADROOM = 1.9;
const DECK_DEPTH = 0.55;

/** True where a freeway deck is too low to ride under: the solid foot of a ramp. */
export function lowDeckAt(x: number, z: number, y: number): boolean {
  for (const l of freewayLayersAt(x, z)) {
    const up = l.y - y;
    if (up > 0.7 && up < HEADROOM + DECK_DEPTH) return true;
  }
  return false;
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
  /* Signalised junction lamp posts. */
  for (const j of SIGNAL_JUNCTIONS) {
    for (const l of coreJunctionLamps(j.ix, j.iz)) addObstacle(l.x, l.z, 0.18, "prop", 5.2);
  }
  /* Freeway columns: props that stop 0.6 m under the deck surface. The pillar visuals end
     0.5 m under the deck; the ride skips an obstacle when the rider is above h + 0.5, so a
     rider on the deck or ramp above clears the column while a rider on the ground below is
     stopped by it. */
  for (const c of freewayColumns()) {
    const ch = c.h - 0.6;
    if (ch >= 0.8) addObstacle(c.x, c.z, c.r, "prop", ch);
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
}

export interface TrafficNear {
  id: number;
  kind: "car" | "cyclist";
  x: number;
  z: number;
  /** Road height of the vehicle: deck traffic on the freeway sits above street traffic. */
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
  /** True when (x, z) is in water (always false in revision 2). */
  inWater(x: number, z: number, hintY?: number): boolean;
  /** True when (x, z) is outside the fence. */
  outOfBounds(x: number, z: number): boolean;
  /** True where a deck is too low to ride under at height `y`. */
  lowDeck?(x: number, z: number, y: number): boolean;
  /** True in a covered tunnel, where the camera has to stay under the roof. */
  inTunnel?(x: number, z: number, y: number): boolean;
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
  /** Elevated freeway deck: Belt and Crosstown. */
  freeway?: MinimapRoad[];
  /** Sand ramps, one short line each pointing up the ramp. */
  ramps?: MinimapRoad[];
  /** Freeway on-ramp, off-ramp and interchange link centre lines. */
  freewayRamps?: MinimapRoad[];
  /** Freeway exit points (where an off-ramp meets the surface street). */
  freewayExits?: { x: number; z: number }[];
}

let minimapCache: MinimapData | null = null;

export function minimapData(): MinimapData {
  if (minimapCache) return minimapCache;
  const roads: MinimapRoad[] = [];
  const bridges: MinimapRoad[] = [];
  const freeway: MinimapRoad[] = [];
  const freewayRamps: MinimapRoad[] = [];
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
  /* Belt centre line (every second sample). */
  for (let i = 0; i < BELT_CENTER.length; i += 2) {
    const a = BELT_CENTER[i];
    const b = BELT_CENTER[(i + 2) % BELT_CENTER.length];
    const seg = { x1: a.x, z1: a.z, x2: b.x, z2: b.z };
    freeway.push(seg);
  }
  freeway.push({ x1: CROSSTOWN.x0, z1: CROSSTOWN.z, x2: CROSSTOWN.x1, z2: CROSSTOWN.z });
  bridges.push(...freeway);
  const freewayExits: { x: number; z: number }[] = [];
  for (const r of FWY_RAMPS) {
    const step = Math.max(1, Math.floor(r.pts.length / 5));
    for (let i = 0; i < r.pts.length - 1; i += step) {
      const a = r.pts[i];
      const b = r.pts[Math.min(r.pts.length - 1, i + step)];
      freewayRamps.push({ x1: a.x, z1: a.z, x2: b.x, z2: b.z });
    }
    if (r.kind === "off" && r.system !== "interchange") {
      const end = r.pts[r.pts.length - 1];
      freewayExits.push({ x: end.x, z: end.z });
    }
  }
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
    tunnels: [],
    intersections,
    lots: DIRT_LOTS.map((l) => ({ x1: l.x1, z1: l.z1, x2: l.x2, z2: l.z2 })),
    mounds: DIRT_LOTS.flatMap((l) => l.mounds.map((m) => ({ ...m }))),
    water: { x1: 0, z1: 0, x2: 0, z2: 0 },
    bounds: { x1: -CITY_BOUND, z1: -CITY_BOUND, x2: CITY_BOUND, z2: CITY_BOUND },
    freeway,
    ramps,
    freewayRamps,
    freewayExits,
  };
  return minimapCache;
}

