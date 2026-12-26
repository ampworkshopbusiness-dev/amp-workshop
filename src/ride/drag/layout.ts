import { foeGear } from "../../config/progress";
import { MPH_TO_MPS, pullOf, type RideSpec } from "../rideModel";

/**
 * The drag strip: two lanes, dead straight along -z, and a computer bike to race. No three.js
 * here, so scripts/ride/check_physics.ts can run it in Node.
 */
export const LANE_X = 1.8;
/** Wall to centre line. */
export const HALF_WIDTH = 8;
/** Long enough to reach 500 mph and stop again. */
export const STRIP_LENGTH = 6000;
export const START = { x: LANE_X, z: 0, yaw: 0 };

export const DISTANCES = [
  { id: "eighth", meters: 201.17 },
  { id: "quarter", meters: 402.34 },
  { id: "mile", meters: 1609.34 },
] as const;
export type DistanceId = (typeof DISTANCES)[number]["id"];
export const metersOf = (id: DistanceId): number => (DISTANCES.find((d) => d.id === id) ?? DISTANCES[1]).meters;

export const RIVAL_MIN_MPH = 100;
export const RIVAL_MAX_MPH = 170;

export interface DragRival {
  /** Its gear score, which its speed and pull come from. */
  gear: number;
  topMph: number;
  accel: number;
  /** Metres from the line, speed, and time over the finish. */
  s: number;
  speed: number;
  finish: number | null;
  /** Seconds after the light before it moves. */
  reaction: number;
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
/** Off the line, a player's best bike pulls 9.5 m/s2 (`rideSpec`). No opponent pulls harder. */
const PULL = [5.5, 9.5];

/**
 * A new opponent every race: any gear score, with a top speed from 100 to 170 mph and the pull to go
 * with it, and now and then a mistake. One with a lower gear score than the player is always on a
 * slower bike than the player's, and slower still the further behind it is.
 */
export function newDragRival(meters: number, random: () => number = Math.random, me?: DragPlayer): DragRival {
  const topMph = Math.round(RIVAL_MIN_MPH + random() * (RIVAL_MAX_MPH - RIVAL_MIN_MPH));
  const luck = random();
  const gear = foeGear(topMph);
  const share = (topMph - RIVAL_MIN_MPH) / (RIVAL_MAX_MPH - RIVAL_MIN_MPH);
  const behind = me ? 1 - gear / Math.max(1, me.gear) : 0;
  const cap = behind > 0 ? Math.max(0.75, 0.96 - behind * 0.25) : Infinity;
  return {
    gear,
    topMph: Math.min(topMph, me ? me.topSpeedMph * cap : Infinity),
    accel: Math.min(PULL[0] + share * (PULL[1] - PULL[0]), me ? me.accelMps2 * cap : Infinity),
    s: 0,
    speed: 0,
    finish: null,
    reaction: (behind > 0 ? 0.25 : 0.12) + random() * 0.35,
    mistake: luck < 0.12 ? "crash" : luck < 0.36 ? "spin" : "none",
    at: meters * (0.15 + random() * 0.55),
    down: 0,
  };
}

/** The boss of the day: your own bike's pace and a touch more, a quick start and no mistakes. */
export function newDragBoss(meters: number, me: DragPlayer): DragRival {
  return { ...newDragRival(meters), gear: Math.round(me.gear * 1.02), topMph: Math.min(RIVAL_MAX_MPH, me.topSpeedMph * 1.02), accel: me.accelMps2 * 1.02, reaction: 0.16, mistake: "none" };
}

export function stepDragRival(r: DragRival, meters: number, time: number, dt: number): void {
  const top = r.topMph * MPH_TO_MPS;
  if (time < r.reaction) return;
  if (r.mistake === "crash" && r.s > r.at && r.finish === null) {
    /* Down and sliding: it is out of the race. */
    r.down += dt;
    r.speed = Math.max(0, r.speed - 14 * dt);
  } else if (r.finish !== null) {
    r.speed = Math.max(0, r.speed - 11 * dt);
  } else {
    const spinning = r.mistake === "spin" && r.s > r.at && r.s < r.at + meters * 0.12;
    r.speed = Math.min(top, r.speed + r.accel * (spinning ? 0.15 : 1) * (1 - (r.speed / top) ** 4) * dt);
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
