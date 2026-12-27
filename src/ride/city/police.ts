/**
 * Police chases. Speed past a patrol car or run into someone and up to three cars come after you.
 * They drive the exact line the rider took, so they never cut through a wall, and they follow
 * onto the skyway and into the tunnels. No three.js here, so scripts/ride/check_police.ts can run it.
 */
export interface ChaseUnit {
  x: number;
  y: number;
  z: number;
  /** Heading the way the ride counts it: 0 faces -z. */
  yaw: number;
  speed: number;
  gap: number;
}
export type ChaseEvent = "start" | "backup" | "lost" | "busted";
export interface Chased {
  x: number;
  y: number;
  z: number;
  speed: number;
  /** What the bike can do right now, boosts included. */
  top: number;
  crashed: boolean;
}
/** What getting away pays and what being caught costs, in coins. */
export const CHASE_PAY = 40;
export const CHASE_FINE = 25;
/** Hold out this long and they give up. */
export const CHASE_S = 60;
const LOST_GAP = 110;
const CAUGHT_GAP = 9;
const REST_S = 35;
const TRAIL = 260;

interface Mark {
  x: number;
  y: number;
  z: number;
  s: number;
}

export function createChase() {
  const trail: Mark[] = [];
  let units: { gap: number; v: number }[] = [];
  let on = false;
  let clock = 0;
  let rest = 12;
  let away = 0;
  let still = 0;
  let run = 0;

  /** Where the trail is `gap` metres back. */
  const back = (gap: number): { a: Mark; b: Mark; k: number } => {
    const want = run - gap;
    let i = trail.length - 1;
    while (i > 0 && trail[i - 1].s > want) i--;
    const b = trail[Math.max(1, i)] ?? trail[0];
    const a = trail[Math.max(0, i - 1)] ?? b;
    return { a, b, k: b.s > a.s ? Math.min(1, Math.max(0, (want - a.s) / (b.s - a.s))) : 1 };
  };
  /** Sharp corners slow a car down more than a bike. */
  const cornerCap = (gap: number): number => {
    const p = back(gap);
    const q = back(Math.max(0, gap - 12));
    const [ax, az, bx, bz] = [p.b.x - p.a.x, p.b.z - p.a.z, q.b.x - q.a.x, q.b.z - q.a.z];
    const cos = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1);
    return cos > 0.94 ? Infinity : cos > 0.6 ? 17 : 11;
  };
  const stop = () => {
    on = false;
    units = [];
    rest = REST_S;
    away = still = 0;
  };
  return {
    get on() {
      return on;
    },
    left: () => Math.max(0, CHASE_S - clock),
    gap: () => units.reduce((n, u) => Math.min(n, u.gap), Infinity),
    ready: () => !on && rest <= 0 && run > 45,
    start() {
      if (on) return false;
      on = true;
      clock = away = still = 0;
      units = [{ gap: Math.min(run, 46), v: 0 }];
      return true;
    },
    stop,
    /** One car out of the chase, smashed by a golden bike. */
    drop(i: number) {
      units.splice(i, 1);
    },
    step(dt: number, me: Chased): ChaseEvent | null {
      const last = trail[trail.length - 1];
      const moved = last ? Math.hypot(me.x - last.x, me.z - last.z) : 0;
      /* Put back on the road somewhere else: the old line means nothing now. */
      if (moved > 30) {
        trail.length = 0;
        run = 0;
        if (on) stop();
      }
      if (!trail.length || moved > 1.4) {
        run += trail.length ? moved : 0;
        trail.push({ x: me.x, y: me.y, z: me.z, s: run });
        while (trail.length > 2 && trail[1].s < run - TRAIL) trail.shift();
        if (moved <= 30) for (const u of units) u.gap += last ? moved : 0;
      }
      rest = Math.max(0, rest - dt);
      if (!on) return null;
      clock += dt;
      let said: ChaseEvent | null = null;
      if (units.length < 3 && clock > units.length * 12 && run > 60) {
        units.push({ gap: Math.min(run, 70), v: me.speed });
        said = "backup";
      }
      units.sort((a, b) => a.gap - b.gap);
      units.forEach((u, i) => {
        const keep = 6 + i * 8;
        const close = u.gap - keep;
        /* As quick as the bike on a straight, and no quicker than that. */
        const want = Math.min(me.top * 0.99, cornerCap(u.gap), close > 0 ? me.speed + close * 0.4 : Math.max(0, me.speed + close));
        u.v += Math.max(-14 * dt, Math.min(8 * dt, want - u.v));
        u.gap = Math.max(keep - 1.5, u.gap - u.v * dt);
      });
      const near = units.length ? units[0].gap : Infinity;
      if (me.crashed && near < 50) {
        stop();
        return "busted";
      }
      still = near < CAUGHT_GAP && me.speed < 3 ? still + dt : 0;
      away = near > LOST_GAP ? away + dt : 0;
      if (still > 2.2) {
        stop();
        return "busted";
      }
      if (away > 2 || clock > CHASE_S || !units.length) {
        stop();
        return "lost";
      }
      return said;
    },
    cars(): ChaseUnit[] {
      if (!on || trail.length < 2) return [];
      return units.map((u) => {
        const { a, b, k } = back(u.gap);
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        return { x: a.x + dx * k, y: a.y + (b.y - a.y) * k, z: a.z + dz * k, yaw: Math.atan2(dx, -dz), speed: u.v, gap: u.gap };
      });
    },
  };
}
export type Chase = ReturnType<typeof createChase>;
