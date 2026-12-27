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
    /* Running wide costs a little. Far out in the field it costs a lot, or cutting across would be the quick way round. */
    const out = Math.abs(track.locate(next.x, next.z).d) - track.HALF_WIDTH;
    const far = Math.min(1, Math.max(0, (out - 6) / 6));
    const floor = track.crawl * (2.4 - 1.4 * far);
    if (next.speedMps > floor) next.speedMps = Math.max(floor, next.speedMps - track.drag * (0.28 + 0.72 * far) * dt);
  }
  return rideGround(prev, next, vert, track.courseHeight, dt, next.speedMps);
}
