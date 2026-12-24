import type { RideSpec, Tip, VerticalState } from "../rideModel";
import { createVerticalState, stepTip, stepVertical } from "../rideModel";
import { DIRT, SOLIDS } from "./layout";
import type { Track } from "./track";

/**
 * The computer racers. No three.js here, so scripts/ride/check_course.ts can race them.
 * They ride the same ramps with the same vertical physics as the player, on a bike paced
 * from the player's own build, so any build gets a race.
 */
export interface Rival {
  /** Metres since the line. Starts below zero on the grid. */
  s: number;
  /** Metres right of the centre line, and how fast that is changing. */
  d: number;
  vd: number;
  speed: number;
  vert: VerticalState;
  tip: Tip;
  lean: number;
  /** Seconds left on the ground after a crash. */
  down: number;
  /** Where in the race this racer will slip up: crashes, and corners run wide. */
  crashAt: number[];
  wideAt: number[];
  /** How far the race is, and its time once there. */
  goal: number;
  finish: number | null;
}

interface Pace {
  /** Share of the player's top speed, and corner nerve. */
  top: number;
  nerve: number;
  /** Side of the track they like. */
  line: number;
}

const PACES: Pace[] = [
  { top: 1.01, nerve: 1.14, line: 0.4 },
  { top: 0.985, nerve: 1.06, line: -1.2 },
  { top: 0.96, nerve: 1.0, line: 1.6 },
  { top: 0.925, nerve: 0.94, line: -2.2 },
];
export const RIVALS = PACES.length;
/** Places on the grid, all level with the rider. Drawn at random each race. */
const GRID: [number, number][] = [[-3, 2.4], [-3, -2.4], [-3, 4.7], [-3, -4.7]];

const drums = SOLIDS.filter((o) => o.kind === "drum").map((o) => DIRT.locate(o.x, o.z));

/** A fresh field. Everyone makes mistakes: about half of them go down once a lap. */
export function createRivals(random: () => number = Math.random, laps = 1, track: Track = DIRT): Rival[] {
  const { LAP, heightOn } = track;
  const mod = (s: number) => ((s % LAP) + LAP) % LAP;
  const grid = [...GRID];
  for (let i = grid.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [grid[i], grid[j]] = [grid[j], grid[i]];
  }
  return PACES.map((_, i) => ({
    down: 0,
    crashAt: Array.from({ length: laps }, (_, k) => (random() < 0.5 ? k * LAP + 90 + random() * (LAP - 260) : -1)).filter((s) => s > 0),
    wideAt: Array.from({ length: laps }, (_, k) => [LAP * (k + 0.1 + random() * 0.35), LAP * (k + 0.5 + random() * 0.4)]).flat(),
    goal: LAP * laps,
    s: grid[i][0],
    d: grid[i][1],
    vd: 0,
    speed: 0,
    vert: createVerticalState(heightOn(mod(grid[i][0]), grid[i][1])),
    tip: { angle: 0, rate: 0 },
    lean: 0,
    finish: null,
  }));
}

/** Knock a racer over: a hard hit, or a mistake of its own. */
export function knockDown(r: Rival): void {
  if (r.down > 0 || r.finish !== null) return;
  r.down = 2.8;
  r.vd = Math.sign(r.d || 1) * 0.8;
}

export interface PlayerSpot {
  s: number;
  d: number;
  speed: number;
}

