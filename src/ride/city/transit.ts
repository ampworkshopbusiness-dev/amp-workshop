import type * as THREE from "three";
import { BUS_STOPS, RAIL, RAIL_LENGTH, RAIL_PILLARS, RAIL_STATIONS, WALK_TOP, railAt, terrainHeight } from "./layout";
import { NEON, type DowntownKit } from "./downtown";

type Three = typeof import("three");
type Mat = THREE.Material;

/** Track, pillars, stations and bus shelters: everything that stands still. */
export function buildTransit(k: DowntownKit): void {
  const { mats: m } = k;
  const loop = Array.from({ length: Math.ceil(RAIL_LENGTH / 4) + 1 }, (_, i) => ({ ...railAt(Math.min(i * 4, RAIL_LENGTH - 0.01)), y: RAIL.y }));
  k.road(loop, RAIL.halfW, m.slab, 0);
  k.road(loop, RAIL.halfW, m.dark, -0.9);
  for (const lat of [-0.72, 0.72]) k.road(loop, 0.06, m.pole, 0.14, lat);
  for (let i = 0; i + 1 < loop.length; i++) {
    const a = loop[i];
    const b = loop[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.2) continue;
    const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
    for (const side of [-1, 1]) {
      const x = (a.x + b.x) / 2 + Math.sin(yaw) * side * RAIL.halfW;
      const z = (a.z + b.z) / 2 + Math.cos(yaw) * side * RAIL.halfW;
      k.box(m.rim, len + 0.25, 1.5, 0.22, x, RAIL.y - 0.2, z, 0, yaw);
      k.glow(side > 0 ? 0x23e6ff : 0xff2f8e, len + 0.1, 0.09, 0.26, x, RAIL.y - 0.7, z, 0, yaw);
    }
  }
  for (const p of RAIL_PILLARS) {
    const y = terrainHeight(p.x, p.z);
    k.box(m.wall, 1.0, RAIL.y - 1.4, 1.0, p.x, y + (RAIL.y - 1.4) / 2, p.z);
    k.box(m.wall, 1.1, 0.7, RAIL.halfW * 2 - 0.6, p.x, RAIL.y - 1.25, p.z, 0, p.yaw);
    k.glow(NEON[1], 1.06, 0.07, 1.06, p.x, y + 1.5, p.z);
  }
  RAIL_STATIONS.forEach((st, i) => {
    const p = railAt(st.s);
    const color = NEON[(i + 2) % NEON.length];
    const css = `#${color.toString(16).padStart(6, "0")}`;
    const sign = k.sign([{ text: st.name.toUpperCase(), size: 72 }], { bg: "#0d0a18", fg: css, border: css });
    const put = (mat: Mat | number, len: number, h: number, wide: number, along: number, y: number, side: number) => {
      const x = p.x + Math.cos(p.yaw) * along + Math.sin(p.yaw) * side;
      const z = p.z - Math.sin(p.yaw) * along + Math.cos(p.yaw) * side;
      if (typeof mat === "number") k.glow(mat, len, h, wide, x, y, z, 0, p.yaw);
      else k.box(mat, len, h, wide, x, y, z, 0, p.yaw);
    };
    for (const side of [-1, 1]) {
      put(m.slab, 46, 0.5, 2.8, 0, RAIL.y + 0.7, side * 3.3);
      put(m.hazard, 46, 0.03, 0.18, 0, RAIL.y + 0.97, side * 2.05);
      put(m.rim, 46, 1.1, 0.1, 0, RAIL.y + 1.5, side * 4.65);
      put(m.slab, 40, 0.16, 3.2, 0, RAIL.y + 4.4, side * 3.4);
      put(color, 40, 0.1, 0.1, 0, RAIL.y + 4.28, side * 1.85);
      put(0xfff0d8, 36, 0.06, 0.3, 0, RAIL.y + 4.28, side * 3.5);
      for (const a of [-18, -6, 6, 18]) put(m.pole, 0.18, 3.5, 0.18, a, RAIL.y + 2.65, side * 4.3);
      put(sign, 9, 1.3, 0.14, 0, RAIL.y + 3.4, side * 4.7);
    }
  });
  BUS_STOPS.forEach((b, i) => {
    const y = terrainHeight(b.x, b.z);
    const color = NEON[(i * 5 + 1) % NEON.length];
    const put = (mat: Mat | number, len: number, h: number, wide: number, along: number, up: number, side: number) => {
      const x = b.x + Math.cos(b.yaw) * along + Math.sin(b.yaw) * side;
      const z = b.z - Math.sin(b.yaw) * along + Math.cos(b.yaw) * side;
      if (typeof mat === "number") k.glow(mat, len, h, wide, x, y + up, z, 0, b.yaw);
      else k.box(mat, len, h, wide, x, y + up, z, 0, b.yaw);
    };
    put(m.walk, 4.6, 0.12, 1.7, 0, 0.1, 0);
    put(m.dark, 4.6, 0.12, 1.8, 0, 2.62, 0);
    put(color, 4.62, 0.07, 1.82, 0, 2.52, 0);
    put(m.glass, 4.2, 1.9, 0.06, 0, 1.4, 0.72);
    put(m.accent, 1.2, 1.7, 0.1, 1.45, 1.4, 0.66);
    put(m.pole, 2.2, 0.08, 0.42, -0.8, 0.62, 0.42);
    for (const a of [-2.15, 2.15]) put(m.pole, 0.1, 2.5, 0.1, a, 1.3, 0.6);
    k.pool(color, b.x, y + WALK_TOP + 0.03, b.z, 8);
  });
}

