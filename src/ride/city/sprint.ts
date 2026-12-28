/**
 * The neon street race: one lap of downtown on open streets, past Amp Tower. No three.js here, so
 * scripts/ride/check_friends.ts can check every meter of it.
 */
export const STREET: [number, number][] = [
  [-64, 64], [-64, -192], [0, -192], [0, -256], [-192, -256], [-192, -320], [64, -320], [64, -256], [256, -256], [256, -192], [64, -192], [64, 64], [24, 64],
];
export const STREET_START = { x: 24, z: 64, yaw: -Math.PI / 2 };
/** How near a corner counts as having been there. */
const NEAR = 15;
const legs = STREET.map(([x, z], i) => {
  const [a, b] = i ? STREET[i - 1] : [STREET_START.x, STREET_START.z];
  return Math.hypot(x - a, z - b);
});
export const STREET_M = legs.reduce((a, b) => a + b, 0);

export interface Sprint {
  phase: "count" | "run" | "done";
  count: number;
  time: number;
  next: number;
  /** Closest the bike has been to the next corner, and whether it has gone by without taking it. */
  near: number;
  missed: boolean;
}
export const newSprint = (): Sprint => ({ phase: "count", count: 3, time: 0, next: 0, near: Infinity, missed: false });

/** Meters ridden toward the finish. */
export function sprintAt(s: Sprint, x: number, z: number): number {
  let done = 0;
  for (let i = 0; i < s.next; i++) done += legs[i];
  if (s.next >= STREET.length) return done;
  const [gx, gz] = STREET[s.next];
  return done + Math.max(-20, legs[s.next] - Math.hypot(x - gx, z - gz));
}
export function stepSprint(s: Sprint, x: number, z: number, dt: number): "go" | "gate" | "finish" | null {
  if (s.phase === "count") {
    s.count -= dt;
    if (s.count > 0) return null;
    s.phase = "run";
    return "go";
  }
  if (s.phase !== "run") return null;
  s.time += dt;
  const [gx, gz] = STREET[s.next];
  const last = s.next === STREET.length - 1;
  /* It was close, and now it is getting farther away. */
  const far = Math.hypot(x - gx, z - gz);
  s.near = Math.min(s.near, far);
  s.missed = s.near < 60 && far > s.near + 18;
  if (last ? !(x <= gx && x > gx - 40 && Math.abs(z - gz) < 10) : Math.hypot(x - gx, z - gz) > NEAR) return null;
  s.next++;
  s.near = Infinity;
  s.missed = false;
  if (!last) return "gate";
  s.phase = "done";
  return "finish";
}
