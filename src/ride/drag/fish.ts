import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Small fish in the shallows off the beach: little schools that circle in the water below the
 * surface, and one in most schools that leaps out of the sea now and then. A school also circles
 * under the camera while the view is under water, so there is always something to see in the dark.
 */
export function createFish(T: Three, root: THREE.Object3D, o: { sea: number; shoreX: number; fromZ: number; toZ: number; small: boolean }) {
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  let seed = 7331;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  /* One small fish: an eight-sided diamond, longer than it is tall, nose along +z. */
  const geo = own(new T.OctahedronGeometry(0.1, 0));
  const mat = own(new T.MeshLambertMaterial({ color: 0xb9d6e2, emissive: 0x2c5068, flatShading: true }));
  const schools = o.small ? 60 : 120;
  const PER = 6;
  const CAMERA_FISH = 8;
  const total = schools * PER + CAMERA_FISH;
  const mesh = own(new T.InstancedMesh(geo, mat, total));
  mesh.frustumCulled = false;
  mesh.userData.noShade = true;
  root.add(mesh);

  const list: { sx: number; sz: number; r: number; sp: number; ph: number; depth: number; n: number; jump: number; h: number }[] = [];
  for (let i = 0; i < schools; i++) {
    const k = rand();
    list.push({
      sx: o.shoreX + 2 + rand() ** 1.3 * 55,
      sz: o.fromZ + (o.toZ - o.fromZ) * ((i + rand() * 0.8) / schools),
      r: 2.2 + rand() * 4.2,
      sp: (0.22 + rand() * 0.3) * (k < 0.5 ? -1 : 1),
      ph: rand() * 6.283,
      depth: 0.35 + rand() * 1.5,
      n: PER,
      jump: rand() * 7,
      h: 0.7 + rand() * 0.8,
    });
  }

  const m = new T.Matrix4();
  const p = new T.Vector3();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const s = new T.Vector3();
  const wing = new T.Euler();
  const bankQ = new T.Quaternion();

  const put = (i: number, x: number, y: number, z: number, yaw: number, size: number, bank: number) => {
    e.set(0, yaw, 0);
    wing.set(0, 0, bank);
    q.setFromEuler(e);
    bankQ.setFromEuler(wing);
    q.multiply(bankQ);
    p.set(x, y, z);
    s.set(0.5 * size, 0.62 * size, 1.9 * size);
    mesh.setMatrixAt(i, m.compose(p, q, s));
  };

  let last = NaN;
  return {
    /** `under` is true while the camera is below the surface: a school circles under it. */
    step(now: number, camX: number, camY: number, camZ: number, under: boolean) {
      if (now === last) return;
      last = now;
      let i = 0;
      for (const f of list) {
        const a0 = f.ph + now * f.sp;
        const cx = f.sx + Math.cos(a0) * f.r;
        const cz = f.sz + Math.sin(a0) * f.r * 0.72;
        /* The school swims round a slow circle: heading is the tangent of that circle. */
        const vx = -Math.sin(a0) * f.r * f.sp;
        const vz = Math.cos(a0) * f.r * 0.72 * f.sp;
        const speed = Math.hypot(vx, vz) || 1;
        const yaw = Math.atan2(vx, vz);
        const cycle = 4.5 + f.jump;
        const jt = (((now + f.jump * 1.7) % cycle) + cycle) % cycle;
        const jumping = jt < 1.05;
        for (let k = 0; k < f.n; k++) {
          const size = 0.7 + ((k * 37 + i * 13) % 10) * 0.06;
          if (k === 0 && jumping) {
            /* The lead fish leaps clear of the water in a short arc. */
            const t = jt / 1.05;
            const ahead = (t - 0.5) * 2.2;
            put(i++, cx + (vx / speed) * ahead, o.sea + 4 * f.h * t * (1 - t) + 0.05, cz + (vz / speed) * ahead, yaw, size * 1.1, 0.2 * Math.sin(t * 6));
          } else {
            const wob = now * (1.7 + (k % 3) * 0.4) + k * 1.9 + f.ph;
            const ox = Math.cos(wob) * 0.35 * size;
            const oz = Math.sin(wob * 0.8) * 0.45 * size;
            const oy = Math.sin(wob * 1.3) * 0.12;
            const wy = o.sea - f.depth - (k % 3) * 0.35 + oy;
            put(i++, cx + ox, wy, cz + oz, yaw + Math.sin(wob) * 0.35, size, 0);
          }
        }
      }
      /* Under water, a small school keeps circling a little ahead of the camera. */
      if (under) {
        for (let k = 0; k < CAMERA_FISH; k++) {
          const a = now * 0.55 + k * 0.785;
          const r = 1.7 + (k % 3) * 0.55;
          const x = camX + Math.cos(a) * r;
          const z = camZ - 1.6 + Math.sin(a) * r * 0.8;
          const y = Math.max(o.sea - 2.4, Math.min(o.sea - 0.35, camY - 0.25 + Math.sin(a * 2 + k) * 0.2));
          put(i++, x, y, z, a + Math.PI / 2 + 0.35, 0.85 + (k % 4) * 0.07, 0.15 * Math.cos(a * 2));
        }
      } else {
        for (let k = 0; k < CAMERA_FISH; k++) put(i++, camX, o.sea - 0.1, camZ, 0, 0.0001, 0);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      root.remove(mesh);
      for (const x of owned) x.dispose();
    },
  };
}