const CARS = 3;
const CAR_LEN = 14.6;
const TOP = 15;

/** Two trains going round the loop, stopping at every station. */
export function createTrains(
  T: Three,
  parent: THREE.Object3D,
  own: <G extends { dispose(): void }>(g: G) => G,
  mats: { shell: Mat; dark: Mat; window: Mat; neon: Mat },
) {
  const cars: THREE.Group[] = [];
  const box = (w: number, h: number, d: number) => own(new T.BoxGeometry(w, h, d));
  const shell = box(CAR_LEN - 0.5, 1.15, 2.7);
  const roof = box(CAR_LEN - 0.7, 0.5, 2.5);
  const band = box(CAR_LEN - 0.8, 1.0, 2.64);
  const pane = box(2.1, 0.82, 2.7);
  const skirt = box(CAR_LEN - 1.6, 0.6, 2.2);
  const link = box(1, 2.2, 1.9);
  const stripe = (color: number, w: number, h: number, d: number) => {
    const g = box(w, h, d);
    const c = new T.Color(color);
    g.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  const line = stripe(0x23e6ff, CAR_LEN - 0.4, 0.09, 2.76);
  const head = stripe(0xfff3d6, 0.08, 0.24, 1.9);
  const tail = stripe(0xff2020, 0.08, 0.2, 1.9);
  const trains = [0, 1].map((n) => {
    const list = Array.from({ length: CARS }, (_, i) => {
      const g = new T.Group();
      const add = (geo: THREE.BufferGeometry, mat: Mat, x: number, y: number) => {
        const mesh = new T.Mesh(geo, mat);
        mesh.position.set(x, y, 0);
        g.add(mesh);
      };
      add(skirt, mats.dark, 0, 0.55);
      add(shell, mats.shell, 0, 1.35);
      add(band, mats.dark, 0, 2.38);
      add(roof, mats.shell, 0, 3.08);
      for (let w = -2; w <= 2; w++) add(pane, mats.window, w * 2.6, 2.38);
      add(line, mats.neon, 0, 1.86);
      if (i > 0) add(link, mats.dark, CAR_LEN / 2, 1.8);
      if (i === 0) add(head, mats.neon, CAR_LEN / 2 - 0.22, 1.3);
      if (i === CARS - 1) add(tail, mats.neon, -CAR_LEN / 2 + 0.22, 1.3);
      parent.add(g);
      cars.push(g);
      return g;
    });
    return { list, s: 60 + (n * RAIL_LENGTH) / 2, v: TOP, dwell: 0 };
  });
  const ahead = (from: number, to: number) => (((to - from) % RAIL_LENGTH) + RAIL_LENGTH) % RAIL_LENGTH;
  return {
    share: () => trains.flatMap((t) => [Math.round(t.s * 10), Math.round(t.v * 10), Math.ceil(t.dwell * 10)]),
    follow(words: number[], age: number) {
      trains.forEach((t, i) => {
        const [s10, v10, d10] = words.slice(i * 3, i * 3 + 3);
        if (d10 === undefined) return;
        const off = s10 / 10 + (v10 / 10) * age - t.s;
        t.s += Math.abs(off) > 20 ? off : off * 0.2;
        t.v = v10 / 10;
        t.dwell = Math.max(0, d10 / 10 - age);
      });
    },
    step(dt: number) {
      for (const t of trains) {
        /* `s` is the middle of the train. */
        const gap = Math.min(...RAIL_STATIONS.map((st) => ahead(t.s, st.s)));
        if (t.dwell > 0) {
          t.dwell -= dt;
          t.v = 0;
          if (t.dwell <= 0) t.s += 0.6;
        } else {
          const want = Math.min(TOP, Math.sqrt(2 * 1.6 * Math.max(0, gap - 0.2)) + 0.25);
          t.v += Math.max(-4 * dt, Math.min(1.3 * dt, want - t.v));
          t.s += t.v * dt;
          if (gap < 0.4) t.dwell = 9;
        }
        t.list.forEach((g, i) => {
          const p = railAt(t.s + (1 - i) * CAR_LEN);
          g.position.set(p.x, RAIL.y + 0.16, p.z);
          g.rotation.y = p.yaw;
        });
      }
    },
    gap: (x: number, z: number) => Math.min(...cars.map((g) => Math.hypot(g.position.x - x, g.position.z - z))),
  };
}
