/**
 * The obstacle course: one closed dirt lap described as straights and arcs, with a height
 * at every point. No three.js here, so scripts/ride/check_course.ts can ride it in Node.
 *
 * Same axes as the ride: yaw 0 faces -z and right turns are positive.
 */
export const HALF_WIDTH = 3.6;
/** The dirt slopes back to the grass over this much beyond the edge. */
export const SKIRT = 0.9;

interface Piece {
  /** Straight length, or arc angle in degrees (right positive) with its radius. */
  len?: number;
  turn?: number;
  r?: number;
  /** Solved so the lap closes. */
  solve?: "z" | "x";
  name?: string;
}

const PIECES: Piece[] = [
  { len: 56, name: "start" },
  { turn: 90, r: 11 },
  { len: 40, name: "table" },
  { turn: 180, r: 7.2 },
  { len: 32, name: "whoops" },
  { turn: -180, r: 7.2 },
  { len: 5 },
  { turn: 42, r: 9 },
  { turn: -84, r: 9 },
  { turn: 42, r: 9 },
  { len: 14 },
  { turn: 90, r: 8 },
  { len: 0, solve: "z", name: "gap" },
  { turn: 90, r: 8 },
  { len: 0, solve: "x", name: "slalom" },
  { turn: 90, r: 9 },
  { len: 16, name: "finish" },
];

export interface Segment {
  s0: number;
  len: number;
  x: number;
  z: number;
  yaw: number;
  /** Signed radius, 0 for a straight. Right turns positive. */
  r: number;
  name?: string;
}

function lay(pieces: Piece[]): { segs: Segment[]; x: number; z: number; total: number } {
  const segs: Segment[] = [];
  let x = 0;
  let z = 0;
  let yaw = 0;
  let s = 0;
  for (const p of pieces) {
    if (p.turn) {
      const a = (p.turn * Math.PI) / 180;
      const r = Math.sign(a) * (p.r ?? 8);
      const len = Math.abs(a * r);
      segs.push({ s0: s, len, x, z, yaw, r });
      /* Centre is to the right of travel for a right turn. */
      const cx = x + Math.cos(yaw) * r;
      const cz = z + Math.sin(yaw) * r;
      yaw += a;
      x = cx - Math.cos(yaw) * r;
      z = cz - Math.sin(yaw) * r;
      s += len;
    } else {
      const len = p.len ?? 0;
      segs.push({ s0: s, len, x, z, yaw, r: 0, name: p.name });
      x += Math.sin(yaw) * len;
      z -= Math.cos(yaw) * len;
      s += len;
    }
  }
  return { segs, x, z, total: s };
}

/* The south and west straights take whatever length closes the lap. */
const open = lay(PIECES);
const CLOSED = lay(PIECES.map((p) => (p.solve === "z" ? { ...p, len: -open.z } : p.solve === "x" ? { ...p, len: open.x } : p)));

export const SEGMENTS = CLOSED.segs;
export const LAP = CLOSED.total;

const at = (name: string): number => {
  const seg = SEGMENTS.find((q) => q.name === name);
  if (!seg) throw new Error(`course has no straight called ${name}`);
  return seg.s0;
};
const lenOf = (name: string): number => SEGMENTS.find((q) => q.name === name)?.len ?? 0;

/* ---------------------------------------------------------------- obstacles in the dirt */

/** Height keys along the lap, joined by straight lines. Equal `s` makes a clean lip. */
type Profile = [number, number][];
const T0 = at("table") + 9;
const G0 = at("gap") + 7;
const K0 = at("start") + 28;
const S0 = at("slalom");

const PROFILES: { profile: Profile; wood: [number, number] }[] = [
  /* Kicker on the opening straight, landing on the flat. */
  { profile: [[K0, 0], [K0 + 2.4, 0.38], [K0 + 4.5, 1.25], [K0 + 4.5, 0]], wood: [K0, K0 + 4.5] },
  /* Tabletop: clear the deck or land on it. */
  { profile: [[T0, 0], [T0 + 3, 0.65], [T0 + 5.5, 1.9], [T0 + 5.5, 1.45], [T0 + 12, 1.45], [T0 + 18, 0]], wood: [T0, T0 + 5.5] },
  /* Gap jump: short of it, the bike drops in and climbs out. */
  { profile: [[G0, 0], [G0 + 3.3, 0.7], [G0 + 6, 2.05], [G0 + 6, 0], [G0 + 9.5, 0], [G0 + 11.5, 1.1], [G0 + 13, 1.1], [G0 + 19, 0]], wood: [G0, G0 + 6] },
];
export const RAMP_FACES = PROFILES.map((p) => p.wood);

