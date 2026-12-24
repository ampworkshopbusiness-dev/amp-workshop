import { rideGround, type RideState, type VerticalState } from "../rideModel";
import { DIRT } from "./layout";
import type { Track } from "./track";

/** What the track does to one ride step: leaving it slows the bike, and ramps throw it. */
export function driveCourse(
  prev: { x: number; z: number },
  next: RideState,
  vert: VerticalState,
  dt: number,
  track: Track = DIRT,
): { state: VerticalState; landing: number } {
  if (vert.grounded && next.speedMps > track.crawl && !track.onTrack(next.x, next.z)) {
    next.speedMps = Math.max(track.crawl, next.speedMps - track.drag * dt);
  }
  return rideGround(prev, next, vert, track.courseHeight, dt, next.speedMps);
}
