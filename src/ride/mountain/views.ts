import type * as THREE from "three";
import { copy } from "../../data/copy";
import { further } from "../detail";
import { dressHill } from "../ranges";
import { LAKE_VIEW, HALF_WIDTH, LOT, SHOULDER, type Lot, type Mountain } from "./layout";

type Three = typeof import("three");
type RGB = [number, number, number];
export interface Quads {
  idx: number[];
  vert(p: RGB, u?: number, v?: number, c?: RGB): number;
  quad(a: RGB, b: RGB, c: RGB, d: RGB, uv?: [number, number, number, number], tint?: RGB): void;
  build(T: Three): THREE.BufferGeometry;
}
export interface Kit {
  root: THREE.Object3D;
  own: <X extends { dispose(): void }>(x: X) => X;
  sheet(): Quads;
  box(s: Quads, at: RGB, yaw: number, size: RGB, c: RGB): void;
  pave: THREE.Material;
  plain: THREE.Material;
  sign(top: string, sub?: string): THREE.Material;
  /** Leafy crowns and their bark, for brush and young firs close to the wall. */
  leaf: { brush: THREE.BufferGeometry; fir: THREE.BufferGeometry; trunk: THREE.BufferGeometry; leaves: THREE.Material; bark: THREE.Material; far: { geo: THREE.BufferGeometry; mat: THREE.Material; height: number } };
  boulder: THREE.BufferGeometry;
  /** How far out the ordinary hills are loaded, metres. */
  loaded: number;
}

