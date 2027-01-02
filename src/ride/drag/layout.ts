import { START_SECS, STARTS, kickOf, rollStart, type Start } from "../burnout";
import { MPH_TO_MPS, pullOf, type RideSpec } from "../rideModel";

/**
 * The drag strip: two lanes along -z, swinging and rolling gently with the coast, and a computer bike to race. No three.js
 * here, so scripts/ride/check_physics.ts can run it in Node.
 */
export const LANE_X = 1.8;
/** Centre line to the edge of the pavement, then level sand to where the plants start. */
export const HALF_WIDTH = 10;
export const SAND = 4;
/** Long enough to reach 500 mph and stop again. */
export const STRIP_LENGTH = 6000;
/** Where the pavement has fallen away, behind a row of cones. Nobody rides past it. */
export const ROAD_END = STRIP_LENGTH - 260;
export const START = { x: LANE_X, z: 0, yaw: 0 };

/**
 * The shape of the coast. Everything is laid out along a straight, flat road and then moved by these: `bend` is how
 * far the road has swung toward the sea, `rise` how high it has climbed. Both repeat with the land (1200 m), and both
 * are level and straight at the line. `heading` is the way the road points, as a ride yaw.
 */
const K = (2 * Math.PI) / 1200;
export const bend = (z: number): number => 11 * (1 - Math.cos(-z * K)) + 6 * (Math.sin(-z * K) - 0.5 * Math.sin(-2 * z * K));
export const heading = (z: number): number => Math.atan(K * (11 * Math.sin(-z * K) + 6 * (Math.cos(-z * K) - Math.cos(-2 * z * K))));
export const rise = (z: number): number => 6 * (1 - Math.cos(-z * K)) + 4 * (1 - Math.cos(-2 * z * K)) + 2.5 * (1 - Math.cos(-3 * z * K)) + 3 * (Math.sin(-z * K) - 0.5 * Math.sin(-2 * z * K));
/** Climb per metre along the road at `z`, riding away from the line. */
export const climbAt = (z: number): number => (rise(z - 1) - rise(z + 1)) / 2;
/** The beach and the sea stay level: the cliff takes up the climb between them and the road. */
export const lifted = (y: number, z: number): number => y + rise(z) * Math.min(1, Math.max(0, 1 + y / 24));
/** The same swing for the sea's shaders. */
export const BEND_GLSL = /* glsl */ `
float seaBend(float z){ float k = z * ${(-K).toFixed(10)}; return 11.0 * (1.0 - cos(k)) + 6.0 * (sin(k) - 0.5 * sin(2.0 * k)); }`;

export const DISTANCES = [
  { id: "eighth", meters: 201.17 },
  { id: "quarter", meters: 402.34 },
  { id: "half", meters: 804.67 },
] as const;
export type DistanceId = (typeof DISTANCES)[number]["id"];
export const metersOf = (id: DistanceId): number => (DISTANCES.find((d) => d.id === id) ?? DISTANCES[1]).meters;

/** The most an opponent's bike differs from the player's (owner's rule). */
export const CLOSE = 0.03;

export interface DragRival {
  /** Its gear score, just above or below the player's. */
  gear: number;
  topMph: number;
  accel: number;
  /** Metres from the line, speed, and time over the finish. */
  s: number;
  speed: number;
  finish: number | null;
  /** Seconds after the light before it moves. */
  reaction: number;
  /** What the burnout on the line was worth. */
  start: Start;
  /** How the run goes wrong, if it does, and where. */
  mistake: "none" | "spin" | "crash";
  at: number;
  down: number;
}

/** The player, as the strip sees them: the hardware they have collected and the bike they are on. */
export interface DragPlayer {
  gear: number;
  topSpeedMph: number;
  accelMps2: number;
}
/** The pull is what really reaches the road: some treads waste a little, more in the rain. */
export const dragPlayer = (gear: number, spec: RideSpec, wet: boolean): DragPlayer => ({ gear, topSpeedMph: spec.topSpeedMph, accelMps2: spec.accelMps2 * pullOf(spec.tread?.[wet ? "wet" : "dry"].hold ?? 1) });
/**
 * How drag opponents ride: how much of the gap shows in top speed and in pull, the quickest they
 * leave the line, and how often they spin the tire or crash.
 */
