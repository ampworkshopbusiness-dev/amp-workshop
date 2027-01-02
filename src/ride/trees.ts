import { detailNow } from "./detail";
import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Trees for the ride. Each kind is two small geometries: bark (a tapered trunk with real
 * branches) and leaves (cards cut out of one drawn leaf sheet). A forest is therefore a few
 * instanced draws, and nothing is downloaded.
 */
export type TreeKind = "oak" | "elm" | "pine" | "palm" | "fir" | "redwood" | "cypress" | "madrone" | "liveoak" | "poplar";
export const TREE_KINDS: TreeKind[] = ["oak", "elm", "pine", "palm", "fir", "redwood", "cypress", "madrone", "liveoak", "poplar"];

export interface TreeKit {
  bark: THREE.MeshLambertMaterial;
  leaves: THREE.MeshLambertMaterial;
  /** Unit scale is a full-grown tree in metres, foot at y = 0. */
  parts: Record<TreeKind, { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry; height: number }>;
  /** What a tree turns into with distance: its own picture on three crossed cards, same size, same foot. */
  pictures<K extends string>(trees: Record<K, { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry[] }>): { mat: THREE.MeshLambertMaterial; cards: Record<K, THREE.BufferGeometry> };
  dispose(): void;
}

/** Every tree is stretched this much taller than it is drawn below, so a ride goes through a real forest. */
const TALLER = 1.5;

type V3 = [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}

/** Metres of trunk one bark picture covers. */
const BARK_M = 1.5;

