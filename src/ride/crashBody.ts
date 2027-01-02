import type * as THREE from "three";

type Three = typeof import("three");

/** Straight out of the ground here, not straight up: what makes a steep slope slide. */
export function groundNormal(world: CrashGround, x: number, z: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  if (!world.steep) return out.set(0, 1, 0);
  const D = 0.7;
  return out.set(world.floor(x - D, z, y) - world.floor(x + D, z, y), 2 * D, world.floor(x, z - D, y) - world.floor(x, z + D, y)).normalize();
}

/** What a tumbling bike can touch. Both answers are for one point in the world. */
export interface CrashGround {
  /** Height of the floor under the point. `y` picks the level: a tunnel or the street over it. */
  floor(x: number, z: number, y: number): number;
  /** Inside something a bike cannot go through: a wall, a trunk, a car, the city limit. */
  solid(x: number, z: number, y: number): boolean;
  /** The ground has steep hills and cliffs, so what lies on one slides down it. */
  steep?: boolean;
  /** Traffic close enough to matter: it moves, so it can drive into a bike that is lying still. */
  movers?(x: number, z: number): CrashMover[];
  /** The hardest knock of this step with one of them. `nx, nz` points from it to the bike. */
  struck?(m: CrashMover, x: number, y: number, z: number, nx: number, nz: number, closing: number): void;
}

/** A car or a cyclist as a tumbling bike meets it: a capsule along its heading. */
export interface CrashMover {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  halfLen: number;
  radius: number;
  tall: number;
  vx: number;
  vz: number;
  /** About as heavy as the bike, so it takes half the knock. */
  light: boolean;
}

/** One wheel as the crashed bike has it: where its hub is, which way its axle points, and its tyre. */
export interface CrashWheel {
  at: THREE.Vector3;
  axle: THREE.Vector3;
  radius: number;
  /** Half the width of the tyre. */
  half: number;
}

/**
 * The rest of the bike that hits things, in metres from the rear tyre's contact patch with the
 * front wheel along -z: the bars, the seat, the pegs and the battery.
 */
const METAL: [number, number, number][] = [
  [0.36, 1.12, -0.96], [-0.36, 1.12, -0.96],
  [0, 1.02, 0.12], [0, 0.98, -0.5],
  [0.2, 0.32, -0.62], [-0.2, 0.32, -0.62],
];
/** Points around each tyre that can meet a wall or a kerb. */
const RIM = 8;
/** The road is drawn a touch above the height the ride works with. */
const SKIN = 0.02;
/** Metal slides further than rubber, and scrapes. */
const GRIP = { tyre: 0.6, metal: 0.26 };
const MASS_AT: [number, number, number] = [0, 0.56, -0.63];
const GRAVITY = 21;
/** Turning inertia over mass, m²: a bike is light but long. */
const SPIN = 0.34;
/** How far a car can shove the bike clear in one slice of a step. */
const SHOVE = 0.12;
/** A face this much above a point is a wall to it, not a floor. */
const STEP = 0.4;

/**
 * A crashed bike as one solid body. It bounces, slides and comes to rest on the ground, and
 * stops against everything the ride itself would crash into, so no part of it ends up inside.
 */
