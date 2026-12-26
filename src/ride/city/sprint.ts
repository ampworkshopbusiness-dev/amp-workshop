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
}
export const newSprint = (): Sprint => ({ phase: "count", count: 3, time: 0, next: 0 });

/** Meters ridden toward the finish. */
export function sprintAt(s: Sprint, x: number, z: number): number {
  let done = 0;
  for (let i = 0; i < s.next; i++) done += legs[i];
  if (s.next >= STREET.length) return done;
  const [gx, gz] = STREET[s.next];
  return done + Math.max(-20, legs[s.next] - Math.hypot(x - gx, z - gz));
}
/**
 * Which way to ride right now, as a heading. It looks a little way down the route from the nearest
 * point on this street, so it swings toward the next street before the corner arrives, and it points
 * back to the route for anyone who has left it.
 */
export function streetWay(s: Sprint, x: number, z: number, mps = 20): number {
  const from = (i: number) => (i ? STREET[i - 1] : [STREET_START.x, STREET_START.z]);
  /** Meters down one street of the route, from its start. */
  const along = (i: number) => {
    const [[ax, az], [bx, bz]] = [from(i), STREET[i]];
    return ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / legs[i];
  };
  let i = Math.min(s.next, STREET.length - 1);
  /* A corner counts a little before it is reached. Until the bike is in the crossing it is still on the old street. */
  if (i && along(i) < 6 && along(i - 1) > legs[i - 1] - 20 && along(i - 1) < legs[i - 1]) i--;
  /* Faster riders are told sooner. */
  let to = Math.min(legs[i], Math.max(0, along(i))) + Math.min(25, 12 + mps * 0.45);
  while (to > legs[i] && i < STREET.length - 1) to -= legs[i++];
  /* Past the last corner it carries on straight through the finish. */
  const [[ax, az], [bx, bz]] = [from(i), STREET[i]];
  const k = to / legs[i];
  return Math.atan2(ax + (bx - ax) * k - x, z - (az + (bz - az) * k));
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
  if (last ? !(x <= gx && x > gx - 40 && Math.abs(z - gz) < 10) : Math.hypot(x - gx, z - gz) > NEAR) return null;
  s.next++;
  if (!last) return "gate";
  s.phase = "done";
  return "finish";
}
