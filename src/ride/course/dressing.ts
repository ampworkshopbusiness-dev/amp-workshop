import type * as THREE from "three";
import type { Obstacle } from "../city/layout";
import type { Track } from "./track";
import type { createTrackKit } from "./trackKit";

type Three = typeof import("three");
type Kit = ReturnType<typeof createTrackKit>;

/** The paddock around a race: tents, vans, flags, marshals, a footbridge, a big screen and balloons. */
export function dressTrack(
  T: Three,
  kit: Kit,
  track: Track,
  o: {
    /** Where the footbridge crosses. */
    bridge: number;
    screen: { s: number; d: number };
    /** Things already standing there. */
    taken: (x: number, z: number, r: number) => boolean;
    count: number;
  },
): Obstacle[] {
  const { root, own, lambert, paint, scatter, place, metal, rand, INNER } = kit;
  const { HALF_WIDTH: H, SKIRT, BOUNDS, LAP, pointAt, locate } = track;
  const solid: Obstacle[] = [];
  const edge = H + SKIRT;
  const free = (x: number, z: number, r: number) =>
    x > BOUNDS.minX + r + 1 && x < BOUNDS.maxX - r - 1 && z > BOUNDS.minZ + r + 1 && z < BOUNDS.maxZ - r - 1 && Math.abs(locate(x, z).d) > edge + r + 1.6 && !o.taken(x, z, r) && !solid.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 0.6);
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, yaw = 0) => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    root.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number) => own(new T.BoxGeometry(w, h, d));
  const INKS = [0x1c4fb8, 0xe03a2e, 0xf4f6f8, 0xf0b429, 0x20c7d8, 0x20262e];

  /* ---- tents and vans, wherever the infield has room */
  const tents: THREE.Matrix4[] = [];
  const legs: THREE.Matrix4[] = [];
  const vans: THREE.Matrix4[] = [];
  const cabs: THREE.Matrix4[] = [];
  const glass: THREE.Matrix4[] = [];
  const wheels: THREE.Matrix4[] = [];
  for (let i = 0; i < 700 && tents.length + vans.length < o.count; i++) {
    const x = BOUNDS.minX + rand() * (BOUNDS.maxX - BOUNDS.minX);
    const z = BOUNDS.minZ + rand() * (BOUNDS.maxZ - BOUNDS.minZ);
    if (!free(x, z, 3.2)) continue;
    const yaw = Math.round(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.3;
    const local = (dx: number, dz: number) => ({ x: x + Math.cos(yaw) * dx + Math.sin(yaw) * dz, z: z - Math.sin(yaw) * dx + Math.cos(yaw) * dz });
    if (rand() < 0.62) {
      tents.push(place(x, 2.3, z, yaw));
      for (const [a, b] of [[-1.7, -1.7], [1.7, -1.7], [1.7, 1.7], [-1.7, 1.7]]) legs.push(((q) => place(q.x, 1.15, q.z))(local(a, b)));
      solid.push({ x, z, r: 2, h: 2.4, kind: "prop" });
    } else {
      vans.push(place(x, 1.32, z, yaw));
      cabs.push(((q) => place(q.x, 0.95, q.z, yaw))(local(2.35, 0)));
      glass.push(((q) => place(q.x, 1.62, q.z, yaw))(local(2.1, 0)));
      for (const [a, b] of [[-1.3, 0.92], [-1.3, -0.92], [2.1, 0.92], [2.1, -0.92]]) wheels.push(((q) => place(q.x, 0.36, q.z, yaw))(local(a, b)));
      for (const a of [-1, 0.7, 2.2]) solid.push(((q): Obstacle => ({ x: q.x, z: q.z, r: 1, h: 2.4, kind: "prop" }))(local(a, 0)));
    }
  }
  /* A canopy: four sloping sides over a short skirt. */
  const roof = own(new T.CylinderGeometry(0.12, 2.75, 1.15, 4, 1).rotateY(Math.PI / 4).translate(0, 0.72, 0));
  const skirt = box(3.88, 0.32, 3.88);
  scatter(roof, lambert(0xffffff, { flatShading: true }), tents, INKS);
  scatter(skirt, lambert(0xffffff), tents, INKS);
  scatter(box(0.07, 2.3, 0.07), metal, legs);
  scatter(box(3.5, 0.75, 1.5), lambert(0xc9ced6), tents.map((m) => m.clone().multiply(new T.Matrix4().makeTranslation(0, -1.9, 0)).multiply(new T.Matrix4().makeScale(0.7, 1, 0.45))));
  const vanInks = [0xeef1f4, 0x20262e, 0x1c4fb8, 0xeef1f4];
  scatter(box(3.7, 2.05, 1.95), lambert(0xffffff), vans, vanInks);
  scatter(box(1.3, 1.3, 1.9), lambert(0xffffff), cabs, vanInks);
  scatter(box(1.1, 0.62, 1.8), lambert(0x16222e, { emissive: 0x0a1219 }), glass);
  scatter(own(new T.CylinderGeometry(0.36, 0.36, 0.2, 14).rotateX(Math.PI / 2)), lambert(0x17191d), wheels);

  /* ---- feather flags and cones along the lap */
  const flags: THREE.Matrix4[] = [];
  const cones: THREE.Matrix4[] = [];
  const posts: THREE.Matrix4[] = [];
  const marshal: THREE.Matrix4[] = [];
  const pennant: THREE.Matrix4[] = [];
  let turn = 1;
  for (let s = 14; s < LAP; s += 23) {
    turn = -turn;
    const p = pointAt(s, turn * (edge + 2.6));
    if (Math.abs(locate(p.x, p.z).d) > edge + 2 && !o.taken(p.x, p.z, 0.8)) flags.push(place(p.x, 0, p.z, -p.yaw + (rand() - 0.5) * 0.5));
  }
  for (const g of track.SEGMENTS) {
    if (!g.r || g.len < 14) continue;
    const inside = Math.sign(g.r);
    for (let k = 0; k < 3; k++) {
      const p = pointAt(g.s0 + g.len * (0.38 + k * 0.12), inside * (edge + 0.5));
      if (Math.abs(locate(p.x, p.z).d) > edge + 0.2) cones.push(place(p.x, 0, p.z));
    }
    /* A marshal post watches every corner from outside. */
    const p = pointAt(g.s0 + g.len * 0.1, -inside * (edge + 9.6));
    if (!free(p.x, p.z, 1)) continue;
    marshal.push(place(p.x, 1.5, p.z, -p.yaw));
    pennant.push(place(p.x, 3.5, p.z, -p.yaw));
    for (const dx of [-0.7, 0.7]) posts.push(place(p.x + Math.cos(p.yaw) * dx, 0.6, p.z + Math.sin(p.yaw) * dx));
    solid.push({ x: p.x, z: p.z, r: 0.9, h: 2.6, kind: "prop" });
  }
  const flagTex = paint(64, 256, (g) => {
    g.clearRect(0, 0, 64, 256);
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(4, 252);
    g.lineTo(4, 10);
    g.quadraticCurveTo(58, 14, 58, 88);
    g.lineTo(50, 240);
    g.closePath();
    g.fill();
    g.save();
    g.translate(33, 140);
    g.rotate(-Math.PI / 2);
    g.fillStyle = "rgba(8,14,26,.9)";
    g.font = "800 34px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("AMP", 0, 0);
    g.restore();
  });
  scatter(own(new T.PlaneGeometry(0.95, 3.6).translate(0.47, 2.4, 0)), lambert(0xffffff, { map: flagTex, alphaTest: 0.5, side: T.DoubleSide }), flags, [0x4f8dff, 0xff5b4d, 0xffc53d, 0x35e0c8]);
  scatter(own(new T.CylinderGeometry(0.025, 0.04, 4.2, 6).translate(0, 2.1, 0)), metal, flags);
  scatter(own(new T.ConeGeometry(0.2, 0.62, 12).translate(0, 0.31, 0)), lambert(0xff6a1a), cones);
  scatter(own(new T.CylinderGeometry(0.115, 0.15, 0.14, 12).translate(0, 0.33, 0)), lambert(0xf6f7f8), cones);
  scatter(box(1.7, 1.2, 1.3), lambert(0xff8a1f), marshal);
  scatter(box(2, 0.12, 1.7), lambert(0xf4f6f8), marshal.map((m) => m.clone().multiply(new T.Matrix4().makeTranslation(0, 1.25, 0))));
  scatter(box(0.12, 1.2, 0.12), metal, posts);
  scatter(own(new T.PlaneGeometry(0.9, 0.6).translate(0.45, 0, 0)), lambert(0x2fd06a, { side: T.DoubleSide }), pennant);

  /* ---- footbridge with our own banner on both sides */
  const sign = (w: number, h: number, back: string, ink: string, words: string, px = 80) =>
    paint(w, h, (g) => {
      g.fillStyle = back;
      g.fillRect(0, 0, w, h);
      g.fillStyle = ink;
      g.font = `800 ${px}px Arial, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(words, w / 2, h / 2 + 4);
    });
  {
    const p = pointAt(o.bridge);
    const g = new T.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = -p.yaw;
    const span = edge * 2 + 5;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      g.add(m);
    };
    const face = lambert(0xffffff, { map: sign(1024, 96, "#0f2f6e", "#ffffff", "AMP WORKSHOP   WE COME TO YOU", 48), emissive: 0x22262c });
    const plain = lambert(0x20262e);
    add(box(span, 0.3, 2.4), plain, 0, 6.6, 0);
    add(box(span, 1.35, 0.14), [plain, plain, plain, plain, face, plain], 0, 7.3, 1.2);
    add(box(span, 1.35, 0.14), [plain, plain, plain, plain, plain, face], 0, 7.3, -1.2);
    for (const side of [-1, 1]) {
      add(box(2, 6.6, 2.2), lambert(0xd7dce2), side * (span / 2 - 1), 3.3, 0);
      const q = pointAt(o.bridge, side * (span / 2 - 1));
      solid.push({ x: q.x, z: q.z, r: 1.3, h: 7, kind: "prop" });
    }
    root.add(g);
  }

  /* ---- the big screen */
  {
    const p = pointAt(o.screen.s, o.screen.d);
    const yaw = -p.yaw;
    const show = own(new T.MeshBasicMaterial({
      map: paint(512, 288, (g) => {
        const f = g.createLinearGradient(0, 0, 512, 288);
        f.addColorStop(0, "#0b2f7a");
        f.addColorStop(1, "#0a0f1c");
        g.fillStyle = f;
        g.fillRect(0, 0, 512, 288);
        g.fillStyle = "#35f0ff";
        g.font = "800 60px Arial, sans-serif";
        g.textAlign = "center";
        g.fillText("AMP WORKSHOP", 256, 122);
        g.fillStyle = "#ffffff";
        g.font = "700 34px Arial, sans-serif";
        g.fillText("Mobile e-bike repair", 256, 178);
        g.fillStyle = "#ffc53d";
        g.font = "700 26px Arial, sans-serif";
        g.fillText("ampworkshop.pages.dev", 256, 228);
      }),
    }));
    const dark = lambert(0x14181e);
    mesh(box(9.6, 5.6, 0.5), [dark, dark, dark, dark, show, dark], p.x, 6.4, p.z, yaw);
    for (const dx of [-3.4, 3.4]) mesh(box(0.4, 4, 0.4), metal, p.x + Math.cos(p.yaw) * dx, 2, p.z + Math.sin(p.yaw) * dx);
    solid.push({ x: p.x, z: p.z, r: 3.6, h: 9, kind: "prop" });
  }

  /* ---- hot-air balloons, a long way off */
  const skin = paint(256, 128, (g) => {
    for (let i = 0; i < 16; i++) {
      g.fillStyle = i % 2 ? "#ffffff" : "#c9ced6";
      g.fillRect(i * 16, 0, 16, 128);
    }
  });
  const air: THREE.Matrix4[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.5;
    const far = 190 + rand() * 90;
    air.push(place(INNER.x + Math.cos(a) * far, 62 + rand() * 46, INNER.z + Math.sin(a) * far, rand() * 6, 0.9 + rand() * 0.5));
  }
  const shell = own(new T.LatheGeometry([[0.9, -9], [3.4, -6], [6.4, -1.4], [7, 1.6], [6, 4.8], [3.4, 7], [0, 7.8]].map(([x, y]) => new T.Vector2(x, y)), 16));
  scatter(shell, lambert(0xffffff, { map: skin, side: T.DoubleSide }), air, [0xff5b4d, 0x4f8dff, 0xffc53d, 0x35d0b8, 0xb06cff]);
  scatter(box(1.5, 1.2, 1.5), lambert(0x6d4f2c), air.map((m) => m.clone().multiply(new T.Matrix4().makeTranslation(0, -11, 0))));
  return solid;
}

/** Ragged grass over the hard line where the track meets the field. */
export function fringe(T: Three, kit: Kit, track: Track, from: number, to: number, hue: [number, number]) {
  const { rand, paint, own, strip, root } = kit;
  const tex = paint(512, 64, (g) => {
    for (let i = 0; i < 1500; i++) {
      const x = rand() * 512;
      const y = 64 - Math.pow(rand(), 0.7) * 50;
      g.strokeStyle = `hsl(${hue[0] + rand() * (hue[1] - hue[0])} ${32 + rand() * 16}% ${20 + rand() * 20}%)`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x, y + 8);
      g.lineTo(x + (rand() - 0.5) * 8, y - 4 - rand() * 8);
      g.stroke();
    }
  }, true);
  const mat = own(new T.MeshLambertMaterial({ map: tex, alphaTest: 0.35, side: T.DoubleSide }));
  const at = Array.from({ length: Math.ceil(track.LAP / 1.5) + 1 }, (_, i) => Math.min(track.LAP, i * 1.5));
  for (const side of [-1, 1]) {
    const geo = strip(at, side < 0 ? [-to, -from] : [from, to], 0.03, 1);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const outer = (i % 2 === 0) === side < 0;
      uv.setXY(i, at[Math.floor(i / 2)] / 7, outer ? 0 : 1);
    }
    root.add(new T.Mesh(geo, mat));
  }
}
