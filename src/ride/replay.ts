/**
 * Highlights. While a race runs, the bike's pose is noted 30 times a second: a few numbers, no
 * video, so it costs next to nothing. The best moments are cut out and can be played back from
 * the point of view of someone watching the rider.
 */
export type MomentKind = "wheelie" | "stoppie" | "scrape" | "peg" | "jump" | "finish";
export type Held = Record<Exclude<MomentKind, "finish">, boolean>;
export interface Moment {
  kind: MomentKind;
  secs: number;
  /** Metres ridden while it was held. */
  far: number;
  score: number;
  from: number;
  to: number;
  frames: Shot[];
}
/** One noted instant. `pose` is laid out as in F, `field` holds seven numbers for each other racer. */
export interface Shot {
  t: number;
  pose: number[];
  field: number[];
}
/** Where things sit in a pose. */
export const F = { px: 0, qx: 3, pitch: 7, lean: 8, twist: 9, tiltY: 10, rear: 11, front: 12, bar: 13, fork: 14, shock: 15, tail: 16, reach: 17, crank: 18, x: 19, y: 20, z: 21, yaw: 22, speed: 23, throttle: 24, brake: 25, fire: 26, sx: 27, air: 30, soft: 31, ground: 32, nose: 33, wet: 34, pool: 35, slide: 36, puff: 37, size: 38 } as const;
/** What `ground` in a pose stands for. */
export const GROUNDS = ["road", "dirt", "grass", "walk", "water"] as const;

const STEP_S = 1 / 30;
const LEAD_S = 1.2;
const TAIL_S = 1.1;
const LONGEST_S = 13;
const GRACE_S = 0.35;
/** Shortest one worth keeping, and what a second of it is worth. */
const WORTH: Record<keyof Held, [least: number, perSecond: number]> = {
  wheelie: [1, 1],
  stoppie: [0.6, 1.6],
  scrape: [0.4, 2.2],
  peg: [0.4, 2.2],
  jump: [0.45, 4],
};
const KINDS = Object.keys(WORTH) as (keyof Held)[];
export const KEEP = 3;

export function createReel() {
  let tape: Shot[] = [];
  let best: Moment[] = [];
  let t = 0;
  let owed = 0;
  let open = true;
  let live: Partial<Record<keyof Held, { from: number; last: number; at: number; far: number }>> = {};
  let waiting: { kind: MomentKind; from: number; end: number; score: number; far: number }[] = [];
  let gone = 0;
  const cut = (w: (typeof waiting)[number], to: number) => {
    const from = Math.max(w.from - LEAD_S, w.end - LONGEST_S);
    const frames = tape.filter((s) => s.t >= from && s.t <= to);
    if (frames.length < 12) return;
    const m: Moment = { kind: w.kind, secs: w.end - w.from, far: w.far, score: w.score, from: frames[0].t, to: frames[frames.length - 1].t, frames };
    /* Two tricks in the same few seconds are one highlight: the better one. */
    const same = best.filter((b) => Math.min(b.to, m.to) - Math.max(b.from, m.from) > 0.5 * Math.min(b.to - b.from, m.to - m.from));
    if (same.some((b) => b.score >= m.score)) return;
    best = [...best.filter((b) => !same.includes(b)), m].sort((a, b) => b.score - a.score).slice(0, KEEP);
  };
  const end = (kind: keyof Held) => {
    const l = live[kind];
    delete live[kind];
    if (!l) return;
    const secs = l.last - l.from;
    const [least, rate] = WORTH[kind];
    if (secs >= least) waiting.push({ kind, from: l.from, end: l.last, score: secs * rate, far: l.far - l.at });
  };
  const settle = (all: boolean) => {
    for (const w of waiting) if (all || t >= w.end + TAIL_S) cut(w, w.end + TAIL_S);
    waiting = all ? [] : waiting.filter((w) => t < w.end + TAIL_S);
  };
  /** The picture jumps here, after a crash or a reset: nothing may run across it. */
  const stop = () => {
    for (const k of KINDS) end(k);
    settle(true);
    tape = [];
    t += 60;
  };
  return {
    /** `moved` is the metres ridden this frame. `shot` is only called when a pose is due. */
    step(dt: number, moved: number, up: Held, shot: () => Omit<Shot, "t">) {
      if (!open) return;
      t += dt;
      gone += moved;
      owed += dt;
      if (owed >= STEP_S) {
        owed = Math.min(STEP_S, owed - STEP_S);
        tape.push({ t, ...shot() });
        if (tape.length > 900) tape = tape.filter((s) => s.t > t - LONGEST_S - LEAD_S - TAIL_S - 1);
      }
      for (const k of KINDS) {
        const l = live[k];
        if (up[k]) live[k] = l ? { ...l, last: t, far: gone } : { from: t, last: t, at: gone, far: gone };
        else if (l && t - l.last > (k === "jump" ? 0.08 : GRACE_S)) end(k);
      }
      settle(false);
    },
    stop,
    /** The race is over. With no trick to show, the run to the line is the highlight. */
    finish() {
      const now = t;
      for (const k of KINDS) end(k);
      settle(true);
      if (!best.length) cut({ kind: "finish", from: now - 5, end: now, score: 0, far: 0 }, now);
      open = false;
    },
    reset() {
      stop();
      best = [];
      open = true;
    },
    moments: () => best,
  };
}

