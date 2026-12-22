import { stepVertical, type RideState, type VerticalState } from "../rideModel";
import { GRASS_DRAG, GRASS_SPEED, courseHeight, onTrack } from "./layout";

/**
 * What the dirt does to one ride step: grass slows the bike, and ramps throw it.
 *
 * The step is walked in short slices so a ramp lip launches the same at 30 and 60 frames a
 * second; a timed lap must not depend on the phone. Changes `next.speedMps` in place.
 */
export function driveCourse(
  prev: { x: number; z: number },
  next: RideState,
  vert: VerticalState,
  dt: number,
): { state: VerticalState; landing: number } {
  if (vert.grounded && next.speedMps > GRASS_SPEED && !onTrack(next.x, next.z)) {
    next.speedMps = Math.max(GRASS_SPEED, next.speedMps - GRASS_DRAG * dt);
  }
  const slices = Math.max(1, Math.round(dt / (1 / 240)));
  let state = vert;
  let landing = 0;
  for (let i = 1; i <= slices; i++) {
    const t = i / slices;
    const ground = courseHeight(prev.x + (next.x - prev.x) * t, prev.z + (next.z - prev.z) * t);
    const r = stepVertical(state, ground, dt / slices, next.speedMps);
    state = r.state;
    landing = Math.max(landing, r.landing);
  }
  return { state, landing };
}