/** Where the hills drawn for a view run out, just short of the far mountains. */
const END = 575;
/** Forested ridges one behind the other: how far off, how wide, and the crest above or below the lot. */
const RIDGES: [at: number, wide: number, top: number][] = [[318, 62, -26], [418, 66, 0], [520, 72, 30]];
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (n: number) => {
  const v = Math.sin(n * 91.7 + 13.1) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * The viewpoints: a paved lot with a stone wall, benches and a viewer, and the valley beyond it.
 * The hills are the real ones, drawn further out than the ride loads them and covered in pines.
 * All built before the ride starts, so arriving at one never stutters.
 */
export function createViews(T: Three, map: Mountain, high: boolean, k: Kit) {
  const groups = map.lots.map((lot, n) => {
    const group = new T.Group();
    group.name = "view";
    k.root.add(group);
    const add = (s: Quads, m: THREE.Material) => group.add(new T.Mesh(k.own(s.build(T)), m));
    const at = (s: number, d: number, up = 0): RGB => {
      const p = map.pointAt(s, lot.side * d);
      return [p.x, map.heightAt(p.x, p.z) + up, p.z];
    };
    const edge = (s: number) => HALF_WIDTH + SHOULDER + map.extraAt(s, lot.side);
    const yaw = map.yawAt(lot.s);
    const facing = yaw + (lot.side * Math.PI) / 2;

    /* The pavement and its lines */
    const pave = k.sheet();
    const span = LOT.half + LOT.ramp;
    for (let s = lot.s - span; s < lot.s + span - 0.1; s += 3) {
      const [a, b, c, d] = [at(s, HALF_WIDTH - 0.1, 0.03), at(s + 3, HALF_WIDTH - 0.1, 0.03), at(s + 3, edge(s + 3) - 0.1, 0.03), at(s, edge(s) - 0.1, 0.03)];
      const uv: [number, number, number, number] = [s / 6, 0, (s + 3) / 6, edge(s) / 6];
      if (lot.side > 0) pave.quad(a, d, c, b, [0, s / 6, edge(s) / 6, (s + 3) / 6]);
      else pave.quad(a, b, c, d, uv);
    }
    add(pave, k.pave);
    const lines = k.sheet();
    for (let i = 0; i <= 5; i++) k.box(lines, at(lot.s - LOT.half + 1 + i * 3.1, LOT.deep + 1.2, 0.03), yaw, [4.8, 0.012, 0.11], [0.8, 0.82, 0.84]);

    /* A stone wall round the outside, two rows of mixed stones under a cap. */
    const course = (a: RGB, b: RGB, wide: number, low: number, high2: number, c: RGB) => {
      const long = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      const [px, pz] = [(-(b[2] - a[2]) / long) * wide, ((b[0] - a[0]) / long) * wide];
      const v = (p: RGB, side: number, up: number): RGB => [p[0] + px * side, p[1] + up, p[2] + pz * side];
      lines.quad(v(b, -1, low), v(a, -1, low), v(a, -1, high2), v(b, -1, high2), undefined, c);
      lines.quad(v(a, 1, low), v(b, 1, low), v(b, 1, high2), v(a, 1, high2), undefined, c);
      lines.quad(v(a, 1, high2), v(b, 1, high2), v(b, -1, high2), v(a, -1, high2), undefined, c);
    };
    const [from, to] = [lot.s - span + 5, lot.s + span - 5];
    for (const [row, low, up] of [[0, -0.3, 0.26], [1, 0.26, 0.5]] as const)
      for (let u = from, i = 0; u < to; i++) {
        const next = Math.min(to, u + 0.32 + hash(i * 3 + row * 71 + n * 13) * 0.6);
        const g = 0.17 + hash(i * 7 + row * 29 + n) * 0.17;
        const warm = hash(i * 11 + row) * 0.05;
        course(at(u + 0.02, edge(u) - 0.35), at(next - 0.02, edge(next) - 0.35), 0.17 + hash(i * 5 + row) * 0.045, low, up - 0.02, [g + warm, g + warm * 0.5, g * 0.94]);
        u = next;
      }
    for (let u = from; u < to; u += 1.4) course(at(u, edge(u) - 0.35), at(u + 1.39, edge(u + 1.39) - 0.35), 0.26, 0.48, 0.58, [0.36 + hash(u) * 0.05, 0.345 + hash(u) * 0.05, 0.32 + hash(u) * 0.04]);
    /* Benches facing out, and a coin viewer between them. */
    const wood: RGB = [0.36, 0.22, 0.12];
    for (const p of map.lotThings(lot)) {
      const base: RGB = [p.x, p.y, p.z];
      const put = (right: number, ahead: number, up: number, size: RGB, c: RGB) =>
        k.box(lines, [base[0] + Math.cos(facing) * right + Math.sin(facing) * ahead, base[1] + up, base[2] + Math.sin(facing) * right - Math.cos(facing) * ahead], facing, size, c);
      if (p.what === "bench") {
        for (const z of [-0.18, 0, 0.18]) put(0, z, 0.44, [1.9, 0.06, 0.15], wood);
        for (const y of [0.62, 0.8]) put(0, -0.32, y, [1.9, 0.13, 0.05], wood);
        for (const x of [-0.7, 0.7]) put(x, -0.05, 0, [0.09, 0.44, 0.5], [0.12, 0.13, 0.14]), put(x, -0.3, 0.4, [0.07, 0.52, 0.06], [0.12, 0.13, 0.14]);
      } else if (p.what === "viewer") {
        put(0, 0, 0, [0.16, 1.15, 0.16], [0.2, 0.34, 0.4]);
        put(0, 0, 1.12, [0.42, 0.26, 0.4], [0.24, 0.42, 0.5]);
        for (const x of [-0.11, 0.11]) put(x, 0.27, 1.19, [0.13, 0.13, 0.2], [0.05, 0.06, 0.07]);
      }
    }
    add(lines, k.plain);

    /* Signs: one each way before it, one with its name and height. */
    const post = k.sheet();
    const board = (s: number, d: number, face: number, m: THREE.Material, w: number, up: number) => {
      const p = at(s, d);
      const plane = k.own(new T.PlaneGeometry(w, w / 4));
      const front = new T.Mesh(plane, m);
      front.position.set(p[0], p[1] + up + w / 8, p[2]);
      front.rotation.y = -face;
      front.translateZ(0.08);
      group.add(front);
      const back: RGB = [p[0], p[1] + up, p[2]];
      k.box(post, back, face, [w, w / 4, 0.05], [0.34, 0.35, 0.36]);
      for (const x of [-1, 1]) k.box(post, [p[0] + Math.cos(face) * w * 0.36 * x, p[1] - 0.4, p[2] + Math.sin(face) * w * 0.36 * x], face, [0.1, up + 0.4, 0.1], [0.33, 0.25, 0.18]);
    };
    const words = copy.labs.ride.mountain.views;
    const verge = HALF_WIDTH + 2.4;
    board(lot.s - 78, lot.side * verge, yaw + (map.yawAt(lot.s - 78) - yaw), k.sign(words.sign, lot.side > 0 ? words.right : words.left), 2.4, 1.5);
    board(lot.s + 78, -lot.side * verge, map.yawAt(lot.s + 78) + Math.PI, k.sign(words.sign, lot.side > 0 ? words.left : words.right), 2.4, 1.5);
    board(lot.s + LOT.half + 4, edge(lot.s + LOT.half + 4) - 1.1, facing, k.sign(words.names[n], `${Math.round(map.feetAt(lot.s)).toLocaleString("en-US")} FT`), 3, 0.7);
    add(post, k.plain);

    /* Gold and green brush past the wall, young firs below it, and a few boulders. */
    const o = new T.Object3D();
    const tint = new T.Color();
    const dot = new T.InstancedMesh(k.leaf.brush, k.leaf.leaves, high ? 130 : 44);
    const firs = [new T.InstancedMesh(k.leaf.fir, k.leaf.leaves, high ? 46 : 14), new T.InstancedMesh(k.leaf.trunk, k.leaf.bark, high ? 46 : 14)];
    let grown = 0;
    for (let i = 0; i < dot.count; i++) {
      const [a, b, c] = [hash(i + n * 31), hash(i * 3 + 5), hash(i * 7 + 2)];
      const u = lot.s + (a - 0.5) * 2 * (span + 4);
      const p = at(u, edge(u) + 0.9 + b * b * 34);
      const pick = hash(i * 23 + n);
      /* Below the eyes of somebody sitting on a bench, and never into the view. A bush stands 2.7 times its size. */
      const size = Math.min(0.36 + c * 0.5, Math.max(0.2, (lot.y + (lot.s === LAKE_VIEW.s ? 0 : pick < 0.42 ? 0.95 : 0.75) - p[1]) / 2.7));
      o.position.set(p[0], p[1] - size * 1.6, p[2]);
      o.rotation.set(0, c * 6.3, 0);
      o.scale.set(size, (size * 0.85) / 1.5, size);
      o.updateMatrix();
      dot.setMatrixAt(i, o.matrix);
      dot.setColorAt(i, pick < 0.42 ? tint.setRGB(3, 1.25 + b * 0.35, 0.6) : pick < 0.6 ? tint.setRGB(1.9, 1, 0.45) : tint.setRGB(1.15, 1.25, 0.85));
    }
    for (let i = 0; i < 260 && grown < firs[0].count; i++) {
      const [a, b, c] = [hash(i * 13 + n * 5), hash(i * 17 + 3), hash(i * 19 + 7)];
      const u = lot.s + (a - 0.5) * 2 * (span + 26);
      const p = at(u, edge(u) + 9 + b * 74);
      const size = Math.min(0.75 + c * 0.7, map.room(p[0], p[2], p[1]) / 19.5);
      if (size < 0.3 || map.legs(p[0], p[2]).some((l) => Math.abs(l.d) < 9) || map.wild.bare(p[0], p[2])) continue;
      o.position.set(p[0], p[1] - 0.15, p[2]);
      o.rotation.set(0, c * 6.3, 0);
      o.scale.set(size * 0.85, size * 1.15, size * 0.85);
      o.updateMatrix();
      for (const m of firs) m.setMatrixAt(grown, o.matrix);
      grown++;
    }
    for (const m of firs) m.count = grown;
    const stones = new T.InstancedMesh(k.boulder, k.plain, 5);
    for (let i = 0; i < 5; i++) {
      const s = lot.s + (i / 4 - 0.5) * 2 * (span - 7);
      const p = at(s, edge(s) + 1.5 + hash(i + n) * 2);
      o.position.set(p[0], p[1] - 0.2, p[2]);
      o.rotation.set(0, i * 2.1 + n, 0);
      o.scale.setScalar(0.8 + hash(i * 5 + n) * 0.9);
      o.updateMatrix();
      stones.setMatrixAt(i, o.matrix);
    }
    for (const m of [dot, ...firs, stones]) k.own(m).computeBoundingSphere(), group.add(m);

    /* The valley: under the ordinary hills while those are drawn, then ridge behind ridge past them. */
    const [ox, oz] = [Math.sin(facing), -Math.cos(facing)];
    const fan = (r: number, a: number) => ({ x: lot.x + (ox * Math.cos(a) - oz * Math.sin(a)) * r, z: lot.z + (ox * Math.sin(a) + oz * Math.cos(a)) * r });
    const overLake = Math.hypot(lot.x - map.big.x, lot.z - map.big.z) < 320;
    const ground = (x: number, z: number) => (overLake ? map.wild.land(x, z) : map.hill(x, z));
    const height = (r: number, a: number, x: number, z: number) => {
      let y = ground(x, z);
      RIDGES.forEach(([where, broad, top], i) => {
        /* The far shore of the big lake is where the first ridge would stand. */
        if (!i && overLake) return;
        const wave = Math.sin(a * 2.3 + i * 2.1 + n) * 0.55 + Math.sin(a * 5.1 + i * 4 + n * 2) * 0.3 + Math.sin(a * 11 + i) * 0.1;
        const t = Math.min(1, Math.abs(r - where - wave * 16) / broad);
        const foot = lot.y - 95;
        y = Math.max(y, foot + (lot.y + top + wave * (16 + i * 7) - foot) * (0.5 + 0.5 * Math.cos(t * Math.PI)));
      });
      return y;
    };
    const land = k.sheet();
    const [wide, deep] = high ? [60, 40] : [34, 24];
    for (let j = 0; j <= deep; j++) {
      const r = 130 + (END - 130) * (j / deep) ** 1.15;
      for (let i = 0; i <= wide; i++) {
        const a = (i / wide - 0.5) * 2.9;
        const p = fan(r, a);
        const [real, made] = [ground(p.x, p.z), height(r, a, p.x, p.z)];
        const y = made > real + 1 ? made : real - 14 * (1 - smooth(k.loaded - 70, k.loaded, r));
        const g = 0.75 + 0.5 * hash(i * 57 + j);
        land.vert([p.x, y, p.z], 0, 0, [0.075 * g, 0.11 * g, 0.045 * g]);
        if (i && j) {
          const e = j * (wide + 1) + i;
          land.idx.push(e - wide - 2, e - wide - 1, e, e - wide - 2, e, e - 1);
        }
      }
    }
    add(land, k.plain);
    let t = n * 1000;
    dressHill(T, group, k.own, { pines: high ? 6500 : 1700, rocks: 0 }, () => {
      const r = 96 + (END - 110) * Math.sqrt(hash(t++));
      const a = (hash(t++) - 0.5) * 2.8;
      const p = fan(r, a);
      if (map.legs(p.x, p.z).some((l) => Math.abs(l.d) < 13) || map.wild.bare(p.x, p.z) || map.wild.inLake(p.x, p.z)) return null;
      const y = Math.max(r < k.loaded ? map.heightAt(p.x, p.z) : -999, height(r, a, p.x, p.z));
      /* Nothing as tall as the wall: the whole point is to see over it. */
      return y + 28 > lot.y && r < 240 ? null : { ...p, y };
    }, 28, k.leaf.far);
    return group;
  });
  return {
    /** Shows the views nearby. Returns how much of the far air to clear, 0 to 1. */
    step(x: number, z: number): number {
      let clear = 0;
      map.lots.forEach((lot, i) => {
        const d = Math.hypot(lot.x - x, lot.z - z);
        groups[i].visible = d < 575 + (high ? 390 : 280) * further() + 30;
        clear = Math.max(clear, 1 - smooth(28, 120, d));
      });
      return clear;
    },
  };
}
export type { Lot };