class Mesher {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];

  vert(p: V3, n: V3, u: number, v: number, c: V3) {
    this.pos.push(...p);
    this.nor.push(...n);
    this.uv.push(u, v);
    this.col.push(...c);
  }

  /** Tapered limb from a to b. */
  limb(a: V3, b: V3, ra: number, rb: number, sides: number, color: V3, wraps = Math.max(1, Math.round((Math.max(ra, rb) * 6.28) / BARK_M)), rise = 0) {
    const dir = unit(add(b, a, -1));
    const side = unit(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const up = cross(side, dir);
    const ring = (i: number): V3 => {
      const t = (i / sides) * Math.PI * 2;
      return unit(add([side[0] * Math.cos(t), side[1] * Math.cos(t), side[2] * Math.cos(t)], up, Math.sin(t)));
    };
    for (let i = 0; i < sides; i++) {
      const n0 = ring(i);
      const n1 = ring(i + 1);
      /* Bark runs round the trunk a whole number of times, so there is no seam. */
      const [u0, u1] = [(i / sides) * wraps, ((i + 1) / sides) * wraps];
      const [v0, v1] = [rise, rise + Math.hypot(...add(b, a, -1)) / BARK_M];
      const quad: [V3, V3, number, number][] = [
        [add(a, n0, ra), n0, u0, v0],
        [add(b, n0, rb), n0, u0, v1],
        [add(b, n1, rb), n1, u1, v1],
        [add(a, n0, ra), n0, u0, v0],
        [add(b, n1, rb), n1, u1, v1],
        [add(a, n1, ra), n1, u1, v0],
      ];
      for (const [p, n, u, v] of quad) this.vert(p, n, u, v, color);
    }
  }

  /** A leaf card: `right` and `up` are half-size vectors, `cell` picks the drawing. */
  card(c: V3, right: V3, up: V3, normal: V3, cell: number, shade: V3) {
    const u0 = (cell % 2) * 0.5;
    const v0 = cell < 2 ? 0.5 : 0;
    const p = (r: number, u: number): V3 => add(add(c, right, r), up, u);
    const q: [V3, number, number][] = [
      [p(-1, -1), 0, 0],
      [p(1, -1), 1, 0],
      [p(1, 1), 1, 1],
      [p(-1, -1), 0, 0],
      [p(1, 1), 1, 1],
      [p(-1, 1), 0, 1],
    ];
    for (const [at, u, v] of q) this.vert(at, normal, u0 + 0.004 + u * 0.492, v0 + 0.004 + v * 0.492, shade);
  }

  build(T: Three): THREE.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Sheet cells: 0 broad leaves, 1 small leaves, 2 pine bough, 3 palm frond. */
function leafSheet(T: Three): { tex: THREE.CanvasTexture; clean: HTMLCanvasElement } {
  const N = 512;
  const H = N / 2;
  const canvas = document.createElement("canvas");
  /* Finer pictures for the finer settings. */
  const level = detailNow();
  const k = level === "ultra" ? 4 : level === "high" ? 2 : 1;
  canvas.width = canvas.height = N * k;
  const clean = document.createElement("canvas");
  clean.width = clean.height = CELL * 2;
  const g = canvas.getContext("2d");
  if (g) {
    g.scale(k, k);
    const r = rng(77);
    const leaf = (x: number, y: number, len: number, wide: number, turn: number, light: number, hue: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(turn);
      g.fillStyle = `hsl(${hue} ${38 + light * 0.2}% ${light}%)`;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(wide, -len * 0.45, 0, -len);
      g.quadraticCurveTo(-wide, -len * 0.45, 0, 0);
      g.fill();
      g.restore();
    };
    const cluster = (ox: number, oy: number, count: number, len: number, wide: number, hue: number) => {
      g.save();
      g.beginPath();
      g.rect(ox, oy, H, H);
      g.clip();
      for (let i = 0; i < count; i++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * H * 0.4;
        const deep = i / count;
        leaf(ox + H / 2 + Math.cos(a) * d, oy + H / 2 + Math.sin(a) * d, len * (0.7 + r() * 0.5), wide, r() * 6.3, 17 + deep * 20 + r() * 7, hue + r() * 18);
      }
      g.restore();
    };
    cluster(0, 0, 190, 42, 13, 88);
    cluster(H, 0, 330, 25, 8, 78);
    /* Conifer bough: side twigs leave the stem in pairs, shorter toward the tip, each set with its own needles. */
    g.strokeStyle = "#3a2c1e";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(H / 2, N);
    g.lineTo(H / 2, H + 14);
    g.stroke();
    for (let i = 0; i < 19; i++) {
      const t = i / 18;
      const y0 = N - 6 - t * (H - 26);
      const long = H * 0.47 * Math.sin(Math.PI * (0.2 + t * 0.76)) + 6;
      for (const s of [-1, 1]) {
        const turn = s * (1.18 - t * 0.55 + (r() - 0.5) * 0.24);
        const reach = long * (0.8 + r() * 0.28);
        const [dx, dy] = [Math.sin(turn), -Math.cos(turn)];
        for (let n = 0, all = Math.ceil(reach / 3.4); n <= all; n++) {
          const u = n / all;
          const [x, y] = [H / 2 + dx * reach * u, y0 + dy * reach * u];
          /* New growth at the ends is paler. */
          const light = 13 + u * 12 + r() * 9;
          for (const side of [-1, 1]) leaf(x, y, 10.5 - u * 3.5, 1.9, turn + side * (0.62 + r() * 0.3), light, 96 + r() * 22);
        }
      }
    }
    /* Palm frond: blades down both sides of a rib. */
    for (let i = 0; i < 46; i++) {
      const t = i / 46;
      const len = H * 0.5 * Math.sin(Math.PI * (0.12 + t * 0.82));
      for (const s of [-1, 1]) leaf(H * 1.5, N - 8 - t * (H - 26), len, 6, s * (1.25 - t * 0.5), 22 + t * 15 + r() * 6, 84 + r() * 12);
    }
    g.fillStyle = "#7b8a45";
    g.fillRect(H * 1.5 - 2, H + 16, 4, H - 20);
  }
  clean.getContext("2d")?.drawImage(canvas, 0, 0, CELL * 2, CELL * 2);
  if (g) backdrop(g, N, N);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = k > 1 ? 16 : 4;
  return { tex, clean };
}

/** Dots to a side of one drawing, in the small copy the far pictures are made from. */
const CELL = 128;

/** A faint green behind a cut-out. Without it the empty dots count as black and every leaf gets a dark edge. */
function backdrop(g: CanvasRenderingContext2D, w: number, h: number) {
  g.globalCompositeOperation = "destination-over";
  g.fillStyle = "rgba(52, 74, 32, 0.12)";
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "source-over";
}

/** Bark: deep upright cracks between raised plates, drawn once and wrapped round every trunk. */
function barkSheet(T: Three): THREE.CanvasTexture {
  const N = 256;
  const canvas = document.createElement("canvas");
  /* Ultra draws the same picture with twice the dots. */
  const k = detailNow() === "ultra" ? 2 : 1;
  canvas.width = canvas.height = N * k;
  const g = canvas.getContext("2d");
  if (g) {
    g.scale(k, k);
    const r = rng(41);
    g.fillStyle = "#d6d0c8";
    g.fillRect(0, 0, N, N);
    g.lineCap = "round";
    /** Drawn three times across so both edges meet. */
    const crack = (x: number, y: number, len: number, w: number, tone: string) => {
      const path: [number, number][] = [[x, y]];
      for (let d = 0; d < len; d += 9) path.push([(x += (r() - 0.5) * 6), y + d + 9]);
      g.strokeStyle = tone;
      g.lineWidth = w;
      for (const ox of [-N, 0, N])
        for (const oy of [-N, 0, N]) {
          g.beginPath();
          path.forEach(([px, py], i) => (i ? g.lineTo(px + ox, py + oy) : g.moveTo(px + ox, py + oy)));
          g.stroke();
        }
    };
    for (let i = 0; i < 70; i++) crack(r() * N, r() * N, 40 + r() * 90, 6 + r() * 9, r() < 0.5 ? "rgba(255,250,240,0.32)" : "rgba(120,104,90,0.25)");
    for (let i = 0; i < 24; i++) {
      const [x, y, len] = [(i / 24) * N + r() * 6, r() * N, 90 + r() * 150];
      crack(x, y, len, 5.5, "rgba(48,36,28,0.55)");
      crack(x, y, len, 2.4, "rgba(16,10,7,0.85)");
    }
    for (let i = 0; i < 60; i++) crack(r() * N, r() * N, 14 + r() * 26, 1.6, "rgba(20,13,9,0.7)");
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = k > 1 ? 16 : 4;
  return tex;
}

/** A tall bare conifer trunk: buttressed at the foot, then a long slow taper. */
export function tallTrunk(T: Three, radius: number, height: number, sides: number): THREE.BufferGeometry {
  const m = new Mesher();
  const steps: [number, number][] = [[-1.5, 1.95], [0.1, 1.5], [1.1, 1.14], [3, 1], [height * 0.45, 0.76], [height * 0.8, 0.4], [height, 0.06]];
  for (let i = 0; i + 1 < steps.length; i++) {
    const [[y0, r0], [y1, r1]] = [steps[i], steps[i + 1]];
    const k = Math.min(1, 0.62 + i * 0.12);
    m.limb([0, y0, 0], [0, y1, 0], radius * r0, radius * r1, sides, [0.36 * k, 0.2 * k, 0.135 * k], 2, y0 / BARK_M);
  }
  return m.build(T);
}

const shadeOf = (k: number, warm = 0): V3 => [k * (1 + warm), k, k * (1 - warm)];

function broadleaf(T: Three, seed: number, o: { trunk: number; crown: V3; radius: V3; cards: number; size: number; cell: number }) {
  const r = rng(seed);
  const wood = new Mesher();
  const leaf = new Mesher();
  const bark: V3 = [0.5, 0.4, 0.31];
  const bend: V3 = [(r() - 0.5) * 0.4, o.trunk, (r() - 0.5) * 0.4];
  /* Round enough to look round, with roots that spread at the foot. */
  const knee: V3 = [bend[0] * 0.4, o.trunk * 0.3, bend[2] * 0.4];
  wood.limb([0, -0.25, 0], [0, 0.14, 0], 0.38, 0.255, 12, bark, 1);
  wood.limb([0, 0.14, 0], knee, 0.255, 0.185, 12, bark, 1, 0.26);
  wood.limb(knee, bend, 0.185, 0.14, 12, bark, 1, 0.26 + (o.trunk * 0.3) / BARK_M);
  /* A full spread of boughs, so the crown has a real frame under its leaves. */
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + r();
    const from = add([0, 0, 0], bend, 0.72 + r() * 0.26);
    const to: V3 = [
      o.crown[0] + Math.cos(a) * o.radius[0] * (0.62 + r() * 0.2),
      o.crown[1] + (r() - 0.35) * o.radius[1] * 0.95,
      o.crown[2] + Math.sin(a) * o.radius[2] * (0.62 + r() * 0.2),
    ];
    wood.limb(from, to, 0.135, 0.035, 6, bark, 1);
  }
  for (let i = 0; i < o.cards; i++) {
    /* Even spread over a lumpy ball, denser on the outside, like a real crown. */
    const y = 1 - ((i + 0.5) / o.cards) * 1.82;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.39996 + r() * 0.5;
    const k = 0.4 + r() * 0.58;
    const out = unit([Math.cos(a) * ring, y, Math.sin(a) * ring]);
    const c: V3 = [
      o.crown[0] + out[0] * o.radius[0] * k,
      o.crown[1] + out[1] * o.radius[1] * k,
      o.crown[2] + out[2] * o.radius[2] * k,
    ];
    const face = unit(add(out, [r() - 0.5, r() - 0.2, r() - 0.5], 1.1));
    const right = unit(cross(face, [0, 1, 0]));
    const up = cross(right, face);
    const size = o.size * (0.8 + r() * 0.45);
    const lit = 0.55 + 0.45 * (out[1] * 0.5 + 0.5) + (r() - 0.5) * 0.16;
    leaf.card(c, [right[0] * size, right[1] * size, right[2] * size], [up[0] * size, up[1] * size, up[2] * size], unit(add(out, [0, 0.5, 0])), o.cell, shadeOf(lit, (r() - 0.5) * 0.12));
  }
  return { bark: wood.build(T), leaves: leaf.build(T), height: o.crown[1] + o.radius[1] };
}

function pine(T: Three) {
  const r = rng(31);
  const wood = new Mesher();
  const leaf = new Mesher();
  const H = 13;
  wood.limb([0, -0.25, 0], [0, 0.2, 0], 0.4, 0.26, 12, [0.44, 0.33, 0.25], 1);
  wood.limb([0, 0.2, 0], [0, H * 0.96, 0], 0.26, 0.03, 12, [0.46, 0.34, 0.26], 1, 0.3);
  const rows = 20;
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const y = 1.5 + t * (H - 1.9);
    const reach = 3.0 * Math.pow(1 - t, 0.85) + 0.35;
    const n = t > 0.8 ? 6 : 8;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + i * 1.1 + r() * 0.4;
      const dir: V3 = [Math.cos(a), -0.28 - r() * 0.14, Math.sin(a)];
      const len = reach * (0.86 + r() * 0.28);
      const mid: V3 = [dir[0] * len * 0.5, y + dir[1] * len * 0.5, dir[2] * len * 0.5];
      const side: V3 = [-Math.sin(a), 0, Math.cos(a)];
      const half: V3 = [dir[0] * len * 0.5, dir[1] * len * 0.5, dir[2] * len * 0.5];
      const w = len * 0.36;
      leaf.card(mid, [side[0] * w, (r() - 0.5) * 0.3, side[2] * w], half, unit([dir[0], 0.9, dir[2]]), 2, shadeOf(0.6 + t * 0.35 + r() * 0.12));
    }
  }
  leaf.card([0, H - 0.3, 0], [0.24, 0, 0], [0, 0.75, 0], [0, 1, 0], 2, shadeOf(1));
  leaf.card([0, H - 0.3, 0], [0, 0, 0.24], [0, 0.75, 0], [0, 1, 0], 2, shadeOf(1));
  return { bark: wood.build(T), leaves: leaf.build(T), height: H };
}

