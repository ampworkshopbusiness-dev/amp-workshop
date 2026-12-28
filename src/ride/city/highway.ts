import type { CarVariant } from "./cars";
import { CROSS_Y, RING_Y, skywayAt, trace, type XZ } from "./skyway";

/**
 * Light traffic on the raised highway: a few cars keeping right on three loops that never cross
 * each other. Each one slows for whatever is in front of it, the rider included.
 */
export interface HighwayCar {
  variant: CarVariant;
  x: number;
  y: number;
  z: number;
  /** Heading the way the ride counts it: 0 faces -z. */
  yaw: number;
  pitch: number;
  speed: number;
  halfLen: number;
  paint: number;
  roll: number;
  /** Seconds until it comes back, after being smashed. */
  gone: number;
}
const [R, X] = [448, -64];
/** Metres right of the middle line. */
const LANE = 3.4;
const LOOPS: { line: XZ[]; cars: number }[] = [
  { line: [[-R, -R], [-R, R], [R, R], [R, -R]], cars: 7 },
  { line: [[-R, -R], [R, -R], [R, X], [-R, X]], cars: 5 },
  { line: [[-R, X], [R, X], [R, R], [-R, R]], cars: 5 },
];
const KINDS: [CarVariant, number][] = [["sedan", 2.2], ["suv", 2.35], ["taxi", 2.2], ["sports", 2.2], ["van", 2.5], ["pickup", 2.6], ["truck", 3.6]];
const PAINT = [0xdfe4ea, 0x20242c, 0x9c1f2c, 0x24489c, 0x7b838c, 0xd8a127, 0x2d6b52];
const OFTEN = [0, 1, 0, 3, 2, 1, 4, 0, 5, 3, 1, 0, 6];

interface Path {
  pts: { x: number; y: number; z: number }[];
  cum: number[];
  long: number;
}
function build(line: XZ[]): Path {
  const mid = trace(line, true);
  const pts = mid.map(([x, z], i) => {
    const [a, b] = [mid[Math.max(0, i - 1)], mid[Math.min(mid.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: x - ((b[1] - a[1]) / l) * LANE, z: z + ((b[0] - a[0]) / l) * LANE, y: skywayAt(x, z, CROSS_Y + 2) ?? RING_Y };
  });
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return { pts, cum, long: cum[cum.length - 1] };
}

export function createHighway() {
  const paths = LOOPS.map((l) => build(l.line));
  const cars = LOOPS.flatMap((l, loop) =>
    Array.from({ length: l.cars }, (_, i) => {
      const n = loop * 7 + i;
      const [variant, halfLen] = KINDS[OFTEN[(n * 5) % OFTEN.length]];
      return { variant, halfLen, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 18, paint: PAINT[(n * 3) % PAINT.length], roll: 0, gone: 0, loop, i: 0, s: ((i + ((n * 0.37) % 0.5)) / l.cars) * paths[loop].long, cruise: 17 + ((n * 7) % 6) };
    }),
  );
  const seat = (c: (typeof cars)[number]) => {
    const p = paths[c.loop];
    c.s = ((c.s % p.long) + p.long) % p.long;
    if (p.cum[c.i] > c.s) c.i = 0;
    while (c.i + 2 < p.cum.length && p.cum[c.i + 1] <= c.s) c.i++;
    const [a, b] = [p.pts[c.i], p.pts[c.i + 1]];
    const run = p.cum[c.i + 1] - p.cum[c.i] || 1;
    const k = (c.s - p.cum[c.i]) / run;
    c.x = a.x + (b.x - a.x) * k;
    c.y = a.y + (b.y - a.y) * k;
    c.z = a.z + (b.z - a.z) * k;
    c.pitch = Math.atan2(b.y - a.y, run);
    const want = Math.atan2(b.x - a.x, -(b.z - a.z));
    c.yaw += Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw)) * 0.3;
  };
  for (const c of cars) for (let i = 0; i < 20; i++) seat(c);
  return {
    cars: cars as HighwayCar[],
    /** Each car's place on its loop, its speed, and how long it stays gone. */
    share: () => cars.flatMap((c) => [Math.round(c.s * 10), Math.round(c.speed * 10), Math.ceil(c.gone)]),
    /** `words` is what the host shared `age` seconds ago: the cars follow that instead. */
    step(dt: number, rider: { x: number; y: number; z: number }, words?: number[], age = 0) {
      for (const [n, c] of cars.entries()) {
        if (words && words.length >= cars.length * 3) {
          const [s10, v10, gone] = words.slice(n * 3, n * 3 + 3);
          const long = paths[c.loop].long;
          c.speed = v10 / 10;
          /* Smashed here a moment ago: the host has not heard yet. */
          c.gone = c.gone > 24 && !gone ? c.gone - dt : gone;
          const off = ((((s10 / 10 + c.speed * age - c.s) % long) + long * 1.5) % long) - long / 2;
          const roll = Math.abs(off) > 14 ? off : Math.max(0, c.speed * dt + (off - c.speed * dt) * Math.min(1, dt * 4));
          c.s += roll;
          c.roll = (((c.roll + roll) % 1000) + 1000) % 1000;
          seat(c);
          continue;
        }
        if (c.gone > 0) {
          c.gone -= dt;
          continue;
        }
        const [hx, hz] = [Math.sin(c.yaw), -Math.cos(c.yaw)];
        let room = Infinity;
        const look = (x: number, y: number, z: number, half: number) => {
          const [dx, dz] = [x - c.x, z - c.z];
          const ahead = dx * hx + dz * hz;
          if (ahead > 0 && ahead < 60 && Math.abs(dx * hz - dz * hx) < 1.9 && Math.abs(y - c.y) < 3) room = Math.min(room, ahead - half - c.halfLen);
        };
        for (const o of cars) if (o !== c && o.gone <= 0) look(o.x, o.y, o.z, o.halfLen);
        look(rider.x, rider.y, rider.z, 1);
        const want = Math.min(c.cruise, Math.max(0, (room - 4) * 0.55));
        c.speed += Math.max(-9 * dt, Math.min(2.6 * dt, want - c.speed));
        c.s += c.speed * dt;
        c.roll = (c.roll + c.speed * dt) % 1000;
        seat(c);
      }
    },
  };
}
export type Highway = ReturnType<typeof createHighway>;
