/**
 * Bounded, continuous traffic for the 15 x 15 revision-2 city.
 *
 * Cars, NPC cyclists and pedestrians are a fixed population. Every vehicle follows a lane
 * graph built from the layout tables: open grid streets, the diagonal boulevard, the four
 * rounded perimeter corners, Maple Crescent, The Belt ring, the I-64 Crosstown and every
 * ramp / interchange link in FREEWAY_LANES. At junctions cars blend through a quadratic
 * curve onto the next lane; on freeways they can diverge onto ramps and merge back.
 *
 * Signals (SIGNAL_JUNCTIONS) and stop signs (STOP_JUNCTIONS) are functional: cars approach,
 * stop at the line, queue behind a leader, yield inside the junction box and then turn or
 * merge. Nothing is recycled in front of the player: actors only relocate beyond the fog
 * distance, and reappear 200-390 m away. Density changes park or wake only far actors.
 */
import type * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BLOCKS,
  CITY_LINES,
  FREEWAY_LANES,
  GRID_MIN,
  GRID_N,
  ROAD_HALF,
  SPAWN,
  SIGNAL_JUNCTIONS,
  STOP_JUNCTIONS,
  SURFACE_ROADS,
  WALK_W,
  baseHeightAt,
  blockPlan,
  hEdgeOpen,
  superblockAt,
  vEdgeOpen,
  type TrafficCounts,
  type TrafficNear,
} from "./layout";

export interface TrafficCtx {
  T: typeof import("three");
  worldRoot: THREE.Group;
  unitBox: THREE.BufferGeometry;
  lambert: (color: number, extra?: Record<string, unknown>) => THREE.Material;
  basic: (color: number, extra?: Record<string, unknown>) => THREE.Material;
  trackGeo: <G extends { dispose(): void }>(g: G) => G;
}

export interface TrafficDebug {
  lanes: number;
  surfaceLanes: number;
  freewayLanes: number;
  rampLanes: number;
  deadEndLanes: number;
  movingCars: number;
  byVariant: Record<string, number>;
  onFreeway: number;
  onRamps: number;
  onStreets: number;
  cyclists: number;
  peds: number;
  parked: number;
  rampEntries: number;
  offExits: number;
  stoppedLong: number;
  stuckSamples: string[];
  /** Per-ramp audit: entries, exits and wrong-direction transitions (must stay 0). */
  rampUse: Record<string, { kind: string; entered: number; left: number; wrong: number }>;
  /** Merge taper measurements per merging ramp: lane length, hold point, mouth, commit zone. */
  mergeInfo: Record<string, { len: number; hold: number; mouth: number; zone: number }>;
  wrongWay: number;
}

type LaneVia = "div" | "transfer" | "node" | "turn" | "spawn";

export interface TrafficHandle {
  step(now: number, px: number, pz: number): void;
  near(x: number, z: number, r: number): TrafficNear[];
  /** True when two nearby vehicles share a physical road layer (same lane, junction or road). */
  shareLayer(a: TrafficNear, b: TrafficNear): boolean;
  counts(): TrafficCounts;
  setDensity(scale: number): void;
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
type LaneKind = "street" | "arc" | "diag" | "fwy" | "ramp";

interface P {
  x: number;
  z: number;
  y: number;
}

interface LaneDiv {
  atS: number;
  to: number;
}

interface Lane {
  index: number;
  id: string;
  kind: LaneKind;
  pts: P[];
  cum: number[];
  length: number;
  closed: boolean;
  fwy: boolean;
  ramp: boolean;
  fromNode: string | null;
  toNode: string | null;
  speed: number;
  axis: Axis;
  diverges: LaneDiv[];
  endTransfer: { to: number; atS: number } | null;
  mergesInto?: string;
  divergesFrom?: string;
  /** Gore taper lengths (ramp shares its source / target lane strip for this many m). */
  divergeGore?: number;
  mergeGore?: number;
  /** Ramp arc length where a merging car waits, clear of the mainlane footprint. */
  mergeHold?: number;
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

const STREET_LANE = 1.95;
const CYCLE_LANE = 1.25;
const JUNCTION_C = ROAD_HALF + 1.0;
const MAX_TURN_DOT = -0.5;

const yawOfDir = (dx: number, dz: number) => Math.atan2(-dz, dx);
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
    closed?: boolean;
    fwy?: boolean;
    ramp?: boolean;
    fromNode?: string | null;
    toNode?: string | null;
    speed: number;
    mergesInto?: string;
    divergesFrom?: string;
    divergeGore?: number;
    mergeGore?: number;
  },
): Lane {
  const pts = def.pts;
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  const closed = !!def.closed;
  const length = closed
    ? cum[cum.length - 1] + Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z)
    : cum[cum.length - 1];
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
    closed,
    fwy: !!def.fwy,
    ramp: !!def.ramp,
    fromNode: def.fromNode ?? null,
    toNode: def.toNode ?? null,
    speed: def.speed,
    axis,
    diverges: [],
    endTransfer: null,
    mergesInto: def.mergesInto,
    divergesFrom: def.divergesFrom,
    divergeGore: def.divergeGore,
    mergeGore: def.mergeGore,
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

/** Build every drivable lane: open grid streets, extra surface roads, freeway and ramps. */
function buildLanes(): Lane[] {
  const lanes: Lane[] = [];
  /* Horizontal grid edges: eastbound lane on the +z side, westbound on the -z side. */
  for (let j = 0; j < GRID_N; j++) {
    for (let i = 0; i < BLOCKS; i++) {
      /* The end blocks of Crosstown St (z = 0) are buried under the descending I-64 viaduct:
         the freeway lanes carry the traffic there, so no surface lanes are laid on top. */
      if (j === 7 && (i === 0 || i === BLOCKS - 1)) continue;
      if (!hEdgeOpen(i, j)) continue;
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
      if (!vEdgeOpen(i, j)) continue;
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
  /* Freeway mainlines and ramps from layout FREEWAY_LANES. */
  for (const fl of FREEWAY_LANES) {
    let fromNode: string | null = null;
    let toNode: string | null = null;
    const pts: P[] = fl.pts.map((p) => ({ x: p.x, z: p.z, y: p.y + 0.012 }));
    if (fl.kind === "ramp-on") fromNode = nodeKeyAt(pts[0].x, pts[0].z);
    else if (fl.kind === "ramp-off") toNode = nodeKeyAt(pts[pts.length - 1].x, pts[pts.length - 1].z);
    else if (fl.kind === "crosstown") {
      const east = pts[0].x < pts[pts.length - 1].x;
      fromNode = east ? "0,7" : `${GRID_N - 1},7`;
      toNode = east ? `${GRID_N - 1},7` : "0,7";
    }
    const isRamp = fl.kind !== "ring" && fl.kind !== "crosstown";
    makeLane(lanes, {
      id: fl.id,
      kind: isRamp ? "ramp" : "fwy",
      pts,
      closed: !!fl.closed,
      fwy: true,
      ramp: isRamp,
      fromNode,
      toNode,
      speed: fl.speed,
      mergesInto: fl.mergesInto,
      divergesFrom: fl.divergesFrom,
      divergeGore: fl.divergeGore,
      mergeGore: fl.mergeGore,
    });
  }
  /* Freeway merges and diverges. */
  const byId = new Map<string, Lane>();
  for (const l of lanes) byId.set(l.id, l);
  for (const l of lanes) {
    if (l.divergesFrom) {
      const src = byId.get(l.divergesFrom);
      if (src) src.diverges.push({ atS: nearestSOnLane(src, l.pts[0]), to: l.index });
    }
    if (l.mergesInto) {
      const tgt = byId.get(l.mergesInto);
      if (tgt) l.endTransfer = { to: tgt.index, atS: nearestSOnLane(tgt, l.pts[l.pts.length - 1]) };
    }
  }
  for (const l of lanes) l.diverges.sort((a, b) => a.atS - b.atS);
  /* Merge hold points: the closest-to-merge spot on each ramp where a waiting car's body
     (oriented box, largest car plus margin) stays clear of target-lane cars, so a yielding
     car never blocks the mainlane. Uses the real car footprint instead of a fixed radius so
     the hold point sits just before the merge approach. */
  {
    const pt = { x: 0, z: 0, y: 0, tx: 1, tz: 0 };
    const HL = 3.4;
    const HW = 1.15;
    const MARGIN = 0.45;
    const axes = (yaw: number) => {
      const hx = Math.cos(yaw);
      const hz = -Math.sin(yaw);
      return { hx, hz, sx: -hz, sz: hx };
    };
    const overlap = (
      ax: number, az: number, ayaw: number, bx: number, bz: number, byaw: number,
    ): boolean => {
      const A = axes(ayaw);
      const B = axes(byaw);
      const dx = bx - ax;
      const dz = bz - az;
      const r = Math.hypot(HL + MARGIN, HW + MARGIN) * 2;
      if (dx * dx + dz * dz > r * r) return false;
      const test = (ux: number, uz: number): boolean => {
        const ra = (HL + MARGIN) * Math.abs(A.hx * ux + A.hz * uz) + (HW + MARGIN) * Math.abs(A.sx * ux + A.sz * uz);
        const rb = (HL + MARGIN) * Math.abs(B.hx * ux + B.hz * uz) + (HW + MARGIN) * Math.abs(B.sx * ux + B.sz * uz);
        return ra + rb > Math.abs(dx * ux + dz * uz);
      };
      return test(A.hx, A.hz) && test(A.sx, A.sz) && test(B.hx, B.hz) && test(B.sx, B.sz);
    };
    for (const l of lanes) {
      if (!l.endTransfer) continue;
      const tgt = lanes[l.endTransfer.to];
      const atS = l.endTransfer.atS;
      const samples: { x: number; z: number; yaw: number }[] = [];
      for (let ds = -75; ds <= 75; ds += 1.5) {
        posOnLane(tgt, atS + ds, pt);
        samples.push({ x: pt.x, z: pt.z, yaw: Math.atan2(-pt.tz, pt.tx) });
      }
      let hold = 0;
      for (let s = l.length; s >= 0; s -= 0.5) {
        posOnLane(l, s, pt);
        const yaw = Math.atan2(-pt.tz, pt.tx);
        let hit = false;
        for (const q of samples) {
          if (overlap(pt.x, pt.z, yaw, q.x, q.z, q.yaw)) {
            hit = true;
            break;
          }
        }
        if (!hit) {
          hold = s;
          break;
        }
      }
      l.mergeHold = hold;
    }
  }
  return lanes;
}

function nearestSOnLane(lane: Lane, p: P): number {
  const pts = lane.pts;
  const n = pts.length;
  let best = Infinity;
  let bestS = 0;
  const segs = lane.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 1e-9 ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l2, 0, 1) : 0;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d2 = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz);
    if (d2 < best) {
      best = d2;
      const segLen = Math.sqrt(l2);
      bestS = lane.cum[i] + segLen * t;
    }
  }
  return bestS;
}