/** Any other conifer: how tall, where the boughs start, how far they reach, how even they grow and how they hang. */
function conifer(T: Three, seed: number, o: { tall: number; from: number; reach: number; rows: number; trunk: number; ragged: number; droop: number; taper: number; wood: V3 }) {
  const r = rng(seed);
  const wood = new Mesher();
  const leaf = new Mesher();
  const H = o.tall;
  wood.limb([0, -0.3, 0], [0, 0.3, 0], o.trunk * 1.7, o.trunk * 1.1, 10, o.wood, 1);
  wood.limb([0, 0.3, 0], [0, H * 0.5, 0], o.trunk * 1.1, o.trunk * 0.62, 10, o.wood, 1, 0.4);
  wood.limb([0, H * 0.5, 0], [0, H * 0.97, 0], o.trunk * 0.62, 0.03, 8, o.wood, 1, 0.4 + (H * 0.5) / BARK_M);
  for (let i = 0; i < o.rows; i++) {
    const t = i / (o.rows - 1);
    const y = o.from + t * (H - o.from - 0.5);
    const wide = o.reach * (1 - t) ** o.taper + 0.3;
    const n = t > 0.82 ? 6 : 7 + (i % 2);
    for (let j = 0; j < n; j++) {
      /* An old tree has lost some of its limbs, and no two are the same length. */
      if (r() < o.ragged * 0.4 && t < 0.8) continue;
      const a = (j / n) * Math.PI * 2 + i * 1.9 + r() * 0.7;
      const len = wide * (1 - o.ragged * 0.5 + r() * o.ragged);
      const dir: V3 = [Math.cos(a), -o.droop * (0.5 + r() * 0.8) * (1 - t * 0.7), Math.sin(a)];
      const at = y + (r() - 0.5) * o.ragged;
      const half: V3 = [dir[0] * len * 0.5, dir[1] * len * 0.5, dir[2] * len * 0.5];
      const side: V3 = [-Math.sin(a), 0, Math.cos(a)];
      const w = len * 0.42;
      leaf.card([half[0], at + half[1], half[2]], [side[0] * w, (r() - 0.5) * 0.35, side[2] * w], half, unit([dir[0], 0.8, dir[2]]), 2, shadeOf(0.5 + t * 0.4 + r() * 0.2, (r() - 0.5) * 0.1));
    }
  }
  for (const s of [[0.35, 0, 0], [0, 0, 0.35]] as V3[]) leaf.card([0, H - 0.35, 0], s, [0, 0.8, 0], [0, 1, 0], 2, shadeOf(1));
  return { bark: wood.build(T), leaves: leaf.build(T), height: H };
}

