import type * as THREE from "three";

type Three = typeof import("three");

const DROPS = 72;
const RINGS = 3;
const GRAVITY = 17;

/**
 * A splash where a bike hits the sea: a crown of white spray thrown up and out, and rings that
 * spread over the water and fade. Shared by every splash, so it costs one small instanced mesh
 * and three rings however many times a bike goes in.
 */
export function createSplash(T: Three, root: THREE.Object3D, level: number) {
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);

  const dropGeo = own(new T.IcosahedronGeometry(0.5, 1));
  const dropMat = own(new T.MeshLambertMaterial({ color: 0xeefaff, emissive: 0x9fc6d4, transparent: true, opacity: 0.95, depthWrite: false }));
  const drops = own(new T.InstancedMesh(dropGeo, dropMat, DROPS));
  drops.frustumCulled = false;
  drops.visible = false;
  drops.renderOrder = 3;
  drops.userData.noShade = true;
  root.add(drops);

  const live = Array.from({ length: DROPS }, () => ({ p: new T.Vector3(), v: new T.Vector3(), size: 0.1, life: 0, max: 1 }));
  let nextDrop = 0;

  const ringGeo = own(new T.RingGeometry(0.82, 1, 40));
  const rings = Array.from({ length: RINGS }, () => {
    const mat = own(new T.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
    const mesh = new T.Mesh(ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.userData.noShade = true;
    root.add(mesh);
    return { mesh, mat, age: 0, max: 1, reach: 8, delay: 0, on: false };
  });

  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const s = new T.Vector3();
  const p = new T.Vector3();
  let last = NaN;

  return {
    /** A bike went into the water at (x, z). `power` is 0 to 1: how hard and how fast it went in. */
    splash(x: number, z: number, power = 0.7) {
      const k = Math.min(1, Math.max(0.25, power));
      const n = Math.round(28 + k * 44);
      for (let i = 0; i < n; i++) {
        const drop = live[nextDrop++ % DROPS];
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() ** 1.4;
        const out = (0.8 + r * 4.2) * (0.55 + k * 0.85);
        const up = (3.2 + Math.random() * 6.4) * (0.5 + k * 0.75);
        drop.p.set(x + Math.cos(a) * r * 0.9, level + 0.15 + Math.random() * 0.3, z + Math.sin(a) * r * 0.9);
        drop.v.set(Math.cos(a) * out, up, Math.sin(a) * out);
        drop.size = (0.1 + Math.random() ** 2 * 0.4) * (0.7 + k * 0.7);
        drop.max = 0.7 + Math.random() * 0.8;
        drop.life = drop.max;
      }
      drops.visible = true;
      rings.forEach((ring, i) => {
        ring.on = true;
        ring.age = 0;
        ring.delay = i * 0.14;
        ring.max = 1.05 + i * 0.25;
        ring.reach = (5.5 + k * 9) * (1 + i * 0.4);
        ring.mesh.position.set(x, level + 0.08 + i * 0.015, z);
        ring.mesh.visible = false;
        ring.mat.opacity = 0;
      });
    },
    /** Driven by the world's clock, the same seconds the ride uses. */
    step(now: number) {
      const dt = Number.isFinite(last) ? Math.min(0.05, Math.max(0, now - last)) : 0;
      last = now;
      if (!dt) return;
      let any = false;
      for (let i = 0; i < DROPS; i++) {
        const d = live[i];
        if (d.life > 0) {
          d.life -= dt;
          any = true;
          d.v.y -= GRAVITY * dt;
          d.p.addScaledVector(d.v, dt);
          if (d.p.y < level - 0.02 && d.v.y < 0) d.life = 0;
        }
        const k = d.life > 0 ? Math.min(1, d.life * 2.2) : 0;
        drops.setMatrixAt(i, m.compose(p.copy(d.p), q, s.setScalar(d.size * k)));
      }
      if (any) {
        drops.instanceMatrix.needsUpdate = true;
        drops.visible = true;
      } else if (drops.visible) {
        drops.visible = false;
      }
      for (const ring of rings) {
        if (!ring.on) continue;
        ring.age += dt;
        const age = ring.age - ring.delay;
        if (age < 0) continue;
        ring.mesh.visible = true;
        const t = Math.min(1, age / ring.max);
        const r = 0.6 + ring.reach * (1 - (1 - t) ** 2);
        ring.mesh.scale.set(r, r, 1);
        ring.mat.opacity = (1 - t) ** 1.5 * 0.75;
        if (t >= 1) {
          ring.on = false;
          ring.mesh.visible = false;
        }
      }
    },
    dispose() {
      root.remove(drops);
      for (const ring of rings) root.remove(ring.mesh);
      for (const o of owned) o.dispose();
    },
  };
}
