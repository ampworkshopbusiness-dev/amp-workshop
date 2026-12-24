import type * as THREE from "three";
import type { Obstacle } from "../city/layout";
import { BOUNDS, HALF_WIDTH, SKIRT, SOLIDS, locate } from "./layout";
import type { createTrackKit } from "./trackKit";

type Three = typeof import("three");
type Kit = ReturnType<typeof createTrackKit>;

/** Rows of people as one painted strip each. */
export function crowdSheet(T: Three, kit: Kit, rows: THREE.Matrix4[], long: number) {
  const { rand, paint, own, lambert, scatter } = kit;
  const tex = paint(512, 64, (g) => {
    const shirts = ["#c9283a", "#f4f6f8", "#1c4fb8", "#f0b429", "#2f9e62", "#20262e", "#e8792b"];
    for (let i = 0; i < 64; i++) {
      if (rand() < 0.14) continue;
      const y = 22 + rand() * 9;
      g.fillStyle = shirts[Math.floor(rand() * shirts.length)];
      g.fillRect(i * 8 + 0.6, y, 6.8, 64 - y);
      g.fillStyle = ["#e3b591", "#8d5a3b", "#c98e67", "#5b3a26"][Math.floor(rand() * 4)];
      g.beginPath();
      g.arc(i * 8 + 4, y - 5, 4, 0, 7);
      g.fill();
    }
  });
  scatter(own(new T.PlaneGeometry(long, 1.15)), lambert(0xffffff, { map: tex, alphaTest: 0.5 }), rows);
}

/** What only a dirt track has: spoil heaps, boulders, log piles and the digger that built it. */
export function digSite(T: Three, kit: Kit, solid: Obstacle[]) {
  const { rand, own, lambert, scatter, place, root } = kit;
  const free = (x: number, z: number, r: number) =>
    Math.abs(locate(x, z).d) > HALF_WIDTH + SKIRT + r + 1.4 && !SOLIDS.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.4) && !solid.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.4);
  const spots = (n: number, r: number) => {
    const out: { x: number; z: number }[] = [];
    for (let i = 0; i < 500 && out.length < n; i++) {
      const x = BOUNDS.minX + r + 1 + rand() * (BOUNDS.maxX - BOUNDS.minX - 2 * r - 2);
      const z = BOUNDS.minZ + r + 1 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 2 * r - 2);
      if (!free(x, z, r)) continue;
      out.push({ x, z });
      solid.push({ x, z, r: r * 0.8, h: r * 0.7, kind: "prop" });
    }
    return out;
  };
  const lumpy = (geo: THREE.BufferGeometry, by: number) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + by * Math.sin(p.getX(i) * 5.1 + p.getZ(i) * 3.7) * Math.cos(p.getY(i) * 4.3 + p.getX(i) * 2.9);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    return own(geo);
  };
  scatter(lumpy(new T.SphereGeometry(2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1), 0.14), lambert(0x9c7347), spots(12, 2).map((q) => place(q.x, -0.05, q.z, rand() * 6, 0.8 + rand() * 0.4)), [0xffffff, 0xe8dccb, 0xd6c3a8]);
  scatter(lumpy(new T.IcosahedronGeometry(0.8, 1), 0.2), lambert(0x8d8a84, { flatShading: true }), spots(26, 0.8).map((q) => place(q.x, 0.25, q.z, rand() * 6, 0.6 + rand() * 0.7)), [0xffffff, 0xd9d2c6, 0xc2c6cc]);
  scatter(
    own(new T.CylinderGeometry(0.26, 0.28, 3, 10).rotateZ(Math.PI / 2)),
    lambert(0x6b4a2c),
    spots(6, 1.7).flatMap((q) => {
      const yaw = rand() * 3;
      return [[-0.55, 0.26], [0, 0.26], [0.55, 0.26], [-0.28, 0.74], [0.28, 0.74], [0, 1.2]].map(([d, y]) => place(q.x + Math.sin(yaw) * d, y, q.z + Math.cos(yaw) * d, yaw));
    }),
    [0xffffff, 0xe2cdb4],
  );
  const [at] = spots(1, 3);
  if (!at) return;
  const g = new T.Group();
  g.position.set(at.x, 0, at.z);
  g.rotation.y = 0.7;
  const yellow = lambert(0xf0b01f);
  const dark = lambert(0x1c1f24);
  const part = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, tilt = 0) => {
    const m = new T.Mesh(own(new T.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.rotation.z = tilt;
    g.add(m);
  };
  for (const z of [-0.9, 0.9]) part(3.2, 0.7, 0.55, dark, 0, 0.36, z);
  part(2.6, 0.9, 1.9, yellow, -0.3, 1.25, 0);
  part(1.1, 1.3, 0.95, lambert(0x2a3946, { emissive: 0x0d141a }), 0.35, 2.2, 0.45);
  part(1.2, 0.1, 1.05, yellow, 0.35, 2.9, 0.45);
  part(2.9, 0.38, 0.34, yellow, 1.95, 2.4, -0.4, 0.72);
  part(2.3, 0.3, 0.3, yellow, 3.6, 2.3, -0.4, -1.05);
  part(0.8, 0.7, 0.9, dark, 4.1, 1.1, -0.4, -0.4);
  root.add(g);
}