/** Brush: a low mound of leaf cards with no trunk to speak of. Two sizes of leaf. */
export function bush(T: Three, seed: number, cards: number, cell: 0 | 1): THREE.BufferGeometry {
  const r = rng(seed);
  const m = new Mesher();
  for (let i = 0; i < cards; i++) {
    const a = i * 2.39996 + r() * 0.6;
    const up = ((i + 0.5) / cards) ** 0.8;
    const ring = Math.sqrt(1 - up * up * 0.9);
    const out = unit([Math.cos(a) * ring, up * 0.9 + 0.12, Math.sin(a) * ring]);
    const k = 0.5 + r() * 0.26;
    const face = unit(add(out, [r() - 0.5, r() - 0.3, r() - 0.5], 0.9));
    const right = unit(cross(face, [0, 1, 0]));
    const top = cross(right, face);
    const size = 0.36 + r() * 0.2;
    m.card([out[0] * k, out[1] * k * 0.95 + 0.08, out[2] * k], [right[0] * size, right[1] * size, right[2] * size], [top[0] * size, top[1] * size, top[2] * size], unit(add(out, [0, 0.6, 0])), cell, shadeOf(0.48 + 0.5 * out[1] + r() * 0.16, (r() - 0.5) * 0.14));
  }
  return m.build(T);
}