/** The pose `t` seconds into a highlight. */
export function poseAt(m: Moment, t: number): { pose: number[]; field: number[] } {
  const at = m.from + Math.max(0, Math.min(t, m.to - m.from));
  let i = 0;
  while (i < m.frames.length - 2 && m.frames[i + 1].t <= at) i++;
  const [a, b] = [m.frames[i], m.frames[i + 1] ?? m.frames[i]];
  const k = b.t > a.t ? (at - a.t) / (b.t - a.t) : 0;
  const mix = (p: number[], q: number[]) => p.map((v, j) => v + ((q[j] ?? v) - v) * k);
  const pose = mix(a.pose, b.pose);
  /* A kind of ground is one or the other, never halfway. */
  pose[F.ground] = (k < 0.5 ? a : b).pose[F.ground];
  /* A turn is mixed the short way round. */
  const dot = [0, 1, 2, 3].reduce((n, j) => n + a.pose[F.qx + j] * b.pose[F.qx + j], 0);
  const q = [0, 1, 2, 3].map((j) => a.pose[F.qx + j] * (1 - k) + b.pose[F.qx + j] * k * (dot < 0 ? -1 : 1));
  const len = Math.hypot(...q) || 1;
  q.forEach((v, j) => (pose[F.qx + j] = v / len));
  const turn = b.pose[F.yaw] - a.pose[F.yaw];
  pose[F.yaw] = a.pose[F.yaw] + Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
  return { pose, field: mix(a.field, b.field) };
}

export const VIEWS = ["facing", "trackside", "free"] as const;
export type ReplayView = (typeof VIEWS)[number];
interface Point {
  x: number;
  y: number;
  z: number;
}
/** The point `far` metres further along the ridden line. Past its end the line carries on straight. */
function ahead(m: Moment, t: number, far: number): Point & { fx: number; fz: number } {
  const at = m.from + t;
  let left = far;
  const p0 = poseAt(m, t).pose;
  let [x, y, z] = [p0[F.x], p0[F.y], p0[F.z]];
  let [fx, fz] = [Math.sin(p0[F.yaw]), -Math.cos(p0[F.yaw])];
  for (const s of m.frames) {
    if (s.t <= at) continue;
    const [dx, dz] = [s.pose[F.x] - x, s.pose[F.z] - z];
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) continue;
    if (d > 0.05) [fx, fz] = [dx / d, dz / d];
    if (d >= left) return { x: x + (dx * left) / d, y, z: z + (dz * left) / d, fx, fz };
    left -= d;
    [x, y, z] = [s.pose[F.x], s.pose[F.y], s.pose[F.z]];
  }
  return { x: x + fx * left, y, z: z + fz * left, fx, fz };
}

