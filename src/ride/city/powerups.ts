import { OPEN_STREET_EDGES, UNDERPASSES, collidesAt, heightAtPoint, surfaceAtPoint } from "./layout";
import type { Spot } from "./missions";

/** Boosts lying in the road. Riding through one turns it on for a few seconds. */
export type PowerKind = "coins" | "speed" | "torque" | "gold";
export const POWERS: { id: PowerKind; seconds: number; color: number }[] = [
  { id: "coins", seconds: 20, color: 0xffc62e },
  { id: "speed", seconds: 12, color: 0x23d9ff },
  { id: "torque", seconds: 12, color: 0xff4a3d },
  { id: "gold", seconds: 14, color: 0xffa400 },
];
const BACK_S = 50;
/** Picking up the same boost again while it runs stacks it: 2x, 3x, then 4x. */
export const MAX_LEVEL = 3;
/** What a membership multiplies every boost by. */
export const MEMBER_BUFF = 1.5;
const REACH = 2.3;
/** What a gold statue pays when it breaks. */
export const GOLD_COINS = { car: 5, person: 2 };

export const POWER_SPOTS: (Spot & { kind: number })[] = (() => {
  const out: (Spot & { kind: number })[] = [];
  const add = (x: number, z: number, hint?: number) => {
    if (surfaceAtPoint(x, z, hint) !== "road" || collidesAt(x, z, 1.2, hint)) return;
    if (out.some((s) => Math.hypot(s.x - x, s.z - z) < 90)) return;
    out.push({ x, y: heightAtPoint(x, z, hint), z, kind: (out.length * 3) % 4 });
  };
  /* One of each within sight of the start. */
  add(-60, 60.8);
  OPEN_STREET_EDGES.forEach((e, i) => {
    const flat = Math.abs(e.x2 - e.x1) > Math.abs(e.z2 - e.z1);
    const side = i % 2 ? 3.2 : -3.2;
    add(e.x1 + (e.x2 - e.x1) * 0.62 + (flat ? 0 : side), e.z1 + (e.z2 - e.z1) * 0.62 + (flat ? side : 0));
  });
  for (const u of UNDERPASSES) if (u.b - u.a > 150) {
    const s = (u.a + u.b) / 2 + 22;
    if (u.axis === "x") add(s, u.at - 3.2, -u.depth);
    else add(u.at - 3.2, s, -u.depth);
  }
  return out;
})();

export function createPowerups() {
  const back = new Float32Array(POWER_SPOTS.length);
  const left: Record<PowerKind, number> = { coins: 0, speed: 0, torque: 0, gold: 0 };
  const level: Record<PowerKind, number> = { coins: 0, speed: 0, torque: 0, gold: 0 };
  let clock = 0;
  const times = (k: PowerKind, member: boolean) => (left[k] > 0 ? (1 + level[k]) * (member ? MEMBER_BUFF : 1) : 1);
  return {
    /** How much a boost multiplies by right now: 1 when it is off. */
    times,
    up: (i: number) => back[i] <= clock,
    on: (k: PowerKind) => left[k] > 0,
    /** Everything running, with the share of its time that is left. */
    active: (member: boolean) => POWERS.filter((p) => left[p.id] > 0).map((p) => ({ id: p.id, share: left[p.id] / p.seconds, times: times(p.id, member) })),
    /** Returns what was picked up this frame. */
    step(f: Spot & { dt: number; speed: number }): PowerKind[] {
      clock += f.dt;
      for (const p of POWERS) left[p.id] = Math.max(0, left[p.id] - f.dt);
      const got: PowerKind[] = [];
      const reach = Math.max(REACH, f.speed * f.dt);
      POWER_SPOTS.forEach((s, i) => {
        if (back[i] > clock || Math.hypot(s.x - f.x, s.z - f.z) > reach || Math.abs(s.y - f.y) > 2.5) return;
        back[i] = clock + BACK_S;
        const p = POWERS[s.kind];
        level[p.id] = left[p.id] > 0 ? Math.min(MAX_LEVEL, level[p.id] + 1) : 1;
        left[p.id] = p.seconds;
        got.push(p.id);
      });
      return got;
    },
  };
}
export type Powerups = ReturnType<typeof createPowerups>;