function palm(T: Three) {
  const r = rng(9);
  const wood = new Mesher();
  const leaf = new Mesher();
  const H = 7.6;
  /* The trunk leans and curves, with a swollen foot and ringed bark. */
  const at = (t: number): V3 => [0.75 * t * t, H * t, 0.2 * t * t];
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const rad = 0.17 + 0.13 * Math.pow(1 - t0, 5);
    const c = i % 2 ? 0.46 : 0.53;
    wood.limb(i ? at(t0) : [0, -0.2, 0], at((i + 1) / steps), rad + 0.02, rad - 0.015, 10, [c * 1.2, c, c * 0.8], 1, (t0 * H) / BARK_M);
  }
  const top = at(1);
  const n = 17;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 * 3 + r() * 0.3;
    const lift = 0.75 - (i / n) * 1.15;
    const side: V3 = [-Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62];
    /* Two cards per frond so it arcs over and droops at the tip. */
    let p = top;
    for (let k = 0; k < 2; k++) {
      const pitch = lift - k * 0.75;
      const len = 1.5;
      const d: V3 = [Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch)];
      const end = add(p, d, len);
      const half: V3 = [d[0] * len * 0.5, d[1] * len * 0.5, d[2] * len * 0.5];
      const u0 = 0.504;
      const v0 = 0.004 + k * 0.246;
      const shade = shadeOf(0.72 + r() * 0.22 + lift * 0.15);
      const c = add(p, half);
      const q: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      for (const [s, t] of q)
        leaf.vert(add(add(c, side, s), half, t), unit([d[0] * 0.4, 1, d[2] * 0.4]), u0 + ((s + 1) / 2) * 0.492, v0 + ((t + 1) / 2) * 0.246, shade);
      p = end;
    }
  }
  return { bark: wood.build(T), leaves: leaf.build(T), height: H + 1 };
}

