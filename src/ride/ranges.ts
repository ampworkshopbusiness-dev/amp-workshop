import type * as THREE from "three";
import type { TimeOfDay } from "../config/rooms";
import { lowSun, sunAt, type SunMap } from "./sunlight";

type Three = typeof import("three");

/**
 * The mountains round every map, travelling with the bike: three ridges one behind the other, each
 * taller and paler than the one in front, with mist lying in the valleys between them. The trees and
 * rocks on them are drawn as small as they would look from miles off, which is what makes them far.
 */
const [NEAR, FAR] = [560, 980];
/** Where each ridge stands, how wide it is, and its share of the full height. */
const RIDGES: [at: number, wide: number, high: number][] = [[640, 78, 0.27], [770, 84, 0.5], [900, 92, 0.84]];

const hash = (x: number, z: number) => {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const noise = (x: number, z: number) => {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [x - i, z - j].map((t) => t * t * (3 - 2 * t));
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
};
/** Sharp crests and long spurs, 0 to 1. */
const ridges = (x: number, z: number) => {
  let [sum, k, f, keep] = [0, 0.55, 1 / 210, 1];
  for (let i = 0; i < 5; i++) {
    const n = (1 - Math.abs(noise(x * f + i * 17, z * f - i * 9) * 2 - 1)) ** 2;
    sum += n * k * keep;
    keep = Math.min(1, n * 1.6);
    k *= 0.5;
    f *= 2.1;
  }
  return Math.min(1, sum);
};
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One conifer, 1 m tall: two skirts, darker underneath. */
export function pineGeometry(T: Three): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const SIDES = 6;
  for (const [y0, y1, r] of [[0.08, 0.66, 0.24], [0.4, 1, 0.17]])
    for (let i = 0; i < SIDES; i++) {
      const [a, b] = [(i / SIDES) * 6.2832, ((i + 1) / SIDES) * 6.2832];
      pos.push(0, y1, 0, Math.cos(b) * r, y0, Math.sin(b) * r, Math.cos(a) * r, y0, Math.sin(a) * r);
      const lit = 0.78 + 0.3 * Math.cos(a - 0.9);
      for (const k of [lit * 1.12, lit * 0.72, lit * 0.72]) col.push(k, k, k);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
/** A weathered boulder, about 1 m across, wider than it is tall. */
export function boulderGeometry(T: Three): THREE.BufferGeometry {
  const g = new T.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  const col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 0.72 + 0.42 * noise(x * 1.7 + 5, z * 1.7 + y * 2.3);
    p.setXYZ(i, x * k, y * k * 0.72, z * k);
    const lit = 0.72 + 0.32 * y + 0.12 * Math.sin(y * 9);
    col.push(lit, lit, lit);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Pines and boulders over a stretch of open hillside. `spot` gives a place, or null to skip one. */
export function dressHill(T: Three, to: THREE.Object3D, own: <X extends { dispose(): void }>(x: X) => X, count: { pines: number; rocks: number }, spot: () => { x: number; y: number; z: number } | null, tall = 16.5, pictured?: { geo: THREE.BufferGeometry; mat: THREE.Material; height: number }): void {
  const o = new T.Object3D();
  const tint = new T.Color();
  const lay = (n: number, geo: THREE.BufferGeometry, rock: boolean) => {
    const pic = rock ? undefined : pictured;
    const mesh = own(new T.InstancedMesh(pic?.geo ?? own(geo), pic?.mat ?? own(new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: rock })), n));
    let k = 0;
    for (let i = 0; i < n; i++) {
      const at = spot();
      if (!at) continue;
      const r = hash(i, n);
      const s = rock ? 1 + r * r * 5 : (tall * (0.6 + r * 0.8)) / (pic?.height ?? 1);
      o.position.set(at.x, at.y - (rock ? s * 0.2 : 0.4), at.z);
      o.rotation.set(rock ? r : 0, r * 40, 0);
      o.scale.set(s, s, rock ? s * (0.7 + r * 0.5) : s);
      o.updateMatrix();
      mesh.setMatrixAt(k, o.matrix);
      mesh.setColorAt(k++, rock ? tint.setHSL(0.08, 0.07 + r * 0.06, 0.42 + r * 0.14) : pic ? tint.setHSL(0.24 + r * 0.08, 0.3, 0.72 + hash(n, i) * 0.24) : tint.setHSL(0.29 + r * 0.07, 0.24 + r * 0.12, 0.2 + hash(n, i) * 0.1));
    }
    mesh.count = k;
    mesh.frustumCulled = false;
    mesh.userData.noShade = true;
    to.add(mesh);
  };
  lay(count.pines, pineGeometry(T), false);
  lay(count.rocks, boulderGeometry(T), true);
}

export interface Ranges {
  root: THREE.Group;
  /** Paints them for the hour: `haze` is the color of the sky at the horizon. */
  set(time: TimeOfDay, rain: boolean, haze: number): void;
  dispose(): void;
}

export function createRanges(T: Three, parent: THREE.Object3D, o: { map: SunMap; small: boolean; tall?: number; /** How thick the mist lies in the valleys, 0 to 1. */ mist?: number; /** 0 to 1: how much mountain stands in a direction. */ mask?: (dx: number, dz: number) => number }): Ranges {
  const root = new T.Group();
  root.name = "ranges";
  parent.add(root);
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  const tall = o.tall ?? 200;
  const [around, rows] = o.small ? [240, 15] : [560, 27];
  const shift = o.map.length * 731;
  const heightAt = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    const share = o.mask ? o.mask(x / r, z / r) : 1;
    let top = 0;
    RIDGES.forEach(([at, wide, high], i) => {
      const t = Math.min(1, Math.abs(r - at) / wide);
      top = Math.max(top, high * (0.34 + 0.9 * ridges(x + shift + i * 911, z - shift + i * 577)) * (1 - t) ** 0.85);
    });
    return -14 - 45 * (1 - share) + share * (tall * top + 9 * smooth(NEAR, NEAR + 40, r));
  };

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  /** Color before the light of the hour, and how much sun and haze each point gets. */
  const base: number[] = [];
  const sunny: number[] = [];
  const hazy: number[] = [];
  const misty: number[] = [];
  const sun = new T.Vector3(...sunAt(o.map, "day")).normalize();
  const n = new T.Vector3();
  const forest = [new T.Color(0x2c4a30), new T.Color(0x456339)];
  const meadow = new T.Color(0x94895a);
  const stone = [new T.Color(0x7a7069), new T.Color(0xb0a392)];
  const [c, d] = [new T.Color(), new T.Color()];
  const spots: { x: number; y: number; z: number; rock: boolean; at: number }[] = [];
  for (let j = 0; j <= rows; j++) {
    const r = NEAR + (FAR - NEAR) * (j / rows) ** 0.9;
    for (let i = 0; i <= around; i++) {
      const a = ((i % around) / around) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      const y = heightAt(x, z);
      n.set(heightAt(x - 6, z) - heightAt(x + 6, z), 12, heightAt(x, z - 6) - heightAt(x, z + 6)).normalize();
      const patch = noise(x / 38 + 40, z / 38);
      const cliff = smooth(0.86, 0.66, n.y + (patch - 0.5) * 0.16);
      const top = smooth(tall * 0.5, tall * 0.95, y) * 0.55;
      c.copy(forest[0]).lerp(forest[1], patch);
      c.lerp(meadow, smooth(0.6, 0.78, noise(x / 90, z / 90 + 7)) * 0.8 * (1 - top));
      d.copy(stone[0]).lerp(stone[1], 0.5 + 0.5 * Math.sin(y * 0.28 + patch * 4));
      const bare = Math.min(1, cliff + top);
      c.lerp(d, bare);
      pos.push(x, y, z);
      uv.push((a * r) / 20, (y + r * 0.6) / 20);
      base.push(c.r, c.g, c.b);
      sunny.push(Math.max(0, n.dot(sun)));
      hazy.push((r - NEAR) / (FAR - NEAR));
      /* Mist fills each valley up to a share of the ridge behind it. */
      const step = RIDGES[Math.min(2, Math.max(0, Math.floor((r - 575) / 130)))][2] * tall;
      misty.push((o.mist ?? 0.82) * (1 - smooth(step * 0.02, step * 0.4, y)));
      if (i < around && j > 0 && r < 800 && y > 4) spots.push({ x, y, z, rock: bare > 0.45, at: pos.length / 3 - 1 });
      if (i < around && j < rows) {
        const [p, q] = [j * (around + 1) + i, (j + 1) * (around + 1) + i];
        idx.push(p, p + 1, q, q, p + 1, q + 1);
      }
    }
  }
  const geo = own(new T.BufferGeometry());
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const color = new T.Float32BufferAttribute(new Float32Array(pos.length), 3);
  geo.setAttribute("color", color);
  geo.setIndex(idx);
  /* Treetops and cracks, too fine for the slopes themselves. */
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const g = cv.getContext("2d");
  if (g) {
    g.fillStyle = "#dcdcdc";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const [x, y, s] = [hash(i, 1) * 256, hash(i, 2) * 256, 3 + hash(i, 3) * 7];
      g.fillStyle = hash(i, 4) < 0.62 ? `rgba(40,46,40,${0.12 + hash(i, 5) * 0.2})` : `rgba(255,255,250,${0.1 + hash(i, 5) * 0.22})`;
      for (const ox of [0, 256]) for (const oy of [0, 256]) {
        g.beginPath();
        g.moveTo(x - ox + s * 0.5, y - oy - s);
        g.lineTo(x - ox + s, y - oy + s * 0.7);
        g.lineTo(x - ox, y - oy + s * 0.7);
        g.fill();
      }
    }
  }
  const tex = own(new T.CanvasTexture(cv));
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  const slopes = new T.Mesh(geo, own(new T.MeshBasicMaterial({ map: tex, vertexColors: true, fog: false, side: T.DoubleSide })));

  /* ---- what stands on them */
  const flat = own(new T.MeshBasicMaterial({ vertexColors: true, fog: false }));
  const obj = new T.Object3D();
  const stand = (rock: boolean, count: number, shape: THREE.BufferGeometry) => {
    const list = spots.filter((s) => s.rock === rock);
    const mesh = own(new T.InstancedMesh(own(shape), flat, Math.max(1, Math.min(count, list.length * 3))));
    const of: number[] = [];
    for (let k = 0; k < mesh.count && list.length; k++) {
      const s = list[Math.floor(hash(k, rock ? 5 : 6) * list.length)];
      const [x, z] = [s.x + (hash(k, 7) - 0.5) * 12, s.z + (hash(k, 8) - 0.5) * 12];
      const size = rock ? 1.6 + hash(k, 9) ** 2 * 4 : 6 + hash(k, 9) * 6.75;
      obj.position.set(x, heightAt(x, z) - (rock ? size * 0.25 : 0.5), z);
      obj.rotation.set(rock ? hash(k, 3) : 0, hash(k, 4) * 6.28, 0);
      obj.scale.setScalar(size);
      obj.updateMatrix();
      mesh.setMatrixAt(k, obj.matrix);
      of.push(s.at);
    }
    if (!list.length) mesh.count = 0;
    return { mesh, of, rock };
  };
  const things = [stand(false, o.small ? 900 : 4200, pineGeometry(T)), stand(true, o.small ? 60 : 260, boulderGeometry(T))];
  for (const m of [slopes, ...things.map((t) => t.mesh)]) {
    m.frustumCulled = false;
    m.renderOrder = -7.5;
    m.userData.noShade = true;
    root.add(m);
  }

  const [haze, air, light, shade] = [new T.Color(), new T.Color(), new T.Color(), new T.Color()];
  /** One point's color for the hour. */
  const lit = (out: THREE.Color, at: number, day: boolean, thick: number, lift: number) => {
    const s = day ? sunny[at] : 0.35 + sunny[at] * 0.5;
    d.copy(shade).lerp(light, s);
    out.multiply(d).multiplyScalar(lift);
    /* Blue air first, thicker with every ridge, then the mist lying low. */
    return out.lerp(air, Math.min(0.94, thick + 0.26 + hazy[at] * 0.62)).lerp(haze, misty[at]);
  };
  const set = (time: TimeOfDay, rain: boolean, horizon: number) => {
    const [day, low, dawn] = [time !== "night", lowSun(time) && !rain, time === "sunrise"];
    haze.setHex(horizon);
    air.setHex(day ? (rain ? 0x8b97a1 : low ? (dawn ? 0xb39aa6 : 0x77598a) : 0x86a9cc) : 0x18203a).lerp(haze, 0.35);
    light.setHex(day ? (rain ? 0xaab2b8 : low ? (dawn ? 0xffd3a6 : 0xffa476) : 0xfff0d6) : 0x5a6aa2);
    shade.setHex(day ? (rain ? 0x8a949c : low ? (dawn ? 0x77708e : 0x4b4168) : 0x7488a6) : 0x161c34);
    const thick = day ? (rain ? 0.34 : 0) : 0.12;
    for (let i = 0; i < color.count; i++) {
      lit(c.setRGB(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]), i, day, thick, 1.25);
      color.setXYZ(i, c.r, c.g, c.b);
    }
    color.needsUpdate = true;
    for (const t of things) {
      t.of.forEach((at, k) => {
        c.copy(t.rock ? stone[k % 2] : forest[k % 2]);
        t.mesh.setColorAt(k, lit(c, at, day, thick * 0.8, t.rock ? 1.2 : 0.9 + (k % 5) * 0.1));
      });
      if (t.mesh.instanceColor) t.mesh.instanceColor.needsUpdate = true;
    }
  };
  set("night", false, 0x1b2236);
  return {
    root,
    set,
    dispose() {
      parent.remove(root);
      for (const x of owned) x.dispose();
    },
  };
}
