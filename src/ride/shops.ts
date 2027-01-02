import type * as THREE from "three";
import type { Sheet } from "./sheet";

type Three = typeof import("three");
export type RGB = [number, number, number];
/** Where you stand in front of a building: `a` metres along its front, `r` into it, `y` up. */
export type Frame = (a: number, r: number, y: number) => RGB;
/** A building: how wide, deep and tall, which look, and which painted sign. */
export interface Front { wide: number; deep: number; tall: number; look: number; sign: number; kind?: "shop" | "home" | "church" }
/** A painted sign: its words, the paint behind them and the letters. */
export type Painted = [text: string, back: string, ink: string];

export const CREAM: RGB = [0.72, 0.65, 0.5];
export const MAROON: RGB = [0.24, 0.06, 0.08];
export const WHITE: RGB = [0.72, 0.72, 0.68];
export const DARK: RGB = [0.05, 0.055, 0.06];
export const ORANGE: RGB = [0.95, 0.27, 0.02];
export const YELLOW: RGB = [0.85, 0.5, 0.03];
export const STEEL: RGB = [0.33, 0.34, 0.36];
export const WOOD: RGB = [0.58, 0.4, 0.21];
export const EARTH: RGB = [0.27, 0.17, 0.1];
/** The paint of road work signs. */
export const WORK = "#f26a10";
/** Wall, trim, roof. `look` points here. */
const LOOKS: { wall: RGB; trim: RGB; roof: RGB }[] = [
  { wall: CREAM, trim: MAROON, roof: [0.2, 0.19, 0.18] },
  { wall: [0.62, 0.6, 0.52], trim: [0.68, 0.67, 0.62], roof: [0.25, 0.17, 0.13] },
  { wall: [0.3, 0.37, 0.4], trim: WHITE, roof: [0.16, 0.17, 0.18] },
  { wall: [0.4, 0.14, 0.09], trim: [0.66, 0.6, 0.48], roof: [0.17, 0.15, 0.14] },
  { wall: [0.58, 0.44, 0.2], trim: [0.2, 0.25, 0.17], roof: [0.2, 0.18, 0.15] },
  { wall: [0.2, 0.32, 0.26], trim: [0.7, 0.66, 0.54], roof: [0.18, 0.18, 0.17] },
  { wall: WHITE, trim: [0.08, 0.17, 0.42], roof: [0.4, 0.42, 0.44] },
  { wall: [0.56, 0.5, 0.3], trim: [0.05, 0.2, 0.42], roof: [0.3, 0.31, 0.29] },
];

/** The frame of a building whose front is at `x`, `z`, with `ix`, `iz` pointing into it. */
export const frontOf = (x: number, y: number, z: number, ix: number, iz: number): Frame => (a, r, up) => [x + iz * a + ix * r, y + up, z - ix * a + iz * r];

/**
 * Wooden shops, homes and a church, for the towns along the rides. Everything lands in four meshes, whatever the size of the town.
 */