const W0 = at("whoops") + 4;
const WHOOPS = 6;
const WHOOP_LEN = 4;

/** Every s where the surface folds, so the drawn mesh has an edge exactly there. */
export const FOLDS = PROFILES.flatMap((p) => p.profile.map((k) => k[0]));

function profileAt(s: number): number {
  for (const { profile: p } of PROFILES) {
    if (s < p[0][0] || s > p[p.length - 1][0]) continue;
    for (let i = 1; i < p.length; i++) {
      if (s <= p[i][0] && p[i][0] > p[i - 1][0]) {
        const t = (s - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
        return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * Math.max(0, t);
      }
    }
  }
  const w = s - W0;
  if (w > 0 && w < WHOOPS * WHOOP_LEN) return 0.21 * (1 - Math.cos((w / WHOOP_LEN) * Math.PI * 2));
  return 0;
}

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** Banked outside edge through the turns, eased in and out along the arc. */
function bermAt(s: number, d: number): number {
  for (const g of SEGMENTS) {
    if (!g.r || Math.abs(g.r) > 11.5 || s < g.s0 || s > g.s0 + g.len) continue;
    const outside = -Math.sign(g.r) * d;
    const ease = smooth(Math.min(s - g.s0, g.s0 + g.len - s) / 4);
    return 0.95 * ease * Math.pow(Math.max(0, (outside - 0.8) / (HALF_WIDTH - 0.8)), 1.7);
  }
  return 0;
}

export function heightOn(s: number, d: number): number {
  const edge = Math.abs(d) - HALF_WIDTH;
  if (edge >= SKIRT) return 0;
  const on = 0.06 + profileAt(s) + bermAt(s, Math.sign(d) * Math.min(HALF_WIDTH, Math.abs(d)));
  return edge <= 0 ? on : on * (1 - smooth(edge / SKIRT));
}

/* ---------------------------------------------------------------- positions */

export interface TrackPoint {
  s: number;
  /** Metres right of the centre line. */
  d: number;
}

/** World position of (s, d), and the travel direction there. */
export function pointAt(sRaw: number, d = 0): { x: number; z: number; yaw: number } {
  const s = ((sRaw % LAP) + LAP) % LAP;
  const g = SEGMENTS.find((q) => s <= q.s0 + q.len) ?? SEGMENTS[SEGMENTS.length - 1];
  const u = s - g.s0;
  if (!g.r) {
    const x = g.x + Math.sin(g.yaw) * u + Math.cos(g.yaw) * d;
    const z = g.z - Math.cos(g.yaw) * u + Math.sin(g.yaw) * d;
    return { x, z, yaw: g.yaw };
  }
  const yaw = g.yaw + u / g.r;
  const cx = g.x + Math.cos(g.yaw) * g.r;
  const cz = g.z + Math.sin(g.yaw) * g.r;
  return { x: cx - Math.cos(yaw) * (g.r - d), z: cz - Math.sin(yaw) * (g.r - d), yaw };
}

/** Closest place on the lap to a world point. */
export function locate(x: number, z: number): TrackPoint {
  let best: TrackPoint = { s: 0, d: Infinity };
  for (const g of SEGMENTS) {
    let s: number;
    let d: number;
    if (!g.r) {
      const dx = x - g.x;
      const dz = z - g.z;
      const u = dx * Math.sin(g.yaw) - dz * Math.cos(g.yaw);
      if (u < 0 || u > g.len) continue;
      s = g.s0 + u;
      d = dx * Math.cos(g.yaw) + dz * Math.sin(g.yaw);
    } else {
      const cx = g.x + Math.cos(g.yaw) * g.r;
      const cz = g.z + Math.sin(g.yaw) * g.r;
      const sign = Math.sign(g.r);
      /* Heading whose centre-line point lies on the ray from the centre to (x, z). */
      const yaw = Math.atan2(-(z - cz) * sign, -(x - cx) * sign);
      let turn = (yaw - g.yaw) * sign;
      turn = ((turn % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const u = turn * Math.abs(g.r);
      if (u > g.len) continue;
      s = g.s0 + u;
      d = sign * (Math.abs(g.r) - Math.hypot(x - cx, z - cz));
    }
    if (Math.abs(d) < Math.abs(best.d)) best = { s, d };
  }
  return best;
}

export const courseHeight = (x: number, z: number): number => {
  const p = locate(x, z);
  return heightOn(p.s, p.d);
};
export const onTrack = (x: number, z: number): boolean => Math.abs(locate(x, z).d) <= HALF_WIDTH + 0.4;

/* ---------------------------------------------------------------- gates and solid things */

/** The lap starts and ends at s = 0. Gates must be taken in order. */
export const GATES: number[] = [
  at("start") + lenOf("start") - 3,
  at("table") + lenOf("table") - 4,
  at("whoops") + lenOf("whoops") - 2,
  at("gap") - 8 * (Math.PI / 2) - 5,
  at("gap") + lenOf("gap") - 5,
  at("slalom") + lenOf("slalom") - 4,
];

export interface Solid {
  x: number;
  z: number;
  r: number;
  h: number;
  kind: "bale" | "drum" | "tires";
  yaw: number;
}

export const SOLIDS: Solid[] = (() => {
  const out: Solid[] = [];
  const put = (kind: Solid["kind"], s: number, d: number) => {
    const p = pointAt(s, d);
    /* Never on another part of the lap. */
    const here = locate(p.x, p.z);
    if (kind !== "drum" && Math.abs(here.d) < HALF_WIDTH + SKIRT) return;
    out.push({ x: p.x, z: p.z, yaw: p.yaw, kind, r: kind === "bale" ? 0.62 : kind === "drum" ? 0.32 : 0.5, h: kind === "tires" ? 0.95 : 0.9 });
  };
  for (const g of SEGMENTS) {
    if (!g.r) continue;
    const out1 = -Math.sign(g.r) * (HALF_WIDTH + SKIRT + 0.75);
    const step = (1.35 * Math.abs(g.r)) / (Math.abs(g.r) + HALF_WIDTH + SKIRT + 0.75);
    for (let u = 0.5; u < g.len; u += step) put("bale", g.s0 + u, out1);
    if (Math.abs(g.r) > 6) put("tires", g.s0 + g.len / 2, Math.sign(g.r) * (HALF_WIDTH + SKIRT + 0.6));
  }
  /* Slalom: weave between the drums. */
  const n = 4;
  const span = lenOf("slalom") - 16;
  for (let i = 0; i < n; i++) put("drum", S0 + 5 + (i * span) / (n - 1), i % 2 ? -0.75 : 0.75);
  return out;
})();

export const BOUNDS = (() => {
  let minX = 0;
  let maxX = 0;
  let minZ = 0;
  let maxZ = 0;
  for (let s = 0; s < LAP; s += 1) {
    const p = pointAt(s);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const pad = 13;
  return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
})();

export const START = pointAt(-3);

/** Off the dirt the wheels plow: extra slowing, m/s^2, down to a crawl you can still steer. */
export const GRASS_DRAG = 11;
export const GRASS_SPEED = 4.5;

/* ---------------------------------------------------------------- the clock */

export type RunPhase = "count" | "run" | "done";

export interface Run {
  phase: RunPhase;
  /** Seconds left on the 3-2-1. */
  count: number;
  time: number;
  /** Next gate to take; GATES.length means the finish line. */
  next: number;
  splits: number[];
}

export const newRun = (): Run => ({ phase: "count", count: 3, time: 0, next: 0, splits: [] });

/** Advance the clock and gates. Returns what just happened, if anything. */
export function stepRun(run: Run, x: number, z: number, dt: number): "go" | "gate" | "finish" | "missed" | null {
  if (run.phase === "done") return null;
  if (run.phase === "count") {
    run.count -= dt;
    if (run.count > 0) return null;
    run.phase = "run";
    return "go";
  }
  run.time += dt;
  const p = locate(x, z);
  if (Math.abs(p.d) > HALF_WIDTH + 1) return null;
  const near = (gate: number) => {
    const gap = Math.abs(p.s - gate);
    return Math.min(gap, LAP - gap) < 2.2;
  };
  if (run.next === GATES.length) {
    if (p.s > LAP / 2 || p.s > 3) return null;
    run.phase = "done";
    run.splits.push(run.time);
    return "finish";
  }
  if (near(GATES[run.next])) {
    run.next += 1;
    run.splits.push(run.time);
    return "gate";
  }
  return run.next + 1 < GATES.length && near(GATES[run.next + 1]) ? "missed" : null;
}
