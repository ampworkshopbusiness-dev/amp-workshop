import type { CrashMover } from "./crashBody";

/** What someone on foot needs to know about a place. Heights take the level they are on, for tunnels and decks. */
export interface FootGround {
  floor(x: number, z: number, y: number): number;
  solid(x: number, z: number, y: number): boolean;
  water(x: number, z: number): boolean;
  /** The top of the water here, where `floor` is the bed under it. Without it there is no diving: `floor` is the water. */
  top?(x: number, z: number): number;
  /** The top of whatever is solid here, when hands can reach over it. Null where there is nothing to climb. */
  roof?(x: number, z: number, y: number): number | null;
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
  /** Holding on to a wall or a steep bank. */
  climbing: boolean;
  /** Seconds left on the ground after a knock, or while getting up. */
  down: number;
}
export interface FootInput {
  run: number;
  turn: number;
  /** Stepping sideways, right is 1. Used when the mouse does the turning. */
  side?: number;
  /** A sprint: at least twice as fast, on land or in the water. */
  sprint?: boolean;
  /** How far up the eyes look, radians. A swimmer goes where they look. */
  gaze?: number;
  /** Swimming up. */
  rise?: boolean;
  jump: boolean;
}
/** What happened in one step, for the sounds. */
export interface FootEvent {
  jumped: boolean;
  landed: number;
  hit: number;
  /** A hand found the next hold. */
  grip: boolean;
  /** Over the top of a climb. */
  topped: boolean;
}

export const RUN = 6.4;
export const SPRINT = 2.1;
const BACK = 2.6;
const SWIM = 2.2;
/** How much of a swimmer hangs below the surface. */
const FLOAT = 1.15;
const JUMP = 5.8;
const GRAVITY = 15;
/** How far ahead the ground is felt, and the most it may climb over that. */
const FEEL = 0.6;
const CLIMB = 0.95;
/** Going up a wall, m/s, and how far apart the holds are. */
export const SCALE = 1.9;
const HOLD = 0.62;
/** How far ahead of the chest a hand reaches. */
const ARM = 0.62;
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

export const newWalker = (x: number, y: number, z: number, yaw: number, down = 0): Walker => ({ x, y, z, yaw, vx: 0, vy: 0, vz: 0, grounded: true, swimming: false, climbing: false, down });