/** Interpolated position and horizontal tangent at arc length s along a lane. */
function posOnLane(lane: Lane, sIn: number, out: { x: number; z: number; y: number; tx: number; tz: number }): void {
  const len = lane.length;
  const s = lane.closed ? ((sIn % len) + len) % len : clamp(sIn, 0, len);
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
  const b = lo + 1 < n ? pts[lo + 1] : pts[0];
  const segStart = cum[lo];
  const segLen = (lo + 1 < n ? cum[lo + 1] : len) - segStart;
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

/* ------------------------------------------------------------------ geometry (vertex colours) */

type CarVariant = "sedan" | "suv" | "van" | "taxi" | "sports" | "pickup" | "truck" | "police" | "ambulance";

interface BoxSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  c: number;
  ry?: number;
  rz?: number;
}

const PALETTE = [0xb03a2e, 0x2e6da4, 0xaeb7c0, 0xc9a23a, 0x2f7d6b, 0x4a4f57, 0x6e5290, 0xd9d6cf, 0x8a3a2a, 0x3b4a5c];
const GLASS = 0x0e1722;
const TIRE = 0x12161c;
const DARK = 0x20252d;
const CHROME = 0x9aa5b1;
const HEADLIGHT = 0xfff3c8;
const TAILLIGHT = 0xe23b2e;
const LIGHT_BLUE = 0x3b82f6;
const LIGHT_RED = 0xef4444;
const LIGHT_AMBER = 0xffb020;

const CAR_SPEC: Record<CarVariant, { len: number; wid: number; sf: number }> = {
  sedan: { len: 4.0, wid: 1.76, sf: 1.0 },
  suv: { len: 4.5, wid: 1.9, sf: 0.97 },
  van: { len: 5.2, wid: 2.0, sf: 0.9 },
  taxi: { len: 4.0, wid: 1.76, sf: 0.98 },
  sports: { len: 4.15, wid: 1.88, sf: 1.2 },
  pickup: { len: 5.1, wid: 1.95, sf: 0.93 },
  truck: { len: 6.8, wid: 2.3, sf: 0.76 },
  police: { len: 4.3, wid: 1.8, sf: 1.14 },
  ambulance: { len: 5.4, wid: 2.08, sf: 1.06 },
};

type Box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, rz?: number) => void;