/** Light both faces of a flat card by its stored normal instead of flipping it on the back. */
export function evenLight(mat: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;",
    );
  };
  return mat;
}

/** Shrinking a leaf picture blurs its holes shut or its leaves away. This keeps a crown as full far off as it is close up. */
function keepFull(mat: THREE.MeshLambertMaterial) {
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <alphatest_fragment>",
      `vec2 dots = vMapUv * vec2(textureSize(map, 0));
      vec2 dotX = dFdx(dots), dotY = dFdy(dots);
      diffuseColor.a *= 1.0 + 0.19 * clamp(0.5 * log2(max(dot(dotX, dotX), dot(dotY, dotY))), 0.0, 6.0);
      #include <alphatest_fragment>`,
    );
  };
}

/**
 * Draws each tree, from its real trunk and leaves, into one sheet of pictures. Far trees wear them on
 * three crossed cards: six triangles in place of several hundred, and the same tree when it gets close.
 */
function drawPictures<K extends string>(T: Three, clean: HTMLCanvasElement, trees: Record<K, { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry[] }>) {
  const names = Object.keys(trees) as K[];
  const [W, H] = [256, 512];
  const canvas = document.createElement("canvas");
  canvas.width = W * names.length;
  canvas.height = H;
  const g = canvas.getContext("2d");
  /* The leaf drawings at eight strengths of light, since a canvas cannot tint as it draws. */
  const STEPS = 8;
  const lit = Array.from({ length: STEPS }, (_, i) => {
    const c = document.createElement("canvas");
    c.width = clean.width;
    c.height = clean.height;
    const q = c.getContext("2d");
    if (q) {
      q.drawImage(clean, 0, 0);
      q.globalCompositeOperation = "source-atop";
      q.fillStyle = `rgba(8, 14, 6, ${0.66 * (1 - i / (STEPS - 1))})`;
      q.fillRect(0, 0, c.width, c.height);
    }
    return c;
  });
  const cards = {} as Record<K, THREE.BufferGeometry>;
  names.forEach((name, n) => {
    const { bark, leaves } = trees[name];
    let [half, top] = [0.5, 1];
    for (const l of leaves) {
      const p = l.getAttribute("position");
      for (let i = 0; i < p.count; i++) [half, top] = [Math.max(half, Math.abs(p.getX(i)), Math.abs(p.getZ(i))), Math.max(top, p.getY(i))];
    }
    half *= 1.01;
    top *= 1.01;
    const X = (x: number) => n * W + ((x / half) * 0.5 + 0.5) * W;
    const Y = (y: number) => H - (y / top) * H;
    const draws: [number, () => void][] = [];
    if (g) {
      const bp = bark.getAttribute("position");
      const bc = bark.getAttribute("color");
      const bn = bark.getAttribute("normal");
      const ink = (v: number) => Math.round(255 * Math.min(1, v * 0.46) ** (1 / 2.2));
      for (let i = 0; i + 2 < bp.count; i += 3) {
        const side = 0.62 + 0.38 * bn.getX(i);
        const tone = `rgb(${ink(bc.getX(i) * side)},${ink(bc.getY(i) * side)},${ink(bc.getZ(i) * side)})`;
        draws.push([(bp.getZ(i) + bp.getZ(i + 1) + bp.getZ(i + 2)) / 3, () => {
          g.fillStyle = g.strokeStyle = tone;
          g.beginPath();
          for (let k = 0; k < 3; k++) g.lineTo(X(bp.getX(i + k)), Y(bp.getY(i + k)));
          g.closePath();
          g.fill();
          g.stroke();
          /* A crack up each side, so the trunk still reads as bark. */
          g.strokeStyle = "rgba(14, 8, 5, 0.5)";
          g.beginPath();
          g.moveTo(X(bp.getX(i)), Y(bp.getY(i)));
          g.lineTo(X(bp.getX(i + 1)), Y(bp.getY(i + 1)));
          g.stroke();
        }]);
      }
      for (const l of leaves) {
        const [p, uv, c] = [l.getAttribute("position"), l.getAttribute("uv"), l.getAttribute("color")];
        /* Six corners to a card: 0 is its foot on the left, 1 on the right, 5 its head on the left. */
        for (let i = 0; i + 5 < p.count; i += 6) {
          const z = (p.getZ(i) + p.getZ(i + 2)) / 2;
          const [x0, y0, x1, y1, x2, y2] = [i, i + 1, i + 5].flatMap((k) => [X(p.getX(k)), Y(p.getY(k))]);
          const [u, v, wide, tall] = [uv.getX(i), uv.getY(i), uv.getX(i + 1) - uv.getX(i), uv.getY(i + 5) - uv.getY(i)].map((q) => q * CELL * 2);
          /* Leaves at the back of the crown sit in its shade. */
          const light = c.getY(i) ** (1 / 2.2) * (0.72 + 0.28 * Math.min(1, z / half + 0.6));
          const sheet = lit[Math.max(0, Math.min(STEPS - 1, Math.round(light * (STEPS - 1))))];
          draws.push([z, () => {
            g.setTransform((x1 - x0) / wide, (y1 - y0) / wide, (x0 - x2) / tall, (y0 - y2) / tall, x2, y2);
            g.drawImage(sheet, u, CELL * 2 - v - tall, wide, tall, 0, 0, wide, tall);
            g.setTransform(1, 0, 0, 1, 0, 0);
          }]);
        }
      }
      g.save();
      g.beginPath();
      g.rect(n * W + 1, 0, W - 2, H);
      g.clip();
      for (const [, draw] of draws.sort((a, b) => a[0] - b[0])) draw();
      g.restore();
    }
    const m = new Mesher();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      const [rx, rz] = [Math.cos(a), Math.sin(a)];
      const corner = (s: number, y: number) => m.vert([rx * half * s, top * y, rz * half * s], unit([rx * s * 0.6, 0.45 + y * 0.5, rz * s * 0.6]), (n + 0.5 + s * 0.492) / names.length, y, [1, 1, 1]);
      for (const [s, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) corner(s, y);
    }
    cards[name] = m.build(T);
  });
  if (g) backdrop(g, canvas.width, H);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new T.MeshLambertMaterial({ map: tex, alphaTest: 0.42, side: T.DoubleSide });
  evenLight(mat);
  keepFull(mat);
  mat.customProgramCacheKey = () => "tree-picture";
  return { mat, cards, tex };
}