const SLOW: Partial<Record<MomentKind, number>> = { jump: 0.55 };

/** Plays one highlight. Someone is out there watching: riding in front looking back, or standing beside the track. */
export function createPlayer(m: Moment, ground: (x: number, z: number, y: number) => number) {
  const long = m.to - m.from;
  let t = 0;
  let rest = 0;
  let spot: Point | null = null;
  let eye: Point | null = null;
  let view: ReplayView = "facing";
  /* The free view: around the bike, up and down, near and far. Behind and to one side to begin with. */
  let round = 0.7;
  let up = 0.22;
  let far = 4.6;
  return {
    moment: m,
    long,
    /** Real seconds one play takes. */
    lasts: long / (SLOW[m.kind] ?? 1),
    get at() {
      return t / long;
    },
    get view() {
      return view;
    },
    look(v: ReplayView) {
      view = v;
      eye = spot = null;
    },
    /** Turning the camera by hand always means the free view. */
    turn(dx: number, dy: number) {
      if (view !== "free") this.look("free");
      round -= dx;
      up = Math.max(0.04, Math.min(1.2, up + dy));
    },
    zoom(by: number) {
      far = Math.max(2.4, Math.min(12, far * by));
    },
    rewind() {
      t = rest = 0;
      eye = spot = null;
    },
    /** Moves on. True when it has reached the end; it then starts over by itself. */
    step(dt: number): boolean {
      const was = t;
      t = Math.min(long, t + dt * (SLOW[m.kind] ?? 1));
      if (t < long) return false;
      rest += dt;
      if (rest > 0.9) {
        t = rest = 0;
        eye = spot = null;
      }
      return was < long;
    },
    pose: () => poseAt(m, t),
    camera(dt: number): { eye: Point; at: Point; fov: number } {
      const { pose } = poseAt(m, t);
      const bike = { x: pose[F.x], y: pose[F.y] + 0.65, z: pose[F.z] };
      let want: Point;
      if (view === "free") {
        const a = pose[F.yaw] + Math.PI + round;
        const [x, z] = [bike.x + Math.sin(a) * Math.cos(up) * far, bike.z - Math.cos(a) * Math.cos(up) * far];
        want = { x, z, y: Math.max(ground(x, z, bike.y) + 0.4, bike.y + Math.sin(up) * far) };
      } else if (view === "facing") {
        const p = ahead(m, t, 5.2);
        const [x, z] = [p.x - p.fz * 1.2, p.z + p.fx * 1.2];
        want = { x, z, y: Math.max(ground(x, z, bike.y) + 1.1, bike.y - 0.2) };
        /* It follows the ridden line exactly. Only its height is eased, over ramps and lips. */
        want.y = eye ? eye.y + (want.y - eye.y) * Math.min(1, dt * 5) : want.y;
        want.y = Math.max(want.y, ground(x, z, bike.y) + 0.4);
      } else {
        if (!spot || Math.hypot(spot.x - bike.x, spot.z - bike.z) > 24) {
          const p = ahead(m, t, 15);
          const [x, z] = [p.x + p.fz * 3.4, p.z - p.fx * 3.4];
          spot = { x, z, y: Math.max(ground(x, z, p.y + 1), p.y - 1) + 1.5 };
        }
        want = spot;
      }
      eye = want;
      const gap = Math.hypot(want.x - bike.x, want.y - bike.y, want.z - bike.z);
      return { eye: want, at: bike, fov: view !== "trackside" ? 52 : Math.max(20, Math.min(62, (2 * Math.atan(2.3 / gap) * 180) / Math.PI)) };
    },
  };
}
export type Player = ReturnType<typeof createPlayer>;

const KEY = "amp.ride.highlights";
export const readRecording = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
};
export const keepRecording = (on: boolean): void => {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* Private mode: it lasts for this visit. */
  }
};
