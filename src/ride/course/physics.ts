import { rideGround, type RideState, type VerticalState } from "../rideModel";
import { GRASS_DRAG, GRASS_SPEED, courseHeight, onTrack } from "./layout";

/** What the dirt does to one ride step: grass slows the bike, and ramps throw it. */
export function driveCourse(
  prev: { x: number; z: number },
  next: RideState,
  vert: VerticalState,
  dt: number,
): { state: VerticalState; landing: number } {
  if (vert.grounded && next.speedMps > GRASS_SPEED && !onTrack(next.x, next.z)) {
    next.speedMps = Math.max(GRASS_SPEED, next.speedMps - GRASS_DRAG * dt);
  }
  return rideGround(prev, next, vert, courseHeight, dt, next.speedMps);
}