export function stepWalker(me: Walker, input: FootInput, g: FootGround, dt: number): FootEvent {
  const event: FootEvent = { jumped: false, landed: 0, hit: 0, grip: false, topped: false };
  /* Nobody starts getting up while still sliding. */
  const sliding = me.down > 0 && Math.hypot(me.vx, me.vz) > 1.6;
  me.down = Math.max(sliding ? Math.min(me.down, GET_UP) : 0, me.down - dt);
  const free = me.down <= 0;
  if (free) me.yaw += input.turn * 2.7 * dt;
  const wet = g.water(me.x, me.z);
  /* Where the feet hang when the head is out of the water. */
  const top = wet ? (g.top?.(me.x, me.z) ?? g.floor(me.x, me.z, me.y + 0.6)) - FLOAT : -Infinity;
  me.swimming = wet && me.y <= top + 0.1;
  const hurry = input.sprint && input.run > 0 ? SPRINT : 1;
  const gaze = input.gaze ?? 0;
  /* Under water, or looking well down into it, a stroke goes along the view. */
  const deep = me.swimming && !!g.top && free && (top - me.y > 0.35 || gaze < -0.45);
  const fast = (input.run > 0 ? RUN : BACK) * input.run * (me.swimming ? SWIM / RUN : 1) * hurry * (deep ? Math.cos(gaze) : 1);
  const across = (input.side ?? 0) * (me.swimming ? SWIM : RUN * 0.72);
  /* Going forward and sideways at once is no faster than either. */
  const even = fast && across ? Math.max(Math.abs(fast), Math.abs(across)) / Math.hypot(fast, across) : 1;
  const [sin, cos] = [Math.sin(me.yaw) * even, Math.cos(me.yaw) * even];
  const [wx, wz] = free ? [sin * fast + cos * across, sin * across - cos * fast] : [0, 0];
  /* Little to push against in the air, and a knocked-down rider slides to a stop. */
  if (free || me.swimming || !me.grounded) {
    const grip = 1 - Math.exp(-dt * (me.swimming ? 3.5 : !me.grounded ? (free ? 2 : 0.2) : 11));
    me.vx += (wx - me.vx) * grip;
    me.vz += (wz - me.vz) * grip;
  } else {
    /* On the ground it rubs off at an even rate, so a fast fall slides a long way. */
    const pace = Math.hypot(me.vx, me.vz);
    const keep = pace > 0 ? Math.max(0, pace - dt * 9) / pace : 0;
    me.vx *= keep;
    me.vz *= keep;
  }
  if (input.jump && free && (me.swimming ? top - me.y < 0.35 : me.grounded)) {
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

  /** In the way, unless the feet are already level with the top of it. */
  const blocked = (x: number, z: number): boolean => g.solid(x, z, me.y) && !((g.roof?.(x, z, me.y) ?? Infinity) <= me.y + 0.3);
  /** The ground, or the roof somebody stands on. */
  const footing = (x: number, z: number): number => {
    const roof = g.roof?.(x, z, me.y) ?? -Infinity;
    return Math.max(g.floor(x, z, me.y + 0.6), roof <= me.y + 0.3 ? roof : -Infinity);
  };

  /* Up a wall: hands on it, and over the top. Letting go of forward holds on, pulling back or jumping lets go. */
  const [ax, az] = [Math.sin(me.yaw), -Math.cos(me.yaw)];
  const edge = (): number | null => {
    for (const reach of [0.3, ARM]) {
      const [x, z] = [me.x + ax * reach, me.z + az * reach];
      const roof = g.solid(x, z, me.y) ? (g.roof?.(x, z, me.y) ?? null) : null;
      if (g.solid(x, z, me.y) && roof === null) return null;
      const top = Math.max(roof ?? -Infinity, g.floor(x, z, me.y + 0.6));
      if (top > me.y + 0.3) return top;
    }
    return null;
  };
  if (me.climbing) {
    const top = free && !input.jump && input.run >= 0 ? edge() : null;
    if (top === null) me.climbing = false;
    else {
      const was = Math.floor(me.y / HOLD);
      me.y = Math.min(top, me.y + (input.run > 0 ? SCALE * (input.sprint ? 1.5 : 1) * dt : 0));
      me.vx = me.vy = me.vz = 0;
      me.grounded = false;
      event.grip = Math.floor(me.y / HOLD) !== was;
      if (top - me.y > 0.3) return event;
      /* Chest over the edge: onto it. */
      me.climbing = false;
      me.y = top;
      me.x += ax * ARM;
      me.z += az * ARM;
      me.grounded = true;
      event.topped = true;
      return event;
    }
  }

  /* One way at a time, so a wall is slid along. Somebody already inside something can always walk out. */
  const stuck = blocked(me.x, me.z);
  const step = (dx: number, dz: number): boolean => {
    const far = Math.hypot(dx, dz);
    if (far < 1e-6) return true;
    const [ux, uz] = [dx / far, dz / far];
    if (!stuck && (blocked(me.x + dx + ux * 0.28, me.z + dz + uz * 0.28) || blocked(me.x + dx, me.z + dz))) return false;
    if (!me.swimming && g.floor(me.x + ux * FEEL, me.z + uz * FEEL, me.y + 0.6) - me.y > CLIMB) return false;
    me.x += dx;
    me.z += dz;
    return true;
  };
  /* Short moves, so somebody thrown at speed never goes through a wall. */
  const before = Math.hypot(me.vx, me.vz);
  const moves = Math.max(1, Math.ceil((before * dt) / 0.4));
  for (let i = 0; i < moves; i++) {
    const [dx, dz] = [(me.vx * dt) / moves, (me.vz * dt) / moves];
    if (step(dx, dz)) continue;
    if (!step(dx, 0)) me.vx = 0;
    if (!step(0, dz)) me.vz = 0;
  }
  /* Walked square into something with a top to it: start up it. */
  if (g.roof && free && !me.swimming && input.run > 0 && before > 0.2 && Math.hypot(me.vx, me.vz) < before * 0.45) {
    const top = edge();
    if (top !== null) me.climbing = true;
  }
  if (!free && before - Math.hypot(me.vx, me.vz) > 4) event.hit = Math.max(event.hit, before - Math.hypot(me.vx, me.vz));

  const wetNow = g.water(me.x, me.z);
  const ground = footing(me.x, me.z);
  const surface = wetNow ? (g.top?.(me.x, me.z) ?? ground) - FLOAT : -Infinity;
  /* Deep water: held up by it, free to go down to the bed. Leaping out of it is a jump like any other. */
  if (wetNow && g.top && me.y <= surface + 0.1 && surface > ground && !(me.vy > 2.2 && surface - me.y < 0.35)) {
    const under = surface - me.y;
    const dive = deep ? Math.sin(gaze) * (input.run > 0 ? SWIM * hurry : BACK * 0.4) * input.run : 0;
    /* Left alone you drift back up, and near the top you ride the swell. */
    const want = input.rise && free && under > 0.05 ? 2.4 : dive || (under < 0.35 ? under * 5 : Math.min(1, under * 1.5));
    me.vy += (want - me.vy) * (1 - Math.exp(-dt * 5));
    /* A wave lifts you as fast as it comes, so it never rolls over your eyes. */
    if (!dive && under < 0.6 && under > 0) me.y += under * (1 - Math.exp(-dt * 8));
    me.y = Math.max(ground, Math.min(surface, me.y + me.vy * dt));
    me.grounded = false;
    me.swimming = true;
    return event;
  }
  const floor = !g.top && wetNow ? surface : Math.max(ground, surface);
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
