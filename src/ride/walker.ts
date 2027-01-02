import type { CrashMover } from "./crashBody";

/** What someone on foot needs to know about a place. Heights take the level they are on, for tunnels and decks. */
export interface FootGround {
  floor(x: number, z: number, y: number): number;
  solid(x: number, z: number, y: number): boolean;
  water(x: number, z: number): boolean;
  /** The top of the sea, where the floor under it is deeper down. */
  waterTop?: number;
  movers(x: number, z: number): CrashMover[];
}
export interface Walker {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  swimming: boolean;
  /** Seconds left on the ground after a knock, or while getting up. */
  down: number;
}
export interface FootInput {
  run: number;
  turn: number;
  jump: boolean;
}
/** What happened in one step, for the sounds. */
export interface FootEvent {
  jumped: boolean;
  landed: number;
  hit: number;
}

export const RUN = 6.4;
const BACK = 2.6;
const SWIM = 2.2;
const JUMP = 5.8;
const GRAVITY = 15;
/** How far ahead the ground is felt, and the most it may climb over that. */
const FEEL = 0.6;
const CLIMB = 0.95;
/** Seconds to push yourself up off the ground. */
export const GET_UP = 2.6;
/** Getting up, as the eyes go: share of the time, height, how far they look down, and the tilt of the head. */
const RISE: [at: number, high: number, down: number, tilt: number][] = [
  [0, 0.24, 1.3, 0.3],
  [0.16, 0.24, 1.3, 0.28],
  [0.3, 0.46, 1.18, 0.1],
  [0.38, 0.4, 1.2, 0.14],
  [0.56, 0.84, 0.95, -0.1],
  [0.66, 0.86, 0.72, -0.07],
  [1, 1.62, 0, 0],
];
export function rising(left: number): { high: number; down: number; tilt: number } {
  const at = Math.min(1, Math.max(0, 1 - left / GET_UP));
  const i = Math.max(1, RISE.findIndex((k) => k[0] >= at));
  const [a, b] = [RISE[i - 1], RISE[i]];
  const t = (at - a[0]) / (b[0] - a[0]);
  const k = t * t * (3 - 2 * t);
  const mix = (n: 1 | 2 | 3) => a[n] + (b[n] - a[n]) * k;
  return { high: mix(1), down: mix(2), tilt: mix(3) };
}

export const newWalker = (x: number, y: number, z: number, yaw: number, down = 0): Walker => ({ x, y, z, yaw, vx: 0, vy: 0, vz: 0, grounded: true, swimming: false, down });

export function stepWalker(me: Walker, input: FootInput, g: FootGround, dt: number): FootEvent {
  const event: FootEvent = { jumped: false, landed: 0, hit: 0 };
  me.down = Math.max(0, me.down - dt);
  const free = me.down <= 0;
  if (free) me.yaw += input.turn * 2.7 * dt;
  const wet = g.water(me.x, me.z);
  const top = wet ? (g.waterTop ?? g.floor(me.x, me.z, me.y + 0.6)) - 1.15 : -Infinity;
  me.swimming = wet && me.y <= top + 0.1;
  const fast = (input.run > 0 ? RUN : BACK) * input.run * (me.swimming ? SWIM / RUN : 1);
  const [wx, wz] = free ? [Math.sin(me.yaw) * fast, -Math.cos(me.yaw) * fast] : [0, 0];
  /* Little to push against in the air, and a knocked-down rider slides to a stop. */
  const grip = 1 - Math.exp(-dt * (!me.grounded && !me.swimming ? 2 : free ? 11 : 4));
  me.vx += (wx - me.vx) * grip;
  me.vz += (wz - me.vz) * grip;
  if (input.jump && free && (me.grounded || me.swimming)) {
    me.vy = me.swimming ? JUMP * 0.7 : JUMP;
    me.grounded = false;
    event.jumped = true;
  }

  for (const m of g.movers(me.x, me.z)) {
    if (me.y > m.y + m.tall || me.y + 1.7 < m.y) continue;
    const [hx, hz] = [Math.sin(m.yaw), -Math.cos(m.yaw)];
    const along = Math.max(-m.halfLen, Math.min(m.halfLen, (me.x - m.x) * hx + (me.z - m.z) * hz));
    const [dx, dz] = [me.x - m.x - hx * along, me.z - m.z - hz * along];
    const gap = Math.hypot(dx, dz) || 1e-3;
    const over = m.radius + 0.28 - gap;
    if (over <= 0) continue;
    const [nx, nz] = [dx / gap, dz / gap];
    const closing = (m.vx - me.vx) * nx + (m.vz - me.vz) * nz;
    const [px, pz] = [me.x + nx * over, me.z + nz * over];
    if (!g.solid(px, pz, me.y)) [me.x, me.z] = [px, pz];
    if (closing <= 0) continue;
    me.vx += nx * closing;
    me.vz += nz * closing;
    if (closing > 5 + RUN * 0.5 && free) {
      event.hit = closing;
      me.down = 1.1 + GET_UP;
      me.vy = Math.min(4, closing * 0.25);
      me.grounded = false;
    }
  }

  /* One way at a time, so a wall is slid along. Somebody already inside something can always walk out. */
  const stuck = g.solid(me.x, me.z, me.y);
  const step = (dx: number, dz: number): boolean => {
    const far = Math.hypot(dx, dz);
    if (far < 1e-6) return true;
    const [ux, uz] = [dx / far, dz / far];
    if (!stuck && (g.solid(me.x + dx + ux * 0.28, me.z + dz + uz * 0.28, me.y) || g.solid(me.x + dx, me.z + dz, me.y))) return false;
    if (!me.swimming && g.floor(me.x + ux * FEEL, me.z + uz * FEEL, me.y + 0.6) - me.y > CLIMB) return false;
    me.x += dx;
    me.z += dz;
    return true;
  };
  const [dx, dz] = [me.vx * dt, me.vz * dt];
  if (!step(dx, dz)) {
    if (!step(dx, 0)) me.vx = 0;
    if (!step(0, dz)) me.vz = 0;
  }

  const wetNow = g.water(me.x, me.z);
  const ground = g.floor(me.x, me.z, me.y + 0.6);
  const surface = wetNow ? (g.waterTop ?? ground) - 1.15 : -Infinity;
  const floor = g.waterTop === undefined && wetNow ? surface : Math.max(ground, surface);
  /* Walking down a slope keeps the feet on it. A real drop is a fall. */
  if (me.grounded && me.y - floor < 0.35) me.y = floor;
  else {
    me.grounded = false;
    me.vy -= GRAVITY * dt;
    me.y += me.vy * dt;
  }
  if (me.y <= floor) {
    if (!me.grounded) event.landed = -me.vy;
    me.y = floor;
    me.vy = 0;
    me.grounded = true;
  }
  return event;
}