const STYLES = [
  { burn: 0.3, top: 1, pull: 0.2, react: 0.18, spin: 0.15, crash: 0.05 },
  { burn: 0.6, top: 0.2, pull: 1, react: 0.12, spin: 0.35, crash: 0.1 },
  { burn: 0.4, top: 0.6, pull: 0.6, react: 0.05, spin: 0.1, crash: 0.3 },
  { burn: 0.75, top: 0.8, pull: 0.8, react: 0.3, spin: 0.04, crash: 0.02 },
];
/**
 * A new opponent every race, on a bike within `CLOSE` of the player's. Its gear score says which side
 * of the player it is on: a lower one is always the slower bike, and never first away.
 */
export function newDragRival(meters: number, me: DragPlayer, random: () => number = Math.random): DragRival {
  const how = STYLES[Math.floor(random() * STYLES.length)];
  const under = random() < 0.5;
  const gap = (0.3 + random() * 0.7) * CLOSE * (under ? -1 : 1);
  const luck = random();
  /* A lower gear score never wins it on the line, so those riders can cook a tire but not get a good one. */
  const start = rollStart(how.burn, random);
  return {
    start: under && start !== "bad" ? "ok" : start,
    /* Always a different number from the player's, however small theirs is. */
    gear: under ? Math.max(0, Math.min(me.gear - 1, Math.round(me.gear * (1 + gap)))) : Math.max(me.gear + 1, Math.round(me.gear * (1 + gap))),
    topMph: me.topSpeedMph * (1 + gap * how.top),
    accel: me.accelMps2 * (1 + gap * how.pull),
    s: 0,
    speed: 0,
    finish: null,
    reaction: (under ? 0.22 : 0) + how.react + random() * 0.2,
    mistake: luck < how.crash ? "crash" : luck < how.crash + how.spin ? "spin" : "none",
    at: meters * (0.15 + random() * 0.55),
    down: 0,
  };
}

/** The boss of the day: your own bike's pace and a touch more, a quick start and no mistakes. */
export function newDragBoss(meters: number, me: DragPlayer): DragRival {
  return { ...newDragRival(meters, me), gear: Math.round(me.gear * 1.02), topMph: me.topSpeedMph * 1.02, accel: me.accelMps2 * 1.02, reaction: 0.16, start: "good", mistake: "none" };
}

export function stepDragRival(r: DragRival, meters: number, time: number, dt: number): void {
  const top = r.topMph * MPH_TO_MPS;
  if (time < r.reaction) return;
  if (time - dt < r.reaction) r.speed = Math.max(r.speed, kickOf(r.start, top));
  const launch = time < START_SECS ? STARTS[r.start].pull : 1;
  if (r.mistake === "crash" && r.s > r.at && r.finish === null) {
    /* Down and sliding: it is out of the race. */
    r.down += dt;
    r.speed = Math.max(0, r.speed - 14 * dt);
  } else if (r.finish !== null) {
    r.speed = Math.max(0, r.speed - 11 * dt);
  } else {
    const spinning = r.mistake === "spin" && r.s > r.at && r.s < r.at + meters * 0.12;
    r.speed = Math.min(top, r.speed + r.accel * launch * (spinning ? 0.15 : 1) * (1 - (r.speed / top) ** 4) * dt);
  }
  const before = r.s;
  r.s += r.speed * dt;
  if (r.finish === null && r.s >= meters) r.finish = time - dt + (dt * (meters - before)) / Math.max(1e-6, r.s - before);
}

export type DragPhase = "free" | "count" | "run" | "done";
export interface DragRun {
  phase: DragPhase;
  count: number;
  time: number;
  meters: number;
  /** Speed over the line, m/s. */
  trap: number;
  /** Seconds since the finish, so an opponent still on the way is timed fairly. */
  after?: number;
}
export const newDragRun = (meters: number, phase: DragPhase = "free"): DragRun => ({ phase, count: 3, time: 0, meters, trap: 0 });

/** One step of the race clock. `s` is metres past the start line. */
export function stepDrag(run: DragRun, s: number, speed: number, dt: number): "go" | "finish" | null {
  if (run.phase === "count") {
    run.count -= dt;
    if (run.count > 0) return null;
    run.phase = "run";
    return "go";
  }
  if (run.phase !== "run") return null;
  run.time += dt;
  if (s < run.meters) return null;
  run.time -= (s - run.meters) / Math.max(1, speed);
  run.trap = speed;
  run.phase = "done";
  return "finish";
}
