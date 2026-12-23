import type * as THREE from "three";

type Three = typeof import("three");
const COUNT = 54;
const AHEAD = 90;
const BEHIND = 14;

/** Lines of light that tear past the bike: none at cruising speed, a tunnel of them flat out. */
export function createRush(T: Three, scene: THREE.Scene, colors: number[]) {
  const geo = new T.BoxGeometry(1, 1, 1);
  const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const mesh = new T.InstancedMesh(geo, mat, COUNT);
  mesh.frustumCulled = false;
  mesh.visible = false;
  const ink = new T.Color();
  const lines = Array.from({ length: COUNT }, (_, i) => {
    mesh.setColorAt(i, ink.setHex(colors[i % colors.length]));
    const a = ((i * 0.618) % 1) * Math.PI;
    const r = 4.2 + ((i * 0.377) % 1) * 5.5;
    return { x: Math.cos(a) * r, y: 0.35 + Math.sin(a) * r * 0.75, z: ((i * 0.733) % 1) * (AHEAD + BEHIND) - BEHIND, k: 0.6 + ((i * 0.291) % 1) * 0.8 };
  });
  scene.add(mesh);
  const m = new T.Matrix4();
  const spin = new T.Matrix4();
  return {
    /** `level` 0 to 1. The lines stand in the world, so they pass at the speed of the bike. */
    step(dt: number, level: number, speed: number, x: number, y: number, z: number, yaw: number) {
      mesh.visible = level > 0.02;
      if (!mesh.visible) return;
      mat.opacity = 0.42 * level;
      const long = 1.5 + Math.min(16, speed * 0.075);
      spin.makeRotationY(-yaw).setPosition(x, y, z);
      for (let i = 0; i < COUNT; i++) {
        const l = lines[i];
        l.z -= speed * l.k * dt;
        if (l.z < -BEHIND) l.z += AHEAD + BEHIND;
        m.makeScale(0.022, 0.022, long * l.k).setPosition(l.x, l.y, -l.z);
        mesh.setMatrixAt(i, m.premultiply(spin));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(mesh);
      mesh.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
