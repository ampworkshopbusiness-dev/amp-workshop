import type * as THREE from "three";

type Three = typeof import("three");

/** What a tumbling bike can touch. Both answers are for one point in the world. */
export interface CrashGround {
  /** Height of the floor under the point. `y` picks the level: a tunnel or the street over it. */
  floor(x: number, z: number, y: number): number;
  /** Inside something a bike cannot go through: a wall, a trunk, a car, the city limit. */
  solid(x: number, z: number, y: number): boolean;
}

/**
 * The parts of the bike that hit things, in metres from the rear tyre's contact patch with the
 * front wheel along -z: both tyres, the bars, the seat, the pegs and the battery.
 */
const TOUCH: [number, number, number][] = [
  [0, 0.02, 0], [0, 0.32, 0.31], [0, 0.63, 0],
  [0, 0.02, -1.27], [0, 0.32, -1.58], [0, 0.63, -1.27],
  [0.36, 1.12, -0.96], [-0.36, 1.12, -0.96],
  [0, 1.02, 0.12], [0, 0.98, -0.5],
  [0.2, 0.32, -0.62], [-0.2, 0.32, -0.62],
];
/** The first six are tyre. Everything after them is metal, which slides further and scrapes. */
const TYRE = 6;
const GRIP = { tyre: 0.6, metal: 0.26 };
const MASS_AT: [number, number, number] = [0, 0.56, -0.63];
const GRAVITY = 21;
/** Turning inertia over mass, m²: a bike is light but long. */
const SPIN = 0.34;
/** A face this much above a point is a wall to it, not a floor. */
const STEP = 0.4;

/**
 * A crashed bike as one solid body. It bounces, slides and comes to rest on the ground, and
 * stops against everything the ride itself would crash into, so no part of it ends up inside.
 */
