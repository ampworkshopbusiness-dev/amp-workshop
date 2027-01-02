/**
 * Bounded, continuous city traffic.
 *
 * Cars and riderless e-bikes are a fixed population. Every vehicle follows a lane graph built
 * from the layout tables: open grid streets, the diagonal boulevard, the rounded corners and
 * Maple Crescent. At junctions they blend through a quadratic curve onto the next lane.
 *
 * Signals (SIGNAL_JUNCTIONS) and stop signs (STOP_JUNCTIONS) are functional: cars approach,
 * stop at the line, queue behind a leader, yield inside the junction box and then turn.
 * E-bikes make mistakes: now and then one falls over, lies there and gets going again.
 * Nothing is recycled in front of the player: actors only relocate beyond the fog distance.
 */
import type * as THREE from "three";
import {
  BLOCKS,
  BUS_STOPS,
  BUS_STOP_S,
  CITY_LINES,
  GRID_MIN,
  GRID_N,
  ROAD_HALF,
  SPAWN,
  SIGNAL_JUNCTIONS,
  STOP_JUNCTIONS,
  SURFACE_ROADS,
  UNDERPASSES,
  UNDER_JUNCTIONS,
  baseHeightAt,
  heightAtPoint,
  hEdgeOpen,
  underpassDrop,
  vEdgeOpen,
  type TrafficCounts,
  type TrafficNear,
} from "./layout";

import { type CarKit, CAR_SPEC, type CarFleet, type CarVariant } from "./cars";
import type { BikeFleet } from "../npcBikes";
import { createHighway } from "./highway";
import { RAMP_EDGES } from "./skyway";

export interface TrafficCtx {
  T: typeof import("three");
  unitBox: THREE.BufferGeometry;
  lambert: (color: number, extra?: Record<string, unknown>) => THREE.Material;
  basic: (color: number, extra?: Record<string, unknown>) => THREE.Material;
  trackGeo: <G extends { dispose(): void }>(g: G) => G;
  /** Draws the cars. The audit scripts run without one. */
  cars?: CarFleet;
  /** Builds a crumpled body for a car the rider hit. */
  wreck?: CarKit["wreck"];
  wreckRoot?: THREE.Object3D;
  /** Draws the e-bikes: `designs` builds, BIKE_SLOTS copies of each. */
  bikes?: { fleet: BikeFleet; designs: number };
}

export interface TrafficDebug {
  lanes: number;
  surfaceLanes: number;
  deadEndLanes: number;
  movingCars: number;
  byVariant: Record<string, number>;
  cyclists: number;
  parked: number;
  stoppedLong: number;
  stuckSamples: string[];
}

export interface TrafficHandle {
  step(now: number, px: number, pz: number, py?: number): void;
  /** Where the other people in the room are, so cars keep to their streets too. */
  crowd(others: { x: number; z: number }[]): void;
  /** What every car is doing, in whole numbers, for the other pages in a room. */
  share(): number[];
  /** Do what the host's cars did `age` seconds ago, or null to drive them here. */
  follow(words: number[] | null, age: number): void;
  near(x: number, z: number, r: number): TrafficNear[];
  /** True when two nearby vehicles share a physical road layer (same lane, junction or road). */
  shareLayer(a: TrafficNear, b: TrafficNear): boolean;
  counts(): TrafficCounts;
  /** Brings up to `n` cars from out of sight to the streets round (x, z). Returns how many came. */
  bring(x: number, z: number, n: number): number;
  setDensity(scale: number): void;
  /** Every vehicle off the streets, for a race. They are back where they were when it is over. */
  hold(on: boolean): void;
  /** Tip an e-bike over (the player rode into it). */
  knock(id: number): void;
  /** The rider hit this car at (x, z) heading (dx, dz): it is shoved, crumples and stops a while.
      `roll` is how much of its own way it keeps as it slides, 0 to 1. */
  ram(id: number, x: number, z: number, dx: number, dz: number, speed: number, roll?: number): boolean;
  /** This driver flashes the high beams for a second. */
  beam(id: number): void;
  /** Take a car off the road here; it comes back somewhere out of sight. */
  smash(id: number, px: number, pz: number): void;
  clear(): void;
  debug(): TrafficDebug;
}

export type SignalColor = "red" | "yellow" | "green";
const SIGNAL_PERIOD = 26;
const signalOffsets = new Map<string, number>();
const signalNodeSet = new Set<string>();
const stopNodeSet = new Set<string>();
for (const j of SIGNAL_JUNCTIONS) signalNodeSet.add(`${j.ix},${j.iz}`);
for (const j of STOP_JUNCTIONS) stopNodeSet.add(`${j.ix},${j.iz}`);

/** Two-phase signal state (NS / EW) for a junction at time `now` seconds. */
export function signalColors(ix: number, iz: number, now: number): { ns: SignalColor; ew: SignalColor } {
  const key = `${ix},${iz}`;
  let off = signalOffsets.get(key);
  if (off === undefined) {
    off = hash(77, ix * 13 + 5, iz * 17 + 3, 512) * 8;
    signalOffsets.set(key, off);
  }
  const t = (((now + off) % SIGNAL_PERIOD) + SIGNAL_PERIOD) % SIGNAL_PERIOD;
  let ns: SignalColor = "red";
  let ew: SignalColor = "red";
  if (t < 10) ns = "green";
  else if (t < 12) ns = "yellow";
  else if (t >= 13 && t < 23) ew = "green";
  else if (t >= 23 && t < 25) ew = "yellow";
  return { ns, ew };
}

/* ------------------------------------------------------------------ lane graph */

type Axis = "ns" | "ew";
type LaneKind = "street" | "arc" | "diag";

interface P {
  x: number;
  z: number;
  y: number;
}

interface Lane {
  index: number;
  id: string;
  kind: LaneKind;
  pts: P[];
  cum: number[];
  length: number;
  fromNode: string | null;
  toNode: string | null;
  speed: number;
  axis: Axis;
  /** Front-of-car stop position (arc length) clear of the junction clear zone. */
  stopAt?: number;
}

interface NodeInfo {
  ix: number;
  iz: number;
  x: number;
  z: number;
  kind: "signal" | "stop" | "plain";
}

const STREET_LANE = 3.2;
/** E-bikes keep to the bike lane, this much further out. */
const CYCLE_LANE = 3.6;
export const BIKE_SLOTS = 4;
const busLanes = new Set(BUS_STOPS.map((b) => b.laneId));
const JUNCTION_C = ROAD_HALF + 1.0;
const MAX_TURN_DOT = -0.5;

const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
const surfY = (x: number, z: number) => baseHeightAt(x, z) + 0.012;

function makeLane(
  lanes: Lane[],
  def: {
    id: string;
    kind: LaneKind;
    pts: P[];
    fromNode?: string | null;
    toNode?: string | null;
    speed: number;
  },
): Lane {
  const pts = def.pts;
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  const length = cum[cum.length - 1];
  const n = pts.length;
  const a = pts[Math.max(0, n - 2)];
  const b = pts[n - 1];
  const axis: Axis = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z) ? "ew" : "ns";
  const lane: Lane = {
    index: lanes.length,
    id: def.id,
    kind: def.kind,
    pts,
    cum,
    length: Math.max(0.1, length),
    fromNode: def.fromNode ?? null,
    toNode: def.toNode ?? null,
    speed: def.speed,
    axis,
  };
  lanes.push(lane);
  return lane;
}

const nodeKeyAt = (x: number, z: number): string => {
  const ix = clamp(Math.round((x - GRID_MIN) / 64), 0, GRID_N - 1);
  const iz = clamp(Math.round((z - GRID_MIN) / 64), 0, GRID_N - 1);
  return `${ix},${iz}`;
};

function offsetSurface(pts: { x: number; z: number }[], d: number): P[] {
  const out: P[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[Math.min(n - 1, i + 1)];
    const r = pts[Math.max(0, i - 1)];
    let tx = q.x - r.x;
    let tz = q.z - r.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    const ox = p.x + -tz * d;
    const oz = p.z + tx * d;
    out.push({ x: ox, z: oz, y: surfY(ox, oz) });
  }
  return out;
}