/** Box lists per variant. Local axes: +x is forward, +y up, +z right. */
function carRecipe(variant: CarVariant, paint: number): { body: BoxSpec[]; lights: BoxSpec[] } {
  const body: BoxSpec[] = [];
  const lights: BoxSpec[] = [];
  const B: Box = (w, h, d, x, y, z, c, rz = 0) => body.push({ w, h, d, x, y, z, c, rz });
  const L: Box = (w, h, d, x, y, z, c, rz = 0) => lights.push({ w, h, d, x, y, z, c, rz });
  const spec = CAR_SPEC[variant];
  const len = spec.len;
  const wid = spec.wid;
  const half = wid / 2;
  const wheels = (axles: number[], r = 0.66) => {
    for (const ax of axles) for (const az of [-half + 0.05, half - 0.05]) B(0.68, r, 0.28, ax, r / 2, az, TIRE);
  };
  const lamps = (front: number) => {
    for (const z of [-half + 0.32, half - 0.32]) {
      L(0.07, 0.15, 0.32, front, 0.72, z, HEADLIGHT);
      L(0.07, 0.13, 0.34, -front, 0.74, z, TAILLIGHT);
    }
    B(0.1, 0.1, wid - 0.2, front + 0.02, 0.4, 0, CHROME);
  };
  if (variant === "suv") {
    B(len, 0.74, wid, 0, 0.74, 0, paint);
    B(3.0, 0.72, wid - 0.1, -0.25, 1.38, 0, paint);
    B(2.86, 0.38, wid - 0.02, -0.25, 1.42, 0, GLASS);
    B(2.3, 0.08, wid - 0.3, -0.3, 1.78, 0, DARK);
    B(len * 0.96, 0.2, wid - 0.1, 0, 0.34, 0, TIRE);
    for (const z of [-0.7, 0.7]) B(0.08, 0.08, 0.08, 0.2, 1.86, z, CHROME);
    wheels([-1.42, 1.42]);
    lamps(len / 2 + 0.02);
  } else if (variant === "van") {
    B(len, 0.82, wid, 0, 0.76, 0, paint);
    B(len - 1.05, 1.36, wid, -0.36, 1.72, 0, paint);
    B(0.1, 0.56, wid - 0.24, 0.72, 1.78, 0, GLASS);
    B(1.1, 0.42, wid + 0.02, 1.15, 1.7, 0, GLASS);
    B(len * 0.94, 0.2, wid - 0.1, 0, 0.34, 0, TIRE);
    wheels([-1.6, 1.6]);
    lamps(len / 2 + 0.02);
  } else if (variant === "truck") {
    B(4.45, 0.36, wid - 0.2, -1.05, 0.72, 0, DARK);
    B(1.95, 1.95, wid - 0.08, 2.3, 1.36, 0, paint);
    B(0.1, 0.62, wid - 0.3, 3.22, 1.72, 0, GLASS);
    B(1.5, 0.5, wid + 0.02, 2.42, 1.7, 0, GLASS);
    B(4.35, 2.55, wid, -1.05, 1.78, 0, 0xd9d6cf);
    B(4.4, 0.34, wid + 0.02, -1.05, 2.1, 0, Math.round(paint) === 0xd9d6cf ? 0xb03a2e : paint);
    B(4.36, 0.12, wid + 0.03, -1.05, 0.56, 0, DARK);
    wheels([-2.1, 2.3], 0.78);
    wheels([-0.9, 0.1], 0.78);
    lamps(len / 2 + 0.02);
    L(0.1, 0.1, 0.42, -3.25, 0.95, -0.55, LIGHT_RED);
    L(0.1, 0.1, 0.42, -3.25, 0.95, 0.55, LIGHT_RED);
  } else if (variant === "pickup") {
    B(len, 0.72, wid, 0, 0.72, 0, paint);
    B(1.9, 0.72, wid - 0.08, 0.55, 1.36, 0, paint);
    B(1.75, 0.36, wid + 0.01, 0.55, 1.4, 0, GLASS);
    B(0.12, 0.36, wid - 0.1, -0.38, 1.36, 0, GLASS);
    B(2.1, 0.14, wid - 0.24, -1.45, 1.05, 0, DARK);
    B(0.12, 0.42, wid, -2.5, 1.2, 0, paint);
    for (const z of [-half + 0.09, half - 0.09]) B(2.1, 0.38, 0.12, -1.45, 1.2, z, paint);
    wheels([-1.55, 1.62]);
    lamps(len / 2 + 0.02);
  } else if (variant === "sports") {
    B(len, 0.44, wid, 0, 0.56, 0, paint);
    B(1.72, 0.42, wid - 0.34, -0.28, 0.98, 0, paint);
    B(1.6, 0.28, wid - 0.3, -0.28, 1.0, 0, GLASS);
    B(2.9, 0.12, 0.42, 0, 0.8, 0, 0xf2f2f2);
    B(0.24, 0.08, wid - 0.16, -2.02, 1.12, 0, DARK);
    for (const z of [-half + 0.22, half - 0.22]) B(0.1, 0.2, 0.1, -2.0, 1.0, z, DARK);
    B(len * 0.95, 0.18, wid - 0.08, 0, 0.3, 0, TIRE);
    wheels([-1.32, 1.34], 0.62);
    lamps(len / 2 + 0.02);
  } else if (variant === "police") {
    B(len, 0.64, wid, 0, 0.68, 0, 0xf2f4f8);
    B(len * 0.46, 0.66, wid + 0.01, 0.6, 0.68, 0, 0x1b2028);
    B(2.05, 0.58, wid - 0.12, -0.12, 1.26, 0, 0xf2f4f8);
    B(1.92, 0.36, wid - 0.02, -0.1, 1.28, 0, GLASS);
    B(2.6, 0.18, wid - 0.08, 0, 0.32, 0, TIRE);
    B(0.22, 0.08, 1.1, -0.12, 1.6, 0, DARK);
    L(0.2, 0.14, 0.5, -0.12, 1.7, -0.3, LIGHT_RED);
    L(0.2, 0.14, 0.5, -0.12, 1.7, 0.3, LIGHT_BLUE);
    wheels([-1.35, 1.35]);
    lamps(len / 2 + 0.02);
  } else if (variant === "ambulance") {
    B(len, 0.86, wid, 0, 0.78, 0, 0xf4f5f7);
    B(len - 0.9, 1.5, wid, -0.42, 1.82, 0, 0xf4f5f7);
    B(0.1, 0.6, wid - 0.24, 0.82, 1.84, 0, GLASS);
    B(1.2, 0.46, wid + 0.02, 1.25, 1.78, 0, GLASS);
    B(len - 0.6, 0.36, wid + 0.02, -0.35, 1.36, 0, 0xd62828);
    B(0.24, 0.1, 1.2, 0.4, 2.62, 0, DARK);
    L(0.2, 0.16, 0.45, 0.4, 2.72, 0.22, LIGHT_BLUE);
    L(0.2, 0.16, 0.45, 0.4, 2.72, -0.22, LIGHT_RED);
    B(len * 0.94, 0.2, wid - 0.1, 0, 0.34, 0, TIRE);
    wheels([-1.7, 1.72]);
    lamps(len / 2 + 0.02);
  } else {
    const paintC = variant === "taxi" ? 0xe8b52a : paint;
    B(len, 0.56, wid, 0, 0.66, 0, paintC);
    B(2.0, 0.56, wid - 0.18, -0.15, 1.19, 0, paintC);
    B(1.86, 0.36, wid - 0.02, -0.15, 1.23, 0, GLASS);
    B(1.45, 0.1, wid - 0.3, -0.2, 1.5, 0, paintC);
    B(len * 0.95, 0.18, wid - 0.08, 0, 0.32, 0, TIRE);
    if (variant === "taxi") L(0.46, 0.2, 0.68, -0.2, 1.66, 0, LIGHT_AMBER);
    wheels([-1.28, 1.28]);
    lamps(len / 2 + 0.02);
  }
  return { body, lights };
}

