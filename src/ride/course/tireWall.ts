import type * as THREE from "three";
import type { Obstacle } from "../city/layout";
import type { createTrackKit } from "./trackKit";
import type { Solid } from "./track";

type Three = typeof import("three");

/** Slower than this the tires catch the bike and hand it back. In meters a second. */
export const TIRES_CATCH = 10;
const TUBE = 0.14;
const ROUND = 0.47;
const PER_STACK = 6;
const MOST = 60;

export interface TireWall {
  obstacles: Obstacle[];
  /** The bike ran into the tires at (x, z), heading (dx, dz). */
  hit(x: number, z: number, dx: number, dz: number, speed: number): void;
  update(px: number, pz: number, now: number): void;
  /** Marshals put every stack back. */
  reset(): void;
}

/**
 * Tire walls that give. A stack that is hit bursts into loose tires that fly, roll and settle, and the
 * stacks beside it are shoved back. `still` is the standing wall: `per` pieces of it for each stack.
 */
export function createTireWall(T: Three, kit: ReturnType<typeof createTrackKit>, stacks: Solid[], floor: (x: number, z: number) => number, still: THREE.InstancedMesh, per: number, colors: number[]): TireWall {
  const home = stacks.map((o) => ({ ...o }));
  const obstacles: Obstacle[] = stacks.map((o) => ({ x: o.x, z: o.z, r: o.r, h: o.h, kind: "prop", what: "tires" }));
  const all = [...obstacles];
  const first = Array.from({ length: stacks.length * per }, (_, i) => {
    const m = new T.Matrix4();
    still.getMatrixAt(i, m);
    return m;
  });
  const loose = new T.InstancedMesh(kit.own(new T.TorusGeometry(0.33, TUBE, 8, 18)), kit.lambert(0xffffff), MOST);
  loose.instanceMatrix.setUsage(T.DynamicDrawUsage);
  loose.frustumCulled = false;
  loose.count = 0;
  const tint = new T.Color();
  for (let i = 0; i < MOST; i++) loose.setColorAt(i, tint.setHex(colors[i % colors.length]));
  kit.root.add(kit.own(loose));

  interface Tire {
    p: THREE.Vector3;
    v: THREE.Vector3;
    q: THREE.Quaternion;
    w: THREE.Vector3;
    asleep: boolean;
  }
  const tires: Tire[] = [];
  const gone = new Set<number>();
  const moved = new Set<number>();
  const m = new T.Matrix4();
  const one = new T.Vector3(1, 1, 1);
  const none = new T.Matrix4().makeScale(0, 0, 0);
  const flat = new T.Quaternion();
  const turn = new T.Quaternion();
  const axis = new T.Vector3();
  const up = new T.Vector3(0, 0, 1);
  const down = new T.Vector3();
  let clock = Number.NaN;
  let last = { x: 0, z: 0 };

  const shift = (k: number, x: number, z: number) => {
    all[k].x += x;
    all[k].z += z;
    moved.add(k);
    for (let i = k * per; i < (k + 1) * per; i++) {
      still.getMatrixAt(i, m);
      m.elements[12] += x;
      m.elements[14] += z;
      still.setMatrixAt(i, m);
    }
  };
  const burst = (k: number, dx: number, dz: number, power: number) => {
    gone.add(k);
    for (let i = k * per; i < (k + 1) * per; i++) still.setMatrixAt(i, none);
    obstacles.splice(obstacles.indexOf(all[k]), 1);
    const [{ x, z }, { yaw }] = [all[k], home[k]];
    for (let i = 0; i < PER_STACK; i++) {
      const a = i % 2 ? 0.36 : -0.36;
      const high = Math.floor(i / 2);
      const go = power * (0.35 + Math.random() * 0.45) * (0.7 + high * 0.2);
      if (tires.length >= MOST) tires.shift();
      tires.push({
        p: new T.Vector3(x + Math.sin(yaw) * a, floor(x, z) + TUBE + high * 0.28, z - Math.cos(yaw) * a),
        v: new T.Vector3(dx * go + (Math.random() - 0.5) * power * 0.35, 1.2 + high * 0.9 + power * 0.12 * Math.random(), dz * go + (Math.random() - 0.5) * power * 0.35),
        q: new T.Quaternion().setFromAxisAngle(axis.set(1, 0, 0), Math.PI / 2),
        w: new T.Vector3(dz + Math.random() - 0.5, (Math.random() - 0.5) * 2, -dx + Math.random() - 0.5).multiplyScalar(1 + power * 0.35),
        asleep: false,
      });
    }
  };

  return {
    obstacles,
    hit(x, z, dx, dz, speed) {
      const near = all.map((o, k) => ({ k, d: Math.hypot(o.x - x, o.z - z) })).filter((q) => !gone.has(q.k) && q.d < 3.2).sort((a, b) => a.d - b.d);
      /* Slow hits only shove the stack. Faster ones take one, two or three of them apart. */
      const broken = speed < 5 ? 0 : speed < 13 ? 1 : speed < 22 ? 2 : 3;
      near.forEach(({ k, d }, i) => {
        if (i < broken && d < 2.4) burst(k, dx, dz, Math.min(15, speed));
        else shift(k, dx * Math.min(0.7, speed * 0.05) * (1 - d / 3.4), dz * Math.min(0.7, speed * 0.05) * (1 - d / 3.4));
      });
      still.instanceMatrix.needsUpdate = true;
      still.computeBoundingSphere();
    },
    update(px, pz, now) {
      const dt = Number.isNaN(clock) ? 0 : Math.min(0.04, Math.max(0, now - clock));
      clock = now;
      const bike = { x: dt ? (px - last.x) / dt : 0, z: dt ? (pz - last.z) / dt : 0 };
      last = { x: px, z: pz };
      if (!tires.length || !dt) return;
      let busy = false;
      const pace = Math.hypot(bike.x, bike.z);
      tires.forEach((t, i) => {
        /* A loose tire is kicked along by whatever rides through it. */
        const [kx, kz] = [t.p.x - px, t.p.z - pz];
        const kd = Math.hypot(kx, kz);
        if (kd < 0.75 && pace > 1 && pace < 60 && t.p.y < floor(t.p.x, t.p.z) + 0.8) {
          t.asleep = false;
          t.v.set(bike.x * 0.6 + (kx / (kd || 1)) * 2, 1 + pace * 0.06, bike.z * 0.6 + (kz / (kd || 1)) * 2);
          t.w.set(bike.z, 0, -bike.x).multiplyScalar(0.4);
        }
        if (t.asleep) return;
        busy = true;
        t.v.y -= 9.8 * dt;
        t.p.addScaledVector(t.v, dt);
        const spin = t.w.length();
        if (spin > 0.01) t.q.premultiply(turn.setFromAxisAngle(axis.copy(t.w).divideScalar(spin), spin * dt)).normalize();
        /* How far it stands up decides how high its middle sits: on its side, or on its tread. */
        const lie = Math.abs(axis.copy(up).applyQuaternion(t.q).y);
        const rest = floor(t.p.x, t.p.z) + TUBE + (ROUND - TUBE) * Math.sqrt(Math.max(0, 1 - lie * lie));
        if (t.p.y < rest) {
          t.p.y = rest;
          /* Rubber: it bounces well, then rolls out and falls over. */
          t.v.y = t.v.y < -0.9 ? -t.v.y * 0.52 : 0;
          const drag = Math.exp(-dt * (lie > 0.8 ? 4.5 : 1.1));
          t.v.x *= drag;
          t.v.z *= drag;
          t.w.multiplyScalar(Math.exp(-dt * 3));
          flat.setFromUnitVectors(axis, down.set(0, axis.y < 0 ? -1 : 1, 0)).multiply(t.q);
          t.q.slerp(flat, Math.min(1, dt * (lie > 0.8 ? 9 : 1.6)));
        }
        for (let j = 0; j < i; j++) {
          const o = tires[j];
          const [x, y, z] = [t.p.x - o.p.x, t.p.y - o.p.y, t.p.z - o.p.z];
          const d = Math.hypot(x, z);
          if (d > 0.9 || d < 1e-3 || Math.abs(y) > 0.26) continue;
          const push = (0.9 - d) * 0.5;
          t.p.x += (x / d) * push * 0.5;
          t.p.z += (z / d) * push * 0.5;
          o.p.x -= (x / d) * push * 0.5;
          o.p.z -= (z / d) * push * 0.5;
        }
        if (t.v.lengthSq() < 0.02 && t.w.lengthSq() < 0.05 && lie > 0.99) t.asleep = true;
      });
      if (!busy && loose.count === tires.length) return;
      loose.count = tires.length;
      tires.forEach((t, i) => loose.setMatrixAt(i, m.compose(t.p, t.q, one)));
      loose.instanceMatrix.needsUpdate = true;
    },
    reset() {
      if (!gone.size && !moved.size) return;
      for (const k of new Set([...gone, ...moved])) {
        for (let i = k * per; i < (k + 1) * per; i++) still.setMatrixAt(i, first[i]);
        Object.assign(all[k], { x: home[k].x, z: home[k].z });
        if (gone.has(k)) obstacles.push(all[k]);
      }
      gone.clear();
      moved.clear();
      tires.length = 0;
      loose.count = 0;
      still.instanceMatrix.needsUpdate = true;
      still.computeBoundingSphere();
    },
  };
}