/** One breeze for every tree on the map: seconds, and how hard it blows. */
const wind = { uGust: { value: 0 }, uBlow: { value: 1 } };
export function blow(now: number, hard: number) {
  wind.uGust.value = now;
  wind.uBlow.value = hard;
}

/**
 * Crowns lean with the gusts and their leaves flutter. The graphics card moves them, so it costs no
 * draws, and each tree starts at its own moment so a row never nods together. The trunk stands still,
 * which is why the lean stays small.
 */
function sway(mat: THREE.MeshLambertMaterial) {
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    Object.assign(shader.uniforms, wind);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uGust, uBlow;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float gustAt = 0.0;
        #ifdef USE_INSTANCING
          gustAt = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
        #endif
        float swayUp = clamp(position.y, 0.0, 9.0) * uBlow;
        float gust = 0.6 + 0.4 * sin(uGust * 0.31 + gustAt * 0.2);
        transformed.x += (sin(uGust * 1.15 + gustAt) * 0.7 + sin(uGust * 2.3 + gustAt * 1.7) * 0.3) * gust * swayUp * 0.03;
        transformed.z += sin(uGust * 0.93 + gustAt * 1.3) * gust * swayUp * 0.022;
        transformed += vec3(sin(uGust * 3.7 + position.x * 2.1 + position.y * 3.0 + gustAt), sin(uGust * 4.3 + position.z * 2.6 + position.x), sin(uGust * 3.3 + position.z * 2.2 + position.y * 2.7)) * gust * uBlow * vec3(0.09, 0.07, 0.09);`,
      );
  };
  mat.customProgramCacheKey = () => "sway";
}

export function createTreeKit(T: Three): TreeKit {
  const { tex: sheet, clean } = leafSheet(T);
  const extra: { dispose(): void }[] = [];
  const skin = barkSheet(T);
  const bark = new T.MeshLambertMaterial({ map: skin, vertexColors: true });
  const leaves = new T.MeshLambertMaterial({ map: sheet, vertexColors: true, alphaTest: 0.42, side: T.DoubleSide });
  /* Leaves keep the crown's round shading from both sides; a flipped normal turns half the
     cards black. */
  evenLight(leaves);
  keepFull(leaves);
  sway(leaves);
  for (const m of [bark, leaves]) m.userData.cost = "trees";
  const parts: TreeKit["parts"] = {
    oak: broadleaf(T, 5, { trunk: 3.4, crown: [0, 6.5, 0], radius: [3.6, 2.8, 3.6], cards: 160, size: 1.15, cell: 0 }),
    elm: broadleaf(T, 12, { trunk: 4.2, crown: [0, 7.8, 0], radius: [2.4, 3.8, 2.4], cards: 150, size: 1.05, cell: 1 }),
    pine: pine(T),
    palm: palm(T),
    /* Douglas fir: tall and ragged, with boughs that mostly close the sky out. */
    fir: conifer(T, 61, { tall: 18, from: 2.8, reach: 3.5, rows: 22, trunk: 0.28, ragged: 0.45, droop: 0.34, taper: 0.75, wood: [0.4, 0.33, 0.27] }),
    /* Coast redwood: a straight red trunk, bare low down, then a long full crown. */
    redwood: conifer(T, 83, { tall: 24, from: 6, reach: 2.7, rows: 24, trunk: 0.45, ragged: 0.3, droop: 0.5, taper: 0.6, wood: [0.5, 0.29, 0.2] }),
    /* Monterey cypress: flat layers pushed over by the wind off the sea. */
    cypress: broadleaf(T, 23, { trunk: 3.8, crown: [-1.8, 5.9, 0.3], radius: [4.5, 1.6, 3.1], cards: 160, size: 1.05, cell: 1 }),
    /* Madrone: a leaning tree with a broad, leafy crown. */
    madrone: broadleaf(T, 37, { trunk: 3.3, crown: [0.8, 5.4, 0.4], radius: [2.4, 2.3, 2.2], cards: 120, size: 1.0, cell: 0 }),
    /* Coast live oak: low, wide and dense. */
    liveoak: broadleaf(T, 49, { trunk: 2.0, crown: [0, 4.3, 0], radius: [4.8, 2.6, 4.5], cards: 190, size: 1.15, cell: 1 }),
    poplar: broadleaf(T, 71, { trunk: 3.0, crown: [0, 8.6, 0], radius: [1.5, 5.2, 1.5], cards: 150, size: 0.9, cell: 0 }),
  };
  for (const part of Object.values(parts)) {
    part.bark.scale(1, TALLER, 1);
    part.leaves.scale(1, TALLER, 1);
    part.height *= TALLER;
  }
  return {
    bark,
    leaves,
    parts,
    pictures(trees) {
      const { mat, cards, tex } = drawPictures(T, clean, trees);
      mat.userData.cost = "trees";
      extra.push(mat, tex, ...(Object.values(cards) as THREE.BufferGeometry[]));
      return { mat, cards };
    },
    dispose() {
      for (const x of extra) x.dispose();
      sheet.dispose();
      skin.dispose();
      bark.dispose();
      leaves.dispose();
      for (const k of TREE_KINDS) {
        parts[k].bark.dispose();
        parts[k].leaves.dispose();
      }
    },
  };
}
