import type { Pose } from "../config/rooms";

interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
/** Meters between two notes of where the bike has been, and between two bikes in the line. */
const STEP = 0.6;
const GAP = 6;
const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));
const near = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Bikes that ride along behind. They go exactly where the rider went, so they never meet a wall. */
export function createCrew(ground: (x: number, z: number, y: number) => number) {
  let trail: Spot[] = [];
  let n = 0;
  const were: { yaw: number; lean: number; speed: number; x: number; z: number }[] = [];
  return {
    get size(): number {
      return n;
    },
    set(count: number): void {
      if (!n) trail = [];
      n = count;
      were.length = Math.min(were.length, n);
    },
    /** `bike` is null while the rider is off it: the others wait where they are. */
    step(bike: Spot | null, dt: number): Pose[] {
      if (!n) return [];
      const keep = Math.ceil((n * GAP + 2) / STEP) + 2;
      let last = trail.at(-1);
      if (bike) {
        const far = last ? Math.hypot(bike.x - last.x, bike.z - last.z) : Infinity;
        if (!last || far > 25 || trail.length < keep) {
          /* Just called up, or moved across the map: a straight line back from here. */
          trail = [];
          for (let i = keep; i >= 0; i--) {
            const [x, z] = [bike.x - Math.sin(bike.yaw) * i * STEP, bike.z + Math.cos(bike.yaw) * i * STEP];
            trail.push({ x, y: i ? ground(x, z, bike.y) : bike.y, z, yaw: bike.yaw });
          }
        } else {
          for (let k = Math.floor(far / STEP); k > 0; k--) {
            const t: number = STEP / Math.hypot(bike.x - last.x, bike.z - last.z);
            last = { x: last.x + (bike.x - last.x) * t, y: last.y + (bike.y - last.y) * t, z: last.z + (bike.z - last.z) * t, yaw: last.yaw + near(bike.yaw, last.yaw) * t };
            trail.push(last);
          }
          if (trail.length > keep * 2) trail.splice(0, trail.length - keep);
        }
        last = trail.at(-1)!;
      }
      if (!last) return [];
      const past = bike ? Math.min(STEP, Math.hypot(bike.x - last.x, bike.z - last.z)) : 0;
      return Array.from({ length: n }, (_, i) => {
        const back = Math.max(0, trail.length - 1 - ((i + 1) * GAP - past) / STEP);
        const [a, b, t] = [trail[Math.floor(back)], trail[Math.min(trail.length - 1, Math.floor(back) + 1)], back % 1];
        const yaw = a.yaw + near(b.yaw, a.yaw) * t;
        const side = (i % 2 ? 1 : -1) * 0.55;
        const x = a.x + (b.x - a.x) * t + Math.cos(yaw) * side;
        const z = a.z + (b.z - a.z) * t + Math.sin(yaw) * side;
        const was = (were[i] ??= { yaw, lean: 0, speed: 0, x, z });
        if (dt > 0) {
          const ease = Math.min(1, dt * 6);
          was.speed += (Math.min(60, Math.hypot(x - was.x, z - was.z) / dt) - was.speed) * ease;
          was.lean += (clamp(Math.atan((was.speed * near(yaw, was.yaw)) / dt / 9.8), 0.7) - was.lean) * ease;
          Object.assign(was, { yaw, x, z });
        }
        return [x, a.y + (b.y - a.y) * t, z, yaw, was.lean, 0, was.speed, 0, 0];
      });
    },
  };
}