/** Build every drivable lane: open grid streets and the extra surface roads. */
const drives = (key: string, open: boolean) => open && !RAMP_EDGES.has(key);
function buildLanes(): Lane[] {
  const lanes: Lane[] = [];
  /* Horizontal grid edges: eastbound lane on the +z side, westbound on the -z side. */
  for (let j = 0; j < GRID_N; j++) {
    for (let i = 0; i < BLOCKS; i++) {
      if (!drives(`h:${i}:${j}`, hEdgeOpen(i, j))) continue;
      const x0 = CITY_LINES[i];
      const x1 = CITY_LINES[i + 1];
      const z = CITY_LINES[j];
      const eb: P[] = [];
      const wb: P[] = [];
      for (let x = x0; x <= x1 + 0.01; x += 8) {
        const xc = Math.min(x1, x);
        eb.push({ x: xc, z: z + STREET_LANE, y: surfY(xc, z + STREET_LANE) });
      }
      for (let x = x1; x >= x0 - 0.01; x -= 8) {
        const xc = Math.max(x0, x);
        wb.push({ x: xc, z: z - STREET_LANE, y: surfY(xc, z - STREET_LANE) });
      }
      makeLane(lanes, { id: `h:${i}:${j}:e`, kind: "street", pts: eb, fromNode: `${i},${j}`, toNode: `${i + 1},${j}`, speed: 12.5 });
      makeLane(lanes, { id: `h:${i}:${j}:w`, kind: "street", pts: wb, fromNode: `${i + 1},${j}`, toNode: `${i},${j}`, speed: 12.5 });
    }
  }
  /* Vertical grid edges: southbound (+z) on the -x side, northbound (-z) on the +x side. */
  for (let i = 0; i < GRID_N; i++) {
    for (let j = 0; j < BLOCKS; j++) {
      if (!drives(`v:${i}:${j}`, vEdgeOpen(i, j))) continue;
      const x = CITY_LINES[i];
      const z0 = CITY_LINES[j];
      const z1 = CITY_LINES[j + 1];
      const sb: P[] = [];
      const nb: P[] = [];
      for (let z = z0; z <= z1 + 0.01; z += 8) {
        const zc = Math.min(z1, z);
        sb.push({ x: x - STREET_LANE, z: zc, y: surfY(x - STREET_LANE, zc) });
      }
      for (let z = z1; z >= z0 - 0.01; z -= 8) {
        const zc = Math.max(z0, z);
        nb.push({ x: x + STREET_LANE, z: zc, y: surfY(x + STREET_LANE, zc) });
      }
      makeLane(lanes, { id: `v:${i}:${j}:s`, kind: "street", pts: sb, fromNode: `${i},${j}`, toNode: `${i},${j + 1}`, speed: 12.5 });
      makeLane(lanes, { id: `v:${i}:${j}:n`, kind: "street", pts: nb, fromNode: `${i},${j + 1}`, toNode: `${i},${j}`, speed: 12.5 });
    }
  }
  /* The tunnels: each line is cut into lanes at its underground junctions, and a ramp's lane
     ends at the junction on the street, so traffic drives in and out by itself. */
  for (const u of UNDERPASSES) {
    const key = (v: number, deep: boolean) => (u.axis === "x" ? nodeKeyAt(v, u.at) : nodeKeyAt(u.at, v)) + (deep ? ",u" : "");
    const stops = [
      ...(u.rampA ? [{ v: u.from, k: key(u.from, false) }] : []),
      ...UNDER_JUNCTIONS.filter((j) => j.h === u || j.v === u)
        .map((j) => (u.axis === "x" ? j.x : j.z))
        .sort((a, b) => a - b)
        .map((v) => ({ v, k: key(v, true) })),
      ...(u.rampB ? [{ v: u.to, k: key(u.to, false) }] : []),
    ];
    for (let n = 0; n + 1 < stops.length; n++)
      for (const dir of [1, -1]) {
        const [p, q] = dir > 0 ? [stops[n], stops[n + 1]] : [stops[n + 1], stops[n]];
        const count = Math.ceil(Math.abs(q.v - p.v) / 4);
        const pts = Array.from({ length: count + 1 }, (_, i) => {
          const s = p.v + ((q.v - p.v) * i) / count;
          /* Right-hand traffic, like the streets above. */
          const [x, z] = u.axis === "x" ? [s, u.at + dir * STREET_LANE] : [u.at - dir * STREET_LANE, s];
          const under = underpassDrop(u, s);
          return { x, z, y: heightAtPoint(x, z, under < -1.7 ? under : 0) + 0.012 };
        });
        makeLane(lanes, { id: `u:${u.id}:${n}:${dir > 0 ? "f" : "r"}`, kind: "street", pts, fromNode: p.k, toNode: q.k, speed: 13.5 });
      }
  }
  /* Non-grid surface roads: rounded perimeter corners, Maple Crescent, Southbank Diagonal. */
  for (const sr of SURFACE_ROADS) {
    const speed = sr.id.startsWith("corner") ? 11.5 : sr.id === "maple-crescent" ? 15.5 : 13.5;
    const fwd = offsetSurface(sr.pts, STREET_LANE);
    const rev = offsetSurface([...sr.pts].reverse(), STREET_LANE);
    const a = nodeKeyAt(sr.pts[0].x, sr.pts[0].z);
    const b = nodeKeyAt(sr.pts[sr.pts.length - 1].x, sr.pts[sr.pts.length - 1].z);
    makeLane(lanes, { id: `${sr.id}:f`, kind: sr.kind === "arc" ? "arc" : "diag", pts: fwd, fromNode: a, toNode: b, speed });
    makeLane(lanes, { id: `${sr.id}:r`, kind: sr.kind === "arc" ? "arc" : "diag", pts: rev, fromNode: b, toNode: a, speed });
  }
  return lanes;
}

/** Interpolated position and horizontal tangent at arc length s along a lane. */
function posOnLane(lane: Lane, sIn: number, out: { x: number; z: number; y: number; tx: number; tz: number }): void {
  const len = lane.length;
  const s = clamp(sIn, 0, len);
  const pts = lane.pts;
  const n = pts.length;
  const cum = lane.cum;
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[Math.min(n - 1, lo + 1)];
  const segStart = cum[lo];
  const segLen = cum[Math.min(n - 1, lo + 1)] - segStart;
  const t = segLen > 1e-9 ? clamp((s - segStart) / segLen, 0, 1) : 0;
  out.x = a.x + (b.x - a.x) * t;
  out.z = a.z + (b.z - a.z) * t;
  out.y = a.y + (b.y - a.y) * t;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  out.tx = dx / l;
  out.tz = dz / l;
}

/* Weighted like a real street: mostly white, gray, black and silver, some color. */
export const PALETTE = [0xe4e5e3, 0xe4e5e3, 0x14161a, 0x14161a, 0x6d7278, 0xa9afb4, 0xa9afb4, 0x3c434b, 0x1f3f6e, 0x2d6190, 0x8e1f1c, 0xa62c22, 0x24473a, 0x7d6a4c];
interface Turn {
  to: number;
  c: number;
  p0: P;
  p1: P;
  p2: P;
}

interface Vehicle {
  id: number;
  /** High beams flash until then. */
  beam: number;
  kind: "car" | "cyclist";
  variant?: CarVariant;
  group: THREE.Group;
  lane: number;
  s: number;
  next: number;
  turn: Turn | null;
  sharp: number;
  extraLane: number;
  speed: number;
  baseSpeed: number;
  sf: number;
  length: number;
  radius: number;
  halfLen: number;
  px: number;
  pz: number;
  py: number;
  hx: number;
  hz: number;
  yaw: number;
  spin: number;
  parked: boolean;
  stopWait: number;
  stopCleared: boolean;
  trip: number;
  picks: number;
  /** Driver: gentle to eager, 0 to 1. Sets gap, pull-away and cruising speed. */
  temper: number;
  /** Current pull-away, eased in so cars do not leap off the line. */
  pull: number;
  brakeHold: number;
  signal: number;
  pitch: number;
  paint?: THREE.Color;
  /** E-bike: seconds left on its side, and how far over it is. */
  down: number;
  tilt: number;
  /** An e-bike's lean and bars (right positive), and its nose under the brakes. */
  lean: number;
  bars: number;
  dive: number;
  /** An e-bike's front wheel, up in a wheelie, radians. */
  nose: number;
  /** Car: how far the rider shoved it, how fast it is still sliding, and its crumpled body. */
  shove?: { x: number; z: number; yaw: number; vx: number; vz: number; vyaw: number };
  wreck?: { body: THREE.Group; dispose(): void };
  stopped: number;
  /** Smashed here, while the host finds it a new street: seconds left out of sight. */
  away?: number;
  /** Bus: seconds left at the stop, and the lane whose stop it has already served. */
  dwell: number;
  served: number;
}

const CAR_COUNTS: [CarVariant, number][] = [
  ["sedan", 12], ["suv", 8], ["taxi", 4], ["sports", 4], ["pickup", 4],
  ["van", 3], ["truck", 2], ["police", 5], ["ambulance", 1], ["bus", 5],
];
/** No computer bikes in the city: the draws and the traffic sums they took go to the frame rate instead. */
const CYC_COUNT = 0;
/** Only what is near the rider drives. Left behind by this much, a car moves to a street up ahead. */
const RECYCLE_CAR = 290;
/** How near a car may appear, and how far off. In between it has to be out of sight. */
const ENTER_MIN = 120;
const ENTER_MAX = 270;
const ENTER_OPEN = 215;
/** Fog hides everything past this; inside NEAR_CAR a car also gets wheels and lamps. */
const DRAW_CAR = 300;
const NEAR_CAR = 190;
const DRAW_BIKE = 120;
const PARK_MIN_DIST = 130;

const tmpA = { x: 0, z: 0, y: 0, tx: 1, tz: 0 };
const tmpB = { x: 0, z: 0, y: 0, tx: 1, tz: 0 };
const tmpC = { x: 0, z: 0, y: 0, tx: 1, tz: 0 };