/** One step for the whole field. `time` is the race clock. */
export function stepRivals(field: Rival[], spec: RideSpec, player: PlayerSpot, time: number, dt: number, track: Track = DIRT): void {
  const { LAP, SEGMENTS, HALF_WIDTH, heightOn } = track;
  const mod = (s: number) => ((s % LAP) + LAP) % LAP;
  const segAt = (s: number) => SEGMENTS.find((g) => s >= g.s0 && s <= g.s0 + g.len) ?? SEGMENTS[0];
  /* On asphalt the tires set the corner speed and the brakes are stronger, so they look further ahead. */
  const grip = track.side ? track.side * (spec.tread?.dry.turn ?? 1) : 0;
  const [sight, brakes] = grip ? [Math.max(24, (player.speed + 20) * 3), 6.2] : [24, 5];
  field.forEach((r, i) => {
    const pace = PACES[i];
    if (r.crashAt.length && r.s > r.crashAt[0] && r.vert.grounded && r.speed > 6) {
      r.crashAt.shift();
      knockDown(r);
    }
    if (r.down > 0) {
      /* On its side and sliding, then picked up and away again. */
      r.down = Math.max(0, r.down - dt);
      r.speed = Math.max(0, r.speed - 9 * dt);
      r.s += r.speed * dt;
      r.d = Math.min(HALF_WIDTH - 0.6, Math.max(0.6 - HALF_WIDTH, r.d + r.vd * dt * Math.min(1, r.speed / 5)));
      r.vert = stepVertical(r.vert, heightOn(mod(r.s), r.d), dt, r.speed, 0).state;
      const lying = r.down > 0.6 ? 1.3 * Math.sign(r.vd || 1) : 0;
      r.lean += (lying - r.lean) * Math.min(1, dt * 7);
      r.tip = { angle: r.tip.angle * Math.max(0, 1 - dt * 8), rate: 0 };
      return;
    }
    /* Gentle rubber band: enough to keep a race together, too little to hand one over. */
    const gap = player.s - r.s;
    const band = r.finish === null ? Math.min(1.05, Math.max(0.93, 1 + gap * 0.0009)) : 0.6;
    let limit = Math.max(6, spec.topSpeedMps * pace.top * band);
    for (let u = 0; u < sight; u += grip ? 4 : 2) {
      const g = segAt(mod(r.s + u));
      if (!g.r) continue;
      const radius = Math.max(5, Math.abs(g.r) - Math.sign(g.r) * r.d);
      const corner = grip ? Math.sqrt(grip * 0.74 * radius) : radius * 1.12;
      limit = Math.min(limit, Math.sqrt((corner * pace.nerve) ** 2 + 2 * brakes * Math.max(0, u - 2)));
    }
    const ratio = Math.min(1, r.speed / Math.max(6, spec.topSpeedMps * 1.06));
    if (r.vert.grounded) {
      r.speed += r.speed < limit ? spec.accelMps2 * (1 - ratio ** 4) * dt : -Math.min((grip ? 8 : 6) * dt, r.speed - limit);
    }

    /* Where to be: inside for the next corner, else the favorite line. */
    const next = segAt(mod(r.s + 9 + r.speed * 0.5));
    let want = next.r ? Math.sign(next.r) * (2.4 + pace.line * 0.25) : pace.line;
    /* A missed braking point: out to the edge of the track, and slower for it. */
    if (r.wideAt.some((w) => r.s > w && r.s < w + 26)) {
      want = next.r ? -Math.sign(next.r) * (HALF_WIDTH - 1.2) : want;
      r.speed = Math.min(r.speed, limit * 0.86);
    }
    for (const o of track === DIRT ? drums : []) {
      const ahead = o.s - mod(r.s);
      if (ahead > -1 && ahead < 15 && Math.abs(want - o.d) < 1.5) want = o.d + (r.d >= o.d ? 1.6 : -1.6);
    }
    const others: PlayerSpot[] = [player, ...field.filter((q) => q !== r)];
    for (const q of others) {
      const ahead = q.s - r.s;
      if (ahead <= 0 || ahead > 8 || Math.abs(q.d - r.d) > 1.3) continue;
      /* Go round on the roomier side; tuck in behind when there is no way past yet. */
      want = q.d + (q.d > 0 ? -1.9 : 1.9);
      if (ahead < 2.4 && Math.abs(q.d - r.d) < 0.9) r.speed = Math.min(r.speed, Math.max(2, q.speed));
    }
    /* Level with someone: hold a bar's width of room. */
    for (const q of others) {
      const side = r.d - q.d;
      if (Math.abs(q.s - r.s) > 1.9 || Math.abs(side) > 1.15) continue;
      const away = side === 0 ? (i % 2 ? 1 : -1) : Math.sign(side);
      want = q.d + away * 1.6;
      r.d += away * (1.15 - Math.abs(side)) * Math.min(1, dt * 5);
    }
    want = Math.min(HALF_WIDTH - 1, Math.max(1 - HALF_WIDTH, want));
    const reach = Math.min(3.4, r.speed * 0.4);
    const vd = r.vert.grounded ? Math.max(-reach, Math.min(reach, (want - r.d) * 1.5)) : r.vd;
    r.vd += (vd - r.vd) * Math.min(1, dt * 5);

    const radiusHere = segAt(mod(r.s)).r;
    /* Closer to the inside of a turn, the same speed covers more of the lap. */
    const stretch = radiusHere ? radiusHere / (radiusHere - r.d) : 1;
    const slices = Math.max(1, Math.round(dt * 240));
    const h = dt / slices;
    let last = heightOn(mod(r.s), r.d);
    for (let k = 0; k < slices; k++) {
      r.s += r.speed * stretch * h;
      r.d += r.vd * h;
      const ground = heightOn(mod(r.s), r.d);
      r.vert = stepVertical(r.vert, ground, h, r.speed, (ground - last) / h).state;
      last = ground;
    }
    if (r.vert.grounded) {
      const slope = Math.atan2(heightOn(mod(r.s + 0.6), r.d) - heightOn(mod(r.s - 0.6), r.d), 1.2);
      const angle = r.tip.angle + (Math.max(-0.6, Math.min(0.6, slope)) - r.tip.angle) * Math.min(1, dt * 16);
      r.tip = { angle, rate: Math.max(-1.5, Math.min(1.5, (angle - r.tip.angle) / Math.max(dt, 1e-3))) };
    } else {
      r.tip = stepTip(r.tip, 0.5, 0, r.vert.vy, r.speed, dt);
    }
    const most = grip ? 0.85 : 0.6;
    const lean = (radiusHere ? -(r.speed ** 2) / (radiusHere * (grip ? 14 : 34)) : 0) - r.vd * 0.09;
    r.lean += (Math.max(-most, Math.min(most, lean)) - r.lean) * Math.min(1, dt * 6);
    if (r.finish === null && r.s >= r.goal) r.finish = time;
  });
}

/** World pose of a racer. */
export function rivalPose(r: Rival, track: Track = DIRT): { x: number; y: number; z: number; yaw: number; vx: number; vz: number } {
  const p = track.pointAt(r.s, r.d);
  const yaw = p.yaw + Math.atan2(r.vd, Math.max(3, r.speed));
  return { x: p.x, y: r.vert.y, z: p.z, yaw, vx: Math.sin(yaw) * r.speed, vz: -Math.cos(yaw) * r.speed };
}

/** How far round the player is, on the same scale as `Rival.s`. */
export function playerSpot(x: number, z: number, speed: number, gate: number, done: boolean, lap = 0, { LAP, locate }: Track = DIRT): PlayerSpot {
  const at = locate(x, z);
  let s = Number.isFinite(at.d) ? at.s : 0;
  if (gate === 0 && s > LAP * 0.6) s -= LAP;
  if (done) s = LAP + Math.min(s, LAP * 0.4);
  s += lap * LAP;
  return { s, d: Number.isFinite(at.d) ? at.d : 0, speed };
}
