import type * as THREE from "three";
import { groundNormal, type CrashGround } from "./crashBody";

type Three = typeof import("three");

/**
 * The rider coming off, for the first-person view. Nobody is drawn: it is a few loose joints that
 * fall, roll and slide like a body does, and the view rides along where the head is.
 */
const HEAD = 0;
const [LEFT, RIGHT, HIPS, KNEES, FEET] = [1, 2, 3, 4, 5];
/** Sitting on the bike, measured from the head: right, up, ahead. */
const SEATED: [number, number, number][] = [[0, 0, 0], [-0.2, -0.3, -0.05], [0.2, -0.3, -0.05], [0, -0.78, -0.22], [0, -0.82, 0.2], [0, -1.22, 0.02]];
/** Room each joint keeps from the floor and from walls. The head's is a helmet. */
const ROOM = [0.24, 0.13, 0.13, 0.15, 0.09, 0.08];
/** Bones, and how far each one may fold: a neck and a waist bend, a shoulder line does not. */
const BONES: [number, number, number, number][] = [
  [HEAD, LEFT, 0.96, 1.02], [HEAD, RIGHT, 0.96, 1.02], [LEFT, RIGHT, 1, 1],
  [LEFT, HIPS, 0.97, 1.02], [RIGHT, HIPS, 0.97, 1.02], [HEAD, HIPS, 0.82, 1.04],
  [HIPS, KNEES, 1, 1], [KNEES, FEET, 1, 1], [HIPS, FEET, 0.6, 1.9], [HEAD, KNEES, 0.55, 1.5],
];
/** How far over the view rests once the rider is down. */
const LYING = 1.15;
const GRAVITY = 15;
/** Cloth and leather on the road, m/s² of speed lost while a joint is down. */
const SCRUB = 8.5;
const SLICE = 1 / 120;
/** A face this much above a joint is a wall to it, not a floor. */
const STEP = 0.4;
/** Fastest the view turns, radians a second: a real tumble, but one the eye can follow. */
const TURN = 8;
/** The bike is something to bounce off too. */
const BIKE = 0.62;