export function createTraffic(ctx: TrafficCtx, seed: number): TrafficHandle {
  const { T } = ctx;
  const lanes = buildLanes();
  /* Nodes: every junction used by a lane. */
  const nodes = new Map<string, NodeInfo>();
  const nodeOut = new Map<string, number[]>();
  /* Underground, three ways or more need a stop line. */
  const underStops = new Set(UNDER_JUNCTIONS.filter((j) => +j.west + +j.east + +j.north + +j.south > 2).map((j) => `${nodeKeyAt(j.x, j.z)},u`));
  const touchNode = (key: string) => {
    if (nodes.has(key)) return;
    const [ixs, izs] = key.split(",");
    const ix = Number(ixs);
    const iz = Number(izs);
    nodes.set(key, {
      ix,
      iz,
      x: GRID_MIN + ix * 64,
      z: GRID_MIN + iz * 64,
      kind: signalNodeSet.has(key) ? "signal" : stopNodeSet.has(key) || underStops.has(key) ? "stop" : "plain",
    });
  };
  for (const l of lanes) {
    if (l.fromNode) {
      touchNode(l.fromNode);
      const list = nodeOut.get(l.fromNode);
      if (list) list.push(l.index);
      else nodeOut.set(l.fromNode, [l.index]);
    }
    if (l.toNode) touchNode(l.toNode);
  }
  const laneById = new Map<string, number>();
  lanes.forEach((l) => laneById.set(l.id, l.index));

  /* Dead-end audit: node lanes with no legal next lane. */
  let deadEndLanes = 0;
  for (const l of lanes) {
    if (!l.toNode) continue;
    const outs = nodeOut.get(l.toNode) ?? [];
    posOnLane(l, l.length - JUNCTION_C, tmpA);
    let ok = 0;
    for (const oi of outs) {
      if (oi === l.index) continue;
      posOnLane(lanes[oi], JUNCTION_C, tmpB);
      if (tmpA.tx * tmpB.tx + tmpA.tz * tmpB.tz >= MAX_TURN_DOT) ok += 1;
    }
    if (ok === 0) deadEndLanes += 1;
  }

  const actors: Vehicle[] = [];
  const vehicles: Vehicle[] = [];
  /* Who is in which 32 m square, so a bumper check only looks around itself. Sorted once a step:
     nobody covers a square's width in one, and a car that jumps is filed again where it lands. */
  const SQUARE = 32;
  const WIDE = 80;
  const squares: Vehicle[][] = Array.from({ length: WIDE * WIDE }, () => []);
  const squareOf = (v: number) => clamp(Math.floor(v / SQUARE) + WIDE / 2, 1, WIDE - 2);
  const file = (v: Vehicle) => squares[squareOf(v.px) * WIDE + squareOf(v.pz)].push(v);
  let nextId = 1;
  const carPose = { variant: "sedan" as CarVariant, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, paint: new T.Color(), spin: 0 };
  const carLights = { brake: false, signal: 0, blink: false, beam: false };

  /* Footprint clearance: oriented-box test used for queueing, merges and a hard no-overlap
     constraint on every movement step. Two vehicles keep at least 2 x POSE_MARGIN apart. */
  const POSE_MARGIN = 0.05;
  const tmpPose = { x: 0, y: 0, z: 0, yaw: 0 };
  /* Oriented-box overlap on unit axes (hx, hz) and (sx, sz) = (-hz, hx). No allocations:
     the candidate's axes are computed once per query and the other box reuses the unit
     heading every vehicle already stores (v.hx, v.hz). */
  const obbHitAxes = (
    ax: number, az: number, ahx: number, ahz: number, ahl: number, ahw: number,
    bx: number, bz: number, bhx: number, bhz: number, bhl: number, bhw: number,
    margin: number,
  ): boolean => {
    const dx = bx - ax;
    const dz = bz - az;
    const aml = ahl + margin;
    const amw = ahw + margin;
    const bml = bhl + margin;
    const bmw = bhw + margin;
    /* Cheap circle reject first: (l + w) bounds the box radius without a square root. */
    const rr = aml + amw + bml + bmw;
    if (dx * dx + dz * dz > rr * rr) return false;
    const asx = -ahz;
    const asz = ahx;
    const bsx = -bhz;
    const bsz = bhx;
    /* Axis A.h */
    let dist = Math.abs(dx * ahx + dz * ahz);
    let ra = aml;
    let rb = bml * Math.abs(bhx * ahx + bhz * ahz) + bmw * Math.abs(bsx * ahx + bsz * ahz);
    if (ra + rb <= dist) return false;
    /* Axis A.s */
    dist = Math.abs(dx * asx + dz * asz);
    ra = amw;
    rb = bml * Math.abs(bhx * asx + bhz * asz) + bmw * Math.abs(bsx * asx + bsz * asz);
    if (ra + rb <= dist) return false;
    /* Axis B.h */
    dist = Math.abs(dx * bhx + dz * bhz);
    rb = bml;
    ra = aml * Math.abs(ahx * bhx + ahz * bhz) + amw * Math.abs(asx * bhx + asz * bhz);
    if (ra + rb <= dist) return false;
    /* Axis B.s */
    dist = Math.abs(dx * bsx + dz * bsz);
    rb = bmw;
    ra = aml * Math.abs(ahx * bsx + ahz * bsz) + amw * Math.abs(asx * bsx + asz * bsz);
    return ra + rb > dist;
  };
  /* Same test from two yaw angles (used for static turn-path checks at start-up). */
  const obbHit = (
    ax: number, az: number, ayaw: number, ahl: number, ahw: number,
    bx: number, bz: number, byaw: number, bhl: number, bhw: number,
    margin: number,
  ): boolean =>
    obbHitAxes(
      ax, az, Math.cos(ayaw), -Math.sin(ayaw), ahl, ahw,
      bx, bz, Math.cos(byaw), -Math.sin(byaw), bhl, bhw, margin,
    );
  /* Vehicles more than a deck height apart are on different layers (overpass over street). */
  const LAYER_SEP = 2.2;
  const slotFree = (
    self: Vehicle | null,
    x: number, y: number, z: number, yaw: number, hl: number, hw: number,
    margin = POSE_MARGIN,
  ): boolean => {
    const ahx = Math.cos(yaw);
    const ahz = -Math.sin(yaw);
    const reach = hl + hw + margin;
    const [ci, cj] = [squareOf(x), squareOf(z)];
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const o of squares[i * WIDE + j]) {
          if (o === self || o.parked) continue;
          if (Math.abs(o.py - y) > LAYER_SEP) continue;
          const dx = o.px - x;
          const dz = o.pz - z;
          const rr = reach + o.halfLen + o.radius;
          if (dx * dx + dz * dz > rr * rr) continue;
          if (obbHitAxes(x, z, ahx, ahz, hl, hw, o.px, o.pz, o.hx, o.hz, o.halfLen, o.radius, margin)) return false;
        }
    return true;
  };
  const lanePose = (lane: Lane, s: number, extraLane: number, out: { x: number; y: number; z: number; yaw: number }): void => {
    posOnLane(lane, s, tmpC);
    out.x = tmpC.x - tmpC.tz * extraLane;
    out.y = tmpC.y;
    out.z = tmpC.z + tmpC.tx * extraLane;
    out.yaw = Math.atan2(-tmpC.tz, tmpC.tx);
  };
  const poseClear = (
    v: Vehicle, lane: Lane, s: number, turn: Turn | null, extraLane: number, margin = POSE_MARGIN,
  ): boolean => {
    let x: number;
    let z: number;
    let y: number;
    let tx: number;
    let tz: number;
    const c = turn ? turn.c : 0;
    if (turn && s > lane.length - c) {
      const tau = clamp((s - (lane.length - c)) / (2 * c), 0, 1);
      const u = 1 - tau;
      const p0 = turn.p0;
      const p1 = turn.p1;
      const p2 = turn.p2;
      x = u * u * p0.x + 2 * u * tau * p1.x + tau * tau * p2.x;
      z = u * u * p0.z + 2 * u * tau * p1.z + tau * tau * p2.z;
      y = p0.y + (p2.y - p0.y) * smooth(tau);
      tx = 2 * u * (p1.x - p0.x) + 2 * tau * (p2.x - p1.x);
      tz = 2 * u * (p1.z - p0.z) + 2 * tau * (p2.z - p1.z);
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
    } else {
      posOnLane(lane, s, tmpB);
      x = tmpB.x;
      y = tmpB.y;
      z = tmpB.z;
      tx = tmpB.tx;
      tz = tmpB.tz;
    }
    x -= tz * extraLane;
    z += tx * extraLane;
    return slotFree(v, x, y, z, Math.atan2(-tz, tx), v.halfLen, v.radius, margin);
  };
  /** Per-vehicle stop line: keep the nose clear of the crossing lanes while waiting. */
  const stopLineFor = (v: Vehicle, lane: Lane): number =>
    (lane.stopAt ?? lane.length - JUNCTION_C - 0.6) - v.halfLen;

  /* Junction clear zone: stop lines are set back just enough that a waiting car (largest car
     plus margin) never overlaps the turning paths of other approaches, the first stretch of
     outgoing lanes (on-ramps run along the street there) or other approaching lanes near the
     junction (off-ramps run along the street there). Without this a committed turning car
     could be boxed in by a car waiting at another stop line and freeze the whole junction. */
  /* Outgoing-lane conflict reach per lane: how far along an outgoing lane the junction box
     still overlaps another approach (off-ramps at the city ends run along the surface street
     for their last ~35 m, so those stretches belong to the box). boxConflict uses this. */
  const exitClear: number[] = new Array<number>(lanes.length).fill(-1);
  {
    const c = JUNCTION_C;
    const HL = 3.4;
    const HW = 1.15;
    const MG = 0.35;
    const pose = (l: Lane, s: number) => {
      posOnLane(l, s, tmpA);
      return { x: tmpA.x, z: tmpA.z, yaw: Math.atan2(-tmpA.tz, tmpA.tx) };
    };
    const turnPath = (A: Lane, O: Lane): { x: number; z: number; yaw: number }[] | null => {
      posOnLane(A, A.length - c, tmpA);
      const p0x = tmpA.x;
      const p0z = tmpA.z;
      const atx = tmpA.tx;
      const atz = tmpA.tz;
      posOnLane(O, c, tmpB);
      const p2x = tmpB.x;
      const p2z = tmpB.z;
      const dot = atx * tmpB.tx + atz * tmpB.tz;
      if (dot < MAX_TURN_DOT) return null;
      const det = atx * -tmpB.tz + tmpB.tx * atz;
      let p1x: number;
      let p1z: number;
      if (Math.abs(det) < 0.06) {
        p1x = (p0x + p2x) / 2;
        p1z = (p0z + p2z) / 2;
      } else {
        const dx = p2x - p0x;
        const dz = p2z - p0z;
        const u = clamp((-dx * tmpB.tz + tmpB.tx * dz) / det, -c * 2, c * 4.5);
        p1x = p0x + atx * u;
        p1z = p0z + atz * u;
      }
      const out: { x: number; z: number; yaw: number }[] = [];
      for (let k = 0; k <= 10; k++) {
        const tau = k / 10;
        const u = 1 - tau;
        const x = u * u * p0x + 2 * u * tau * p1x + tau * tau * p2x;
        const z = u * u * p0z + 2 * u * tau * p1z + tau * tau * p2z;
        let tx = 2 * u * (p1x - p0x) + 2 * tau * (p2x - p1x);
        let tz = 2 * u * (p1z - p0z) + 2 * tau * (p2z - p1z);
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl;
        tz /= tl;
        out.push({ x, z, yaw: Math.atan2(-tz, tx) });
      }
      return out;
    };
    const nodeTurns = new Map<string, { from: number; boxes: { x: number; z: number; yaw: number }[] }[]>();
    const nodeOuts = new Map<string, number[]>();
    const nodeIns = new Map<string, number[]>();
    for (const [key] of nodes) {
      const outs = nodeOut.get(key) ?? [];
      nodeOuts.set(key, outs);
      const ins: number[] = [];
      for (const l of lanes) if (l.toNode === key) ins.push(l.index);
      nodeIns.set(key, ins);
      const turns: { from: number; boxes: { x: number; z: number; yaw: number }[] }[] = [];
      for (const ai of ins) {
        const A = lanes[ai];
        for (const oi of outs) {
          if (oi === ai) continue;
          const boxes = turnPath(A, lanes[oi]);
          if (boxes) turns.push({ from: ai, boxes });
        }
      }
      nodeTurns.set(key, turns);
    }
    for (const L of lanes) {
      if (!L.toNode) continue;
      const key = L.toNode;
      const turns = nodeTurns.get(key) ?? [];
      const outs = nodeOuts.get(key) ?? [];
      const ins = nodeIns.get(key) ?? [];
      let k = 0;
      for (; k <= 64; k += 0.5) {
        const stopAt = L.length - c - 0.6 - k;
        if (stopAt - HL < 0) break;
        const lp = pose(L, stopAt - HL);
        let hit = false;
        for (const t of turns) {
          if (t.from === L.index) continue;
          for (const b of t.boxes) {
            if (obbHit(lp.x, lp.z, lp.yaw, HL, HW, b.x, b.z, b.yaw, HL, HW, MG)) {
              hit = true;
              break;
            }
          }
          if (hit) break;
        }
        if (!hit) {
          for (const oi of outs) {
            if (oi === L.index) continue;
            const O = lanes[oi];
            const lim = Math.min(O.length, 64);
            for (let s = c; s <= lim; s += 2) {
              const bp = pose(O, s);
              if (obbHit(lp.x, lp.z, lp.yaw, HL, HW, bp.x, bp.z, bp.yaw, HL, HW, MG)) {
                hit = true;
                break;
              }
            }
            if (hit) break;
          }
        }
        if (!hit) {
          for (const ai of ins) {
            if (ai === L.index) continue;
            const A = lanes[ai];
            const lo = Math.max(0, A.length - 64);
            for (let s = lo; s <= A.length; s += 2) {
              const bp = pose(A, s);
              if (obbHit(lp.x, lp.z, lp.yaw, HL, HW, bp.x, bp.z, bp.yaw, HL, HW, MG)) {
                hit = true;
                break;
              }
            }
            if (hit) break;
          }
        }
        if (!hit) break;
      }
      L.stopAt = L.length - c - 0.6 - Math.min(k, 64);
    }
    for (const [key] of nodes) {
      const outs = nodeOuts.get(key) ?? [];
      if (!outs.length) continue;
      const ins = nodeIns.get(key) ?? [];
      const baseObs: { x: number; z: number; yaw: number }[] = [];
      for (const t of nodeTurns.get(key) ?? []) for (const b of t.boxes) baseObs.push(b);
      for (const ai of ins) {
        const A = lanes[ai];
        const lo = Math.max(0, (A.stopAt ?? A.length - c - 0.6) - 3.6);
        for (let s = lo; s <= A.length; s += 2) baseObs.push(pose(A, s));
      }
      for (const oi of outs) {
        const O = lanes[oi];
        let far = -1;
        const lim = Math.min(O.length, 64);
        for (let s = 0; s <= lim; s += 1) {
          const bp = pose(O, s);
          let hit = false;
          for (const b of baseObs) {
            if (Math.abs(b.x - bp.x) > 8 || Math.abs(b.z - bp.z) > 8) continue;
            if (obbHit(bp.x, bp.z, bp.yaw, HL, HW, b.x, b.z, b.yaw, HL, HW, MG)) {
              hit = true;
              break;
            }
          }
          if (hit) far = s;
        }
        exitClear[O.index] = Math.max(JUNCTION_C + 0.5, far + HL + 0.4);
      }
    }
  }
  /* At-grade lane crossings that have no junction node: the curved perimeter roads, Maple
     Crescent and the Southbank Diagonal cross grid streets mid-block. Street lanes have
     priority; the curved/diagonal lane yields before the whole cluster of crossings, and
     either side holds while the other is inside the cluster. */
  interface CrossRef {
    to: number;
    s: number;
    sp: number;
    cb: number;
    cbp: number;
    prio: boolean;
  }
  const crossGroups: { stopS: number; refs: CrossRef[] }[][] = lanes.map(() => []);
  /* Who is on each lane, and which lanes meet at each junction. A driver only ever looks at those:
     having all of them look at all of them was the dearest thing in the city. */
  const carsByLane: Vehicle[][] = lanes.map(() => []);
  const lanesAt = new Map<string, number[]>();
  for (const l of lanes)
    for (const n of new Set([l.fromNode, l.toNode]))
      if (n) lanesAt.set(n, [...(lanesAt.get(n) ?? []), l.index]);
  {
    const HL = 3.4;
    const HW = 1.15;
    const surf: Lane[] = lanes;
    const hits: { st: number; ot: number; sa: number; sb: number; c: number }[] = [];
    for (const A of surf) {
      if (A.kind !== "street") continue;
      for (const B of surf) {
        if (B.kind === "street") continue;
        let share = false;
        for (const an of [A.fromNode, A.toNode]) {
          if (an && (an === B.fromNode || an === B.toNode)) share = true;
        }
        if (share) continue;
        for (let i = 0; i + 1 < A.pts.length; i++) {
          const a0 = A.pts[i], a1 = A.pts[i + 1];
          const ax = a1.x - a0.x, az = a1.z - a0.z;
          const al = Math.hypot(ax, az) || 1;
          for (let j = 0; j + 1 < B.pts.length; j++) {
            const b0 = B.pts[j], b1 = B.pts[j + 1];
            const bx = b1.x - b0.x, bz = b1.z - b0.z;
            const bl = Math.hypot(bx, bz) || 1;
            const den = ax * bz - az * bx;
            if (Math.abs(den) < 1e-6) continue;
            const t = ((b0.x - a0.x) * bz - (b0.z - a0.z) * bx) / den;
            const u = ((b0.x - a0.x) * az - (b0.z - a0.z) * ax) / den;
            if (t < 0 || t > 1 || u < 0 || u > 1) continue;
            /* A tunnel passing under a street is not a crossing. */
            if (Math.abs(a0.y + (a1.y - a0.y) * t - b0.y - (b1.y - b0.y) * u) > 2) continue;
            const sa = A.cum[i] + (A.cum[i + 1] - A.cum[i]) * t;
            const sb = B.cum[j] + (B.cum[j + 1] - B.cum[j]) * u;
            const cos = Math.abs(ax * bx + az * bz) / (al * bl);
            const sin = Math.abs(ax * bz - az * bx) / (al * bl);
            const c = HL * cos + HW * sin + HL + 0.8;
            const dup = hits.some((h) => h.st === A.index && h.ot === B.index && Math.abs(h.sa - sa) < 2 && Math.abs(h.sb - sb) < 2);
            if (!dup) hits.push({ st: A.index, ot: B.index, sa, sb, c });
          }
        }
      }
    }
    for (const l of lanes) {
      for (const h of hits) {
        if (h.st === l.index) crossGroups[l.index].push({ stopS: 0, refs: [{ to: h.ot, s: h.sa, sp: h.sb, cb: h.c, cbp: h.c, prio: true }] });
        else if (h.ot === l.index) crossGroups[l.index].push({ stopS: 0, refs: [{ to: h.st, s: h.sb, sp: h.sa, cb: h.c, cbp: h.c, prio: false }] });
      }
    }
    for (const l of lanes) {
      const refs = crossGroups[l.index].map((g) => g.refs[0]).sort((a, b) => a.s - b.s);
      crossGroups[l.index] = [];
      if (!refs.length) continue;
      let cur: { stopS: number; refs: CrossRef[] } = { stopS: 0, refs: [refs[0]] };
      let reach = refs[0].s + refs[0].cb;
      for (let i = 1; i < refs.length; i++) {
        const r = refs[i];
        if (r.s - r.cb - reach > 2 * HL + 1.0) {
          crossGroups[l.index].push(cur);
          cur = { stopS: 0, refs: [r] };
          reach = r.s + r.cb;
        } else {
          cur.refs.push(r);
          reach = Math.max(reach, r.s + r.cb);
        }
      }
      crossGroups[l.index].push(cur);
      for (const g of crossGroups[l.index]) {
        let sMin = Infinity;
        for (const r of g.refs) sMin = Math.min(sMin, r.s - r.cb);
        g.stopS = sMin - 0.25;
      }
    }
  }
  /* ---------------------------------------------------------------- lane selection weights */
  const surfaceIdx: number[] = [];
  const surfaceCum: number[] = [];
  let sAcc = 0;
  for (const l of lanes) {
    posOnLane(l, l.length * 0.5, tmpA);
    let w = 1;
    const dCenter = Math.hypot(tmpA.x, tmpA.z);
    if (dCenter < 320) w += 1.8;
    const dSpawn = Math.hypot(tmpA.x - SPAWN.x, tmpA.z - SPAWN.z);
    if (dSpawn < 170) w += 1.3;
    /* A tunnel lane can be many blocks long, and carries traffic to match. */
    w *= Math.max(1, l.length / 64);
    sAcc += w;
    surfaceIdx.push(l.index);
    surfaceCum.push(sAcc);
  }
  const pickWeighted = (idx: number[], cum: number[], roll: number): number => {
    const r = clamp(roll, 0, 0.999999) * cum[cum.length - 1];
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= r) lo = mid + 1;
      else hi = mid;
    }
    return idx[lo];
  };

  /* ---------------------------------------------------------------- factories */
  const makeCar = (variant: CarVariant, salt: number): Vehicle => {
    const spec = CAR_SPEC[variant];
    const paint =
      variant === "taxi" ? 0xe8a81c
      : variant === "police" ? 0xf2f4f8
      : variant === "ambulance" ? 0xf4f5f7
      : variant === "bus" ? [0x18a0d8, 0xe0522a, 0x1f9d6b][salt % 3]
      : variant === "van" || variant === "truck" ? [0xe9e9e6, 0xe9e9e6, 0xa9afb4, 0x2d6190, 0x8e1f1c][salt % 5]
      : PALETTE[Math.floor(hash(20261218, salt, 1, 421) * PALETTE.length) % PALETTE.length];
    const temper = hash(seed, salt, 5, 431);
    /* Cars are instanced by the fleet; the group only carries the pose and visibility. */
    const g = new T.Group();
    g.visible = false;
    return {
      id: nextId++, kind: "car", variant, group: g, lane: 0, s: 0, next: -1, turn: null,
      sharp: 1, extraLane: 0, speed: 0, baseSpeed: 0, sf: spec.sf * (0.9 + temper * 0.2), length: spec.len, radius: spec.wid / 2,
      halfLen: spec.len / 2, px: 0, pz: 0, py: 0, hx: 1, hz: 0, yaw: 0, spin: 0, parked: false,
      stopWait: 0, stopCleared: false, trip: 0, picks: 0, beam: 0, down: 0, tilt: 0, lean: 0, bars: 0, dive: 0, nose: 0, stopped: 0,
      dwell: 0, served: -1, temper, pull: 0, brakeHold: 0, signal: 0, pitch: 0, paint: new T.Color(paint),
    };
  };

  const makeBike = (): Vehicle => {
    const g = new T.Group();
    g.visible = false;
    return {
      id: nextId++, kind: "cyclist", group: g, lane: 0, s: 0, next: -1, turn: null, sharp: 1,
      extraLane: CYCLE_LANE, speed: 0, baseSpeed: 4.6, sf: 1, length: 1.8, radius: 0.35, halfLen: 0.9,
      px: 0, pz: 0, py: 0, hx: 1, hz: 0, yaw: 0, spin: 0, parked: false, stopWait: 0, stopCleared: false,
      trip: 0, picks: 0, beam: 0, down: 0, tilt: 0, lean: 0, bars: 0, dive: 0, nose: 0, stopped: 0,
      dwell: 0, served: -1, temper: 0.5, pull: 0, brakeHold: 0, signal: 0, pitch: 0,
    };
  };

  /* ---------------------------------------------------------------- population */
  /* Spawn/relocate slots must not start inside a junction box or its exit lane. */
  const sClearOfBoxes = (lane: Lane, s: number, v: Vehicle): boolean => {
    if (lane.toNode && s > stopLineFor(v, lane) - 4.0) return false;
    if (lane.fromNode && s < JUNCTION_C + 3.5 + v.halfLen) return false;
    return true;
  };
  const placeInitial = (v: Vehicle, salt: number): void => {
    for (let attempt = 0; attempt < 900; attempt++) {
      const laneIdx = pickWeighted(surfaceIdx, surfaceCum, hash(seed, salt, attempt, 811));
      const lane = lanes[laneIdx];
      const s = 8 + hash(seed, salt, attempt, 843) * (lane.length - 16);
      if (!sClearOfBoxes(lane, s, v)) continue;
      lanePose(lane, s, v.extraLane, tmpPose);
      const d = Math.hypot(tmpPose.x - SPAWN.x, tmpPose.z - SPAWN.z);
      if (d < 16 || d > ENTER_MAX) continue;
      if (!slotFree(v, tmpPose.x, tmpPose.y, tmpPose.z, tmpPose.yaw, v.halfLen, v.radius, v.kind === "cyclist" ? 1.0 : 1.5)) continue;
      v.lane = laneIdx;
      v.s = s;
      v.next = -1;
      v.turn = null;
      v.sharp = 1;
      v.stopWait = 0;
      v.stopCleared = false;
      v.trip = 0;
      v.speed = v.kind === "cyclist" ? v.baseSpeed : lane.speed * v.sf;
      computePos(v);
      v.group.visible = true;
      return;
    }
    /* No free slot yet: keep this actor parked (hidden) until a clear far slot opens. */
    v.parked = true;
    v.group.visible = false;
  };

  let carSalt = 0;
  for (const [variant, count] of CAR_COUNTS) {
    for (let k = 0; k < count; k++) {
      const v = makeCar(variant, 100 + carSalt);
      placeInitial(v, carSalt);
      actors.push(v);
      vehicles.push(v);
      file(v);
      carSalt += 1;
    }
  }
  for (let i = 0; i < CYC_COUNT; i++) {
    const v = makeBike();
    v.baseSpeed = 4.3 + hash(seed, i, 2, 511) * 1.5;
    placeInitial(v, 3000 + i);
    actors.push(v);
    vehicles.push(v);
    file(v);
  }

  /* ---------------------------------------------------------------- position + lane choice */
  function computePos(v: Vehicle): void {
    const lane = lanes[v.lane];
    let x: number;
    let z: number;
    let y: number;
    let tx: number;
    let tz: number;
    const c = v.turn ? v.turn.c : 0;
    if (v.turn && v.s > lane.length - c) {
      const tau = clamp((v.s - (lane.length - c)) / (2 * c), 0, 1);
      const u = 1 - tau;
      const p0 = v.turn.p0;
      const p1 = v.turn.p1;
      const p2 = v.turn.p2;
      x = u * u * p0.x + 2 * u * tau * p1.x + tau * tau * p2.x;
      z = u * u * p0.z + 2 * u * tau * p1.z + tau * tau * p2.z;
      y = p0.y + (p2.y - p0.y) * smooth(tau);
      tx = 2 * u * (p1.x - p0.x) + 2 * tau * (p2.x - p1.x);
      tz = 2 * u * (p1.z - p0.z) + 2 * tau * (p2.z - p1.z);
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
    } else {
      posOnLane(lane, v.s, tmpC);
      x = tmpC.x;
      z = tmpC.z;
      y = tmpC.y;
      tx = tmpC.tx;
      tz = tmpC.tz;
    }
    if (v.extraLane !== 0) {
      x += -tz * v.extraLane;
      z += tx * v.extraLane;
    }
    if (v.kind === "car") {
      /* Follow the grade: hills tip the body instead of leaving it level. */
      const moved = Math.hypot(x - v.px, z - v.pz);
      if (moved > 4) v.pitch = 0;
      else if (moved > 0.01) v.pitch += (Math.atan2(y - v.py, moved) - v.pitch) * Math.min(1, moved * 0.6);
    }
    v.px = x;
    v.pz = z;
    v.py = y;
    v.hx = tx;
    v.hz = tz;
    v.yaw = Math.atan2(-tz, tx);
    v.group.position.set(x, y, z);
    v.group.rotation.y = v.yaw;
  }

  function pickNext(v: Vehicle, lane: Lane): void {
    const toNode = lane.toNode;
    if (!toNode) return;
    const outs = nodeOut.get(toNode) ?? [];
    const c = JUNCTION_C;
    posOnLane(lane, lane.length - c, tmpA);
    const opts: { idx: number; w: number }[] = [];
    let total = 0;
    for (const oi of outs) {
      if (oi === lane.index) continue;
      const nl = lanes[oi];
      posOnLane(nl, c, tmpB);
      const dot = tmpA.tx * tmpB.tx + tmpA.tz * tmpB.tz;
      if (dot < MAX_TURN_DOT) continue;
      let w = dot > 0.8 ? 1.0 : dot > 0.2 ? 0.42 : 0.28;
      if (v.kind === "cyclist") w = dot > 0.8 ? 1.0 : 0.24;
      if (v.variant === "bus") w = dot > 0.8 ? 1 : 0.05;
      total += w;
      opts.push({ idx: oi, w });
    }
    if (!opts.length) {
      v.next = -2;
      v.turn = null;
      return;
    }
    const roll = hash(seed, v.id, v.picks++, 771 + (lane.index % 17)) * total;
    let chosen = opts[opts.length - 1];
    let acc = 0;
    for (const o of opts) {
      acc += o.w;
      if (roll <= acc) {
        chosen = o;
        break;
      }
    }
    turnTo(v, lane, chosen.idx);
  }
  /** Bends the way out of this lane into that one. */
  function turnTo(v: Vehicle, lane: Lane, to: number): void {
    const c = JUNCTION_C;
    posOnLane(lane, lane.length - c, tmpA);
    posOnLane(lanes[to], c, tmpB);
    const p0 = { x: tmpA.x, z: tmpA.z, y: tmpA.y };
    const p2 = { x: tmpB.x, z: tmpB.z, y: tmpB.y };
    const dot = tmpA.tx * tmpB.tx + tmpA.tz * tmpB.tz;
    const det = tmpA.tx * -tmpB.tz + tmpB.tx * tmpA.tz;
    let p1x: number;
    let p1z: number;
    if (Math.abs(det) < 0.06) {
      p1x = (p0.x + p2.x) / 2;
      p1z = (p0.z + p2.z) / 2;
    } else {
      const dx = p2.x - p0.x;
      const dz = p2.z - p0.z;
      const u = clamp((-dx * tmpB.tz + tmpB.tx * dz) / det, -c * 2, c * 4.5);
      p1x = p0.x + tmpA.tx * u;
      p1z = p0.z + tmpA.tz * u;
    }
    v.next = to;
    v.sharp = dot > 0.8 ? 1 : dot > 0.2 ? 0.66 : 0.5;
    v.turn = { to, c, p0, p1: { x: p1x, z: p1z, y: (p0.y + p2.y) / 2 }, p2 };
  }

  /** True when another vehicle already occupies this junction box (one clearance at a time). */
  function boxConflict(v: Vehicle, lane: Lane): boolean {
    if (!lane.toNode) return false;
    for (const at of lanesAt.get(lane.toNode) ?? []) {
      const ol = lanes[at];
      for (const o of carsByLane[at]) {
        if (o.id === v.id || o.parked) continue;
        if (Math.abs(o.py - v.py) > LAYER_SEP) continue;
        if (ol.toNode === lane.toNode ? o.s > stopLineFor(o, ol) : o.s < Math.max(JUNCTION_C + 0.5, exitClear[at]) + o.halfLen + 0.5) return true;
      }
    }
    return false;
  }

  /** Desired speed: free flow, junction slowdown, signals, stop signs and leader. */
  function desiredSpeed(v: Vehicle, lane: Lane, now: number, dt: number): number {
    let desired = v.kind === "cyclist" ? v.baseSpeed : lane.speed * v.sf;
    if (v.next >= 0 && v.turn) {
      const toEntry = lane.length - JUNCTION_C - v.s;
      if (toEntry < 32) desired = Math.min(desired, desired * v.sharp);
    }
    /* Following limit from a leader at `gap` metres moving at `leadSpeed`. */
    const followLimit = (gap: number, leadSpeed: number): number => {
      const stand = 1.7;
      if (gap <= stand) return 0;
      const braking = Math.sqrt(2 * 4.0 * Math.max(0, gap - stand + 0.8));
      const match = leadSpeed + Math.max(0, gap - stand - 0.6) * 1.15;
      return Math.min(braking, match);
    };
    /* Mid-block crossings (no node): hold before the cluster while the other side occupies it;
       curved/diagonal lanes also give way to street traffic approaching within 26 m. */
    const cgs = crossGroups[lane.index];
    for (let gi = 0; gi < cgs.length; gi++) {
      const g = cgs[gi];
      if (v.s >= g.stopS) continue;
      let hold = false;
      for (let ri = 0; ri < g.refs.length && !hold; ri++) {
        const r = g.refs[ri];
        const pl = carsByLane[r.to];
        for (let oi = 0; oi < pl.length; oi++) {
          const o = pl[oi];
          if (o.id === v.id || Math.abs(o.py - v.py) > LAYER_SEP) continue;
          const d = o.s - r.sp;
          if (d >= -r.cbp && d <= r.cbp) {
            hold = true;
            break;
          }
          if (!r.prio && d < -r.cbp && d > -26 && o.speed > 0.8) {
            hold = true;
            break;
          }
        }
      }
      if (hold) {
        const gapS = g.stopS - v.s;
        desired = Math.min(desired, gapS > 0.05 ? Math.sqrt(2 * 3.6 * gapS) : 0);
        break;
      }
    }
    if (v.variant === "bus" && v.served !== lane.index && busLanes.has(lane.id)) {
      const gapS = BUS_STOP_S - v.s;
      if (gapS > -1) desired = Math.min(desired, gapS > 0.3 ? Math.sqrt(2 * 2.2 * gapS) : 0);
      if (gapS < 0.6 && v.speed < 0.3) {
        v.dwell += dt;
        if (v.dwell > 7) v.served = lane.index;
      }
      if (gapS <= -1) v.served = lane.index;
    } else v.dwell = 0;
    if (lane.toNode) {
      const stopLine = stopLineFor(v, lane);
      const stopS = stopLine - 0.4;
      /* Waiting cars are checked up to the stop line; once past stopS they are committed. */
      if (v.s < stopS) {
        const node = nodes.get(lane.toNode);
        const crossBusy = boxConflict(v, lane);
        let mustStop = false;
        if (node && node.kind === "signal") {
          const col = signalColors(node.ix, node.iz, now)[lane.axis];
          if (col === "red") mustStop = true;
          else if (col === "yellow" && stopS - v.s > 4.5) mustStop = true;
        } else if (node && node.kind === "stop") {
          if (!v.stopCleared) {
            mustStop = true;
            if (!crossBusy && v.s > stopS - 1.1) {
              v.stopWait += dt;
              if (v.stopWait >= 0.65) v.stopCleared = true;
            }
          }
        }
        if (crossBusy) mustStop = true;
        /* Do not block the box: wait at the line unless the exit lane has room to clear it. */
        if (!mustStop && v.next >= 0) {
          const need = JUNCTION_C + v.length + 2.6 + v.speed * 0.6;
          for (const o of carsByLane[v.next]) {
            if (o.id === v.id || o.parked) continue;
            if (o.s >= JUNCTION_C - 1 && o.s < need) {
              mustStop = true;
              break;
            }
          }
        }
        if (mustStop) {
          const gapS = stopS - v.s;
          if (gapS > 0.05) desired = Math.min(desired, Math.sqrt(2 * 3.4 * gapS));
          else desired = 0;
        }
      }
    }
    /* Leaders: same lane (tailgating gap) and a forward cone for turn curves. */
    const into = v.turn && v.turn.to !== v.lane ? v.turn.to : -1;
    for (const at of into < 0 ? [v.lane] : [v.lane, into]) for (const o of carsByLane[at]) {
      if (o.id === v.id || o.parked) continue;
      if (Math.abs(o.py - v.py) > LAYER_SEP) continue;
      if (o.lane === v.lane) {
        const gapAlong = o.s - v.s;
        if (gapAlong > 0 && gapAlong < 26 + v.length + v.speed * 1.8) {
          if (Math.abs(o.extraLane - v.extraLane) <= 1.35) {
            const gap = gapAlong - (v.length + o.length) * 0.5;
            /* Moving traffic keeps a time gap that depends on the driver; a tailgater still has one. */
            const room = o.speed > 1 ? v.speed * (0.3 + 0.65 * (1 - v.temper)) : 0;
            const lim = Math.min(followLimit(gap, o.speed), room > 0 ? Math.max(o.speed * 0.7, o.speed + (gap - 2.3 - room) * 0.6) : Infinity);
            if (lim < desired) desired = lim;
          }
        }
      }
      /* Forward cone, only for vehicles sharing our path: crossing traffic waiting at other stop lines must not read as a leader. */
      const dx = o.px - v.px;
      const dz = o.pz - v.pz;
      const ahead = dx * v.hx + dz * v.hz;
      if (ahead <= 0.1 || ahead > 15 + v.speed * 1.7) continue;
      const lat = Math.abs(-dx * v.hz + dz * v.hx);
      const latLim = (v.radius + o.radius) * 0.72 + 0.12;
      if (lat > latLim) continue;
      const gap = ahead - (v.length + o.length) * 0.5 - (v.radius + o.radius - lat) * 0.35;
      const oAlong = Math.max(0, o.hx * v.hx + o.hz * v.hz) * o.speed;
      const lim = followLimit(gap, oAlong);
      if (lim < desired) desired = lim;
    }
    return Math.max(0, desired);
  }

  /* ---------------------------------------------------------------- runtime */
  const carTotal = CAR_COUNTS.reduce((n, [, c]) => n + c, 0);
  let density = 1;
  let lastNow = Number.NaN;
  let held = false;
  const highway = createHighway();
  const skyPaint = highway.cars.map((c) => new T.Color(c.paint));
  /** The ones on the road right now: fewer when the rider has turned traffic down, none during a race. */
  const upThere = () => (held ? [] : highway.cars.slice(0, Math.round(highway.cars.length * density)));
  const targetFor = (total: number) => Math.max(0, Math.min(total, Math.round(total * density)));

  const resetLane = (v: Vehicle, to: number, s: number, speed: number): void => {
    const was = carsByLane[v.lane].indexOf(v);
    if (was >= 0) carsByLane[v.lane].splice(was, 1);
    carsByLane[to].push(v);
    v.lane = to;
    v.s = s;
    v.next = -1;
    v.turn = null;
    v.sharp = 1;
    v.stopCleared = false;
    v.stopWait = 0;
    v.speed = speed;
  };

  function indicate(v: Vehicle): void {
    v.signal = 0;
    if (v.turn) {
      const { p0, p1, p2 } = v.turn;
      const ax = p1.x - p0.x;
      const az = p1.z - p0.z;
      const bx = p2.x - p1.x;
      const bz = p2.z - p1.z;
      const bend = (ax * bz - az * bx) / ((Math.hypot(ax, az) || 1) * (Math.hypot(bx, bz) || 1));
      if (Math.abs(bend) > 0.35) v.signal = Math.sign(bend);
    }
  }
  /** One car doing what the host's is: it rolls on at the last speed heard and eases onto the spot. */
  function mirror(v: Vehicle, dt: number, word: number[], age: number): void {
    const [to, s10, next, speed10] = word;
    v.away = Math.max(0, (v.away ?? 0) - dt);
    if (!lanes[to] || v.away > 0) {
      v.parked = true;
      v.group.visible = false;
      return;
    }
    const speed = speed10 / 10;
    const there = s10 / 10 + speed * age;
    const lane = lanes[v.lane];
    const end = lane.length + JUNCTION_C;
    /* The same place, measured along the lane this one is on. */
    const along = v.parked ? null : v.lane === to ? there : v.turn?.to === to ? end + there - JUNCTION_C : next === v.lane ? there - lanes[to].length : null;
    if (along === null || Math.abs(along - v.s) > 14) {
      v.parked = false;
      v.group.visible = true;
      v.down = 0;
      v.wreck?.dispose();
      v.wreck = undefined;
      v.shove = undefined;
      resetLane(v, to, there, speed);
    } else {
      v.brakeHold = v.speed - speed > 0.12 || speed < 0.2 ? 0.3 : Math.max(0, v.brakeHold - dt);
      v.speed = speed;
      const roll = Math.max(0, speed * dt + (along - v.s - speed * dt) * Math.min(1, dt * 4));
      v.s += roll;
      v.spin += roll;
    }
    if (v.lane === to && next >= 0 && lanes[next] && v.turn?.to !== next) turnTo(v, lanes[to], next);
    const here = lanes[v.lane];
    if (v.turn && v.s >= here.length + v.turn.c) resetLane(v, v.turn.to, v.turn.c + v.s - here.length - v.turn.c, speed);
    else if (!v.turn) v.s = Math.min(v.s, here.length);
    indicate(v);
    computePos(v);
  }

  function stepVehicle(v: Vehicle, dt: number, now: number): void {
    const lane = lanes[v.lane];
    if (!v.turn && lane.toNode && v.next < 0 && v.s >= lane.length - JUNCTION_C - 13) pickNext(v, lane);
    const desired = desiredSpeed(v, lane, now, dt);
    /* Ease in to the driver's own rate. Small corrections use light braking, and the full rate
       is kept for real stops. */
    const topPull = v.kind === "cyclist" ? 2.8 : 2 + v.temper * 1.4;
    v.pull = desired > v.speed ? Math.min(topPull, v.pull + 3.5 * dt) : 0;
    const drop = v.speed - desired;
    const rate = desired > v.speed ? v.pull : drop < 1 ? 2.6 : 7.2;
    v.brakeHold = drop > 0.12 || v.speed < 0.2 ? 0.3 : Math.max(0, v.brakeHold - dt);
    indicate(v);
    v.speed = desired > v.speed ? Math.min(desired, v.speed + rate * dt) : Math.max(desired, v.speed - rate * dt);
    const oldS = v.s;
    const stepLen = Math.max(0, v.speed * dt);
    v.s = oldS + stepLen;
    v.spin += stepLen;
    /* Move, but only commit a lane change or a step when the target footprint is clear.
       If space is occupied, hold at the last clear position and drop speed to 0. */
    let handled = false;
    const holdAt = (sHold: number): void => {
      v.s = Math.max(oldS, sHold);
      v.speed = 0;
      handled = true;
    };
    /* Atomic junction entry: never cross the stop line while the box conflicts. */
    if (lane.toNode) {
      const stopLine = stopLineFor(v, lane);
      if (oldS < stopLine && v.s >= stopLine && boxConflict(v, lane)) holdAt(stopLine - 0.2);
    }
    const endS = lane.length + (v.turn ? v.turn.c : 0);
    if (!handled && v.s >= endS) {
      const over = v.s - endS;
      handled = true;
      if (v.turn) {
        const { to, c } = v.turn;
        if (poseClear(v, lanes[to], c + over, null, v.extraLane)) resetLane(v, to, c + over, v.speed);
        else holdAt(endS - 0.25);
      } else {
        if (v.next < 0) pickNext(v, lane);
        if (v.next < 0) {
          v.s = lane.length;
          v.speed = 0;
        } else if (poseClear(v, lanes[v.next], JUNCTION_C + over, null, v.extraLane)) resetLane(v, v.next, JUNCTION_C + over, v.speed);
        else holdAt(lane.length - 0.25);
      }
    }
    /* Same-lane advance: stop at the last clear position if the next footprint overlaps. */
    if (!handled && v.lane === lane.index) {
      if (!poseClear(v, lane, v.s, v.turn, v.extraLane)) {
        let lo = 0;
        let hi = Math.max(0, v.s - oldS);
        for (let it = 0; it < 7; it++) {
          const mid = (lo + hi) / 2;
          if (poseClear(v, lane, oldS + mid, v.turn, v.extraLane)) lo = mid;
          else hi = mid;
        }
        v.s = oldS + lo;
        v.speed = 0;
      }
    }
    computePos(v);
    if (v.speed < 0.05) v.stopped += dt;
    else v.stopped = 0;
  }
  /** Everyone else in the room. */
  let others: { x: number; z: number }[] = [];
  let words: number[] | null = null;
  let wordAge = 0;
  /** How far the nearest person is. */
  const gapTo = (x: number, z: number, px: number, pz: number): number => others.reduce((d, o) => Math.min(d, Math.hypot(x - o.x, z - o.z)), Math.hypot(x - px, z - pz));
  const startAt = (v: Vehicle, laneIdx: number, s: number): void => {
    resetLane(v, laneIdx, s, v.kind === "cyclist" ? v.baseSpeed : lanes[laneIdx].speed * v.sf);
    v.parked = false;
    v.down = 0;
    v.tilt = 0;
    v.trip += 1;
    v.wreck?.dispose();
    v.wreck = undefined;
    v.shove = undefined;
    computePos(v);
    file(v);
  };
  const relocateVehicle = (v: Vehicle, meX: number, meZ: number): boolean => {
    /* Shared out between the people in the room, and never in sight of any of them. */
    const mine = (v.id + v.trip) % (others.length + 1);
    const [px, pz] = mine ? [others[mine - 1].x, others[mine - 1].z] : [meX, meZ];
    for (let attempt = 0; attempt < 240; attempt++) {
      const laneIdx = pickWeighted(surfaceIdx, surfaceCum, hash(seed, v.id + v.trip * 61, attempt, 853));
      const lane = lanes[laneIdx];
      const s = 8 + hash(seed, v.id + v.trip * 61, attempt, 854) * (lane.length - 16);
      if (!sClearOfBoxes(lane, s, v)) continue;
      lanePose(lane, s, v.extraLane, tmpPose);
      const d = Math.hypot(tmpPose.x - px, tmpPose.z - pz);
      if (d < ENTER_MIN || d > ENTER_MAX || (others.length && gapTo(tmpPose.x, tmpPose.z, meX, meZ) < ENTER_MIN)) continue;
      /* On the rider's own street nothing hides it, so it has to be further off. */
      if (d < ENTER_OPEN && Math.min(Math.abs(tmpPose.x - px), Math.abs(tmpPose.z - pz)) < 22) continue;
      if (!slotFree(v, tmpPose.x, tmpPose.y, tmpPose.z, tmpPose.yaw, v.halfLen, v.radius, v.kind === "cyclist" ? 1.2 : 1.8)) continue;
      startAt(v, laneIdx, s);
      return true;
    }
    return false;
  };
  /** For the console: cars from out of sight, put down on the streets close by. */
  const bring = (x: number, z: number, n: number): number => {
    if (held || words) return 0;
    const spots: [number, number][] = [];
    for (const [i, lane] of lanes.entries())
      for (let s = 10; s < lane.length - 10; s += 9) {
        lanePose(lane, s, 0, tmpPose);
        const d = Math.hypot(tmpPose.x - x, tmpPose.z - z);
        if (d > 16 && d < 95) spots.push([i, s]);
      }
    const far = vehicles.filter((v) => v.kind === "car" && (v.parked || Math.hypot(v.px - x, v.pz - z) > 95)).sort((a, b) => Number(a.parked) - Number(b.parked));
    let came = 0;
    for (let tries = 0; spots.length && came < Math.min(n, far.length) && tries < 300; tries++) {
      const [i, s] = spots.splice(Math.floor(Math.random() * spots.length), 1)[0];
      const v = far[came];
      if (!sClearOfBoxes(lanes[i], s, v)) continue;
      lanePose(lanes[i], s, v.extraLane, tmpPose);
      if (!slotFree(v, tmpPose.x, tmpPose.y, tmpPose.z, tmpPose.yaw, v.halfLen, v.radius, 1.8)) continue;
      startAt(v, i, s);
      came++;
    }
    return came;
  };

  const bikeUsed = new Array<number>(ctx.bikes?.designs ?? 0).fill(0);
  const bikeAt = new T.Matrix4();
  const bikeTip = new T.Matrix4();
  const bikeTurn = new T.Quaternion();
  const bikeEuler = new T.Euler();
  const bikePos = new T.Vector3();
  const bikeOne = new T.Vector3(1, 1, 1);
  const step = (now: number, px: number, pz: number, py = 0): void => {
    const dt = Number.isNaN(lastNow) ? 0 : clamp(now - lastNow, 0, 0.05);
    lastNow = now;
    if (held) return;
    if (dt > 0) {
      highway.step(dt, { x: px, y: py, z: pz }, words?.slice(vehicles.length * 4), wordAge);
      for (const arr of carsByLane) arr.length = 0;
      for (const arr of squares) arr.length = 0;
      for (const v of vehicles) {
        if (v.parked) continue;
        carsByLane[v.lane].push(v);
        file(v);
      }
      for (const [i, v] of vehicles.entries()) {
        if (v.parked && !words) continue;
        if (v.shove) {
          const o = v.shove;
          const slow = Math.exp(-dt * 3.2);
          o.x += o.vx * dt;
          o.z += o.vz * dt;
          o.yaw += o.vyaw * dt;
          o.vx *= slow;
          o.vz *= slow;
          o.vyaw *= slow;
          v.down = Math.max(0, v.down - dt);
          if (v.down > 0) {
            v.speed = 0;
            v.brakeHold = 1;
            continue;
          }
          /* The driver straightens out and limps off, still dented. */
          const back = Math.exp(-dt * 0.9);
          o.x *= back;
          o.z *= back;
          o.yaw *= back;
        }
        if (v.kind === "cyclist") {
          if (v.down === 0 && v.speed > 3 && Math.random() < dt / 150) v.down = 5;
          v.down = Math.max(0, v.down - dt);
          v.tilt += ((v.down > 0.7 ? 1.3 : 0) - v.tilt) * Math.min(1, dt * 7);
          if (v.down > 0) {
            v.speed = 0;
            continue;
          }
        }
        if (words) {
          mirror(v, dt, words.slice(i * 4, i * 4 + 4), wordAge);
          continue;
        }
        const [yaw, speed, trip] = [v.yaw, v.speed, v.trip];
        stepVehicle(v, dt, now);
        if (v.kind === "cyclist" && v.trip === trip) {
          /* It leans as far as the turn asks for, rolls in and out of it, and weaves a little when it is slow. */
          const turning = clamp(-Math.atan2(Math.sin(v.yaw - yaw), Math.cos(v.yaw - yaw)) / Math.max(dt, 1e-3), -2.5, 2.5);
          const slow = v.speed > 0.4 ? Math.max(0, 1 - v.speed / 5) : 0;
          const sway = Math.sin(now * 2.3 + v.id * 1.7) * (0.025 + slow * 0.05);
          v.lean += (clamp(Math.atan((v.speed * turning) / 9.8) * 1.25, -0.6, 0.6) + sway - v.lean) * Math.min(1, dt * 5);
          v.bars += (clamp(Math.atan((1.27 * turning) / Math.max(1.5, v.speed)), -0.5, 0.5) + sway * 1.6 - v.bars) * Math.min(1, dt * 8);
          v.dive += (clamp(((speed - v.speed) / Math.max(dt, 1e-3)) * 0.009, -0.03, 0.06) - v.dive) * Math.min(1, dt * 6);
          /* One rider in three shows off now and then, on a straight with some speed up. */
          const show = v.id % 3 === 0 && v.speed > 3.2 && !v.down && Math.abs(turning) < 0.12 && Math.sin(now * 0.4 + v.id * 1.9) > 0.45;
          v.nose += ((show ? 0.4 + Math.sin(now * 3 + v.id) * 0.06 : 0) - v.nose) * Math.min(1, dt * (show ? 3 : 6));
        }
      }
      for (const v of vehicles) {
        if (v.parked || words) continue;
        const away = gapTo(v.px, v.pz, px, pz);
        /* A car that has sat still far too long, out of sight, starts again somewhere else, so a
           jam can never grow into a locked junction. */
        if (away > RECYCLE_CAR || (v.stopped > 40 && away > 150)) relocateVehicle(v, px, pz);
      }
    }

    if (ctx.bikes) {
      const { fleet, designs } = ctx.bikes;
      bikeUsed.fill(0);
      for (const v of vehicles) {
        if (v.kind !== "cyclist" || v.parked || Math.hypot(v.px - px, v.pz - pz) > DRAW_BIKE) continue;
        const design = v.id % designs;
        if (bikeUsed[design] >= BIKE_SLOTS) continue;
        bikeTurn.setFromEuler(bikeEuler.set(v.tilt + v.lean * (1 - Math.min(1, v.tilt)), v.yaw, 0, "YZX"));
        bikeAt.compose(bikePos.set(v.px, v.py + 0.02 + Math.max(0, v.tilt - 0.7) * 0.25, v.pz), bikeTurn, bikeOne);
        /* About the rear axle, so the back tire stays on the road. */
        if (v.nose > 0.01) bikeAt.multiply(bikeTip.makeRotationZ(v.nose).setPosition(-0.635 * (1 - Math.cos(v.nose)) + 0.3175 * Math.sin(v.nose), 0.3175 * (1 - Math.cos(v.nose)) + 0.635 * Math.sin(v.nose), 0));
        fleet.place(design, bikeUsed[design]++, bikeAt, -v.spin / 0.3175, { bars: -v.bars, dive: v.dive, sag: 0 });
      }
      for (let d = 0; d < designs; d++) for (let k = bikeUsed[d]; k < BIKE_SLOTS; k++) fleet.place(d, k, null);
      fleet.commit();
    }
    if (ctx.cars) {
      ctx.cars.begin();
      for (const v of vehicles) {
        if (v.wreck) v.wreck.body.visible = false;
        if (v.kind !== "car" || !v.variant || !v.paint || !v.group.visible) continue;
        const far = Math.hypot(v.px - px, v.pz - pz);
        if (far > DRAW_CAR) continue;
        carPose.variant = v.variant;
        carPose.x = v.px + (v.shove?.x ?? 0);
        carPose.y = v.py;
        carPose.z = v.pz + (v.shove?.z ?? 0);
        carPose.yaw = v.yaw + (v.shove?.yaw ?? 0);
        carPose.pitch = v.pitch;
        carPose.paint = v.paint;
        carPose.spin = v.spin % 1000;
        carLights.brake = v.brakeHold > 0;
        carLights.beam = v.beam > now && ((v.beam - now) * 7) % 1 < 0.6;
        carLights.signal = v.signal;
        carLights.blink = (now * 1.5 + v.id * 0.37) % 1 < 0.5;
        if (v.wreck) {
          const b = v.wreck.body;
          b.visible = true;
          b.position.set(carPose.x, carPose.y, carPose.z);
          b.rotation.set(0, carPose.yaw, carPose.pitch, "YZX");
        }
        ctx.cars.add(carPose, carLights, far < NEAR_CAR, !!v.wreck);
      }
      upThere().forEach((u, i) => {
        const far = Math.hypot(u.x - px, u.z - pz);
        if (u.gone > 0 || far > DRAW_CAR) return;
        Object.assign(carPose, { variant: u.variant, x: u.x, y: u.y + 0.012, z: u.z, yaw: Math.PI / 2 - u.yaw, pitch: u.pitch, paint: skyPaint[i], spin: u.roll });
        Object.assign(carLights, { brake: u.speed < 6, beam: false, signal: 0, blink: false });
        ctx.cars?.add(carPose, carLights, far < NEAR_CAR);
      });
      ctx.cars.end();
    }

    /* Density: park or wake actors only far from the player. The host has the say in a room. */
    if (words) return;
    const carList = vehicles.filter((v) => v.kind === "car");
    const cycList = vehicles.filter((v) => v.kind === "cyclist");
    const parkFar = <A extends { px: number; pz: number; parked: boolean }>(
      list: A[],
      target: number,
      hide: (a: A, on: boolean) => void,
      wake: (a: A) => boolean,
    ): void => {
      let count = 0;
      for (const a of list) if (!a.parked) count += 1;
      if (count > target) {
        const far = list
          .filter((a) => !a.parked && gapTo(a.px, a.pz, px, pz) > PARK_MIN_DIST)
          .sort((u, w2) => Math.hypot(w2.px - px, w2.pz - pz) - Math.hypot(u.px - px, u.pz - pz));
        for (const a of far) {
          if (count <= target) break;
          a.parked = true;
          hide(a, false);
          count -= 1;
        }
      } else if (count < target) {
        for (const a of list) {
          if (count >= target) break;
          if (!a.parked) continue;
          if (!wake(a)) continue;
          a.parked = false;
          hide(a, true);
          count += 1;
        }
      }
    };
    parkFar(carList, targetFor(carTotal), (a, on) => (a.group.visible = on), (a) => relocateVehicle(a, px, pz));
    parkFar(cycList, targetFor(CYC_COUNT), (a, on) => (a.group.visible = on), (a) => relocateVehicle(a, px, pz));
  };

  const near = (x: number, z: number, r: number): TrafficNear[] => {
    const out: TrafficNear[] = [];
    if (held) return out;
    upThere().forEach((u, i) => {
      if (u.gone > 0 || Math.hypot(u.x - x, u.z - z) > r + u.halfLen) return;
      const [hx, hz] = [Math.sin(u.yaw), -Math.cos(u.yaw)];
      out.push({ id: -1 - i, kind: "car", variant: u.variant, x: u.x, y: u.y, z: u.z, yaw: u.yaw - Math.PI / 2, speed: u.speed, radius: 0.9, halfLen: u.halfLen, vx: hx * u.speed, vz: hz * u.speed });
    });
    for (const a of vehicles) {
      if (a.parked) continue;
      const dx = a.px - x;
      const dz = a.pz - z;
      if (Math.abs(dx) > r + a.halfLen + 1 || Math.abs(dz) > r + a.halfLen + 1) continue;
      if (dx * dx + dz * dz > (r + a.halfLen) * (r + a.halfLen)) continue;
      const item = {
        id: a.id,
        kind: a.kind,
        variant: a.variant,
        x: a.px + (a.shove?.x ?? 0),
        z: a.pz + (a.shove?.z ?? 0),
        y: a.py,
        /* The heading as the ride reads it, x toward z. The drawn car turns the other way about. */
        yaw: Math.atan2(a.hz, a.hx) - (a.shove?.yaw ?? 0),
        speed: a.speed,
        radius: a.radius,
        halfLen: a.halfLen,
        vx: a.hx * a.speed + (a.shove && a.down > 0 ? a.shove.vx : 0),
        vz: a.hz * a.speed + (a.shove && a.down > 0 ? a.shove.vz : 0),
        lane: a.lane,
        laneId: lanes[a.lane].id,
        laneS: a.s,
      };
      out.push(item as TrafficNear);
    }
    return out;
  };

  const shareLayer = (a: TrafficNear, b: TrafficNear): boolean => Math.abs(a.y - b.y) <= LAYER_SEP;

  const counts = (): TrafficCounts => {
    const c: TrafficCounts = { cyclists: 0, cars: 0 };
    for (const a of vehicles) {
      if (a.parked) continue;
      if (a.kind === "cyclist") c.cyclists += 1;
      else c.cars += 1;
    }
    return c;
  };

  const debug = (): TrafficDebug => {
    const byVariant: Record<string, number> = {};
    let movingCars = 0;
    let cyclists = 0;
    let parked = 0;
    let stoppedLong = 0;
    const stuckSamples: string[] = [];
    for (const a of vehicles) {
      if (a.parked) {
        parked += 1;
        continue;
      }
      if (a.stopped > 25) {
        stoppedLong += 1;
        if (stuckSamples.length < 8) {
          const ln = lanes[a.lane];
          let near = "";
          const nearList: { dd: number; txt: string }[] = [];
          for (const o of vehicles) {
            if (o.id === a.id || o.parked) continue;
            const dd = Math.hypot(o.px - a.px, o.pz - a.pz);
            if (dd < 12) nearList.push({ dd, txt: `${o.id}:${lanes[o.lane].id}:s${o.s.toFixed(1)}:v${o.speed.toFixed(1)}:nxt${o.next}:sh${o.sharp.toFixed(2)}` });
          }
          nearList.sort((u, w) => u.dd - w.dd);
          near = nearList.slice(0, 4).map((e) => ` [${e.dd.toFixed(1)} ${e.txt}]`).join("");
          stuckSamples.push(
            `${a.id}:${ln.id} s=${a.s.toFixed(1)}/${ln.length.toFixed(1)} nxt=${a.next} clr=${a.stopCleared ? 1 : 0} wait=${a.stopWait.toFixed(1)} turn=${a.turn ? 1 : 0} node=${ln.toNode ?? "-"} kind=${(ln.toNode && nodes.get(ln.toNode)?.kind) || "-"} kindT=${lanes[a.turn?.to ?? a.lane].id}${near}`,
          );
        }
      }
      if (a.kind === "cyclist") {
        cyclists += 1;
        continue;
      }
      movingCars += 1;
      const vk = a.variant ?? "sedan";
      byVariant[vk] = (byVariant[vk] ?? 0) + 1;
    }
    return {
      lanes: lanes.length,
      surfaceLanes: lanes.length,
      deadEndLanes,
      movingCars,
      byVariant,
      cyclists,
      parked,
      stoppedLong,
      stuckSamples,
    };
  };

  const hold = (on: boolean) => {
    if (on === held) return;
    held = on;
    for (const v of vehicles) if (v.wreck) v.wreck.body.visible = false;
    if (on) {
      ctx.cars?.begin();
      ctx.cars?.end();
      if (ctx.bikes) {
        for (let d = 0; d < ctx.bikes.designs; d++) for (let k = 0; k < BIKE_SLOTS; k++) ctx.bikes.fleet.place(d, k, null);
        ctx.bikes.fleet.commit();
      }
    }
  };
  const setDensity = (scale: number) => {
    density = clamp(Number.isFinite(scale) ? scale : 1, 0, 1);
  };

  const clear = () => {
    for (const v of vehicles) v.wreck?.dispose();
    actors.length = 0;
    vehicles.length = 0;
  };

  const knock = (id: number) => {
    const v = vehicles.find((o) => o.id === id);
    if (v?.kind === "cyclist" && v.down === 0) v.down = 5;
  };

  const smash = (id: number, px: number, pz: number) => {
    if (id < 0) highway.cars[-1 - id].gone = 25;
    const v = vehicles.find((o) => o.id === id);
    if (v && words) v.away = 0.8;
    else if (v?.kind === "car") relocateVehicle(v, px, pz);
  };

  const beam = (id: number) => {
    const v = vehicles.find((o) => o.id === id);
    if (v) v.beam = lastNow + 1;
  };

  const ram = (id: number, x: number, z: number, dx: number, dz: number, speed: number, roll = 0): boolean => {
    const v = vehicles.find((o) => o.id === id);
    if (v?.kind !== "car" || !v.variant || !v.paint) return false;
    const old = v.shove;
    const yaw = v.yaw + (old?.yaw ?? 0);
    const turn = (ax: number, az: number, y: number) => new T.Vector3(ax * Math.cos(yaw) - az * Math.sin(yaw), y, ax * Math.sin(yaw) + az * Math.cos(yaw));
    const at = turn(x - v.px - (old?.x ?? 0), z - v.pz - (old?.z ?? 0), 0.72);
    at.x = clamp(at.x, -v.halfLen, v.halfLen);
    at.z = clamp(at.z, -v.radius, v.radius);
    const dir = turn(dx, dz, 0);
    /* A parked-weight car moves a little; the shove is capped so it never lands in the next one. */
    const push = clamp(speed * 0.42, 1.2, 7.5);
    const twist = (at.z * dir.x - at.x * dir.z) * 0.22 * Math.min(1, speed / 12);
    v.shove = { x: old?.x ?? 0, z: old?.z ?? 0, yaw: old?.yaw ?? 0, vx: dx * push + v.hx * v.speed * roll, vz: dz * push + v.hz * v.speed * roll, vyaw: twist * 3.2 };
    const fast = Math.hypot(v.shove.vx, v.shove.vz) / 7.5;
    if (fast > 1) {
      v.shove.vx /= fast;
      v.shove.vz /= fast;
    }
    v.down = 7;
    v.speed = 0;
    v.wreck?.dispose();
    if (ctx.wreck && ctx.wreckRoot) {
      v.wreck = ctx.wreck(v.variant, v.paint, at, dir, clamp(speed * 0.026, 0.18, 0.42));
      ctx.wreckRoot.add(v.wreck.body);
    }
    return true;
  };

  const share = (): number[] => (held ? [] : [
    ...vehicles.flatMap((v) => (v.parked ? [-1, 0, -1, 0] : [v.lane, Math.round(v.s * 10), v.turn ? v.turn.to : -1, Math.round(v.speed * 10)])),
    ...highway.share(),
  ]);

  return {
    crowd: (list) => void (others = list),
    share,
    follow: (list, age) => void ([words, wordAge] = [list, age]),
    ram, beam, knock, smash, step, bring, near, shareLayer, counts, setDensity, hold, clear, debug,
  };
}
