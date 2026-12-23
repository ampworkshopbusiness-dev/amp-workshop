import type * as THREE from "three";
import type { FreeWorld, Obstacle, TrafficNear } from "../city/layout";
import { createCarKit, CAR_SPEC, type CarVariant } from "../city/cars";
import { createTreeKit } from "../trees";
import { HALF_WIDTH, LANE, MOUNTAIN_FILE, RAIL_AT, SECTION, SHOULDER, VERGE, readMountain, spanOf, startOf, type LevelId, type Mountain } from "./layout";

type Three = typeof import("three");
type RGB = [number, number, number];
const CHUNK = SECTION * 2;
const TILE = 192;
const CARS: CarVariant[] = ["sedan", "suv", "pickup", "sedan"];
const CAR_PAINT = [0xc9ced6, 0x20262e, 0x8c1f22, 0x24466f, 0xe9ebee, 0x4b5a48, 0x6d7178];

export interface MountainWorld extends FreeWorld {
  map: Mountain;
  /** Stand the start and finish arches at the ends of this level and clear the road ahead. */
  setLevel(id: LevelId): void;
}

export async function loadMountain(): Promise<Mountain> {
  const res = await fetch(MOUNTAIN_FILE);
  if (!res.ok) throw new Error("mountain map");
  if (!res.body) throw new Error("mountain map");
  return readMountain(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

/** Quads collected into one mesh. */
class Sheet {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  vert(p: RGB, u = 0, v = 0, c: RGB = [1, 1, 1]): number {
    this.pos.push(...p);
    this.uv.push(u, v);
    this.col.push(...c);
    return this.pos.length / 3 - 1;
  }
  quad(a: RGB, b: RGB, c: RGB, d: RGB, uv: [number, number, number, number] = [0, 0, 1, 1], tint: RGB = [1, 1, 1]) {
    const i = this.vert(a, uv[0], uv[1], tint);
    this.vert(b, uv[2], uv[1], tint);
    this.vert(c, uv[2], uv[3], tint);
    this.vert(d, uv[0], uv[3], tint);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  build(T: Three): THREE.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/**
 * Big Basin Way drawn a stretch at a time around the rider: pavement, cut banks, guard rail, signs
 * and forest, over hills taken from real elevation. Same contract as the city, so the ride loop
 * is shared.
 */
export function createMountainWorld(T: Three, scene: THREE.Scene, map: Mountain, o: { quality: "low" | "high" }): MountainWorld {
  const high = o.quality === "high";
  const root = new T.Group();
  scene.add(root);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(x: O): O => {
    owned.push(x);
    return x;
  };
  let seed = 4021;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d");
    if (g) draw(g);
    const tex = own(new T.CanvasTexture(cv));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  };
  const speckle = (g: CanvasRenderingContext2D, w: number, h: number, count: number, tones: string[], size: number) => {
    for (let i = 0; i < count; i++) {
      g.fillStyle = tones[Math.floor(rand() * tones.length)];
      const r = size * (0.4 + rand());
      g.fillRect(rand() * w, rand() * h, r, r);
    }
  };

  /* One texture is 16 m of road: worn wheel tracks, tar snakes, double yellow and white edges. */
  const roadTex = paint(512, 1024, (g) => {
    g.fillStyle = "#3d4044";
    g.fillRect(0, 0, 512, 1024);
    speckle(g, 512, 1024, 9000, ["rgba(255,255,255,.05)", "rgba(0,0,0,.13)", "rgba(150,140,120,.06)"], 2.2);
    const px = 512 / (HALF_WIDTH * 2);
    for (const c of [-2.75, -1.15, 1.15, 2.75]) {
      const x = 256 + c * px;
      const grd = g.createLinearGradient(x - 26, 0, x + 26, 0);
      grd.addColorStop(0, "rgba(16,17,20,0)");
      grd.addColorStop(0.5, "rgba(16,17,20,.3)");
      grd.addColorStop(1, "rgba(16,17,20,0)");
      g.fillStyle = grd;
      g.fillRect(x - 26, 0, 52, 1024);
    }
    g.strokeStyle = "rgba(12,13,15,.75)";
    g.lineWidth = 3;
    for (let k = 0; k < 6; k++) {
      let [x, y] = [30 + rand() * 450, rand() * 900];
      g.beginPath();
      g.moveTo(x, y);
      for (let i = 0; i < 7; i++) g.lineTo((x += (rand() - 0.5) * 60), (y += 12 + rand() * 22));
      g.stroke();
    }
    g.fillStyle = "#e0ae2b";
    g.fillRect(256 - 0.19 * px, 0, 0.11 * px, 1024);
    g.fillRect(256 + 0.08 * px, 0, 0.11 * px, 1024);
    g.fillStyle = "#dfe3e6";
    for (const s of [-1, 1]) g.fillRect(256 + s * (HALF_WIDTH - 0.75) * px - 0.05 * px, 0, 0.11 * px, 1024);
  });
  const dirtTex = paint(256, 256, (g) => {
    g.fillStyle = "#d9d9d9";
    g.fillRect(0, 0, 256, 256);
    speckle(g, 256, 256, 2600, ["rgba(0,0,0,.16)", "rgba(255,255,255,.3)", "rgba(80,60,30,.2)", "rgba(60,80,30,.2)"], 4);
  });
  const lambert = (p: THREE.MeshLambertMaterialParameters) => own(new T.MeshLambertMaterial(p));
  const roadMat = lambert({ map: roadTex });
  roadMat.userData.wet = 1;
  const vergeMat = lambert({ map: dirtTex, vertexColors: true, side: T.DoubleSide });
  const hillMat = lambert({ map: dirtTex, vertexColors: true });
  const steelMat = own(new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.5, side: T.DoubleSide }));

  /* Signs share one sheet: four advisory speeds, a chevron each way, two curve warnings. */
  const signTex = paint(1024, 512, (g) => {
    const cell = (i: number, draw: () => void) => {
      g.save();
      g.translate((i % 4) * 256, Math.floor(i / 4) * 256);
      g.beginPath();
      g.rect(0, 0, 256, 256);
      g.clip();
      g.fillStyle = "#f5b81c";
      g.fillRect(0, 0, 256, 256);
      g.strokeStyle = g.fillStyle = "#14161a";
      g.lineWidth = 8;
      g.strokeRect(10, 10, 236, 236);
      draw();
      g.restore();
    };
    ["15", "20", "25", "30"].forEach((mph, i) =>
      cell(i, () => {
        g.textAlign = "center";
        g.font = "800 128px Arial, sans-serif";
        g.fillText(mph, 128, 148);
        g.font = "800 58px Arial, sans-serif";
        g.fillText("MPH", 128, 216);
      }),
    );
    const flip = (on: boolean) => on && (g.translate(256, 0), g.scale(-1, 1));
    for (const right of [false, true]) {
      cell(right ? 5 : 4, () => {
        flip(!right);
        g.lineWidth = 46;
        g.beginPath();
        g.moveTo(84, 40);
        g.lineTo(172, 128);
        g.lineTo(84, 216);
        g.stroke();
      });
      cell(right ? 7 : 6, () => {
        flip(!right);
        g.lineWidth = 26;
        g.beginPath();
        g.moveTo(92, 214);
        g.lineTo(92, 158);
        g.quadraticCurveTo(92, 100, 168, 92);
        g.stroke();
        g.beginPath();
        g.moveTo(158, 48);
        g.lineTo(222, 88);
        g.lineTo(162, 136);
        g.fill();
      });
    }
  }, false);
  const signMat = lambert({ map: signTex });
  const backMat = lambert({ color: 0x8b9097 });
  const nameMats = new Map<string, THREE.MeshLambertMaterial>();
  const nameMat = (top: string, sub = "") => {
    const key = top + sub;
    let m = nameMats.get(key);
    if (!m) {
      const tex = paint(1024, 256, (g) => {
        g.fillStyle = "#0b5d3b";
        g.fillRect(0, 0, 1024, 256);
        g.strokeStyle = "#eef3ef";
        g.lineWidth = 10;
        g.strokeRect(14, 14, 996, 228);
        g.fillStyle = "#f3f7f4";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.font = `700 ${sub ? 92 : 104}px Arial, sans-serif`;
        g.fillText(top, 512, sub ? 96 : 132, 940);
        g.font = "700 62px Arial, sans-serif";
        if (sub) g.fillText(sub, 512, 190, 900);
      }, false);
      nameMats.set(key, (m = lambert({ map: tex })));
    }
    return m;
  };

  /* Trees: real leaves beside the road, simple shapes further up the hill. */
  const kit = createTreeKit(T);
  const cone = (levels: [number, number, number][], trunk: [number, number], leaf: RGB) => {
    const s = new Sheet();
    const ring = (y0: number, r0: number, y1: number, r1: number, sides: number, a: RGB, b: RGB, wob = 0) => {
      for (let i = 0; i < sides; i++) {
        const [t0, t1] = [(i / sides) * 6.2832, ((i + 1) / sides) * 6.2832];
        const w = (t: number) => 1 + wob * Math.sin(t * 3 + y0);
        const v = (t: number, r: number, y: number, c: RGB) => s.vert([Math.cos(t) * r * w(t), y, Math.sin(t) * r * w(t)], 0, 0, c);
        const k = [v(t1, r0, y0, a), v(t0, r0, y0, a), v(t0, r1, y1, b), v(t1, r1, y1, b)];
        s.idx.push(k[0], k[1], k[2], k[0], k[2], k[3]);
      }
    };
    const bark: RGB = [0.2, 0.105, 0.07];
    ring(-1.5, trunk[0] * 1.35, 1.2, trunk[0], 7, [0.13, 0.07, 0.05], bark);
    ring(1.2, trunk[0], trunk[1], trunk[0] * 0.45, 7, bark, [0.25, 0.14, 0.09]);
    const dark: RGB = [leaf[0] * 0.42, leaf[1] * 0.42, leaf[2] * 0.42];
    for (const [y, r, h] of levels) ring(y, r, y + h, 0.04, 8, dark, leaf, 0.18);
    return own(s.build(T));
  };
  const redwood = cone([[8, 2.5, 5], [11, 2.6, 5.5], [14.5, 2.3, 5.5], [18, 1.9, 5.5], [21.5, 1.4, 6]], [0.5, 24], [0.1, 0.2, 0.09]);
  const kitTall = high;
  /* Close up: a tall bare trunk with feathered boughs from a third of the way up. */
  const boughs = own(kit.parts.pine.leaves.clone().scale(1.7, 2.35, 1.7).translate(0, 5.4, 0));
  const lower = own(kit.parts.pine.leaves.clone().rotateY(1.3).scale(1.45, 1.1, 1.45).translate(0, 3.6, 0));
  const trunk = cone([], [0.52, 25], [0, 0, 0]);
  /* Sword fern: a clump of arching fronds. */
  const fern = (() => {
    const s = new Sheet();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.2832 + (i % 2) * 0.3;
      const [c, n] = [Math.cos(a), Math.sin(a)];
      const long = 0.75 + (i % 3) * 0.16;
      const p = (t: number, w: number): RGB => [c * long * t - n * w, Math.sin(t * 2.3) * 0.62 * long, n * long * t + c * w];
      for (let k = 0; k < 3; k++) {
        const [t0, t1] = [k / 3, (k + 1) / 3];
        const [w0, w1] = [0.075 * Math.sin(0.5 + t0 * 2.5), 0.075 * Math.sin(0.5 + t1 * 2.5)];
        const g = 0.6 + t0 * 0.5;
        s.quad(p(t0, -w0), p(t0, w0), p(t1, w1), p(t1, -w1), undefined, [0.1 * g, 0.24 * g, 0.07 * g]);
      }
    }
    return own(s.build(T));
  })();
  const oak = cone([[2.2, 3, 3.6], [3.6, 2.6, 3.2]], [0.26, 4], [0.17, 0.23, 0.08]);
  const farMat = own(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));

  /* ---- one stretch of road and everything beside it */
  interface Chunk {
    group: THREE.Group;
    geos: { dispose(): void }[];
  }
  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const sv = new T.Vector3();
  const tint = (up: number, d: number, slope: number): RGB => {
    /* Gravel by the road, duff and fern under the trees, dry grass near the top, bare cut banks. */
    const g = Math.min(1, Math.max(0, (d - HALF_WIDTH - SHOULDER) / 2.4));
    const dry = Math.min(1, Math.max(0, (up - 0.55) * 2.6));
    const floor: RGB = [0.115 + dry * 0.17, 0.12 + dry * 0.11, 0.05 + dry * 0.03];
    const rock = Math.min(1, Math.max(0, (slope - 0.7) * 1.6)) * (d < 15 ? 1 : 0.5);
    const mixed = floor.map((c, i) => c + ([0.27, 0.2, 0.14][i] - c) * rock);
    return mixed.map((c, i) => [0.23, 0.2, 0.165][i] * (1 - g) + c * g) as RGB;
  };
  const buildChunk = (index: number): Chunk => {
    const group = new T.Group();
    const geos: Chunk["geos"] = [];
    const s0 = index * CHUNK;
    const s1 = Math.min(map.length, s0 + CHUNK);
    const add = (s: Sheet, m: THREE.Material) => {
      if (!s.idx.length) return;
      const g = s.build(T);
      geos.push(g);
      const mesh = new T.Mesh(g, m);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    };
    const spot = (s: number, d: number, lift = 0): RGB => {
      const p = map.pointAt(s, d);
      return [p.x, map.heightAt(p.x, p.z) + lift, p.z];
    };
    const rows = Math.max(1, Math.round((s1 - s0) / 4));
    const road = new Sheet();
    const cut = [-HALF_WIDTH, -HALF_WIDTH / 2, 0, HALF_WIDTH / 2, HALF_WIDTH];
    const verge = new Sheet();
    const out = [HALF_WIDTH, HALF_WIDTH + SHOULDER, 8.4, 11, 13.6, VERGE, VERGE + 3];
    const lift = [0, -0.03, 0, 0, 0, 0, -1.6];
    for (let r = 0; r <= rows; r++) {
      const s = s0 + ((s1 - s0) * r) / rows;
      const up = s / map.length;
      for (const d of cut) road.vert(spot(s, d), (d + HALF_WIDTH) / (HALF_WIDTH * 2), s / 16);
      for (const side of [-1, 1])
        out.forEach((d, k) => {
          const p = spot(s, side * d, lift[k]);
          const slope = k ? Math.abs(p[1] - map.levelAt(s)) / Math.max(2, d - HALF_WIDTH - SHOULDER + 2) : 0;
          verge.vert(p, p[0] / 5, p[2] / 5, tint(up, d, slope));
        });
      if (!r) continue;
      const [a, b] = [(r - 1) * cut.length, r * cut.length];
      for (let k = 0; k + 1 < cut.length; k++) road.idx.push(a + k, a + k + 1, b + k + 1, a + k, b + k + 1, b + k);
      const w = out.length;
      for (let half = 0; half < 2; half++) {
        const [c, d] = [(r - 1) * w * 2 + half * w, r * w * 2 + half * w];
        for (let k = 0; k + 1 < w; k++) {
          const f = half ? [c + k, c + k + 1, d + k + 1, c + k, d + k + 1, d + k] : [c + k, d + k + 1, c + k + 1, c + k, d + k, d + k + 1];
          verge.idx.push(...f);
        }
      }
    }
    add(road, roadMat);
    add(verge, vergeMat);

    /* Guard rail: a folded steel beam on posts, or a concrete parapet on a bridge. */
    const steel = new Sheet();
    const box = (at: RGB, yaw: number, size: RGB, c: RGB) => {
      const [cs, sn] = [Math.cos(yaw), Math.sin(yaw)];
      const p = (x: number, y: number, z: number): RGB => [at[0] + x * size[0] * cs - z * size[2] * sn, at[1] + y * size[1], at[2] + x * size[0] * sn + z * size[2] * cs];
      const H = 0.5;
      steel.quad(p(-H, 0, H), p(H, 0, H), p(H, 1, H), p(-H, 1, H), undefined, c);
      steel.quad(p(H, 0, -H), p(-H, 0, -H), p(-H, 1, -H), p(H, 1, -H), undefined, c);
      steel.quad(p(H, 0, H), p(H, 0, -H), p(H, 1, -H), p(H, 1, H), undefined, c);
      steel.quad(p(-H, 0, -H), p(-H, 0, H), p(-H, 1, H), p(-H, 1, -H), undefined, c);
      steel.quad(p(-H, 1, H), p(H, 1, H), p(H, 1, -H), p(-H, 1, -H), undefined, c);
    };
    for (const side of [-1, 1])
      for (let r = 0; r < rows; r++) {
        const [a, b] = [s0 + ((s1 - s0) * r) / rows, s0 + ((s1 - s0) * (r + 1)) / rows];
        if (!map.railAt(a, side) || !map.railAt(b, side)) continue;
        const [pa, pb] = [spot(a, side * RAIL_AT), spot(b, side * RAIL_AT)];
        const at = (p: RGB, h: number, inward: number, s: number): RGB => {
          const yaw = map.yawAt(s);
          return [p[0] - Math.cos(yaw) * side * inward, p[1] + h, p[2] - Math.sin(yaw) * side * inward];
        };
        if (map.onBridge(a) && map.onBridge(b)) {
          const c: RGB = [0.5, 0.49, 0.46];
          steel.quad(at(pa, 0, 0.15, a), at(pb, 0, 0.15, b), at(pb, 0.95, 0.15, b), at(pa, 0.95, 0.15, a), undefined, c);
          steel.quad(at(pa, 0.95, 0.15, a), at(pb, 0.95, 0.15, b), at(pb, 0.95, -0.15, b), at(pa, 0.95, -0.15, a), undefined, [0.58, 0.57, 0.54]);
          steel.quad(at(pa, 0.95, -0.15, a), at(pb, 0.95, -0.15, b), at(pb, -2, -0.15, b), at(pa, -2, -0.15, a), undefined, c);
          continue;
        }
        const fold: [number, number, number][] = [[0.78, 0.02, 0.62], [0.7, 0.1, 0.5], [0.62, 0.03, 0.4], [0.54, 0.1, 0.52], [0.46, 0.02, 0.36]];
        for (let k = 0; k + 1 < fold.length; k++) {
          const c = fold[k][2];
          steel.quad(at(pa, fold[k + 1][0], fold[k + 1][1], a), at(pb, fold[k + 1][0], fold[k + 1][1], b), at(pb, fold[k][0], fold[k][1], b), at(pa, fold[k][0], fold[k][1], a), undefined, [c, c * 1.01, c * 1.04]);
        }
        const p = at(pa, -0.3, -0.1, a);
        box(p, map.yawAt(a), [0.16, 1.05, 0.16], [0.26, 0.19, 0.13]);
      }

    /* Bend signs: a warning with its speed on the way in, chevrons round the outside. */
    const signs = new Sheet();
    const plate = (s: number, d: number, face: number, cell: number, h: number, size: number) => {
      const p = map.pointAt(s, d);
      const y = map.heightAt(p.x, p.z);
      const [cs, sn] = [Math.cos(face), Math.sin(face)];
      const [hx, hz] = [(cs * size) / 2, (sn * size) / 2];
      const [u, w] = [(cell % 4) / 4, 1 - Math.floor(cell / 4) / 2];
      const [fx, fz] = [-Math.sin(face) * 0.05, Math.cos(face) * 0.05];
      signs.quad([p.x - hx + fx, y + h, p.z - hz + fz], [p.x + hx + fx, y + h, p.z + hz + fz], [p.x + hx + fx, y + h + size, p.z + hz + fz], [p.x - hx + fx, y + h + size, p.z - hz + fz], [u, w - 0.5, u + 0.25, w]);
      const c: RGB = [0.42, 0.43, 0.45];
      steel.quad([p.x + hx, y + h, p.z + hz], [p.x - hx, y + h, p.z - hz], [p.x - hx, y + h + size, p.z - hz], [p.x + hx, y + h + size, p.z + hz], undefined, c);
      box([p.x, y - 0.4, p.z], face, [0.07, h + 0.8, 0.07], c);
    };
    for (let s = s0; s < s1; s += 4) {
      const bend = map.bendAt(s);
      const outside = bend > 0 ? -1 : 1;
      if (Math.abs(bend) > 1 / 52 && Math.round(s / 4) % 3 === 0) {
        const yaw = map.yawAt(s);
        /* One for each direction, on the same post. */
        plate(s, outside * (RAIL_AT + 0.55), yaw + outside * 0.5, bend > 0 ? 5 : 4, 0.95, 0.62);
        plate(s + 0.6, outside * (RAIL_AT + 0.55), yaw + Math.PI - outside * 0.5, bend > 0 ? 4 : 5, 0.95, 0.62);
      }
      for (const dir of [1, -1]) {
        const [ahead, before] = [map.bendAt(s + dir * 44), map.bendAt(s + dir * 40)];
        if (Math.abs(ahead) <= 1 / 44 || Math.abs(before) > 1 / 44 || Math.abs(bend) > 1 / 60) continue;
        const mph = Math.min(30, Math.max(15, Math.round((map.bendSpeed(s + dir * 56) * 2.237) / 5) * 5));
        const face = map.yawAt(s) + (dir > 0 ? 0 : Math.PI);
        const right = ahead * dir > 0;
        plate(s, dir * (RAIL_AT + 0.7), face, right ? 7 : 6, 1.85, 0.8);
        plate(s, dir * (RAIL_AT + 0.7), face, (mph - 15) / 5, 1.2, 0.58);
      }
    }
    add(signs, signMat);

    /* Green signs: each side road by name, and the ends with their height above the sea. */
    const board = (s: number, d: number, face: number, m: THREE.Material, w: number, y0 = 2) => {
      const p = map.pointAt(s, d);
      const y = map.heightAt(p.x, p.z);
      const g = new T.PlaneGeometry(w, w / 4);
      geos.push(g);
      for (const back of [false, true]) {
        const mesh = new T.Mesh(g, back ? backMat : m);
        mesh.position.set(p.x, y + y0 + w / 8, p.z);
        mesh.rotation.y = -face + (back ? Math.PI : 0);
        mesh.translateZ(back ? 0.02 : 0.04);
        group.add(mesh);
      }
      for (const x of [-1, 1]) box([p.x + Math.cos(face) * w * 0.36 * x, y - 0.4, p.z + Math.sin(face) * w * 0.36 * x], face, [0.1, y0 + w / 4 + 0.4, 0.1], [0.33, 0.25, 0.18]);
    };
    for (const r of map.sides)
      if (r.s - 16 >= s0 && r.s - 16 < s1 && r.s < map.length - 60) board(r.s - 16, RAIL_AT + 1.5, map.yawAt(r.s - 16), nameMat(r.name), 2.6, 1.7);
    const feet = (s: number) => `ELEV ${Math.round(map.feetAt(s)).toLocaleString("en-US")} FT`;
    if (index === 0) board(34, RAIL_AT + 1.9, map.yawAt(34), nameMat("Big Basin Way", `State park ${(map.length / 1609.34).toFixed(1)} mi`), 4);
    for (const s of [Math.round(map.length / 2), map.length - 40]) if (s >= s0 && s < s1) board(s, RAIL_AT + 1.9, map.yawAt(s), nameMat(s > map.length - 50 ? "Big Basin Redwoods" : "Halfway to the park", feet(s)), 3.4);
    /* Both ends are closed off with striped barricades. */
    for (const [s, lo, hi] of [[1.5, s0, s1], [map.length - 1.5, s0, s1]] as const) {
      if (s < lo || s > hi) continue;
      for (let d = -5; d <= 5; d += 2.5) {
        const p = spot(s, d);
        for (let k = 0; k < 4; k++) {
          const yaw = map.yawAt(s);
          box([p[0] + Math.cos(yaw) * (k - 1.5) * 0.55, p[1] + 0.62, p[2] + Math.sin(yaw) * (k - 1.5) * 0.55], yaw, [0.55, 0.3, 0.05], k % 2 ? [0.9, 0.9, 0.9] : [0.85, 0.25, 0.05]);
        }
        box(p, map.yawAt(s), [0.08, 1, 0.4], [0.3, 0.3, 0.32]);
      }
    }
    add(steel, steelMat);

    /* Trees */
    const trees = [index * 2, index * 2 + 1].flatMap((k) => map.treesIn(k));
    const stand = (list: typeof trees, g: THREE.BufferGeometry, m: THREE.Material, size: number) => {
      if (!list.length) return;
      const mesh = new T.InstancedMesh(g, m, list.length);
      list.forEach((t, i) => mesh.setMatrixAt(i, m4.compose(v.set(t.x, t.y - 0.1, t.z), q.setFromEuler(e.set(0, t.yaw, 0)), sv.set(t.k * size, t.k * size * (0.9 + (t.yaw % 0.4)), t.k * size))));
      mesh.computeBoundingSphere();
      geos.push(mesh);
      group.add(mesh);
    };
    const near = trees.filter((t) => t.near && t.kind === "oak" && high);
    stand(near, kit.parts.oak.bark, kit.bark, 1.2);
    stand(near, kit.parts.oak.leaves, kit.leaves, 1.2);
    const tall = trees.filter((t) => t.kind === "redwood");
    const close = tall.filter((t) => t.near && kitTall);
    stand(close, trunk, farMat, 1);
    stand(close, boughs, kit.leaves, 1);
    stand(close, lower, kit.leaves, 1);
    stand(tall.filter((t) => !close.includes(t)), redwood, farMat, 1);
    /* Ferns under the trees, thinning out as the hill dries near the top. */
    const ferns: typeof trees = [];
    for (let k = 0; k < (high ? 190 : 80) * (s0 / map.length < 0.62 ? 1 : 0.3); k++) {
      const n = (index * 977 + k * 131) % 10007;
      const u = (n * 0.6180339) % 1;
      const w = (n * 0.7548776) % 1;
      const d = (k % 2 ? 1 : -1) * (HALF_WIDTH + SHOULDER + 0.9 + w * w * 13);
      const p = map.pointAt(s0 + u * (s1 - s0), d);
      if (map.legs(p.x, p.z).some((l) => Math.abs(l.d) < HALF_WIDTH + SHOULDER + 0.6)) continue;
      ferns.push({ x: p.x, z: p.z, y: map.heightAt(p.x, p.z) + 0.08, k: 0.55 + ((n * 0.37) % 1) * 0.55, yaw: n % 6.28, kind: "oak", near: true });
    }
    stand(ferns, fern, farMat, 1);
    stand(trees.filter((t) => t.kind === "oak" && !(t.near && high)), oak, farMat, 1.15);
    return { group, geos };
  };

  /* ---- hills under it all, in squares */
  const buildTile = (tx: number, tz: number): Chunk => {
    const s = new Sheet();
    const N = high ? 16 : 12;
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const [x, z] = [(tx + i / N) * TILE, (tz + j / N) * TILE];
        const legs = map.legs(x, z);
        const near = legs.reduce((m, l) => Math.min(m, Math.abs(l.d)), 99);
        const h = map.heightAt(x, z);
        /* Kept below the roadside strip, which is drawn finer. */
        const y = h - (near < VERGE + 2 ? 0.5 + 3.2 * (1 - Math.max(0, near - 6) / (VERGE - 4)) : 0);
        const slope = Math.abs(map.hill(x + 8, z) - map.hill(x - 8, z)) / 16 + Math.abs(map.hill(x, z + 8) - map.hill(x, z - 8)) / 16;
        s.vert([x, y, z], x / 5, z / 5, tint(h / 640, 30, slope));
      }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        s.idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
      }
    const g = s.build(T);
    const group = new T.Group();
    group.add(new T.Mesh(g, hillMat));
    return { group, geos: [g] };
  };

  const chunks = new Map<number, Chunk>();
  const tiles = new Map<string, Chunk>();
  const drop = (c: Chunk) => {
    root.remove(c.group);
    for (const g of c.geos) g.dispose();
  };
  const last = Math.ceil(map.length / CHUNK) - 1;
  const AHEAD = high ? 4 : 3;
  const REACH = high ? 400 : 290;
  /** Builds the nearest missing piece. One a frame, so a new stretch never stutters. */
  const stream = (x: number, z: number, all: boolean) => {
    const at = Math.floor((map.locate(x, z)?.s ?? 0) / CHUNK);
    const want: [number, () => void][] = [];
    for (let k = Math.max(0, at - AHEAD); k <= Math.min(last, at + AHEAD); k++)
      if (!chunks.has(k)) want.push([Math.abs(k - at) * 90, () => (chunks.set(k, buildChunk(k)), root.add(chunks.get(k)!.group))]);
    const r = Math.ceil(REACH / TILE);
    const [cx, cz] = [Math.floor(x / TILE), Math.floor(z / TILE)];
    const far = (tx: number, tz: number) => Math.hypot((tx + 0.5) * TILE - x, (tz + 0.5) * TILE - z);
    for (let i = cx - r; i <= cx + r; i++)
      for (let j = cz - r; j <= cz + r; j++) {
        const key = `${i},${j}`;
        if (!tiles.has(key) && far(i, j) < REACH + TILE * 0.7) want.push([far(i, j) * 0.8, () => (tiles.set(key, buildTile(i, j)), root.add(tiles.get(key)!.group))]);
      }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, make] of all ? want : want.slice(0, 1)) make();
    for (const [k, c] of chunks) if (Math.abs(k - at) > AHEAD + 1) (drop(c), chunks.delete(k));
    for (const [key, c] of tiles) {
      const [i, j] = key.split(",").map(Number);
      if (far(i, j) > REACH + TILE * 1.6) (drop(c), tiles.delete(key));
    }
  };

  /* ---- a little traffic: locals driving up and down */
  const soft = paint(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  }, false);
  const reflection = paint(128, 64, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 64);
    grd.addColorStop(0, "#cfe0ee");
    grd.addColorStop(0.48, "#8da6a4");
    grd.addColorStop(0.52, "#2a3226");
    grd.addColorStop(1, "#3a3c3c");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 64);
  }, false);
  reflection.mapping = T.EquirectangularReflectionMapping;
  const carKit = createCarKit(T, own, { soft, reflection });
  const fleet = carKit.fleet(root, CARS.length, true);
  let density = 1;
  const cars = CARS.map((variant, id) => ({
    id, variant, paint: new T.Color(CAR_PAINT[id]), dir: -1 as 1 | -1, beam: 0,
    s: 220 + id * 95, speed: 9, spin: 0, brake: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, on: true,
  }));
  const pose = (c: (typeof cars)[number]) => {
    const p = map.pointAt(c.s, c.dir * (LANE + 0.1));
    /* Cars point along +x at yaw 0; the ride points along -z. */
    const yaw = Math.PI / 2 - p.yaw + (c.dir < 0 ? Math.PI : 0);
    Object.assign(c, { x: p.x, z: p.z, y: map.heightAt(p.x, p.z), yaw, pitch: Math.atan2(map.levelAt(c.s + 2) - map.levelAt(c.s - 2), 4) * c.dir });
  };
  const drive = (px: number, pz: number, dt: number) => {
    const me = map.locate(px, pz);
    if (!me) return;
    cars.forEach((c, i) => {
      c.on = i < Math.round(CARS.length * density);
      const gap = c.s - me.s;
      if (Math.abs(gap) > 430) {
        /* Back in from round the bends ahead, always coming the other way. */
        const s = me.s + 300 + rand() * 110;
        if (s < map.length - 30 && !cars.some((o) => o !== c && Math.abs(o.s - s) < 70)) Object.assign(c, { s, speed: 9 });
      }
      let want = Math.min(11, map.bendSpeed(c.s + c.dir * 14), map.bendSpeed(c.s + c.dir * 4));
      const room = (s: number, len: number) => {
        const ahead = (s - c.s) * c.dir;
        if (ahead > 0 && ahead < 30) want = Math.min(want, Math.max(0, (ahead - len) * 0.6));
      };
      for (const o of cars) if (o !== c && o.on && o.dir === c.dir) room(o.s, 8);
      if (Math.abs(me.d - c.dir * LANE) < 1.7) room(me.s, 6);
      c.beam = Math.max(0, c.beam - dt);
      const was = c.speed;
      c.speed += Math.max(-7 * dt, Math.min(2.4 * dt, want - c.speed));
      c.brake = c.speed < was - 0.5 * dt;
      c.s += c.speed * c.dir * dt;
      c.spin += c.speed * dt;
      if (c.s < 12) c.s = me.s + 500;
      c.s = Math.max(12, Math.min(map.length - 12, c.s));
      pose(c);
    });
    fleet.begin();
    for (const c of cars) if (c.on && Math.abs(c.s - me.s) < 430) fleet.add(c, { brake: c.brake, signal: 0, blink: false, beam: c.beam > 0 && (c.beam * 7) % 1 < 0.6 }, Math.hypot(c.x - px, c.z - pz) < 130);
    fleet.end();
  };

  /* Sky with two lines of ridges, standing in for the Santa Cruz Mountains past the fog. */
  const skyTex = paint(1024, 512, () => {}, false);
  const skyCanvas = skyTex.image as HTMLCanvasElement;
  const sky = new T.Mesh(own(new T.SphereGeometry(900, 40, 20)), own(new T.MeshBasicMaterial({ map: skyTex, side: T.BackSide, fog: false, depthWrite: false })));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  root.add(sky);
  const setDaylight = (day: boolean, rain = false) => {
    const g = skyCanvas.getContext("2d");
    const [top, low, haze, far, near] = day ? (rain ? ["#66727b", "#aab4b9", "#a3adb1", "#7f8c90", "#56645f"] : ["#3f82c6", "#cfe0e6", "#bfd2d6", "#7f9ba4", "#47655a"]) : ["#04060d", "#141a2b", "#0e1420", "#0b101b", "#070b11"];
    if (g) {
      const grd = g.createLinearGradient(0, 0, 0, 262);
      grd.addColorStop(0, top);
      grd.addColorStop(1, low);
      g.fillStyle = grd;
      g.fillRect(0, 0, 1024, 512);
      if (!day) for (let i = 0; i < 420; i++) (g.fillStyle = `rgba(220,230,255,${0.2 + 0.7 * ((i * 37) % 10) / 10})`), g.fillRect((i * 389) % 1024, (i * 173) % 236, 1, 1);
      [[far, 236, 12], [near, 247, 9]].forEach(([c, y, k], n) => {
        g.fillStyle = c as string;
        g.beginPath();
        g.moveTo(0, 512);
        for (let x = 0; x <= 1024; x += 4) {
          const t = (x / 1024) * 6.2832;
          g.lineTo(x, (y as number) + (k as number) * (Math.sin(t * 3 + n) * 0.6 + Math.sin(t * 7 + n * 2) * 0.35 + Math.sin(t * 17) * 0.14));
        }
        g.lineTo(1024, 512);
        g.fill();
      });
      g.fillStyle = haze;
      g.fillRect(0, 262, 1024, 250);
      skyTex.needsUpdate = true;
    }
    scene.fog = new T.Fog(new T.Color(haze).getHex(), day && !rain ? 70 : 34, high ? 390 : 280);
    carKit.setNight(!day);
    steelMat.color.setHex(day ? 0xffffff : 0x7d8696);
  };
  setDaylight(true);

  /* ---- the arches a level runs between */
  const arches = [0, 1].map((end) => {
    const g = new T.Group();
    const face = paint(1024, 160, (c) => {
      c.fillStyle = end ? "#0c1712" : "#0c121c";
      c.fillRect(0, 0, 1024, 160);
      for (let i = 0; i < 32; i++) for (const y of [0, 1]) {
        c.fillStyle = (i + y) % 2 ? "#f4f6f8" : "#10151b";
        c.fillRect(i * 32, y * 16, 32, 16);
        c.fillRect(i * 32, 128 + y * 16, 32, 16);
      }
      c.fillStyle = end ? "#3dffa2" : "#5fd4ff";
      c.font = "800 86px Arial, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(end ? "FINISH" : "START", 512, 82);
    }, false);
    const wide = (RAIL_AT + 0.75) * 2;
    const bar = new T.Mesh(own(new T.BoxGeometry(wide, wide * 0.156, 0.3)), own(new T.MeshBasicMaterial({ map: face })));
    bar.position.y = 5.2;
    g.add(bar);
    const legGeo = own(new T.BoxGeometry(0.28, 5.2, 0.28));
    const legMat = own(new T.MeshBasicMaterial({ color: end ? 0x2bd98a : 0x3aa9e0 }));
    for (const x of [-1, 1]) {
      const leg = new T.Mesh(legGeo, legMat);
      leg.position.set((x * wide) / 2, 2.6, 0);
      g.add(leg);
    }
    root.add(g);
    return g;
  });
  const setLevel = (id: LevelId) => {
    const [from, to] = spanOf(id);
    [from + 7, to].forEach((s, i) => {
      const p = map.pointAt(s);
      arches[i].position.set(p.x, map.heightAt(p.x, p.z), p.z);
      arches[i].rotation.y = -p.yaw;
    });
    /* Every attempt meets the same cars in the same places. */
    cars.forEach((c, i) => Object.assign(c, { s: from + 190 + i * 120, speed: 9, beam: 0 }));
  };
  const spawn = startOf(map, "gap");
  setLevel("gap");
  stream(spawn.x, spawn.z, true);
  let clock = Number.NaN;
  const line = Array.from({ length: Math.floor(map.length / 8) }, (_, i) => {
    const [a, b] = [map.pointAt(i * 8), map.pointAt((i + 1) * 8)];
    return { x1: a.x, z1: a.z, x2: b.x, z2: b.z };
  });
  const spurs = map.sides.map((r) => {
    const p = map.pointAt(r.s);
    return { x1: p.x, z1: p.z, x2: p.x + Math.sin(r.yaw) * 34, z2: p.z - Math.cos(r.yaw) * 34 };
  });
  const near = (x: number, z: number): Obstacle[] => {
    const spot = map.locate(x, z);
    if (!spot) return [];
    const k = Math.floor(spot.s / SECTION);
    return [k - 1, k, k + 1].filter((n) => n >= 0).flatMap((n) => map.treesIn(n)).map((t) => ({ x: t.x, z: t.z, r: map.trunkOf(t), kind: "tree" as const }));
  };
  const b = map.bounds;
  const box = { x1: b.minX, z1: b.minZ, x2: b.maxX, z2: b.maxZ };
  return {
    map,
    setLevel,
    beam: (id) => cars[id] && (cars[id].beam = 1),
    spawn,
    activeChunks: 1,
    totalChunks: last + 1,
    trafficCounts: { cyclists: 0, cars: CARS.length },
    roadHalf: HALF_WIDTH,
    bounds: b,
    ramps: [],
    obstacles: [],
    update(x, z, now) {
      const dt = Number.isNaN(clock) ? 0 : Math.min(0.1, Math.max(0, now - clock));
      clock = now;
      const y = map.levelAt(map.locate(x, z)?.s ?? 0);
      sky.position.set(x, y, z);
      /* A jump to the other end of the road has nothing around it yet. */
      stream(x, z, !chunks.has(Math.min(last, Math.max(0, Math.floor((map.locate(x, z)?.s ?? 0) / CHUNK)))));
      drive(x, z, dt);
    },
    collides: (x, z, r) => map.collides(x, z, r),
    inWater: () => false,
    outOfBounds: map.outOfBounds,
    heightAt: (x, z) => map.heightAt(x, z),
    surfaceAt: (x, z) => map.surfaceAt(x, z),
    sampleMinimap: () => ({ roads: line, bridges: spurs, tunnels: [], intersections: [], lots: [], mounds: [], water: box, bounds: box }),
    obstaclesNear: (x, z, r) => near(x, z).filter((t) => Math.abs(t.x - x) < r + t.r && Math.abs(t.z - z) < r + t.r),
    trafficNear: (x, z, r): TrafficNear[] =>
      cars
        .filter((c) => c.on && Math.hypot(c.x - x, c.z - z) < r + 3)
        .map((c) => {
          const spec = CAR_SPEC[c.variant];
          /* Same frame as the city's traffic: yaw turns x toward z. */
          const yaw = -c.yaw;
          return { id: c.id, kind: "car", x: c.x, y: c.y, z: c.z, yaw, speed: c.speed, radius: spec.wid / 2, halfLen: Math.max(0, spec.len / 2 - spec.wid / 2), vx: Math.cos(yaw) * c.speed, vz: Math.sin(yaw) * c.speed };
        }),
    setTrafficDensity(scale) {
      density = scale;
    },
    setDaylight,
    districtAt: (x, z) => map.placeAt(map.locate(x, z)?.s ?? 0),
    dispose() {
      for (const c of [...chunks.values(), ...tiles.values()]) drop(c);
      scene.remove(root);
      kit.dispose();
      for (const x of owned) x.dispose();
    },
  };
}