export function createCrashBody(T: Three, world: CrashGround) {
  const centre = new T.Vector3(...MASS_AT);
  const parts = TOUCH.map((p) => new T.Vector3(...p).sub(centre));
  const pos = new T.Vector3();
  const vel = new T.Vector3();
  const ang = new T.Vector3();
  const quat = new T.Quaternion();
  const arms = parts.map(() => new T.Vector3());
  const turn = new T.Quaternion();
  const was = new T.Quaternion();
  const v = new T.Vector3();
  const n = new T.Vector3();
  const rn = new T.Vector3();
  const slip = new T.Vector3();

  /** The metal part dragging hardest over the ground this step, and the hardest knock from below. */
  let since = 1;
  const rub = { on: false, x: 0, y: 0, z: 0, speed: 0, bang: 0 };

  const reach = () => arms.forEach((a, i) => a.copy(parts[i]).applyQuaternion(quat));
  const blocked = (a: THREE.Vector3): boolean => {
    const [x, y, z] = [pos.x + a.x, pos.y + a.y, pos.z + a.z];
    return world.solid(x, z, y) || world.floor(x, z, pos.y) - y > STEP;
  };
  /** The first part inside something solid, or -1. */
  const hit = () => arms.findIndex(blocked);
  const pointSpeed = (a: THREE.Vector3) => v.copy(ang).cross(a).add(vel);
  /** Push back along `n` at one part, with grip across it. */
  const knock = (a: THREE.Vector3, bounce: number, grip: number) => {
    const into = pointSpeed(a).dot(n);
    if (into >= 0) return;
    slip.copy(v).addScaledVector(n, -into);
    rn.copy(a).cross(n);
    const push = (-(1 + (into < -1.2 ? bounce : 0)) * into) / (1 + rn.lengthSq() / SPIN);
    vel.addScaledVector(n, push);
    ang.addScaledVector(rn, push / SPIN);
    const along = slip.length();
    if (along < 0.01) return;
    slip.multiplyScalar(-1 / along);
    rn.copy(a).cross(slip);
    const drag = Math.min(grip * push, along / (1 + rn.lengthSq() / SPIN));
    vel.addScaledVector(slip, drag);
    ang.addScaledVector(rn, drag / SPIN);
  };

  return {
    pos,
    vel,
    ang,
    quat,
    rub,
    /** Where the drawn bike goes: its own origin is the rear tyre, not the middle. */
    place(root: THREE.Object3D) {
      root.quaternion.copy(quat);
      root.position.copy(centre).applyQuaternion(quat).negate().add(pos);
    },
    /** Take over from the ridden bike, backed out of whatever it just hit. `back` is a unit vector. */
    start(root: THREE.Object3D, back: { x: number; z: number }) {
      quat.copy(root.quaternion);
      pos.copy(centre).applyQuaternion(quat).add(root.position);
      reach();
      const from = { x: pos.x, z: pos.z };
      for (let d = 0; d <= 2.4; d += 0.08) {
        pos.x = from.x + back.x * d;
        pos.z = from.z + back.z * d;
        if (hit() < 0) return;
      }
      pos.x = from.x;
      pos.z = from.z;
    },
    step(dt: number) {
      const fastest = Math.max(vel.length(), ang.length() * 1.1);
      const slices = Math.min(24, Math.max(2, Math.ceil((fastest * dt) / 0.07)));
      const h = dt / slices;
      const before = rub.speed;
      let touched = false;
      rub.speed = rub.bang = 0;
      for (let k = 0; k < slices; k++) {
        vel.y -= GRAVITY * h;
        reach();
        const stuck = hit() >= 0;
        /* One direction at a time, so a bike that meets a wall still slides along it. */
        for (const axis of ["x", "z"] as const) {
          const old = pos[axis];
          pos[axis] += vel[axis] * h;
          const i = hit();
          if (i < 0 || stuck) continue;
          pos[axis] = old;
          n.set(0, 0, 0);
          n[axis] = -Math.sign(vel[axis] || 1);
          knock(arms[i], 0.32, 0.4);
        }
        const rate = ang.length();
        if (rate > 0.001) {
          was.copy(quat);
          quat.premultiply(turn.setFromAxisAngle(v.copy(ang).multiplyScalar(1 / rate), rate * h)).normalize();
          reach();
          if (!stuck && hit() >= 0) {
            quat.copy(was);
            reach();
            ang.multiplyScalar(-0.25);
          }
        }
        const low = pos.y;
        pos.y += vel.y * h;
        /* A tunnel wall can reach further in than the space below it. */
        if (vel.y > 0 && !stuck && hit() >= 0) {
          pos.y = low;
          vel.y *= -0.2;
        }
        let deep = 0;
        for (const [i, a] of arms.entries()) {
          const under = world.floor(pos.x + a.x, pos.z + a.z, pos.y) - (pos.y + a.y);
          if (under <= 0 || (under > STEP && !stuck)) continue;
          deep = Math.max(deep, under);
          const metal = i >= TYRE;
          pointSpeed(a);
          rub.bang = Math.max(rub.bang, -v.y);
          const along = Math.hypot(v.x, v.z);
          if (metal && along > rub.speed) {
            touched = true;
            rub.speed = along;
            rub.x = pos.x + a.x;
            rub.y = pos.y + a.y + under;
            rub.z = pos.z + a.z;
          }
          n.set(0, 1, 0);
          knock(a, 0.3, metal ? GRIP.metal : GRIP.tyre);
        }
        pos.y += deep;
        const calm = Math.exp(-h * (deep > 0 ? 2.4 : 0.15));
        ang.multiplyScalar(calm);
      }
      /* It skips as it slides. A hop shorter than a blink is still the same scrape. */
      since = touched ? 0 : since + dt;
      rub.on = since < 0.1;
      if (!touched && rub.on) {
        rub.speed = before;
        rub.x += vel.x * dt;
        rub.z += vel.z * dt;
      }
    },
    /** How far the worst part is under the floor or inside a wall, for the checks. */
    depth(): number {
      reach();
      return arms.reduce((m, a) => {
        const [x, y, z] = [pos.x + a.x, pos.y + a.y, pos.z + a.z];
        return Math.max(m, world.solid(x, z, y) ? 1 : 0, world.floor(x, z, pos.y) - y);
      }, 0);
    },
  };
}