export function createShops(T: Three, o: { high: boolean; sheet: () => Sheet; own: <X extends { dispose(): void }>(x: X) => X; plain: THREE.Material; rows: Painted[]; paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: boolean): THREE.Texture }) {
  const { high, rows } = o;
  const [plain, walls, panes, boards] = [o.sheet(), o.sheet(), o.sheet(), o.sheet()];
  const lamps: RGB[] = [];
  /** A box between two corners of a frame. */
  const block = (to: Sheet, f: Frame, a0: number, a1: number, r0: number, r1: number, y0: number, y1: number, c: RGB, size = 2.4) => {
    const face = (p: RGB, q: RGB, u: RGB, v: RGB, w: number) => to.quad(p, q, u, v, [0, y0 / size, w / size, y1 / size], c);
    face(f(a0, r0, y0), f(a1, r0, y0), f(a1, r0, y1), f(a0, r0, y1), a1 - a0);
    face(f(a0, r1, y0), f(a1, r1, y0), f(a1, r1, y1), f(a0, r1, y1), a1 - a0);
    face(f(a0, r0, y0), f(a0, r1, y0), f(a0, r1, y1), f(a0, r0, y1), r1 - r0);
    face(f(a1, r0, y0), f(a1, r1, y0), f(a1, r1, y1), f(a1, r0, y1), r1 - r0);
    to.quad(f(a0, r0, y1), f(a1, r0, y1), f(a1, r1, y1), f(a0, r1, y1), [0, 0, 0.01, 0.01], c);
  };
  /** A straight bar from one point to another, whichever way it leans. */
  const bar = (a: RGB, b: RGB, thick: number, c: RGB) => {
    const way = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new T.Vector3(0, 1, 0).cross(way);
    if (u.lengthSq() < 0.01) u.set(1, 0, 0);
    u.normalize().multiplyScalar(thick / 2);
    const v = way.clone().cross(u);
    const p = (o: RGB, i: number, j: number): RGB => [o[0] + u.x * i + v.x * j, o[1] + u.y * i + v.y * j, o[2] + u.z * i + v.z * j];
    for (const [i, j, m, n] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) plain.quad(p(a, i, j), p(a, m, n), p(b, m, n), p(b, i, j), undefined, c);
  };
  /** Something round standing up, or a cone when the top is narrower. */
  const drum = (p: RGB, r: number, y0: number, y1: number, c: RGB, top = r, around = 8) => {
    const q = (i: number, w: number, y: number): RGB => [p[0] + Math.cos((i / around) * 6.2832) * w, p[1] + y, p[2] + Math.sin((i / around) * 6.2832) * w];
    for (let i = 0; i < around; i++) {
      plain.quad(q(i + 1, r, y0), q(i, r, y0), q(i, top, y1), q(i + 1, top, y1), undefined, c);
      if (top > 0.02) plain.quad(q(i, top, y1), q(i + 1, top, y1), [p[0], p[1] + y1, p[2]], [p[0], p[1] + y1, p[2]], undefined, c);
    }
  };
  /** A painted sign flat on a wall, facing the road. `side` keeps the words the right way round. */
  const board = (f: Frame, row: number, a: number, r: number, y: number, wide: number, tall = wide / 8) => {
    const h = wide / 2;
    boards.quad(f(a + h, r, y), f(a - h, r, y), f(a - h, r, y + tall), f(a + h, r, y + tall), [0, 1 - (row + 1) / rows.length, 1, 1 - row / rows.length]);
  };
  const pane = (f: Frame, a0: number, a1: number, r: number, y0: number, y1: number, trim: RGB) => {
    const n = Math.max(1, Math.round((a1 - a0) / 3));
    for (let i = 0; i < n; i++) {
      const [p, q] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
      const u = ((i * 3 + Math.round(a0 * 7 + y0)) & 3) / 4;
      panes.quad(f(p, r - 0.02, y0), f(q, r - 0.02, y0), f(q, r - 0.02, y1), f(p, r - 0.02, y1), [u, 0, u + 0.25, 1]);
    }
    for (let i = 0; i <= n; i++) ((m) => block(plain, f, m - 0.07, m + 0.07, r - 0.1, r, y0, y1, trim))(a0 + ((a1 - a0) * i) / n);
    block(plain, f, a0 - 0.1, a1 + 0.1, r - 0.14, r, y0 - 0.14, y0, trim);
    block(plain, f, a0 - 0.1, a1 + 0.1, r - 0.1, r, y1, y1 + 0.16, trim);
  };
  const shop = (f: Frame, q: Front) => {
    const { wall, trim, roof } = LOOKS[q.look];
    const [w, h] = [q.wide / 2, q.tall];
    block(walls, f, -w, w, 0, q.deep, -1.2, h, wall);
    block(plain, f, -w - 0.06, w + 0.06, -0.06, q.deep + 0.06, -1.2, 0.35, [wall[0] * 0.5, wall[1] * 0.5, wall[2] * 0.5]);
    for (const a of [-w, w]) block(plain, f, a - 0.13, a + 0.13, -0.08, 0.1, 0, h, trim);
    if (q.look === 6 || q.look === 7) {
      /* Long and low, under a wide flat roof. */
      block(plain, f, -w - 1, w + 1, -2.2, q.deep + 0.6, h, h + 0.5, roof);
      block(plain, f, -w - 1.02, w + 1.02, -2.25, -2.15, h, h + 0.5, trim);
      for (let a = -w; a <= w + 0.1; a += q.wide / Math.round(q.wide / 6)) block(plain, f, a - 0.09, a + 0.09, -2, -1.82, 0, h, trim);
      pane(f, -w + 1, -1.2, 0, 0.7, h - 0.8, trim);
      pane(f, 1.2, w - 1, 0, 0.7, h - 0.8, trim);
      block(plain, f, -0.9, 0.9, -0.05, 0, 0, 2.5, DARK);
      board(f, q.sign, 0, -2.3, h + 0.62, Math.min(9, q.wide * 0.6));
      block(plain, f, -Math.min(4.6, q.wide * 0.31), Math.min(4.6, q.wide * 0.31), -2.24, -2.1, h + 0.5, h + 0.62 + Math.min(9, q.wide * 0.6) / 8 + 0.1, trim);
      return;
    }
    /* A false front, taller than the roof behind it, with a cap. */
    const up = h + 1.1;
    block(walls, f, -w, w, -0.03, 0.22, h, up, wall);
    block(plain, f, -w - 0.2, w + 0.2, -0.28, 0.3, up, up + 0.22, trim);
    block(plain, f, -w, w, 0.25, q.deep, h, h + 0.1, roof);
    const two = h > 7;
    const sill = 0.75;
    const top = 2.75;
    if (q.look === 0) {
      /* The big plank doors of the old garage, with a shop window beside them. */
      for (const [a0, a1, y] of [[-w + 0.5, -w + 6, 3.3], [-w + 6.9, -w + 12.4, 3.9]]) {
        block(plain, f, a0, a1, -0.05, 0, 0, y, [0.5, 0.42, 0.3]);
        for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / 4) block(plain, f, a - 0.05, a + 0.05, -0.1, 0, 0, y, a > a0 + 0.1 && a < a1 - 0.1 ? [0.36, 0.29, 0.2] : trim);
        block(plain, f, a0 - 0.05, a1 + 0.05, -0.12, 0, y, y + 0.22, trim);
      }
      pane(f, 2.6, w - 0.6, 0, sill, 3.1, trim);
    } else {
      pane(f, -w + 0.7, -1, 0, sill, top, trim);
      pane(f, 1, w - 0.7, 0, sill, top, trim);
      block(plain, f, -0.62, 0.62, -0.05, 0, 0, 2.35, trim);
      panes.quad(f(-0.42, -0.07, 1), f(0.42, -0.07, 1), f(0.42, -0.07, 2.15), f(-0.42, -0.07, 2.15), [0.02, 0.1, 0.12, 0.8]);
    }
    board(f, q.sign, 0, -0.09, two ? 3.6 : Math.min(h - 0.5, 3.9), Math.min(8, q.wide * 0.55));
    if (two) {
      for (let a = -w + 1.6; a < w - 1; a += 3.4) pane(f, a, a + 1.5, 0, 4.9, 6.5, trim);
      /* The balcony over the sidewalk, on posts. */
      block(plain, f, -w, w, -2.5, 0, 3.15, 3.36, trim);
      for (let a = -w + 0.1; a <= w; a += (q.wide - 0.2) / 5) block(plain, f, a - 0.08, a + 0.08, -2.45, -2.29, 0, 4.4, trim);
      for (const y of [3.8, 4.3]) block(plain, f, -w, w, -2.42, -2.34, y, y + 0.08, trim);
      if (high) for (let a = -w + 0.3; a < w; a += 0.34) block(plain, f, a - 0.02, a + 0.02, -2.4, -2.36, 3.36, 4.3, trim);
    } else if (q.look !== 0) {
      /* A sloping awning. */
      for (const [r0, r1, y0, y1] of [[-1.9, 0, 2.95, 3.45]]) plain.quad(f(-w + 0.3, r0, y0), f(w - 0.3, r0, y0), f(w - 0.3, r1, y1), f(-w + 0.3, r1, y1), undefined, trim);
      block(plain, f, -w + 0.3, w - 0.3, -1.93, -1.88, 2.75, 2.96, trim);
    }
  };
  /** A home under a pitched roof, with a porch. A church is the same, longer, with a steeple. */
  const home = (f: Frame, q: Front) => {
    const { wall, trim, roof } = LOOKS[q.look];
    const church = q.kind === "church";
    const [w, h, up] = [q.wide / 2, q.tall, q.wide * (church ? 0.62 : 0.4)];
    block(walls, f, -w, w, 0, q.deep, -1.2, h, wall);
    for (const r of [0, q.deep]) walls.quad(f(-w, r, h), f(w, r, h), f(0, r, h + up), f(0, r, h + up), [0, h / 2.4, q.wide / 2.4, (h + up) / 2.4], wall);
    for (const s of [-1, 1]) {
      const eave = (r: number, lift: number): RGB => f(s * (w + 0.45), r, h - (up / w) * 0.45 + lift);
      for (const lift of [0.05, 0.2]) plain.quad(eave(-0.5, lift), eave(q.deep + 0.4, lift), f(0, q.deep + 0.4, h + up + lift), f(0, -0.5, h + up + lift), undefined, roof);
      bar(eave(-0.5, 0.12), f(0, -0.5, h + up + 0.12), 0.2, trim);
      block(plain, f, s * w - 0.1, s * w + 0.1, -0.05, 0.1, 0, h, trim);
    }
    const door = church ? 1.1 : 0.55;
    block(plain, f, -door - 0.12, door + 0.12, -0.05, 0, 0, church ? 3 : 2.3, trim);
    block(plain, f, -door, door, -0.08, 0, 0.1, church ? 2.85 : 2.15, church ? [0.34, 0.09, 0.07] : DARK);
    if (church) {
      for (const a of [-w * 0.62, w * 0.62]) pane(f, a - 0.45, a + 0.45, 0, 1.4, 3.6, trim);
      block(walls, f, -1.3, 1.3, -0.2, 2.4, h, h + up + 3, wall);
      for (const a of [-1.35, 1.35]) for (const r of [-0.25, 2.45]) bar(f(a, r, h + up + 3), f(0, 1.1, h + up + 7.4), 0.12, trim);
      for (const [a, b] of [[[-1.5, -0.4], [1.5, -0.4]], [[1.5, -0.4], [1.5, 2.6]], [[1.5, 2.6], [-1.5, 2.6]], [[-1.5, 2.6], [-1.5, -0.4]]]) plain.quad(f(a[0], a[1], h + up + 3), f(b[0], b[1], h + up + 3), f(0, 1.1, h + up + 7.5), f(0, 1.1, h + up + 7.5), undefined, roof);
      block(plain, f, -0.06, 0.06, 1.04, 1.16, h + up + 7.3, h + up + 8.7, WHITE);
      block(plain, f, -0.38, 0.38, 1.04, 1.16, h + up + 8.1, h + up + 8.22, WHITE);
      return;
    }
    pane(f, -w + 0.8, -1.2, 0, 0.95, 2.2, trim);
    pane(f, 1.2, w - 0.8, 0, 0.95, 2.2, trim);
    block(plain, f, -w, w, -1.9, 0, -0.3, 0.14, [0.4, 0.3, 0.2]);
    for (const a of [-w + 0.1, -1, 1, w - 0.1]) block(plain, f, a - 0.07, a + 0.07, -1.85, -1.71, 0.1, 2.5, trim);
    plain.quad(f(-w - 0.2, -2.1, 2.45), f(w + 0.2, -2.1, 2.45), f(w + 0.2, 0, 2.95), f(-w - 0.2, 0, 2.95), undefined, roof);
    block(plain, f, w * 0.45, w * 0.45 + 0.7, q.deep * 0.6, q.deep * 0.6 + 0.7, h, h + up + 0.9, [0.36, 0.15, 0.1]);
  };
  const build = (f: Frame, q: Front) => (q.kind === "home" || q.kind === "church" ? home : shop)(f, q);
  /** A street lamp with two round shades. */
  const lamp = (f: Frame) => {
    const p = f(0, 0, 0);
    drum(p, 0.16, 0, 0.5, DARK);
    drum(p, 0.06, 0.5, 4.6, DARK);
    bar(f(-0.55, 0, 4.3), f(0.55, 0, 4.3), 0.06, DARK);
    for (const a of [-0.55, 0.55]) lamps.push(f(a, 0, 4.62));
  };

  const siding = o.paint(128, 256, (g) => {
    g.fillStyle = "#f2f2f2";
    g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 16; i++) {
      g.fillStyle = `rgba(0,0,0,${0.02 + ((i * 7) % 5) * 0.014})`;
      g.fillRect(0, i * 16, 128, 16);
      g.fillStyle = "rgba(0,0,0,.42)";
      g.fillRect(0, i * 16, 128, 2);
      g.fillStyle = "rgba(0,0,0,.14)";
      g.fillRect(0, i * 16 + 2, 128, 2);
      g.fillRect((i * 53) % 128, i * 16, 1, 16);
    }
  });
  const inside = o.paint(1024, 256, (g) => {
    /* Four looks through the glass: shelves, things on them and a warm lamp. */
    for (let n = 0; n < 4; n++) {
      const x = n * 256;
      const light = g.createLinearGradient(0, 0, 0, 256);
      light.addColorStop(0, ["#6a5334", "#40484c", "#5c4a30", "#3c4a44"][n]);
      light.addColorStop(1, "#14171a");
      g.fillStyle = light;
      g.fillRect(x, 0, 256, 256);
      for (let row = 0; row < 3; row++) {
        g.fillStyle = "#2b2018";
        g.fillRect(x + 14, 92 + row * 60, 228, 6);
        for (let i = 0; i < 9; i++) {
          const tall = 16 + ((i * 13 + row * 7 + n * 5) % 24);
          g.fillStyle = ["#a8763a", "#7d3b2c", "#3e6172", "#c9b58a", "#56703f", "#d5752a"][(i * 5 + row + n) % 6];
          if ((i + n + row) % 3 === 0) g.beginPath(), g.arc(x + 32 + i * 24, 92 + row * 60 - 9, 9, 0, 7), g.fill();
          else g.fillRect(x + 24 + i * 24, 92 + row * 60 - tall, 15, tall);
        }
      }
      /* The street in the glass. */
      const sheen = g.createLinearGradient(x, 0, x + 256, 256);
      sheen.addColorStop(0, "rgba(190,215,230,.34)");
      sheen.addColorStop(0.45, "rgba(190,215,230,.06)");
      sheen.addColorStop(0.55, "rgba(190,215,230,.2)");
      sheen.addColorStop(1, "rgba(190,215,230,.02)");
      g.fillStyle = sheen;
      g.fillRect(x, 0, 256, 256);
      g.fillStyle = "#15110f";
      g.fillRect(x + 126, 0, 4, 256);
      g.fillRect(x, 58, 256, 4);
    }
  }, false);
  const painted = o.paint(1024, rows.length * 128, (g) => {
    rows.forEach(([text, back, ink], i) => {
      g.fillStyle = back;
      g.fillRect(0, i * 128, 1024, 128);
      const work = back === WORK;
      if (!work) (g.strokeStyle = ink), (g.lineWidth = 5), g.strokeRect(10, i * 128 + 10, 1004, 108);
      g.fillStyle = ink;
      g.font = work ? "800 92px Arial, sans-serif" : "700 76px Georgia, serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text.toUpperCase(), 512, i * 128 + 68, 960);
    });
  }, false);
  const wallMat = o.own(new T.MeshLambertMaterial({ map: siding, vertexColors: true, side: T.DoubleSide }));
  const paneMat = o.own(new T.MeshLambertMaterial({ map: inside, emissiveMap: inside, emissive: 0xffc27a, emissiveIntensity: 0, side: T.DoubleSide }));
  const boardMat = o.own(new T.MeshLambertMaterial({ map: painted, side: T.DoubleSide }));
  const lampMat = o.own(new T.MeshLambertMaterial({ color: 0xe9e6da, emissive: 0xffd9a0, emissiveIntensity: 0 }));
  const add = (to: THREE.Object3D, s: Sheet, m: THREE.Material) => {
    if (!s.idx.length) return;
    const mesh = new T.Mesh(o.own(s.build(T)), m);
    mesh.matrixAutoUpdate = false;
    to.add(mesh);
  };
  return {
    plain, walls, boards, block, bar, drum, pane, board, build, lamp, add,
    /** Everything so far becomes meshes in `to`. */
    finish(to: THREE.Object3D) {
      add(to, plain, o.plain);
      add(to, walls, wallMat);
      add(to, panes, paneMat);
      add(to, boards, boardMat);
      /* Ready for the next town. */
      for (const s of [plain, walls, panes, boards]) s.pos.length = s.uv.length = s.col.length = s.idx.length = 0;
      if (!lamps.length) return;
      const globes = new T.InstancedMesh(o.own(new T.SphereGeometry(0.19, 10, 8)), lampMat, lamps.length);
      lamps.forEach((p, i) => globes.setMatrixAt(i, new T.Matrix4().makeTranslation(...p)));
      o.own(globes).computeBoundingSphere();
      to.add(globes);
      lamps.length = 0;
    },
    setNight(on: boolean) {
      paneMat.emissiveIntensity = on ? 1.1 : 0.12;
      lampMat.emissiveIntensity = on ? 1.6 : 0;
    },
  };
}
