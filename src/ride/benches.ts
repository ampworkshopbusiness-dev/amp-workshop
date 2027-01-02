import type * as THREE from "three";

type Three = typeof import("three");

/** A bench somebody can sit on. `y` is the ground under it and `yaw` the way it faces. */
export interface Seat {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Eyes above the ground, sitting down. */
export const SAT = 1.2;
/** How close is close enough to use something, in metres. */
export const REACH = 2.9;

export const seatsWithin = (all: readonly Seat[], x: number, z: number, r: number): Seat[] => all.filter((s) => Math.abs(s.x - x) < r && Math.abs(s.z - z) < r);

/** Whether a look from `e` along `d` passes within `r` of any of these spots, and how far along. */
export function looksAt(e: THREE.Vector3, d: THREE.Vector3, spots: readonly (readonly [number, number, number])[], r: number): number | null {
  let best: number | null = null;
  for (const [x, y, z] of spots) {
    const [dx, dy, dz] = [x - e.x, y - e.y, z - e.z];
    const along = dx * d.x + dy * d.y + dz * d.z;
    if (along < 0 || dx * dx + dy * dy + dz * dz - along * along > r * r) continue;
    if (best === null || along < best) best = along;
  }
  return best;
}

/** Points along something long, `half` metres each way of its middle. */
export const along = (x: number, y: number, z: number, yaw: number, half: number): [number, number, number][] =>
  [-half, 0, half].map((k) => [x + Math.cos(yaw) * k, y, z + Math.sin(yaw) * k]);

/** One glow in the shape of a bench, laid over whichever one is being looked at. */
export function createBenchGlow(T: Three, color: THREE.ColorRepresentation) {
  const mat = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false });
  const group = new T.Group();
  const geos = ([[0, 0.45, 0, 2.04, 0.14, 0.6], [0, 0.76, 0.33, 2.04, 0.42, 0.16]] as const).map(([x, y, z, w, h, d]) => {
    const g = new T.BoxGeometry(w, h, d).translate(x, y, z);
    const mesh = new T.Mesh(g, mat);
    /* It moves from bench to bench, so it must not be left out as something small that stands far away. */
    mesh.frustumCulled = false;
    group.add(mesh);
    return g;
  });
  group.visible = false;
  return {
    group,
    show(seat: Seat | null, pulse: number) {
      group.visible = !!seat;
      if (!seat) return;
      group.position.set(seat.x, seat.y, seat.z);
      group.rotation.y = -seat.yaw;
      mat.opacity = 0.3 + pulse * 0.16;
    },
    dispose() {
      for (const g of geos) g.dispose();
      mat.dispose();
    },
  };
}

/** Warms up the paint of a whole bike while it is looked at, and puts it back. Lights and anything already glowing stay as they are. */
export function createBikeGlow(T: Three, bike: THREE.Object3D, color: THREE.ColorRepresentation) {
  const tint = new T.Color(color);
  let lit: THREE.MeshStandardMaterial[] = [];
  return (on: boolean, pulse: number) => {
    if (on && !lit.length) {
      const found = new Set<THREE.MeshStandardMaterial>();
      bike.traverse((o) => {
        for (const m of [(o as THREE.Mesh).material].flat() as THREE.MeshStandardMaterial[]) if (m?.emissive && !m.emissiveMap && m.emissive.getHex() === 0) found.add(m);
      });
      lit = [...found];
    }
    for (const m of lit) m.emissive.copy(tint).multiplyScalar(on ? 0.02 + pulse * 0.025 : 0);
    if (!on) lit = [];
  };
}