export function createRiderFall(T: Three, world: CrashGround) {
  const at = SEATED.map(() => new T.Vector3());
  const old = SEATED.map(() => new T.Vector3());
  const safe = SEATED.map(() => new T.Vector3());
  const rest = BONES.map(([a, b]) => new T.Vector3(...SEATED[a]).distanceTo(new T.Vector3(...SEATED[b])));
  const quat = new T.Quaternion();
  const [up, side, gaze, want, d] = [0, 1, 2, 3, 4].map(() => new T.Vector3());
  const basis = new T.Matrix4();
  const goal = new T.Quaternion();
  let [left, age, lying] = [0, 0, 0];
  /** The hardest any joint has met the road or a wall since it was last asked for, m/s. */
  let knock = 0;

  /** Which level the body is on, a tunnel or the street over it, goes by the hips as well as the joint. */
  const level = (y: number) => Math.min(y, at[HIPS].y) + 0.35;

  /** No room for this joint here: checked all round it, so the view never looks through a wall. */
  const blocked = (i: number, x: number, z: number, y: number): boolean => {
    const r = ROOM[i];
    for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]])
      if (world.solid(x + dx, z + dz, y) || world.floor(x + dx, z + dz, level(y)) - y > STEP) return true;
    return false;
  };
  const settle = (i: number, h: number) => {
    const [p, q, s] = [at[i], old[i], safe[i]];
    if (blocked(i, p.x, p.z, p.y)) {
      /* Slide along whatever is there; bounce a little off the side that is shut. */
      const [vx, vz] = [p.x - q.x, p.z - q.z];
      knock = Math.max(knock, Math.hypot(vx, vz) / SLICE);
      const alongX = !blocked(i, p.x, s.z, p.y);
      const alongZ = !alongX && !blocked(i, s.x, p.z, p.y);
      if (!alongX) [p.x, q.x] = [s.x, s.x + vx * 0.25];
      if (!alongZ) [p.z, q.z] = [s.z, s.z + vz * 0.25];
      if (!alongX && !alongZ && blocked(i, p.x, p.z, p.y)) {
        const vy = p.y - q.y;
        [p.y, q.y] = [s.y, s.y - vy * 0.2];
      }
    }
    const low = world.floor(p.x, p.z, level(p.y)) + ROOM[i];
    if (p.y < low) {
      const vy = p.y - q.y;
      knock = Math.max(knock, -vy / h);
      p.y = low;
      q.y = low + (vy < -1.1 * h ? vy * 0.28 : 0);
      const [vx, vz] = [p.x - q.x, p.z - q.z];
      const v = Math.hypot(vx, vz);
      const keep = v > 1e-7 ? Math.max(0, 1 - (SCRUB * h * h) / v) : 0;
      q.x = p.x - vx * keep;
      q.z = p.z - vz * keep;
      if (world.steep) {
        groundNormal(world, p.x, p.z, level(p.y), d);
        q.x -= d.x * d.y * GRAVITY * h * h;
        q.z -= d.z * d.y * GRAVITY * h * h;
      }
    }
    s.copy(p);
  };

  return {
    head: at[HEAD],
    quat,
    /**
     * Leave the bike. `eye` and `look` are the view as it was, `velocity` is the bike's, and the
     * two tumbles (radians a second) pitch the body over the bars and roll it to the right.
     */
    start(eye: THREE.Vector3, look: THREE.Quaternion, ahead: THREE.Vector3, velocity: THREE.Vector3, pitch: number, roll: number) {
      quat.copy(look);
      [left, age, lying, knock] = [0, 0, 0, 0];
      up.set(0, 1, 0);
      side.copy(ahead).cross(up).normalize();
      for (const [i, [r, u, f]] of SEATED.entries()) {
        const p = at[i].copy(eye).addScaledVector(side, r).addScaledVector(ahead, f);
        p.y = Math.max(p.y + u, world.floor(p.x, p.z, eye.y - 0.8) + ROOM[i]);
        safe[i].copy(p);
      }
      /* A joint that starts out inside something hangs off the head instead. */
      for (let i = 1; i < at.length; i++) if (blocked(i, at[i].x, at[i].z, at[i].y)) safe[i].copy(at[i].copy(at[HEAD]));
      for (const [i, p] of at.entries()) {
        const [, u, f] = SEATED[i];
        /* About the hips: what is above them goes forward and over, what is below them trails. */
        const above = u - SEATED[HIPS][1];
        d.copy(velocity).addScaledVector(ahead, pitch * above).addScaledVector(side, roll * above);
        d.y -= pitch * (f - SEATED[HIPS][2]);
        old[i].copy(p).addScaledVector(d, -SLICE);
      }
    },
    step(dt: number, bike: THREE.Vector3) {
      age += dt;
      left = Math.min(left + dt, 0.1);
      while (left >= SLICE) {
        left -= SLICE;
        for (const [i, p] of at.entries()) {
          d.copy(p).sub(old[i]).multiplyScalar(0.9994);
          /* Thrown hard into a wall, a joint moves less than its own size at a time. */
          if (d.length() > 0.55) d.setLength(0.55);
          old[i].copy(p);
          p.add(d);
          p.y -= GRAVITY * SLICE * SLICE;
        }
        for (let k = 0; k < 6; k++)
          for (const [n, [a, b, lo, hi]] of BONES.entries()) {
            d.copy(at[b]).sub(at[a]);
            const long = d.length() || 1e-6;
            const to = Math.min(rest[n] * hi, Math.max(rest[n] * lo, long));
            if (to === long) continue;
            d.multiplyScalar(((long - to) / long) * 0.5);
            at[a].add(d);
            at[b].sub(d);
          }
        for (const m of world.movers?.(at[HIPS].x, at[HIPS].z) ?? [])
          for (const [i, p] of at.entries()) {
            if (p.y - ROOM[i] > m.y + m.tall) continue;
            const [c, s] = [Math.cos(m.yaw), Math.sin(m.yaw)];
            const along = Math.max(-m.halfLen, Math.min(m.halfLen, (p.x - m.x) * c + (p.z - m.z) * s));
            d.set(p.x - m.x - c * along, 0, p.z - m.z - s * along);
            const deep = m.radius + ROOM[i] - d.length();
            if (deep > 0) p.addScaledVector(d.normalize(), Math.min(deep, 0.12));
          }
        if (age > 0.25) {
          d.copy(at[HEAD]).sub(bike);
          const near = d.length();
          if (near < BIKE) at[HEAD].addScaledVector(d.multiplyScalar(1 / (near || 1)), Math.min(BIKE - near, 0.05));
        }
        for (let i = 0; i < at.length; i++) settle(i, SLICE);
      }
      /* The way the body faces turns the head, and the neck does the rest: it keeps the eyes off
         the road, and once the body slows they find the bike. */
      const head = at[HEAD];
      up.copy(head).sub(at[HIPS]).normalize();
      side.copy(at[RIGHT]).sub(at[LEFT]).normalize();
      gaze.copy(up).cross(side).normalize();
      const slow = 1 - Math.min(1, head.distanceTo(old[HEAD]) / SLICE / 5);
      const calm = Math.min(1, Math.max(0, (age - 0.7) / 0.7)) * (0.35 + 0.65 * slow);
      want.copy(bike).sub(head);
      want.y += 0.25;
      gaze.lerp(want.normalize(), calm * 0.85).normalize();
      const low = 1 - Math.min(1, Math.max(0, head.y - world.floor(head.x, head.z, level(head.y)) - 0.3) / 1.1);
      const least = -0.95 + low * 0.9;
      if (gaze.y < least) {
        const flat = Math.hypot(gaze.x, gaze.z);
        if (flat < 0.05) gaze.set(want.x, 0, want.z).normalize();
        const k = Math.sqrt(1 - least * least) / (Math.hypot(gaze.x, gaze.z) || 1);
        gaze.set(gaze.x * k, least, gaze.z * k);
      }
      if (Math.abs(up.dot(gaze)) > 0.94) up.copy(side).cross(gaze);
      /* Nobody lies on the crown of their head: at rest the view is on its side, whichever side is nearer. */
      if (calm > 0) {
        d.set(-gaze.z, 0, gaze.x).normalize();
        if (!lying) lying = up.dot(d) < 0 ? -1 : 1;
        d.multiplyScalar(lying * Math.sin(LYING));
        d.y += Math.cos(LYING);
        up.lerp(d, Math.min(1, calm * 1.6)).normalize();
      }
      basis.lookAt(head, d.copy(head).add(gaze), up);
      goal.setFromRotationMatrix(basis);
      quat.rotateTowards(goal, Math.min(TURN * dt, quat.angleTo(goal) * (1 - Math.exp(-dt * 11))));
    },
    /** How hard the body has just hit something, m/s. Asking clears it. */
    hit(): number {
      const k = knock;
      knock = 0;
      return k;
    },
    /** How far any joint is inside the floor or a wall, for the checks. */
    depth(): number {
      return at.reduce((m, p, i) => Math.max(m, world.solid(p.x, p.z, p.y) ? 1 : 0, world.floor(p.x, p.z, level(p.y)) + ROOM[i] - p.y), 0);
    },
    speed: () => at[HIPS].distanceTo(old[HIPS]) / SLICE,
  };
}
