import type { RideSpec } from "./rideModel";

/** How a race starts, by how warm the rear tire got on the line. */
export type Start = "ok" | "good" | "perfect" | "bad";

/** Seconds of launch the tire's warmth lasts. */
export const START_SECS = 4;
/** Where the meter ends. */
export const WARM_MAX = 1.6;

export const startOf = (warm: number): Start => (warm > 1.25 ? "bad" : warm > 0.7 ? "perfect" : warm > 0.25 ? "good" : "ok");

/* `pull` and `hold` scale the launch and the tire's grip. `kick` is the speed the bike leaves the line with, in m/s.
 `lift` is how much of a power wheelie is left: a warm tire puts the pull into the road instead. */
export const STARTS: Record<Start, { pull: number; hold: number; kick: number; lift: number }> = {
  ok: { pull: 1, hold: 1, kick: 0, lift: 1 },
  good: { pull: 1.12, hold: 1.06, kick: 1.8, lift: 0.45 },
  perfect: { pull: 1.25, hold: 1.12, kick: 4.5, lift: 0.1 },
  bad: { pull: 0.85, hold: 0.92, kick: 0, lift: 0.3 },
};

export function launchSpec(spec: RideSpec, start: Start): RideSpec {
  const { pull, hold } = STARTS[start];
  const grip = (t: NonNullable<RideSpec["tread"]>["dry"]) => ({ ...t, hold: t.hold * hold });
  return { ...spec, accelMps2: spec.accelMps2 * pull, tread: spec.tread && { dry: grip(spec.tread.dry), wet: grip(spec.tread.wet), loose: grip(spec.tread.loose) } };
}

/** The kick for this bike. A slow build gets a smaller one, so it never leaves the line near its top speed. */
export const kickOf = (start: Start, topMps: number): number => Math.min(STARTS[start].kick, topMps * 0.2);

/**
 * How a computer rider's burnout goes. `skill` is how often they stop it in the green; the rest of the
 * time they let go early, cook the tire, or don't bother.
 */
export function rollStart(skill: number, random: () => number = Math.random): Start {
  const n = random();
  if (n < skill) return "perfect";
  const rest = (n - skill) / (1 - skill);
  return rest < 0.45 ? "good" : rest < 0.75 ? "bad" : "ok";
}
/** Seconds left on the lights between which a rider with this start is spinning the tire. */
export const spinsAt = (start: Start, left: number): boolean => start !== "ok" && left < 2.8 && left > { good: 1.7, perfect: 0.9, bad: 0.1 }[start];