export function createCrashBody(T: Three, world: CrashGround) {
  const centre = new T.Vector3(...MASS_AT);
  const metal = METAL.map((p) => new T.Vector3(...p).sub(centre));
  let wheels: CrashWheel[] = [0, -1.27].map((z) => ({ at: new T.Vector3(0, 0.3175, z).sub(centre), axle: new T.Vector3(1, 0, 0), radius: 0.3175, half: 0.045 }));
  const TYRE = wheels.length * RIM;
  /** Every part that can meet a wall, from the middle of the bike: the outside of both tyres, then metal. */
  const parts = [...Array.from({ length: TYRE }, () => new T.Vector3()), ...metal];
  /** The same for the floor, but with each tyre as a round tube: its core line, and its lowest point. */
  const cores = Array.from({ length: TYRE }, () => new T.Vector3());
  const lows = Array.from({ length: TYRE + wheels.length + metal.length }, () => new T.Vector3());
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

  /* Lying still: where it was half a second ago, and how long it has hardly moved from there. */
  const stillAt = new T.Vector3();
  const stillTurn = new T.Quaternion();
  let still = 0;
  let asleep = false;

  /** The metal part dragging hardest over the ground this step, and the hardest knock from below. */
  let since = 1;
  const rub = { on: false, x: 0, y: 0, z: 0, speed: 0, bang: 0 };

  const setWheels = (list: CrashWheel[]) => {
    wheels = list;
    for (const [w, wheel] of list.entries()) {
      v.set(0, 1, 0).addScaledVector(wheel.axle, -wheel.axle.y).normalize();
      n.copy(wheel.axle).cross(v);
      for (let k = 0; k < RIM; k++) {
        const a = (k / RIM) * Math.PI * 2;
        rn.copy(v).multiplyScalar(Math.cos(a)).addScaledVector(n, Math.sin(a));
        parts[w * RIM + k].copy(wheel.at).addScaledVector(rn, wheel.radius);
        cores[w * RIM + k].copy(wheel.at).addScaledVector(rn, wheel.radius - wheel.half);
      }
    }
  };
  setWheels(wheels);
  const reach = () => {
    arms.forEach((a, i) => a.copy(parts[i]).applyQuaternion(quat));
    cores.forEach((c, i) => {
      lows[i].copy(c).applyQuaternion(quat);
      lows[i].y -= wheels[Math.floor(i / RIM)].half;
    });
    /* The exact lowest point of each tyre, whichever way up it is. */
    for (const [w, wheel] of wheels.entries()) {
      n.copy(wheel.axle).applyQuaternion(quat);
      v.set(0, -1, 0).addScaledVector(n, n.y);
      const flat = v.length();
      const low = lows[TYRE + w].copy(wheel.at).applyQuaternion(quat);
      if (flat > 0.001) low.addScaledVector(v, (wheel.radius - wheel.half) / flat);
      low.y -= wheel.half;
    }
    for (let i = 0; i < metal.length; i++) lows[TYRE + wheels.length + i].copy(arms[TYRE + i]);
  };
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

  /** How deep one part is inside a mover, with the way out left in `n`. */
  const inside = (m: CrashMover, a: THREE.Vector3): number => {
    const y = pos.y + a.y - m.y;
    if (y > m.tall || y < -0.5) return 0;
    const [c, s] = [Math.cos(m.yaw), Math.sin(m.yaw)];
    const [dx, dz] = [pos.x + a.x - m.x, pos.z + a.z - m.z];
    const along = Math.max(-m.halfLen, Math.min(m.halfLen, dx * c + dz * s));
    n.set(dx - c * along, 0, dz - s * along);
    const d = n.length();
    if (d < 0.001) n.set(-s, 0, c);
    else n.multiplyScalar(1 / d);
    return m.radius - d;
  };
  const deepest = (m: CrashMover): { i: number; deep: number } => {
    let [at, deep] = [-1, 0];
    for (const [i, a] of arms.entries()) {
      const d = inside(m, a);
      if (d > deep) [at, deep] = [i, d];
    }
    return { i: at, deep };
  };
  const kept = new T.Vector3();
  const spun = new T.Vector3();
  /** Traffic hits back: the bike takes the knock at the car's own speed and is pushed clear of it. */
  const meet = (m: CrashMover, stuck: boolean): number => {
    const { i, deep } = deepest(m);
    if (i < 0) return 0;
    const a = arms[i];
    inside(m, a);
    kept.copy(vel);
    spun.copy(ang);
    vel.x -= m.vx;
    vel.z -= m.vz;
    const closing = -pointSpeed(a).dot(n);
    const [nx, nz] = [n.x, n.z];
    knock(a, 0.35, 0.3);
    vel.x += m.vx;
    vel.z += m.vz;
    if (m.light) {
      vel.lerp(kept, 0.5);
      ang.lerp(spun, 0.5);
    }
    const [x, z] = [pos.x, pos.z];
    const out = Math.min(SHOVE, deep);
    pos.x += nx * out;
    pos.z += nz * out;
    /* Never through a wall to get away from a car. */
    if (!stuck && hit() >= 0) [pos.x, pos.z] = [x, z];
    n.set(nx, 0, nz);
    return closing;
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
    /**
     * Take over from the ridden bike, backed out of whatever it just hit. `back` is a unit vector.
     * `at` is the wheels as they are right now, turned bars and squeezed fork included, in the
     * bike's own space.
     */
    start(root: THREE.Object3D, back: { x: number; z: number }, at?: CrashWheel[]) {
      [still, asleep] = [0, false];
      if (at) setWheels(at.map((w) => ({ ...w, at: w.at.clone().sub(centre) })));
      quat.copy(root.quaternion);
      pos.copy(centre).applyQuaternion(quat).add(root.position);
      reach();
      const from = { x: pos.x, z: pos.z };
      const cars = world.movers?.(pos.x, pos.z) ?? [];
      for (let d = 0; d <= 2.4; d += 0.08) {
        pos.x = from.x + back.x * d;
        pos.z = from.z + back.z * d;
        if (hit() < 0 && cars.every((m) => deepest(m).i < 0)) return;
      }
      pos.x = from.x;
      pos.z = from.z;
    },
    step(dt: number) {
      const cars = world.movers?.(pos.x, pos.z) ?? [];
      /* Once it lies still there is nothing left to work out, until a car comes near. */
      if (asleep && !cars.length && vel.lengthSq() + ang.lengthSq() < 1e-6) return;
      asleep = false;
      const fastest = Math.max(vel.length(), ang.length() * 1.1, ...cars.map((m) => Math.hypot(m.vx, m.vz)));
      let worst: { m: CrashMover; closing: number; x: number; y: number; z: number; nx: number; nz: number } | null = null;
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
        for (const m of cars) {
          const closing = meet(m, stuck);
          if (closing > (worst?.closing ?? 0.5)) {
            const a = arms[Math.max(0, deepest(m).i)];
            worst = { m, closing, x: pos.x + a.x, y: pos.y + a.y, z: pos.z + a.z, nx: n.x, nz: n.z };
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
        reach();
        for (const [i, a] of lows.entries()) {
          const under = world.floor(pos.x + a.x, pos.z + a.z, pos.y) + SKIN - (pos.y + a.y);
          if (under <= 0 || (under > STEP && !stuck)) continue;
          deep = Math.max(deep, under);
          const hard = i >= TYRE + wheels.length;
          pointSpeed(a);
          rub.bang = Math.max(rub.bang, -v.y);
          const along = Math.hypot(v.x, v.z);
          if (hard && along > rub.speed) {
            touched = true;
            rub.speed = along;
            rub.x = pos.x + a.x;
            rub.y = pos.y + a.y + under;
            rub.z = pos.z + a.z;
          }
          groundNormal(world, pos.x + a.x, pos.z + a.z, pos.y, n);
          knock(a, 0.3, hard ? GRIP.metal : GRIP.tyre);
        }
        pos.y += deep;
        const calm = Math.exp(-h * (deep > 0 ? 2.4 : 0.15));
        ang.multiplyScalar(calm);
      }
      if (worst) world.struck?.(worst.m, worst.x, worst.y, worst.z, worst.nx, worst.nz, worst.closing);
      /* It skips as it slides. A hop shorter than a blink is still the same scrape. */
      since = touched ? 0 : since + dt;
      rub.on = since < 0.1;
      if (!touched && rub.on) {
        rub.speed = before;
        rub.x += vel.x * dt;
        rub.z += vel.z * dt;
      }
      if (cars.length || stillAt.distanceToSquared(pos) > 4e-4 || Math.abs(stillTurn.dot(quat)) < 0.99995) {
        still = 0;
        stillAt.copy(pos);
        stillTurn.copy(quat);
      } else if ((still += dt) > 0.6) {
        asleep = true;
        vel.set(0, 0, 0);
        ang.set(0, 0, 0);
        rub.on = false;
        rub.speed = rub.bang = 0;
      }
    },
    /** How far the worst part is under the floor or inside a wall, for the checks. */
    depth(): number {
      reach();
      const inside = arms.some((a) => world.solid(pos.x + a.x, pos.z + a.z, pos.y + a.y));
      return lows.reduce((m, a) => Math.max(m, world.floor(pos.x + a.x, pos.z + a.z, pos.y) - pos.y - a.y), inside ? 1 : 0);
    },
  };
}
