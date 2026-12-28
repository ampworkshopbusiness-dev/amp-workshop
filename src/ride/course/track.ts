/**
 * A closed lap described as straights and arcs, and the race clock that runs on it. Both tracks are
 * built from this: the dirt race and the circuit. No three.js here, so the checks can ride them in Node.
 *
 * Same axes as the ride: yaw 0 faces -z and right turns are positive.
 */
export interface Piece {
  /** Straight length, or arc angle in degrees (right positive) with its radius. */
  len?: number;
  turn?: number;
  r?: number;
  /** Solved so the lap closes. */
  solve?: boolean;
  name?: string;
}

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

export function lay(pieces: Piece[]): { segs: Segment[]; x: number; z: number; total: number } {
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

/** The two straights marked `solve` take whatever length closes the lap. */
export function closeLap(pieces: Piece[]): ReturnType<typeof lay> {
  const open = lay(pieces.map((p) => (p.solve ? { ...p, len: 0 } : p)));
  const [a, b] = pieces.flatMap((p, i) => (p.solve ? [open.segs[i].yaw] : []));
  const [ax, az, bx, bz] = [Math.sin(a), -Math.cos(a), Math.sin(b), -Math.cos(b)];
  const det = ax * bz - bx * az;
  const lens = [(-open.x * bz + bx * open.z) / det, (-ax * open.z + open.x * az) / det];
  return lay(pieces.map((p) => (p.solve ? { ...p, len: lens.shift() } : p)));
}

export interface TrackPoint {
  s: number;
  /** Metres right of the centre line. */
  d: number;
}

export type RunPhase = "count" | "run" | "done";

export interface Run {
  phase: RunPhase;
  /** Seconds left on the 3-2-1. */
  count: number;
  time: number;
  /** Next gate to take; GATES.length means the finish line. */
  next: number;
  /** Clock at each gate of this lap, counted from the start of the lap. */
  splits: number[];
  /** Laps in the race, the one being ridden (0 is the first), when it began, and the finished ones. */
  laps: number;
  lap: number;
  lapFrom: number;
  lapTimes: number[];
}

export const newRun = (laps = 1): Run => ({ phase: "count", count: 3, time: 0, next: 0, splits: [], laps, lap: 0, lapFrom: 0, lapTimes: [] });


export interface Solid {
  x: number;
  z: number;
  r: number;
  h: number;
  kind: "bale" | "drum" | "tires";
  yaw: number;
}

export interface TrackSpec {
  id: "dirt" | "circuit" | "serpent" | "needle";
  pieces: Piece[];
  half: number;
  /** The surface slopes back to the grass over this much beyond the edge. */
  skirt: number;
  /** Height of the riding surface. */
  height: (s: number, d: number, segments: Segment[]) => number;
  /** Straights with a timing gate near their end, in order. */
  gates: string[];
  /** Room between the lap and the edge of the map. */
  pad: number;
  /** Off the track the wheels plow: extra slowing, m/s^2, down to a speed you can still steer. */
  drag: number;
  crawl: number;
  /** How far past the edge still counts as the track. */
  kerb?: number;
  /** Sideways grip that limits a corner, m/s^2, for tracks where it does. */
  side?: number;
  /** How much quicker brakes heat up here, and the bite lost once they fade. */
  brakes?: { heat: number; fade: number };
}

export function createTrack(o: TrackSpec) {
  const { segs: SEGMENTS, total: LAP } = closeLap(o.pieces);
  const HALF_WIDTH = o.half;
  const at = (name: string): number => {
    const seg = SEGMENTS.find((q) => q.name === name);
    if (!seg) throw new Error(`track has no straight called ${name}`);
    return seg.s0;
  };
  const lenOf = (name: string): number => SEGMENTS.find((q) => q.name === name)?.len ?? 0;
  const heightOn = (s: number, d: number): number => o.height(s, d, SEGMENTS);

  /** World position of (s, d), and the travel direction there. */
  function pointAt(sRaw: number, d = 0): { x: number; z: number; yaw: number } {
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
  function locate(x: number, z: number): TrackPoint {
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

  const courseHeight = (x: number, z: number): number => {
    const p = locate(x, z);
    return heightOn(p.s, p.d);
  };
  const onTrack = (x: number, z: number): boolean => Math.abs(locate(x, z).d) <= HALF_WIDTH + (o.kerb ?? 0.4);

  /** The lap starts and ends at s = 0. Gates must be taken in order. */
  const GATES: number[] = o.gates.map((name) => at(name) + lenOf(name) - 3);

  const BOUNDS = (() => {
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
    const pad = o.pad;
    return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  })();

  /** Advance the clock and gates. Returns what just happened, if anything. */
  function stepRun(run: Run, x: number, z: number, dt: number): "go" | "gate" | "lap" | "finish" | null {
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
      run.splits.push(run.time - run.lapFrom);
      run.lapTimes.push(run.time - run.lapFrom);
      if (run.lapTimes.length >= run.laps) {
        run.phase = "done";
        return "finish";
      }
      run.lap += 1;
      run.lapFrom = run.time;
      run.next = 0;
      return "lap";
    }
    if (near(GATES[run.next])) {
      if (!run.next) run.splits = [];
      run.next += 1;
      run.splits.push(run.time - run.lapFrom);
      return "gate";
    }
    return null;
  }

  /** The next gate is behind the bike: ridden past, or cut round. */
  function passed(run: Run, x: number, z: number): boolean {
    if (run.phase !== "run" || run.next >= GATES.length) return false;
    const by = (((locate(x, z).s - GATES[run.next] + LAP / 2) % LAP) + LAP) % LAP - LAP / 2;
    return by > 6 && by < LAP * 0.3;
  }

  return {
    id: o.id, HALF_WIDTH, SKIRT: o.skirt, SEGMENTS, LAP, GATES, BOUNDS, drag: o.drag, crawl: o.crawl, side: o.side, brakes: o.brakes,
    /** The rider starts in the middle of the row; the others line up around them. */
    START: pointAt(-3),
    at, lenOf, heightOn, pointAt, locate, courseHeight, onTrack, stepRun, passed,
  };
}
export type Track = ReturnType<typeof createTrack>;