/** Merge box specs into one vertex-coloured geometry. */
function coloredGeo(T: typeof import("three"), specs: BoxSpec[]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const col = new T.Color();
  const quat = new T.Quaternion();
  const euler = new T.Euler();
  const mat = new T.Matrix4();
  const one = new T.Vector3(1, 1, 1);
  const pos = new T.Vector3();
  for (const s of specs) {
    const g = new T.BoxGeometry(s.w, s.h, s.d);
    col.setHex(s.c);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute("color", new T.Float32BufferAttribute(arr, 3));
    euler.set(0, s.ry ?? 0, s.rz ?? 0);
    quat.setFromEuler(euler);
    pos.set(s.x, s.y, s.z);
    mat.compose(pos, quat, one);
    g.applyMatrix4(mat);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? new T.BoxGeometry(1, 1, 1);
}

interface Turn {
  to: number;
  c: number;
  p0: P;
  p1: P;
  p2: P;
}

interface Vehicle {
  id: number;
  kind: "car" | "cyclist";
  variant?: CarVariant;
  group: THREE.Group;
  wheels: THREE.Object3D[];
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
  divLane: number;
  divIdx: number;
  divTake: boolean;
  trip: number;
  picks: number;
  /** True after leaving a freeway by an off-ramp: prefers an on-ramp to get back. */
  rejoin: boolean;
  stopped: number;
}

const isOnRampId = (id: string): boolean => id.startsWith("r-") && !id.includes("-off");

interface Ped {
  id: number;
  group: THREE.Group;
  legs: THREE.Object3D[];
  wx0: number;
  wx1: number;
  wz0: number;
  wz1: number;
  perim: number;
  perimT: number;
  speed: number;
  phase: number;
  px: number;
  pz: number;
  parked: boolean;
}

const CAR_COUNTS: [CarVariant, number][] = [
  ["sedan", 72], ["suv", 48], ["taxi", 20], ["sports", 24], ["pickup", 22],
  ["van", 20], ["truck", 16], ["police", 10], ["ambulance", 8],
];
const CYC_COUNT = 36;
const PED_COUNT = 96;
const RECYCLE_CAR = 470;
const RECYCLE_PED = 400;
const PARK_MIN_DIST = 130;

const tmpA = { x: 0, z: 0, y: 0, tx: 1, tz: 0 };
const tmpB = { x: 0, z: 0, y: 0, tx: 1, tz: 0 };
const tmpC = { x: 0, z: 0, y: 0, tx: 1, tz: 0 };

export function createTraffic(ctx: TrafficCtx, seed: number): TrafficHandle {
  const { T, worldRoot } = ctx;
  const lanes = buildLanes();
  /* For each lane: the ramp/link lanes that merge into it. */
  /* Per merging ramp: the tight strip at its end where the ramp lane runs within one car
     width of the target lane, so ramp and target-lane cars cannot be side by side there.
     Target-lane cars wait before this strip while a ramp car is committed; the ramp car
     waits at its hold point until the strip and its approach are clear. */
  const mergeTight = new Array<number>(lanes.length).fill(0);
  {
    const tp = { x: 0, z: 0, y: 0, tx: 1, tz: 0 };
    const TIGHT_LAT = 2.3;
    for (const l of lanes) {
      if (!l.endTransfer) continue;
      const tgt = lanes[l.endTransfer.to];
      let z = 0;
      for (let dR = 0.5; dR <= l.length; dR += 0.5) {
        posOnLane(l, l.length - dR, tp);
        posOnLane(tgt, nearestSOnLane(tgt, tp), tmpB);
        if (Math.hypot(tp.x - tmpB.x, tp.z - tmpB.z) < TIGHT_LAT) z = dR;
        else break;
      }
      mergeTight[l.index] = z;
    }
  }

  /* Nodes: every surface junction and freeway terminal used by a lane. */
  const nodes = new Map<string, NodeInfo>();
  const nodeOut = new Map<string, number[]>();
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
      kind: signalNodeSet.has(key) ? "signal" : stopNodeSet.has(key) ? "stop" : "plain",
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
    if (!l.toNode || l.closed) continue;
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

  /* Shared vehicle materials and geometry helpers. */
  const carBodyMat = ctx.lambert(0xffffff, { vertexColors: true });
  const personMat = ctx.lambert(0xffffff, { vertexColors: true });
  const legMat = ctx.lambert(0x232a36);
  const tireMat = ctx.lambert(0x12161c);
  const legGeo = ctx.trackGeo(new T.BoxGeometry(0.13, 0.72, 0.14));
  legGeo.translate(0, -0.36, 0);
  const cycWheelGeo = ctx.trackGeo(new T.TorusGeometry(0.31, 0.045, 6, 16));

  const actors: Vehicle[] = [];
  const vehicles: Vehicle[] = [];
  const peds: Ped[] = [];
  let nextId = 1;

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
  /* Which lanes share a physical layer: surface lanes all meet at junctions; freeway/ramp
     lanes only meet the lanes they connect to at a junction. A ramp crossing a mainline at
     another grade (or a street passing under a viaduct) is a separate layer even when the
     deck height is under LAYER_SEP. A ramp and its merge target only interact once the ramp
     car reaches the merge mouth; a ramp and its diverge source only while the ramp car is
     still leaving the mainline. The grade-separated part of a ramp shares no space. */
  const MERGE_MOUTH = 13;
  const DIVERGE_MOUTH = 13;
  const mergeMouth = (l: Lane): number => l.mergeGore ?? MERGE_MOUTH;
  const divergeMouth = (l: Lane): number => l.divergeGore ?? DIVERGE_MOUTH;
  const lanesShareRoad = (a: Lane, b: Lane): boolean => {
    if (a.index === b.index) return true;
    if (!a.fwy && !b.fwy) return true;
    const a0 = a.fromNode;
    const a1 = a.toNode;
    const b0 = b.fromNode;
    const b1 = b.toNode;
    if (a0 && (a0 === b0 || a0 === b1)) return true;
    if (a1 && (a1 === b0 || a1 === b1)) return true;
    return false;
  };
  const lanesMeet = (a: Lane, as: number, b: Lane, bs: number): boolean => {
    if (a.index === b.index) return true;
    if (a.endTransfer?.to === b.index) return as > a.length - mergeMouth(a);
    if (b.endTransfer?.to === a.index) return bs > b.length - mergeMouth(b);
    for (const d of a.diverges) if (d.to === b.index) return bs < divergeMouth(b);
    for (const d of b.diverges) if (d.to === a.index) return as < divergeMouth(a);
    return lanesShareRoad(a, b);
  };
  const slotFree = (
    self: Vehicle | null,
    x: number, y: number, z: number, yaw: number, hl: number, hw: number,
    margin = POSE_MARGIN,
    selfLane = -1,
    selfS = 0,
  ): boolean => {
    const from = selfLane >= 0 ? lanes[selfLane] : null;
    const ahx = Math.cos(yaw);
    const ahz = -Math.sin(yaw);
    const reach = hl + hw + margin;
    for (let i = 0; i < vehicles.length; i++) {
      const o = vehicles[i];
      if (o === self || o.parked) continue;
      if (Math.abs(o.py - y) > LAYER_SEP) continue;
      if (from && !lanesMeet(from, selfS, lanes[o.lane], o.s)) continue;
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
    return slotFree(v, x, y, z, Math.atan2(-tz, tx), v.halfLen, v.radius, margin, lane.index, s);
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
      for (const l of lanes) if (l.toNode === key && !l.closed) ins.push(l.index);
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
      if (!L.toNode || L.closed) continue;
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
  /* Per-tick vehicles on each lane, so the crossing rule only looks at the partner lane. */
  const carsByLane: Vehicle[][] = lanes.map(() => []);
  {
    const HL = 3.4;
    const HW = 1.15;
    const surf: Lane[] = lanes.filter((l) => !l.closed && !l.fwy && !l.ramp && (l.kind === "street" || l.kind === "arc" || l.kind === "diag"));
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
  let rampEntries = 0;
  let offExits = 0;
  /* Ramp direction audit: every ramp lane is one-way in the route graph. A vehicle may enter
     a ramp only by diverging from the lane named in its `divergesFrom`, or (on-ramps only)
     from the surface node at its `fromNode`. It leaves only by merging into its `mergesInto`
     lane or, for off-ramps, out through the surface node at `toNode`. */
  const rampAudit = new Map<string, { kind: string; entered: number; left: number; wrong: number }>();
  for (const l of lanes) {
    if (!l.ramp) continue;
    const kind = l.divergesFrom && l.mergesInto ? "link" : l.mergesInto && !l.divergesFrom ? "on" : "off";
    rampAudit.set(l.id, { kind, entered: 0, left: 0, wrong: 0 });
  }
  let wrongWay = 0;

  /* ---------------------------------------------------------------- lane selection weights */
  const rampJunction = new Set<string>();
  for (const l of lanes) if (l.fwy && l.ramp && l.fromNode) rampJunction.add(l.fromNode);
  const surfaceIdx: number[] = [];
  const surfaceCum: number[] = [];
  let sAcc = 0;
  for (const l of lanes) {
    if (l.fwy) continue;
    posOnLane(l, l.length * 0.5, tmpA);
    let w = 1;
    const dCenter = Math.hypot(tmpA.x, tmpA.z);
    if (dCenter < 320) w += 1.8;
    const dSpawn = Math.hypot(tmpA.x - SPAWN.x, tmpA.z - SPAWN.z);
    if (dSpawn < 170) w += 1.3;
    if (l.toNode && rampJunction.has(l.toNode)) w += 1.0;
    if (l.fromNode && rampJunction.has(l.fromNode)) w += 1.0;
    sAcc += w;
    surfaceIdx.push(l.index);
    surfaceCum.push(sAcc);
  }
  const fwyMainIdx: number[] = [];
  const fwyMainCum: number[] = [];
  let fAcc = 0;
  for (const l of lanes) {
    if (l.kind !== "fwy") continue;
    fAcc += l.closed ? 1.6 : 1.0;
    fwyMainIdx.push(l.index);
    fwyMainCum.push(fAcc);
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
      variant === "taxi" ? 0xe8b52a
      : variant === "police" ? 0xf2f4f8
      : variant === "ambulance" ? 0xf4f5f7
      : PALETTE[Math.floor(hash(seed, salt, 1, 421) * PALETTE.length) % PALETTE.length];
    const rec = carRecipe(variant, paint);
    const bg = ctx.trackGeo(coloredGeo(T, [...rec.body, ...rec.lights]));
    const g = new T.Group();
    g.add(new T.Mesh(bg, carBodyMat));
    g.visible = false;
    worldRoot.add(g);
    return {
      id: nextId++, kind: "car", variant, group: g, wheels: [], lane: 0, s: 0, next: -1, turn: null,
      sharp: 1, extraLane: 0, speed: 0, baseSpeed: 0, sf: spec.sf, length: spec.len, radius: spec.wid / 2,
      halfLen: spec.len / 2, px: 0, pz: 0, py: 0, hx: 1, hz: 0, yaw: 0, spin: 0, parked: false,
      stopWait: 0, stopCleared: false, divLane: -1, divIdx: -1, divTake: false, trip: 0, picks: 0, rejoin: false, stopped: 0,
    };
  };

  const makeCyclist = (salt: number): Vehicle => {
    const frame = [0x3dd6c8, 0xe8c14a, 0xd95f3a, 0x5aa9e6][Math.floor(hash(seed, salt, 1, 411) * 4) % 4];
    const jersey = [0x3d7ea6, 0xb04a3a, 0x4b8c5a, 0xb58b2e, 0x6e5aa0][Math.floor(hash(seed, salt, 2, 412) * 5) % 5];
    const skin = [0xd9a47a, 0xa8704e, 0xe0b18c, 0x8a5c3c][Math.floor(hash(seed, salt, 3, 413) * 4) % 4];
    const helmet = [0xf2f4f8, 0xe8c14a, 0xd95f3a][Math.floor(hash(seed, salt, 4, 414) * 3) % 3];
    const bg = ctx.trackGeo(
      coloredGeo(T, [
        { w: 0.72, h: 0.06, d: 0.06, x: 0.02, y: 0.82, z: 0, c: frame, rz: 0.12 },
        { w: 0.6, h: 0.06, d: 0.06, x: 0.16, y: 0.6, z: 0, c: frame, rz: 0.72 },
        { w: 0.46, h: 0.06, d: 0.06, x: -0.18, y: 0.6, z: 0, c: frame, rz: -0.32 },
        { w: 0.12, h: 0.06, d: 0.06, x: -0.32, y: 0.86, z: 0, c: frame },
        { w: 0.06, h: 0.32, d: 0.06, x: 0.42, y: 0.9, z: 0, c: CHROME, rz: -0.28 },
        { w: 0.07, h: 0.07, d: 0.52, x: 0.44, y: 1.05, z: 0, c: CHROME },
        { w: 0.34, h: 0.62, d: 0.36, x: -0.04, y: 1.16, z: 0, c: jersey, rz: -0.55 },
        { w: 0.27, h: 0.28, d: 0.27, x: 0.24, y: 1.5, z: 0, c: skin },
        { w: 0.32, h: 0.16, d: 0.32, x: 0.24, y: 1.65, z: 0, c: helmet },
        { w: 0.5, h: 0.1, d: 0.12, x: 0.16, y: 1.26, z: -0.2, c: jersey, rz: -0.85 },
        { w: 0.5, h: 0.1, d: 0.12, x: 0.16, y: 1.26, z: 0.2, c: jersey, rz: -0.85 },
      ]),
    );
    const g = new T.Group();
    g.add(new T.Mesh(bg, personMat));
    const wheels: THREE.Object3D[] = [];
    for (const wx of [-0.52, 0.52]) {
      const w = new T.Mesh(cycWheelGeo, tireMat);
      w.position.set(wx, 0.32, 0);
      g.add(w);
      wheels.push(w);
    }
    g.visible = false;
    worldRoot.add(g);
    return {
      id: nextId++, kind: "cyclist", group: g, wheels, lane: 0, s: 0, next: -1, turn: null, sharp: 1,
      extraLane: CYCLE_LANE, speed: 0, baseSpeed: 4.6, sf: 1, length: 1.8, radius: 0.35, halfLen: 0.9,
      px: 0, pz: 0, py: 0, hx: 1, hz: 0, yaw: 0, spin: 0, parked: false, stopWait: 0, stopCleared: false,
      divLane: -1, divIdx: -1, divTake: false, trip: 0, picks: 0, rejoin: false, stopped: 0,
    };
  };

  const makePed = (salt: number): Ped => {
    const top = [0x3d7ea6, 0xb04a3a, 0x4b8c5a, 0xb58b2e, 0x6e5aa0, 0x2f6f7a][Math.floor(hash(seed, salt, 1, 401) * 6) % 6];
    const skin = [0xd9a47a, 0xa8704e, 0xe0b18c, 0x8a5c3c][Math.floor(hash(seed, salt, 3, 403) * 4) % 4];
    const hair = 0x1b1d22;
    const bg = ctx.trackGeo(
      coloredGeo(T, [
        { w: 0.38, h: 0.62, d: 0.26, x: 0, y: 1.04, z: 0, c: top },
        { w: 0.26, h: 0.28, d: 0.26, x: 0, y: 1.49, z: 0, c: skin },
        { w: 0.29, h: 0.12, d: 0.29, x: 0, y: 1.66, z: 0, c: hair },
        { w: 0.1, h: 0.5, d: 0.12, x: 0, y: 1.02, z: -0.25, c: top },
        { w: 0.1, h: 0.5, d: 0.12, x: 0, y: 1.02, z: 0.25, c: top },
      ]),
    );
    const g = new T.Group();
    g.add(new T.Mesh(bg, personMat));
    const legs: THREE.Object3D[] = [];
    for (const z of [-0.1, 0.1]) {
      const leg = new T.Mesh(legGeo, legMat);
      leg.position.set(0, 0.72, z);
      g.add(leg);
      legs.push(leg);
    }
    g.visible = false;
    worldRoot.add(g);
    return { id: nextId++, group: g, legs, wx0: 0, wx1: 1, wz0: 0, wz1: 1, perim: 1, perimT: 0, speed: 1.2, phase: 0, px: 0, pz: 0, parked: false };
  };

  /* ---------------------------------------------------------------- population */
  /* Spawn/relocate slots must not start inside a junction box or its exit lane. */
  const sClearOfBoxes = (lane: Lane, s: number, v: Vehicle): boolean => {
    if (lane.closed) return true;
    if (lane.toNode && s > stopLineFor(v, lane) - 4.0) return false;
    if (lane.fromNode && s < JUNCTION_C + 3.5 + v.halfLen) return false;
    return true;
  };
  const placeInitial = (v: Vehicle, freeway: boolean, salt: number): void => {
    for (let attempt = 0; attempt < 140; attempt++) {
      const useFwy = freeway && fwyMainIdx.length > 0;
      const laneIdx = useFwy
        ? pickWeighted(fwyMainIdx, fwyMainCum, hash(seed, salt, attempt, 841))
        : pickWeighted(surfaceIdx, surfaceCum, hash(seed, salt, attempt, 811));
      const lane = lanes[laneIdx];
      if (!useFwy && v.kind === "cyclist" && lane.fwy) continue;
      const pad = 8;
      const s = lane.closed ? pad + hash(seed, salt, attempt, 843) * (lane.length - pad * 2) : 8 + hash(seed, salt, attempt, 843) * (lane.length - 16);
      if (!sClearOfBoxes(lane, s, v)) continue;
      lanePose(lane, s, v.extraLane, tmpPose);
      if (Math.hypot(tmpPose.x - SPAWN.x, tmpPose.z - SPAWN.z) < 16) continue;
      if (!slotFree(v, tmpPose.x, tmpPose.y, tmpPose.z, tmpPose.yaw, v.halfLen, v.radius, v.kind === "cyclist" ? 1.0 : 1.5, laneIdx, s)) continue;
      v.lane = laneIdx;
      v.s = s;
      v.next = -1;
      v.turn = null;
      v.sharp = 1;
      v.stopWait = 0;
      v.stopCleared = false;
      v.divLane = -1;
      v.divIdx = -1;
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
      placeInitial(v, carSalt % 3 === 0, carSalt);
      actors.push(v);
      vehicles.push(v);
      carSalt += 1;
    }
  }
  for (let i = 0; i < CYC_COUNT; i++) {
    const v = makeCyclist(500 + i);
    v.baseSpeed = 4.3 + hash(seed, i, 2, 511) * 1.5;
    placeInitial(v, false, 3000 + i);
    actors.push(v);
    vehicles.push(v);
  }

  /* Pedestrian blocks: every root block group except Jump Yard and the raceway. */
  const pedBlockRects: { gx0: number; gx1: number; gz0: number; gz1: number; dist: number }[] = [];
  {
    const seen = new Set<string>();
    const inset = ROAD_HALF + WALK_W / 2;
    for (let bx = 0; bx < BLOCKS; bx++) {
      for (let bz = 0; bz < BLOCKS; bz++) {
        const g = superblockAt(bx, bz);
        const gx0 = g ? g.bx0 : bx;
        const gx1 = g ? g.bx1 : bx;
        const gz0 = g ? g.bz0 : bz;
        const gz1 = g ? g.bz1 : bz;
        const key = `${gx0},${gz0}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (gx0 !== bx || gz0 !== bz) continue;
        const plan = blockPlan(bx, bz);
        if (plan.kind === "dirt" || plan.kind === "racetrack") continue;
        const mx = (CITY_LINES[gx0] + CITY_LINES[gx1 + 1]) / 2;
        const mz = (CITY_LINES[gz0] + CITY_LINES[gz1 + 1]) / 2;
        const d = Math.hypot(mx - 20, mz) + hash(seed, bx, bz, 601) * 90;
        const _ = inset;
        void _;
        pedBlockRects.push({ gx0, gx1, gz0, gz1, dist: d });
      }
    }
    pedBlockRects.sort((a, b) => a.dist - b.dist);
  }
  const setPedRect = (p: Ped, r: { gx0: number; gx1: number; gz0: number; gz1: number }) => {
    const inset = ROAD_HALF + WALK_W / 2;
    p.wx0 = CITY_LINES[r.gx0] + inset;
    p.wx1 = CITY_LINES[r.gx1 + 1] - inset;
    p.wz0 = CITY_LINES[r.gz0] + inset;
    p.wz1 = CITY_LINES[r.gz1 + 1] - inset;
    p.perim = 2 * (p.wx1 - p.wx0 + (p.wz1 - p.wz0));
  };
  for (let i = 0; i < PED_COUNT; i++) {
    const p = makePed(600 + i);
    setPedRect(p, pedBlockRects[i % pedBlockRects.length]);
    p.perimT = hash(seed, i, 3, 611) * p.perim;
    p.speed = 1.05 + hash(seed, i, 4, 612) * 0.65;
    p.phase = hash(seed, i, 5, 613) * 6.28;
    placePed(p);
    p.group.visible = true;
    peds.push(p);
  }

  /* ---------------------------------------------------------------- position + lane choice */
  function placePed(p: Ped): void {
    const W = p.wx1 - p.wx0;
    const H = p.wz1 - p.wz0;
    const t = p.perimT;
    let x: number;
    let z: number;
    let dx = 1;
    let dz = 0;
    if (t < W) {
      x = p.wx0 + t;
      z = p.wz0;
    } else if (t < W + H) {
      x = p.wx1;
      z = p.wz0 + (t - W);
      dx = 0;
      dz = 1;
    } else if (t < 2 * W + H) {
      x = p.wx1 - (t - W - H);
      z = p.wz1;
      dx = -1;
      dz = 0;
    } else {
      x = p.wx0;
      z = p.wz1 - (t - 2 * W - H);
      dx = 0;
      dz = -1;
    }
    p.px = x;
    p.pz = z;
    p.group.position.set(x, baseHeightAt(x, z) + 0.02, z);
    p.group.rotation.y = yawOfDir(dx, dz);
  }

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
    const opts: { idx: number; w: number; dot: number; tx: number; tz: number; x: number; z: number; y: number }[] = [];
    let total = 0;
    for (const oi of outs) {
      if (oi === lane.index) continue;
      const nl = lanes[oi];
      if (v.kind === "cyclist" && nl.fwy) continue;
      posOnLane(nl, c, tmpB);
      const dot = tmpA.tx * tmpB.tx + tmpA.tz * tmpB.tz;
      if (dot < MAX_TURN_DOT) continue;
      let w = dot > 0.8 ? 1.0 : dot > 0.2 ? 0.42 : 0.28;
      if (v.kind === "cyclist") w = dot > 0.8 ? 1.0 : 0.24;
      else if (isOnRampId(nl.id)) w *= v.rejoin ? 9 : 2.4;
      else if (nl.fwy && nl.ramp) w *= 1.0;
      else if (nl.fwy) w *= 0.8;
      total += w;
      opts.push({ idx: oi, w, dot, tx: tmpB.tx, tz: tmpB.tz, x: tmpB.x, z: tmpB.z, y: tmpB.y });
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
    const p0 = { x: tmpA.x, z: tmpA.z, y: tmpA.y };
    const p2 = { x: chosen.x, z: chosen.z, y: chosen.y };
    const det = tmpA.tx * -chosen.tz + chosen.tx * tmpA.tz;
    let p1x: number;
    let p1z: number;
    if (Math.abs(det) < 0.06) {
      p1x = (p0.x + p2.x) / 2;
      p1z = (p0.z + p2.z) / 2;
    } else {
      const dx = p2.x - p0.x;
      const dz = p2.z - p0.z;
      const u = clamp((-dx * chosen.tz + chosen.tx * dz) / det, -c * 2, c * 4.5);
      p1x = p0.x + tmpA.tx * u;
      p1z = p0.z + tmpA.tz * u;
    }
    const nl = lanes[chosen.idx];
    let sharp = chosen.dot > 0.8 ? 1 : chosen.dot > 0.2 ? 0.66 : 0.5;
    if (v.kind === "car" && nl.fwy && nl.ramp) sharp = Math.min(sharp, 0.72);
    if (isOnRampId(nl.id)) {
      v.rejoin = false;
      if (v.kind === "car") rampEntries += 1;
    }
    v.next = chosen.idx;
    v.sharp = sharp;
    v.turn = { to: chosen.idx, c, p0, p1: { x: p1x, z: p1z, y: (p0.y + p2.y) / 2 }, p2 };
  }

  /** True when another vehicle already occupies this junction box (one clearance at a time). */
  function boxConflict(v: Vehicle, lane: Lane): boolean {
    if (!lane.toNode) return false;
    for (const o of vehicles) {
      if (o.id === v.id || o.parked) continue;
      if (Math.abs(o.py - v.py) > LAYER_SEP) continue;
      const ol = lanes[o.lane];
      if (!lanesShareRoad(lane, ol)) continue;
      let inBox = false;
      if (ol.toNode === lane.toNode) inBox = o.s > stopLineFor(o, ol);
      else if (ol.fromNode === lane.toNode) inBox = o.s < Math.max(JUNCTION_C + 0.5, exitClear[ol.index]) + o.halfLen + 0.5;
      if (!inBox) continue;
      return true;
    }
    return false;
  }

  /** Desired speed: free flow, junction slowdown, signals, stop signs, merge yield and leader. */
  /* Ramp cars committed past their hold point, refreshed once per step. */
  const committedByLane: Vehicle[][] = lanes.map(() => []);
  const mergerZoneS = (l: Lane): number => Math.max((l.mergeHold ?? 0) + 0.4, l.length - mergeMouth(l) - 1);

  function desiredSpeed(v: Vehicle, lane: Lane, now: number, dt: number, activeDiv: number, dAhead: number): number {
    let desired = v.kind === "cyclist" ? v.baseSpeed : lane.speed * v.sf;
    if (v.next >= 0 && v.turn) {
      const toEntry = lane.length - JUNCTION_C - v.s;
      if (toEntry < 32) desired = Math.min(desired, desired * v.sharp);
    }
    if (activeDiv >= 0 && dAhead < 46 && v.divTake) {
      desired = Math.min(desired, lanes[lane.diverges[activeDiv].to].speed);
    }
    /* Following limit from a leader at `gap` metres moving at `leadSpeed`. */
    const followLimit = (gap: number, leadSpeed: number): number => {
      const stand = 1.7;
      if (gap <= stand) return 0;
      const braking = Math.sqrt(2 * 4.0 * Math.max(0, gap - stand + 0.8));
      const match = leadSpeed + Math.max(0, gap - stand - 0.6) * 1.15;
      return Math.min(braking, match);
    };
    /* Ramp merge: the car waits at its hold point (clear of the target lane) until no
       target-lane car will be in the tight strip at the ramp end when this car gets there.
       Target-lane cars then hold before the strip while this car is committed (see below). */
    if (lane.endTransfer && !lane.closed) {
      const rem = lane.length - v.s;
      const holdS = lane.mergeHold ?? Math.max(0, lane.length - (v.halfLen + 4.0));
      if (rem > -0.5 && (rem < 48 || v.s > holdS - 28)) {
        const tgt = lanes[lane.endTransfer.to];
        const atS = lane.endTransfer.atS;
        const tight = mergeTight[lane.index];
        /* Time to the start of the tight strip at this car's acceleration and top speed. */
        const dToStrip = Math.max(0, lane.length - tight - v.s);
        const v0 = Math.max(0, v.speed);
        const vTop = Math.max(v0, lane.speed * v.sf);
        const dAcc = (vTop * vTop - v0 * v0) / (2 * 2.8);
        const tStrip =
          dToStrip <= dAcc
            ? (-v0 + Math.sqrt(v0 * v0 + 2 * 2.8 * dToStrip)) / 2.8
            : (vTop - v0) / 2.8 + (dToStrip - dAcc) / vTop;
        let conflict = false;
        for (const o of vehicles) {
          if (o.id === v.id || o.parked || o.lane !== tgt.index) continue;
          let delta = o.s - atS;
          if (tgt.closed) delta = ((((delta + tgt.length / 2) % tgt.length) + tgt.length) % tgt.length) - tgt.length / 2;
          let pred = delta + o.speed * tStrip;
          if (tgt.closed) pred = ((((pred + tgt.length / 2) % tgt.length) + tgt.length) % tgt.length) - tgt.length / 2;
          const L = (v.length + o.length) * 0.5 + 1.2;
          if (pred > -tight - L && pred < L + 1.5) {
            conflict = true;
            break;
          }
        }
        if (conflict && holdS - v.s > -0.5) {
          /* Brake to the hold point; a small step overshoot keeps holding instead of locking
             the yield off and creeping into the merge zone beside a mainline car. */
          const limit = Math.sqrt(2 * 3.0 * Math.max(0, holdS - v.s));
          if (limit < desired) desired = limit;
        }
      }
    }
    /* Target-lane traffic holds before the tight strip while a ramp car is committed past
       its hold point, so the two are never side by side in the strip. A car already past
       its stop point carries on and clears the strip. */
    if (committedByLane[lane.index].length > 0) {
      for (const o of committedByLane[lane.index]) {
        const src = lanes[o.lane];
        const atS = src.endTransfer ? src.endTransfer.atS : 0;
        let d = atS - v.s;
        if (lane.closed) d = ((((d + lane.length / 2) % lane.length) + lane.length) % lane.length) - lane.length / 2;
        const stopD = mergeTight[src.index] + (v.length + o.length) * 0.5 + 1.2 + v.halfLen + 2.0;
        const gap = d - stopD;
        if (gap > 0) {
          const lim = followLimit(gap, 0);
          if (lim < desired) desired = lim;
        }
      }
    }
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
    if (lane.toNode) {
      const stopLine = stopLineFor(v, lane);
      const stopS = stopLine - 0.4;
      if (lane.fwy && v.s < stopLine) {
        const cap = Math.sqrt(81 + 6.4 * Math.max(0, stopLine - v.s));
        desired = Math.min(desired, cap);
      }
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
          for (const o of vehicles) {
            if (o.id === v.id || o.parked || o.lane !== v.next) continue;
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
    /* Leaders: same lane (tailgating gap) and a forward cone for turn curves/merges. */
    for (const o of vehicles) {
      if (o.id === v.id || o.parked) continue;
      if (Math.abs(o.py - v.py) > LAYER_SEP) continue;
      if (o.lane === v.lane) {
        let gapAlong = o.s - v.s;
        if (lane.closed) gapAlong = ((gapAlong % lane.length) + lane.length) % lane.length;
        if (gapAlong > 0 && gapAlong < 26 + v.length + v.speed * 1.8) {
          if (Math.abs(o.extraLane - v.extraLane) <= 1.35) {
            const gap = gapAlong - (v.length + o.length) * 0.5;
            const lim = followLimit(gap, o.speed);
            if (lim < desired) desired = lim;
          }
        }
      }
      /* Forward cone only for vehicles sharing our path (same lane, turn target, or merge
         area). Crossing traffic waiting at other stop lines must not read as a leader. */
      if (o.lane !== v.lane && !(v.turn && o.lane === v.turn.to) && !lane.endTransfer) continue;
      if (!lanesMeet(lane, v.s, lanes[o.lane], o.s)) continue;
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
  const targetFor = (total: number) => Math.max(0, Math.min(total, Math.round(total * density)));

  const resetLane = (v: Vehicle, to: number, s: number, speed: number, via: LaneVia = "spawn"): void => {
    const from = lanes[v.lane];
    const target = lanes[to];
    if (via !== "spawn" && to !== v.lane && (target.ramp || from.ramp)) {
      if (target.ramp) {
        const a = rampAudit.get(target.id);
        if (a) {
          a.entered += 1;
          /* Ramps enter only by diverging from their mainline lane, or (on-ramps only) by
             leaving the surface node their `fromNode` names. "turn" is the node-pickup
             curve a car takes onto the lane in `v.next`. */
          const ok =
            via === "div"
              ? target.divergesFrom === from.id
              : via === "node" || via === "turn"
                ? !target.divergesFrom && target.fromNode !== null && target.fromNode === from.toNode
                : false;
          if (!ok) {
            a.wrong += 1;
            wrongWay += 1;
          }
        }
      }
      if (from.ramp) {
        const a = rampAudit.get(from.id);
        if (a) {
          a.left += 1;
          const ok =
            via === "transfer"
              ? from.mergesInto === target.id
              : via === "node" || via === "turn"
                ? !from.mergesInto || from.mergesInto === target.id
                : false;
          if (!ok) {
            a.wrong += 1;
            wrongWay += 1;
          }
        }
      }
    }
    v.lane = to;
    v.s = s;
    v.next = -1;
    v.turn = null;
    v.sharp = 1;
    v.stopCleared = false;
    v.stopWait = 0;
    v.divLane = -1;
    v.divIdx = -1;
    v.speed = speed;
  };

  function stepVehicle(v: Vehicle, dt: number, now: number): void {
    const lane = lanes[v.lane];
    if (!v.turn && lane.toNode && v.next < 0 && v.s >= lane.length - JUNCTION_C - 13) pickNext(v, lane);
    let activeDiv = -1;
    let dAhead = Infinity;
    for (let i = 0; i < lane.diverges.length; i++) {
      const d = lane.closed
        ? (((lane.diverges[i].atS - v.s) % lane.length) + lane.length) % lane.length
        : lane.diverges[i].atS - v.s;
      if (d > 0.001 && d < dAhead) {
        dAhead = d;
        activeDiv = i;
      }
    }
    if (activeDiv >= 0 && dAhead < 46) {
      if (v.divLane !== v.lane || v.divIdx !== activeDiv) {
        v.divLane = v.lane;
        v.divIdx = activeDiv;
        const rampLane = lanes[lane.diverges[activeDiv].to];
        const link = rampLane.id.startsWith("ie-") || rampLane.id.startsWith("iw-");
        const chance = v.kind === "cyclist" ? 0 : link ? 0.3 : 0.13;
        v.divTake = hash(seed, v.id, v.trip * 11 + activeDiv, 913) < chance;
      }
    }
    const desired = desiredSpeed(v, lane, now, dt, activeDiv, dAhead);
    const rate = desired > v.speed ? 2.8 : 7.2;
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
    if (lane.closed) {
      if (activeDiv >= 0 && v.divTake && v.divIdx === activeDiv) {
        const div = lane.diverges[activeDiv];
        const d0 = (((div.atS - oldS) % lane.length) + lane.length) % lane.length;
        if (d0 <= stepLen + 0.001) {
          const target = lanes[div.to];
          const ns = Math.max(0, stepLen - d0);
          if (poseClear(v, target, ns, null, v.extraLane)) {
            resetLane(v, div.to, ns, target.speed);
            if (target.id.includes("-off")) {
              v.rejoin = true;
              offExits += 1;
            }
            v.trip += 1;
          } else {
            holdAt(div.atS - 0.35);
          }
          handled = true;
        }
      }
      if (!handled) {
        let ns = v.s;
        let wraps = false;
        if (ns >= lane.length) {
          ns -= lane.length;
          wraps = true;
        }
        if (!poseClear(v, lane, ns, null, v.extraLane)) {
          if (wraps) {
            holdAt(Math.min(oldS, lane.length - 0.2));
          } else {
            let lo = 0;
            let hi = Math.max(0, v.s - oldS);
            for (let it = 0; it < 7; it++) {
              const mid = (lo + hi) / 2;
              if (poseClear(v, lane, oldS + mid, null, v.extraLane)) lo = mid;
              else hi = mid;
            }
            v.s = oldS + lo;
            v.speed = 0;
            handled = true;
          }
        } else {
          v.s = ns;
          handled = true;
        }
      }
    } else {
      /* Atomic junction entry: never cross the stop line while the box conflicts. */
      if (lane.toNode) {
        const stopLine = stopLineFor(v, lane);
        if (oldS < stopLine && v.s >= stopLine && boxConflict(v, lane)) {
          holdAt(stopLine - 0.2);
        }
      }
      if (!handled && activeDiv >= 0 && v.divTake && v.divIdx === activeDiv) {
        const div = lane.diverges[activeDiv];
        if (oldS < div.atS && v.s >= div.atS) {
          const target = lanes[div.to];
          const ns = Math.max(0, v.s - div.atS);
          if (poseClear(v, target, ns, null, v.extraLane)) {
            resetLane(v, div.to, ns, target.speed);
            if (target.id.includes("-off")) {
              v.rejoin = true;
              offExits += 1;
            }
            v.trip += 1;
          } else {
            holdAt(div.atS - 0.35);
          }
          handled = true;
        }
      }
      if (!handled) {
        const endS = lane.length + (v.turn ? v.turn.c : 0);
        if (v.s >= endS) {
          const over = v.s - endS;
          if (v.turn) {
            const to = v.turn.to;
            const c = v.turn.c;
            if (poseClear(v, lanes[to], c + over, null, v.extraLane)) {
              const wasFwy = lane.fwy;
              resetLane(v, to, c + over, v.speed);
              if (wasFwy) {
                v.rejoin = true;
                offExits += 1;
              }
            } else {
              holdAt(endS - 0.25);
            }
            handled = true;
          } else if (lane.endTransfer) {
            const to = lane.endTransfer.to;
            const ns = lane.endTransfer.atS + over;
            if (poseClear(v, lanes[to], ns, null, v.extraLane)) {
              resetLane(v, to, ns, v.speed, "transfer");
              v.trip += 1;
            } else {
              holdAt(lane.mergeHold ?? Math.max(0, lane.length - (v.halfLen + 4.0)));
            }
            handled = true;
          } else if (lane.toNode) {
            if (v.next < 0) pickNext(v, lane);
            if (v.next >= 0) {
              const to = v.next;
              const nl = lanes[to];
              const ns = JUNCTION_C + over;
              if (poseClear(v, nl, ns, null, v.extraLane)) {
                const wasFwy = lane.fwy;
                resetLane(v, to, ns, Math.min(v.speed, nl.fwy ? nl.speed : v.speed));
                if (wasFwy) {
                  v.rejoin = true;
                  offExits += 1;
                }
              } else {
                holdAt(lane.length - 0.25);
              }
            } else {
              v.s = lane.length;
              v.speed = 0;
            }
            handled = true;
          } else {
            v.s = lane.length;
            v.speed = 0;
            handled = true;
          }
        }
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
    if (v.kind === "cyclist") for (const w of v.wheels) w.rotation.z = -v.spin / 0.31;
  }
  const relocateVehicle = (v: Vehicle, px: number, pz: number): boolean => {
    for (let attempt = 0; attempt < 120; attempt++) {
      const useFwy =
        v.kind === "car" && fwyMainIdx.length > 0 && v.sf >= 0.8 && hash(seed, v.id * 7 + attempt, 31, 851) < 0.42;
      const laneIdx = useFwy
        ? pickWeighted(fwyMainIdx, fwyMainCum, hash(seed, v.id, attempt, 852))
        : pickWeighted(surfaceIdx, surfaceCum, hash(seed, v.id, attempt, 853));
      const lane = lanes[laneIdx];
      const s = 8 + hash(seed, v.id, attempt, 854) * (lane.length - 16);
      if (!sClearOfBoxes(lane, s, v)) continue;
      lanePose(lane, s, v.extraLane, tmpPose);
      const d = Math.hypot(tmpPose.x - px, tmpPose.z - pz);
      if (d < 210 || d > 390) continue;
      if (!slotFree(v, tmpPose.x, tmpPose.y, tmpPose.z, tmpPose.yaw, v.halfLen, v.radius, v.kind === "cyclist" ? 1.2 : 1.8, laneIdx, s)) continue;
      const sp = v.kind === "cyclist" ? v.baseSpeed : lane.speed * v.sf;
      resetLane(v, laneIdx, s, sp);
      v.parked = false;
      v.rejoin = false;
      v.trip += 1;
      computePos(v);
      return true;
    }
    return false;
  };

  const relocatePed = (p: Ped, px: number, pz: number): boolean => {
    const inset = ROAD_HALF + WALK_W / 2;
    for (let attempt = 0; attempt < 28; attempt++) {
      const r = pedBlockRects[Math.floor(hash(seed, p.id, attempt, 831) * pedBlockRects.length) % pedBlockRects.length];
      const wx0 = CITY_LINES[r.gx0] + inset;
      const wx1 = CITY_LINES[r.gx1 + 1] - inset;
      const wz0 = CITY_LINES[r.gz0] + inset;
      const wz1 = CITY_LINES[r.gz1 + 1] - inset;
      const d = Math.hypot((wx0 + wx1) / 2 - px, (wz0 + wz1) / 2 - pz);
      if (d < 135 || d > 330) continue;
      p.wx0 = wx0;
      p.wx1 = wx1;
      p.wz0 = wz0;
      p.wz1 = wz1;
      p.perim = 2 * (wx1 - wx0 + (wz1 - wz0));
      p.perimT = hash(seed, p.id, attempt, 833) * p.perim;
      placePed(p);
      return true;
    }
    return false;
  };

  const step = (now: number, px: number, pz: number): void => {
    const dt = Number.isNaN(lastNow) ? 0 : clamp(now - lastNow, 0, 0.05);
    lastNow = now;
    if (dt > 0) {
      for (const arr of committedByLane) arr.length = 0;
      for (const arr of carsByLane) arr.length = 0;
      for (const v of vehicles) {
        if (v.parked) continue;
        carsByLane[v.lane].push(v);
        const l = lanes[v.lane];
        if (l.endTransfer) {
          const holdS = l.mergeHold ?? Math.max(0, l.length - (v.halfLen + 4.0));
          if (v.s > holdS + 0.4 && v.s < l.length) committedByLane[l.endTransfer.to].push(v);
        }
      }
      for (const p of peds) {
        if (p.parked) continue;
        p.perimT = (p.perimT + p.speed * dt) % p.perim;
        placePed(p);
        const t = now * p.speed * 2.6 + p.phase;
        const swing = Math.sin(t) * 0.55;
        if (p.legs[0]) p.legs[0].rotation.z = swing;
        if (p.legs[1]) p.legs[1].rotation.z = -swing;
      }
      for (const v of vehicles) {
        if (v.parked) continue;
        stepVehicle(v, dt, now);
      }
      for (const v of vehicles) {
        if (v.parked) continue;
        if (Math.hypot(v.px - px, v.pz - pz) > RECYCLE_CAR) relocateVehicle(v, px, pz);
      }
      for (const p of peds) {
        if (p.parked) continue;
        if (Math.hypot(p.px - px, p.pz - pz) > RECYCLE_PED) relocatePed(p, px, pz);
      }
    }

    /* Density: park or wake actors only far from the player. */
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
          .filter((a) => !a.parked && Math.hypot(a.px - px, a.pz - pz) > PARK_MIN_DIST)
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
    parkFar(
      peds,
      targetFor(PED_COUNT),
      (a, on) => (a.group.visible = on),
      (a) => relocatePed(a, px, pz),
    );
  };

  const near = (x: number, z: number, r: number): TrafficNear[] => {
    const out: TrafficNear[] = [];
    for (const a of vehicles) {
      if (a.parked) continue;
      const dx = a.px - x;
      const dz = a.pz - z;
      if (Math.abs(dx) > r + a.halfLen + 1 || Math.abs(dz) > r + a.halfLen + 1) continue;
      if (dx * dx + dz * dz > (r + a.halfLen) * (r + a.halfLen)) continue;
      const item = {
        id: a.id,
        kind: a.kind,
        x: a.px,
        z: a.pz,
        y: a.py,
        yaw: a.yaw,
        speed: a.speed,
        radius: a.radius,
        halfLen: a.halfLen,
        vx: a.hx * a.speed,
        vz: a.hz * a.speed,
        lane: a.lane,
        laneId: lanes[a.lane].id,
        laneS: a.s,
      };
      out.push(item as TrafficNear);
    }
    return out;
  };

  const shareLayer = (a: TrafficNear, b: TrafficNear): boolean => {
    const ae = a as TrafficNear & { lane?: number; laneS?: number };
    const be = b as TrafficNear & { lane?: number; laneS?: number };
    if (ae.lane === undefined || be.lane === undefined) return true;
    return lanesMeet(lanes[ae.lane], ae.laneS ?? 0, lanes[be.lane], be.laneS ?? 0);
  };


  const counts = (): TrafficCounts => {
    const c: TrafficCounts = { peds: 0, cyclists: 0, cars: 0 };
    for (const a of vehicles) {
      if (a.parked) continue;
      if (a.kind === "cyclist") c.cyclists += 1;
      else c.cars += 1;
    }
    for (const p of peds) if (!p.parked) c.peds += 1;
    return c;
  };

  const debug = (): TrafficDebug => {
    const byVariant: Record<string, number> = {};
    let movingCars = 0;
    let onFreeway = 0;
    let onRamps = 0;
    let onStreets = 0;
    let cyclists = 0;
    let parked = 0;
    let pedsOn = 0;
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
      const lane = lanes[a.lane];
      if (lane.ramp) onRamps += 1;
      else if (lane.fwy) onFreeway += 1;
      else onStreets += 1;
    }
    for (const p of peds) {
      if (p.parked) parked += 1;
      else pedsOn += 1;
    }
    let surfaceLanes = 0;
    let freewayLanes = 0;
    let rampLanes = 0;
    for (const l of lanes) {
      if (l.ramp) rampLanes += 1;
      else if (l.fwy) freewayLanes += 1;
      else surfaceLanes += 1;
    }
    return {
      lanes: lanes.length,
      surfaceLanes,
      freewayLanes,
      rampLanes,
      deadEndLanes,
      movingCars,
      byVariant,
      onFreeway,
      onRamps,
      onStreets,
      cyclists,
      peds: pedsOn,
      parked,
      rampEntries,
      offExits,
      stoppedLong,
      stuckSamples,
      rampUse: Object.fromEntries(Array.from(rampAudit, ([id, a]) => [id, { ...a }])),
      mergeInfo: Object.fromEntries(
        lanes
          .filter((l) => l.endTransfer)
          .map((l) => [
            l.id,
            {
              len: +l.length.toFixed(1),
              hold: +(l.mergeHold ?? 0).toFixed(1),
              mouth: +mergeMouth(l).toFixed(1),
              zone: +mergerZoneS(l).toFixed(1),
            },
          ]),
      ),
      wrongWay,
    };
  };

  const setDensity = (scale: number) => {
    density = clamp(Number.isFinite(scale) ? scale : 1, 0, 1);
  };

  const clear = () => {
    actors.length = 0;
    vehicles.length = 0;
    peds.length = 0;
  };

  return { step, near, shareLayer, counts, setDensity, clear, debug };
}
