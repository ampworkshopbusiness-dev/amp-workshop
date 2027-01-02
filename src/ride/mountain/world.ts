import { type Seat, seatsWithin } from "../benches";
import type { TimeOfDay } from "../../config/rooms";
import { choppy } from "../chop";
import { lowSun } from "../sunlight";
import type { RoadCar } from "./pack";
import type * as THREE from "three";
import { further } from "../detail";
import { createLeaves } from "./leaves";
import type { FreeWorld, Obstacle, TrafficNear } from "../city/layout";
import { landscape, solid } from "../terrain";
import { createRanges } from "../ranges";
import { createCarKit, CAR_SPEC, type CarVariant } from "../city/cars";
import { copy } from "../../data/copy";
import { trailside } from "../trailside";
import { createTreeKit, tallTrunk } from "../trees";
import { GRID, HALF_WIDTH, LANE, MOUNTAIN_FILE, EDGE_AT, SECTION, SHOULDER, VERGE, readMountain, spanOf, startOf, type LevelId, type Mountain, type Tree } from "./layout";
import { createReflectors } from "./reflect";
import { boxInto, Sheet } from "../sheet";
import { createTown } from "./town";
import { createViews } from "./views";
import { CREEK_HALF, shoreOf } from "./wild";

type Three = typeof import("three");
type RGB = [number, number, number];
const CHUNK = SECTION * 2;
const TILE = 192;
const CARS: CarVariant[] = ["sedan", "suv", "pickup", "sedan"];
const CAR_PAINT = [0xc9ced6, 0x20262e, 0x8c1f22, 0x24466f, 0xe9ebee, 0x4b5a48, 0x6d7178];
const PARKED: CarVariant[] = ["suv", "pickup", "sedan", "van", "sports"];

export interface MountainWorld extends FreeWorld {
  map: Mountain;
  /** Where the cars are along the road, for the computer riders to look out for. */
  roadCars(): RoadCar[];
  /** Stand the start and finish arches at the ends of this level and clear the road ahead. None in free roam. */
  /** `deal` false leaves the cars where they are: someone else is on the road with them. */
  setLevel(id: LevelId | null, deal?: boolean): void;
  /** Where the bike's headlamp points, for the lines and signs that shine back at it. */
  shine(lamp: THREE.SpotLight, power: number): void;
}

export async function loadMountain(): Promise<Mountain> {
  const res = await fetch(MOUNTAIN_FILE);
  if (!res.ok) throw new Error("mountain map");
  if (!res.body) throw new Error("mountain map");
  return readMountain(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}


/** A box standing on `at`, turned with the road. */

/**
 * Big Basin Way drawn a stretch at a time around the rider: pavement, cut banks, signs
 * and forest, over hills taken from real elevation, with lakes, creeks and sand to find off the road. Same contract as the city, so the ride loop
 * is shared.
 */
export function createMountainWorld(T: Three, scene: THREE.Scene, map: Mountain, o: { quality: "low" | "high"; level: LevelId }): MountainWorld {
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
  const reflectors = createReflectors(T);
  const roadMat = own(solid(T, high, { map: roadTex, roughness: 0.86 }));
  reflectors.coat(roadMat, false);
  roadMat.userData.wet = 1;
  const vergeMat = own(landscape(T, solid(T, high, { map: dirtTex, vertexColors: true, side: T.DoubleSide }), { dry: 0x9a7a48, soil: 0x5f4128, rock: 0x6f675d, dryness: 0.4, bare: 0.4, bump: 1.3 }));
  const hillMat = own(landscape(T, solid(T, high, { map: dirtTex, vertexColors: true }), { dry: 0x8a7a45, soil: 0x5c4029, rock: 0x6f675d, dryness: 0.36, bare: 0.34, bump: 1.2 }));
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
  reflectors.coat(signMat, true);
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
      reflectors.coat(m, true);
    }
    return m;
  };

  /* Trees: real leaves beside the road, and pictures of the same trees further up the hill. */
  const kit = createTreeKit(T);
  const kitTall = high;
  /* Close up: a tall bare trunk with feathered boughs from a third of the way up. */
  const boughs = own(kit.parts.pine.leaves.clone().scale(1.7, 2.35, 1.7).translate(0, 8.1, 0));
  const lower = own(kit.parts.pine.leaves.clone().rotateY(1.3).scale(1.45, 1.1, 1.45).translate(0, 5.4, 0));
  const trunk = own(tallTrunk(T, 0.52, 37.5, high ? 14 : 10));
  /* The roadside giants: tiers of long boughs that reach right over the road, cut from the widest
     rows of the pine. Few big leaves, so a whole avenue of them stays cheap. */
  const canopy = (() => {
    const src = kit.parts.pine.leaves;
    /* Two rows of six boughs, each two triangles. */
    const corners = 12 * 6;
    const g = own(new T.BufferGeometry());
    const tiers = high
      ? [[8.4, 2.5, 0], [10, 2.9, 0.9], [11.8, 3, 2.1], [13.8, 2.7, 3.3], [16, 2.3, 4.2], [18.4, 1.9, 5.3], [20.9, 1.4, 0.4], [23.4, 0.9, 1.6]]
      : [[8.8, 3.1, 0], [13, 2.9, 0.9], [18, 2, 2.1], [22.6, 1.1, 3.3]];
    for (const n of ["position", "normal", "uv", "color"]) {
      const a = src.getAttribute(n);
      const data: number[] = [];
      for (const [y, wide, turn] of tiers) {
        const [cs, sn] = [Math.cos(turn), Math.sin(turn)];
        for (let i = 0; i < corners; i++) {
          const c = Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k));
          if (n === "position" || n === "normal") {
            const w = n === "position" ? wide : 1;
            [c[0], c[1], c[2]] = [(c[0] * cs - c[2] * sn) * w, n === "position" ? y * 1.5 + (c[1] / 1.5 - 1.5) * 1.7 : c[1], (c[0] * sn + c[2] * cs) * w];
          }
          data.push(...c);
        }
      }
      g.setAttribute(n, new T.Float32BufferAttribute(data, a.itemSize));
    }
    return g;
  })();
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
  /* A weathered boulder: a ball with its sides knocked in. */
  const boulder = (() => {
    const g = own(new T.IcosahedronGeometry(1, 2));
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = 0.86 + 0.13 * Math.sin(x * 3.1 + z * 2.3) + 0.1 * Math.sin(y * 4.7 - x * 2.9);
      p.setXYZ(i, x * k * 1.05, y * k * 0.78 + 0.2, z * k * 0.95);
      const c = 0.2 + 0.1 * Math.max(0, y) + 0.05 * Math.sin(x * 9 + z * 7);
      col.set(y < -0.1 ? [c * 0.72, c * 0.85, c * 0.6] : [c, c * 0.97, c * 0.9], i * 3);
    }
    g.setAttribute("color", new T.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  })();
  /* Water: ripples that drift, brighter where they catch the sky. */
  const rippleTex = paint(256, 256, (g) => {
    g.fillStyle = "#8a8a8a";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
      const [x, y, w] = [rand() * 256, rand() * 256, 10 + rand() * 34];
      g.strokeStyle = rand() < 0.5 ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.16)";
      g.lineWidth = 1 + rand() * 1.6;
      for (const ox of [0, -256]) {
        g.beginPath();
        g.moveTo(x + ox, y);
        g.quadraticCurveTo(x + ox + w / 2, y - 4 - rand() * 5, x + ox + w, y);
        g.stroke();
      }
    }
  });
  const waterClock = { value: 0 };
  const waterMat = choppy(own(new T.MeshPhongMaterial({ map: rippleTex, vertexColors: true, specular: 0x7fa3b4, shininess: 70, transparent: true, opacity: 0.88, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20 })), waterClock);
  const FAR_OAKS = ["oak", "madrone", "fir", "liveoak", "cypress"] as const;
  const far = kit.pictures({
    redwood: { bark: trunk, leaves: [boughs, lower] },
    giant: { bark: trunk, leaves: [canopy] },
    ...(Object.fromEntries(FAR_OAKS.map((k) => [k, { bark: kit.parts[k].bark, leaves: [kit.parts[k].leaves] }])) as Record<(typeof FAR_OAKS)[number], { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry[] }>),
  });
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
  const tint = (up: number, d: number, slope: number, sand = 0): RGB => {
    /* Sand by the road, duff and fern under the trees, dry grass near the top, bare cut banks. */
    const g = Math.min(1, Math.max(0, (d - HALF_WIDTH - SHOULDER) / 2.4));
    const dry = Math.min(1, Math.max(0, (up - 0.55) * 2.6));
    const floor: RGB = [0.115 + dry * 0.17, 0.12 + dry * 0.11, 0.05 + dry * 0.03];
    const rock = Math.min(1, Math.max(0, (slope - 0.7) * 1.6)) * (d < 15 ? 1 : 0.5);
    const mixed = floor.map((c, i) => c + ([0.27, 0.2, 0.14][i] - c) * rock);
    const soft: RGB = [0.56, 0.4, 0.17];
    return mixed.map((c, i) => ([0.5, 0.39, 0.22][i] * (1 - g) + c * g) * (1 - sand) + soft[i] * sand) as RGB;
  };
  const seat = (t: Tree, size: number) => m4.compose(v.set(t.x, t.y - 0.1, t.z), q.setFromEuler(e.set(0, t.yaw, 0)), sv.set(t.k * size, t.k * size * (0.9 + (t.yaw % 0.4)), t.k * size));
  const plantAll = (into: Chunk, list: Tree[], g: THREE.BufferGeometry, m: THREE.Material, size: number) => {
    if (!list.length) return;
    const mesh = new T.InstancedMesh(g, m, list.length);
    list.forEach((t, i) => mesh.setMatrixAt(i, seat(t, size)));
    mesh.computeBoundingSphere();
    into.geos.push(mesh);
    into.group.add(mesh);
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
    /* Far enough out to meet the hill where the coarse squares are no longer tucked under it. */
    /* It starts under the pavement, whose edge is cut finer than the verge. */
    const out = [HALF_WIDTH - 0.35, HALF_WIDTH + SHOULDER, 8.5, 11, 14, VERGE, 19.5, 22, 25, 26.5];
    const lift = [-0.05, -0.03, 0, 0, 0, 0.02, 0.03, 0.03, 0.03, -1.4];
    for (let r = 0; r <= rows; r++) {
      const s = s0 + ((s1 - s0) * r) / rows;
      for (const side of [-1, 1])
        out.forEach((from, k) => {
          /* At a viewpoint the bank starts past the lot. */
          const d = from + (k > 1 ? map.extraAt(s, side) : 0);
          const p = spot(s, side * d, lift[k]);
          /* Tucked under the pavement where a hairpin brings the road back past itself. */
          if (from > 6 && map.legs(p[0], p[2]).some((l) => Math.abs(l.d) < HALF_WIDTH + SHOULDER + 0.4)) p[1] -= 0.6;
          const slope = k ? Math.abs(p[1] - map.levelAt(s)) / Math.max(2, d - HALF_WIDTH - SHOULDER + 2) : 0;
          verge.vert(p, p[0] / 5, p[2] / 5, tint(p[1] / 640, from, slope, d > VERGE ? map.wild.sandAt(p[0], p[2]) : 0));
        });
      if (!r) continue;
      const w = out.length;
      for (let half = 0; half < 2; half++) {
        const [c, d] = [(r - 1) * w * 2 + half * w, r * w * 2 + half * w];
        for (let k = 0; k + 1 < w; k++) {
          const f = half ? [c + k, c + k + 1, d + k + 1, c + k, d + k + 1, d + k] : [c + k, d + k + 1, c + k + 1, c + k, d + k, d + k + 1];
          verge.idx.push(...f);
        }
      }
    }
    /* The painted lines are part of the pavement, so it is cut short enough for them to look round in a hairpin. */
    const fine = rows * (high ? 4 : 2);
    for (let r = 0; r <= fine; r++) {
      const s = s0 + ((s1 - s0) * r) / fine;
      for (const d of cut) road.vert(spot(s, d), (d + HALF_WIDTH) / (HALF_WIDTH * 2), s / 16);
      if (!r) continue;
      const [a, b] = [(r - 1) * cut.length, r * cut.length];
      for (let k = 0; k + 1 < cut.length; k++) road.idx.push(a + k, a + k + 1, b + k + 1, a + k, b + k + 1, b + k);
    }
    add(road, roadMat);
    add(verge, vergeMat);

    /* The side of a bridge deck, under a low curb. */
    const steel = new Sheet();
    const box = (at: RGB, yaw: number, size: RGB, c: RGB) => boxInto(steel, at, yaw, size, c);
    for (const side of [-1, 1])
      for (let r = 0; r < rows; r++) {
        const [a, b] = [s0 + ((s1 - s0) * r) / rows, s0 + ((s1 - s0) * (r + 1)) / rows];
        if (!map.onBridge(a) || !map.onBridge(b)) continue;
        const [pa, pb] = [spot(a, side * EDGE_AT), spot(b, side * EDGE_AT)];
        const at = (p: RGB, h: number, inward: number, s: number): RGB => {
          const yaw = map.yawAt(s);
          return [p[0] - Math.cos(yaw) * side * inward, p[1] + h, p[2] - Math.sin(yaw) * side * inward];
        };
        const c: RGB = [0.5, 0.49, 0.46];
        steel.quad(at(pa, 0.06, 0.15, a), at(pb, 0.06, 0.15, b), at(pb, 0.06, -0.15, b), at(pa, 0.06, -0.15, a), undefined, [0.58, 0.57, 0.54]);
        steel.quad(at(pa, 0.06, -0.15, a), at(pb, 0.06, -0.15, b), at(pb, -2, -0.15, b), at(pa, -2, -0.15, a), undefined, c);
      }

    /* Bend signs: a warning with its speed on the way in, chevrons round the outside. */
    const signs = new Sheet();
    const plate = (s: number, d: number, face: number, cell: number, h: number, size: number) => {
      if (map.extraAt(s, d) > 0) return;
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
        plate(s, outside * (EDGE_AT + 0.55), yaw + outside * 0.5, bend > 0 ? 5 : 4, 0.95, 0.62);
        plate(s + 0.6, outside * (EDGE_AT + 0.55), yaw + Math.PI - outside * 0.5, bend > 0 ? 4 : 5, 0.95, 0.62);
      }
      for (const dir of [1, -1]) {
        const [ahead, before] = [map.bendAt(s + dir * 44), map.bendAt(s + dir * 40)];
        if (Math.abs(ahead) <= 1 / 44 || Math.abs(before) > 1 / 44 || Math.abs(bend) > 1 / 60) continue;
        const mph = Math.min(30, Math.max(15, Math.round((map.bendSpeed(s + dir * 56) * 2.237) / 5) * 5));
        const face = map.yawAt(s) + (dir > 0 ? 0 : Math.PI);
        const right = ahead * dir > 0;
        plate(s, dir * (EDGE_AT + 0.7), face, right ? 7 : 6, 1.85, 0.8);
        plate(s, dir * (EDGE_AT + 0.7), face, (mph - 15) / 5, 1.2, 0.58);
      }
    }
    add(signs, signMat);

    /* Green signs: each side road by name, and the ends with their height above the sea. */
    const board = (s: number, d: number, face: number, m: THREE.Material, w: number, y0 = 2) => {
      if (map.extraAt(s, d) > 0) return;
      const p = map.pointAt(s, d);
      const y = map.heightAt(p.x, p.z);
      const g = new T.PlaneGeometry(w, w / 4);
      geos.push(g);
      for (const back of [false, true]) {
        const mesh = new T.Mesh(g, back ? backMat : m);
        mesh.position.set(p.x, y + y0 + w / 8, p.z);
        mesh.rotation.y = -face + (back ? Math.PI : 0);
        mesh.translateZ(back ? 0.06 : 0.07);
        group.add(mesh);
      }
      for (const x of [-1, 1]) box([p.x + Math.cos(face) * w * 0.36 * x, y - 0.4, p.z + Math.sin(face) * w * 0.36 * x], face, [0.1, y0 + w / 4 + 0.4, 0.1], [0.33, 0.25, 0.18]);
    };
    for (const r of map.sides)
      if (r.s - 16 >= s0 && r.s - 16 < s1 && r.s < map.length - 60) board(r.s - 16, EDGE_AT + 1.5, map.yawAt(r.s - 16), nameMat(r.name), 2.6, 1.7);
    const feet = (s: number) => `ELEV ${Math.round(map.feetAt(s)).toLocaleString("en-US")} FT`;
    if (176 >= s0 && 176 < s1) board(176, EDGE_AT + 1.9, map.yawAt(176), nameMat("Big Basin Way", `State park ${(map.length / 1609.34).toFixed(1)} mi`), 4);
    for (const s of [Math.round(map.length / 2), map.length - 40]) if (s >= s0 && s < s1) board(s, EDGE_AT + 1.9, map.yawAt(s), nameMat(s > map.length - 50 ? "Big Basin Redwoods" : "Halfway to the park", feet(s)), 3.4);
    /* The far end is closed off with striped barricades. */
    for (const [s, lo, hi] of [[map.length - 1.5, s0, s1]] as const) {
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
    const stand = (list: Tree[], g: THREE.BufferGeometry, m: THREE.Material, size: number) => plantAll({ group, geos }, list, g, m, size);
    const near = trees.filter((t) => t.near && t.kind === "oak" && high);
    FAR_OAKS.forEach((kind, i) => {
      const some = near.filter((_, n) => n % FAR_OAKS.length === i);
      const size = kind === "fir" ? 0.9 : 1.2;
      stand(some, kit.parts[kind].bark, kit.bark, size);
      stand(some, kit.parts[kind].leaves, kit.leaves, size);
    });
    /* On a phone only the front row gets the long boughs. What stands behind it is plain. */
    const giants = trees.filter((t) => t.wide && (high || Math.abs(map.locate(t.x, t.z)?.d ?? 99) < 12));
    stand(giants, trunk, kit.bark, 1);
    stand(giants, canopy, kit.leaves, 1);
    const tall = trees.filter((t) => t.kind === "redwood" && !giants.includes(t));
    const close = tall.filter((t) => t.near && kitTall);
    stand(close, trunk, kit.bark, 1);
    stand(close, boughs, kit.leaves, 1);
    stand(close, lower, kit.leaves, 1);
    const behind = tall.filter((t) => !close.includes(t));
    stand(behind.filter((_, n) => n % 3 > 0), far.cards.redwood, far.mat, 1);
    stand(behind.filter((_, n) => n % 3 === 0), far.cards.giant, far.mat, 1);
    stand(trees.filter((t) => t.kind === "rock"), boulder, farMat, 1);
    /* Ferns under the trees. */
    const ferns: typeof trees = [];
    for (let k = 0; k < (high ? 320 : 120); k++) {
      const n = (index * 977 + k * 131) % 10007;
      const u = (n * 0.6180339) % 1;
      const w = (n * 0.7548776) % 1;
      const d = (k % 2 ? 1 : -1) * (HALF_WIDTH + SHOULDER + 0.9 + w * w * 13);
      const p = map.pointAt(s0 + u * (s1 - s0), d);
      if (map.legs(p.x, p.z).some((l) => Math.abs(l.d) < HALF_WIDTH + SHOULDER + 0.6) || map.wild.bare(p.x, p.z) || map.extraAt(s0 + u * (s1 - s0), d) > 0 || map.steadAt(p.x, p.z)?.k === 1) continue;
      ferns.push({ x: p.x, z: p.z, y: map.heightAt(p.x, p.z) + 0.08, k: 0.55 + ((n * 0.37) % 1) * 0.55, yaw: n % 6.28, kind: "oak", near: true });
    }
    stand(ferns, fern, farMat, 1);
    const back = trees.filter((t) => t.kind === "oak" && !(t.near && high));
    FAR_OAKS.forEach((kind, i) => stand(back.filter((_, n) => n % FAR_OAKS.length === i), far.cards[kind], far.mat, kind === "fir" ? 0.9 : 1.2));
    return { group, geos };
  };

  /** A wild oak is always the same kind of oak, in its picture and close up. */
  const oakOf = (t: Tree) => FAR_OAKS[Math.floor(t.yaw * 10) % FAR_OAKS.length];
  const oakSize = (kind: (typeof FAR_OAKS)[number]) => (kind === "fir" ? 0.9 : 1.2);

  /* ---- hills under it all, in squares */
  const buildTile = (tx: number, tz: number): Chunk => {
    const s = new Sheet();
    const N = TILE / GRID;
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const [x, z] = [(tx + i / N) * TILE, (tz + j / N) * TILE];
        const legs = map.legs(x, z);
        /* Behind the start there is no roadside strip to sink under. */
        const near = legs.reduce((m, l) => (l.s > 0 ? Math.min(m, Math.abs(l.d) - map.extraAt(l.s, l.d)) : m), 99);
        const h = map.heightAt(x, z);
        /* Kept below the roadside strip, which is drawn finer. */
        const y = h - (near < VERGE + 1.5 ? 0.5 + 3.2 * (1 - Math.max(0, near - 6) / (VERGE - 4)) : 0);
        const slope = Math.abs(map.hill(x + 8, z) - map.hill(x - 8, z)) / 16 + Math.abs(map.hill(x, z + 8) - map.hill(x, z - 8)) / 16;
        s.vert([x, y, z], x / 5, z / 5, tint(h / 640, 30, slope, map.wild.sandAt(x, z)));
      }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        s.idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
      }
    const g = s.build(T);
    const group = new T.Group();
    group.add(new T.Mesh(g, hillMat));
    const geos: Chunk["geos"] = [g];
    /* The forest beyond the roadside, as pictures. The few you walk up to get real bark from `closeWoods`. */
    const wild = map.wildIn(tx, tz);
    const tile: Chunk = { group, geos };
    plantAll(tile, wild.filter((t) => t.kind === "redwood"), far.cards.redwood, far.mat, 1);
    for (const kind of FAR_OAKS) plantAll(tile, wild.filter((t) => t.kind === "oak" && oakOf(t) === kind), far.cards[kind], far.mat, oakSize(kind));
    const inside = (p: { x: number; z: number }) => Math.floor(p.x / TILE) === tx && Math.floor(p.z / TILE) === tz;
    const water = new Sheet();
    const [deep, shallow]: RGB[] = [[0.03, 0.15, 0.2], [0.14, 0.36, 0.37]];
    for (const l of map.wild.lakes) {
      if (!inside(l)) continue;
      const mid = water.vert([l.x, l.y, l.z], l.x / 9, l.z / 9, deep);
      const round = l.r > 60 ? 84 : 28;
      const ring = (k: number, c: RGB) =>
        Array.from({ length: round + 1 }, (_, i) => {
          const a = (i / round) * 6.28318;
          const r = shoreOf(l, a) * k;
          return water.vert([l.x + Math.cos(a) * r, l.y, l.z + Math.sin(a) * r], (l.x + Math.cos(a) * r) / 9, (l.z + Math.sin(a) * r) / 9, c);
        });
      const [a, b] = [ring(l.r > 60 ? 0.9 : 0.72, deep), ring(1 + Math.min(0.04, 2 / l.r), shallow)];
      for (let i = 0; i < round; i++) water.idx.push(mid, a[i + 1], a[i], a[i], a[i + 1], b[i + 1], a[i], b[i + 1], b[i]);
    }
    for (const c of map.wild.creeks) {
      if (!inside(c.points[0])) continue;
      let before: number[] | null = null;
      let along = 0;
      /* Water never runs uphill: it shows from the top of the lake's rim, on the way down. */
      const tops = c.points.slice(0, 7).map((q) => map.heightAt(q.x, q.z));
      for (let i = tops.indexOf(Math.max(...tops)); i + 1 < c.points.length; i++)
        for (const t of [0, 0.25, 0.5, 0.75]) {
          const [p, q] = [c.points[i], c.points[i + 1]];
          const [x, z] = [p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t];
          /* Square to the way it bends here, so a sharp turn never folds the water over itself. */
          const o = c.points[Math.max(0, i - 1)];
          const a = t ? Math.atan2(q.z - p.z, q.x - p.x) : Math.atan2(q.z - o.z, q.x - o.x);
          const wide = CREEK_HALF * (0.85 + 0.2 * Math.sin(i * 1.7 + t));
          const row = [-1, -0.5, 0, 0.5, 1].map((k) => {
            const [vx, vz] = [x - Math.sin(a) * wide * k, z + Math.cos(a) * wide * k];
            /* Over any hump in the bed, so the ground never pokes through. */
            const bed = Math.max(...[[0, 0], [1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]].map(([ox, oz]) => map.heightAt(vx + ox, vz + oz)));
            return water.vert([vx, bed + 0.08, vz], k * 0.5, -along / 9, Math.abs(k) > 0.9 ? [0.3, 0.45, 0.44] : shallow);
          });
          if (before) for (const k of [0, 1, 2, 3]) water.idx.push(before[k], before[k + 1], row[k + 1], before[k], row[k + 1], row[k]);
          before = row;
          along += Math.hypot(q.x - p.x, q.z - p.z) / 4;
        }
    }
    if (water.idx.length) {
      const w = water.build(T);
      geos.push(w);
      group.add(new T.Mesh(w, waterMat));
    }
    return { group, geos };
  };

  const chunks = new Map<number, Chunk>();
  const tiles = new Map<string, Chunk>();
  const drop = (c: Chunk) => {
    root.remove(c.group);
    for (const g of c.geos) g.dispose();
  };
  const last = Math.ceil(map.length / CHUNK) - 1;
  /* Loaded to just past the fog, so nothing is seen to appear. */
  const AHEAD = high ? Math.ceil(4.5 * further()) : 3;
  /* ---- footpaths: worn earth on the ground, a sign where each leaves the road, and a bench at the top */
  const pathMat = own(solid(T, high, { map: dirtTex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  /** The ground as the squares draw it, in flat triangles, where that is higher than what the wheels feel. */
  const drawnAt = (x: number, z: number) => {
    const [i, j] = [Math.floor(x / GRID), Math.floor(z / GRID)];
    const [u, w] = [x / GRID - i, z / GRID - j];
    const at = (a: number, b: number) => map.heightAt((i + a) * GRID, (j + b) * GRID);
    const [right, below] = [at(1, 0), at(0, 1)];
    const flat = u + w < 1 ? at(0, 0) * (1 - u - w) + right * u + below * w : at(1, 1) * (u + w - 1) + right * (1 - w) + below * (1 - u);
    return Math.max(flat, map.heightAt(x, z));
  };
  const paths = map.trails.lines.map(({ name, line }, n) => {
    const group = trailside(T, { line, rest: map.rests[n], ground: map.heightAt, drawn: drawnAt, path: pathMat, plain: farMat, own, sign: (miles) => nameMat(copy.labs.ride.mountain.trails[name], miles) });
    root.add(group);
    return { group, mid: line[Math.floor(line.length / 2)], reach: line.length * 0.8 };
  });
  /* Full trees in place of the pictures you could touch. */
  const closeParts: [(t: Tree) => boolean, THREE.BufferGeometry, THREE.Material, number][] = [
    [(t) => t.kind === "redwood", trunk, kit.bark, 1],
    ...(high ? ([[(t) => t.kind === "redwood", lower, kit.leaves, 1]] as [(t: Tree) => boolean, THREE.BufferGeometry, THREE.Material, number][]) : []),
    ...FAR_OAKS.map((kind): [(t: Tree) => boolean, THREE.BufferGeometry, THREE.Material, number] => [(t) => t.kind === "oak" && oakOf(t) === kind, kit.parts[kind].bark, kit.bark, oakSize(kind)]),
  ];
  const CLOSE = 24;
  const closeWoods = closeParts.map(([is, g, m, size]) => {
    const mesh = own(new T.InstancedMesh(g, m, CLOSE));
    mesh.count = 0;
    mesh.frustumCulled = false;
    root.add(mesh);
    return { is, mesh, size };
  });
  let closeAt = "";
  const walkWoods = (x: number, z: number) => {
    const here = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    if (here === closeAt) return;
    closeAt = here;
    const near: Tree[] = [];
    const [i, j] = [Math.floor(x / TILE), Math.floor(z / TILE)];
    if (Math.abs(map.locate(x, z).d) > 50)
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (Math.hypot(Math.max(0, (i + a) * TILE - x, x - (i + a + 1) * TILE), Math.max(0, (j + b) * TILE - z, z - (j + b + 1) * TILE)) < 55) near.push(...map.wildIn(i + a, j + b).filter((t) => Math.hypot(t.x - x, t.z - z) < 55));
    near.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (const c of closeWoods) {
      const some = near.filter(c.is).slice(0, CLOSE);
      some.forEach((t, n) => c.mesh.setMatrixAt(n, seat(t, c.size)));
      c.mesh.count = some.length;
      c.mesh.visible = some.length > 0;
      c.mesh.instanceMatrix.needsUpdate = some.length > 0;
    }
  };

  const REACH = high ? 400 * further() : 290;
  /* A hairpin's other leg can be a long way off by road and still right there through the trees. */
  let beside = new Set<number>();
  let besideAt = "";
  /** Builds the nearest missing piece. One a frame, so a new stretch never stutters. */
  const stream = (x: number, z: number, all: boolean) => {
    const at = Math.floor((map.locate(x, z)?.s ?? 0) / CHUNK);
    const here = `${Math.floor(x / 24)},${Math.floor(z / 24)}`;
    if (here !== besideAt) [besideAt, beside] = [here, map.stretchesNear(x, z, high ? 400 * further() : 280, CHUNK)];
    const want: [number, () => void][] = [];
    for (const k of beside) if (k <= last && Math.abs(k - at) > AHEAD && !chunks.has(k)) want.push([200, () => (chunks.set(k, buildChunk(k)), root.add(chunks.get(k)!.group))]);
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
    for (const [k, c] of chunks) if (Math.abs(k - at) > AHEAD + 1 && !beside.has(k)) (drop(c), chunks.delete(k));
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
  /* The parked ones, in groups of half a mile so only those nearby are drawn. */
  const LAYBY = 800;
  const parkedKind = new Map<(typeof map.parked)[number], CarVariant>();
  const laybys = new Map<number, { group: THREE.Group; x: number; z: number }>();
  for (const at of new Set(map.parked.map((c) => Math.floor(c.s / LAYBY)))) {
    const here = map.parked.filter((c) => Math.floor(c.s / LAYBY) === at);
    const group = new T.Group();
    root.add(group);
    const lot = carKit.fleet(group, here.length, false, true);
    lot.begin();
    here.forEach((c, i) => parkedKind.set(c, PARKED[(at * 3 + i) % PARKED.length]));
    here.forEach((c, i) => lot.add({ variant: parkedKind.get(c)!, x: c.x, y: c.y, z: c.z, yaw: Math.PI / 2 - c.yaw, pitch: c.pitch, paint: new T.Color(CAR_PAINT[(at + i * 3) % CAR_PAINT.length]), spin: i }, null, true));
    lot.end();
    const mid = here[Math.floor(here.length / 2)];
    laybys.set(at, { group, x: mid.x, z: mid.z });
  }
  const paveTex = paint(256, 256, (g) => {
    g.fillStyle = "#46494c";
    g.fillRect(0, 0, 256, 256);
    speckle(g, 256, 256, 2600, ["rgba(255,255,255,.06)", "rgba(0,0,0,.15)", "rgba(150,140,120,.08)"], 2.2);
  });
  const paveMat = own(solid(T, high, { map: paveTex, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  paveMat.userData.wet = 1;
  const views = createViews(T, map, high, { root, own, sheet: () => new Sheet(), box: boxInto, pave: paveMat, plain: farMat, sign: nameMat, leaf: { brush: kit.parts.liveoak.leaves, fir: kit.parts.fir.leaves, trunk: kit.parts.fir.bark, leaves: kit.leaves, bark: kit.bark, far: { geo: far.cards.fir, mat: far.mat, height: kit.parts.fir.height } }, boulder, loaded: REACH });
  let density = 1;
  /** Which way along the road the rider is going: cars come from there. */
  let way: 1 | -1 = 1;
  let wasAt = 0;
  const town = createTown(T, map, high, { root, own, sheet: () => new Sheet(), box: boxInto, pave: paveMat, plain: farMat, paint });
  const cars = CARS.map((variant, id) => ({
    id, variant, paint: new T.Color(CAR_PAINT[id]), dir: -1 as 1 | -1, beam: 0, held: 0,
    /** How briskly this driver takes the road. */
    pace: 1, s: 220 + id * 95, speed: 9, spin: 0, brake: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, on: true,
  }));
  const pose = (c: (typeof cars)[number]) => {
    const p = map.pointAt(c.s, c.dir * (LANE + 0.1));
    /* Cars point along +x at yaw 0; the ride points along -z. */
    const yaw = Math.PI / 2 - p.yaw + (c.dir < 0 ? Math.PI : 0);
    Object.assign(c, { x: p.x, z: p.z, y: map.heightAt(p.x, p.z), yaw, pitch: Math.atan2(map.levelAt(c.s + 2) - map.levelAt(c.s - 2), 4) * c.dir });
  };
  /** The other people in the room, as places along the road, and the host's last word on the cars. */
  let others: { s: number; d: number }[] = [];
  let words: number[] | null = null;
  let wordAge = 0;
  const drive = (px: number, pz: number, dt: number) => {
    const me = map.locate(px, pz);
    if (!me) return;
    const moved = me.s - wasAt;
    if (Math.abs(moved) > 0.04 && Math.abs(moved) < 6 && Math.abs(me.d) < 12) way = moved > 0 ? 1 : -1;
    wasAt = me.s;
    cars.forEach((c, i) => {
      if (words) {
        const [dir, s10, speed10, held10] = words.slice(i * 4, i * 4 + 4);
        c.on = dir !== 0;
        if (!c.on) return;
        const speed = speed10 / 10;
        const off = s10 / 10 + speed * dir * wordAge - c.s;
        const roll = dir !== c.dir || Math.abs(off) > 14 ? off * dir : Math.max(0, speed * dt + (off * dir - speed * dt) * Math.min(1, dt * 4));
        Object.assign(c, { dir, s: c.s + roll * dir, brake: speed < c.speed - 0.1, speed, held: held10 / 10, beam: Math.max(0, c.beam - dt), spin: c.spin + Math.abs(roll) });
        pose(c);
        return;
      }
      c.on = i < Math.round(CARS.length * density);
      const gap = others.reduce((g, o) => (Math.abs(c.s - o.s) < Math.abs(g) ? c.s - o.s : g), c.s - me.s);
      if (Math.abs(gap) > 430) {
        /* Back in from round the bends ahead, always coming the other way. */
        const near = [me, ...others][i % (others.length + 1)];
        const s = near.s + way * (270 + Math.random() * 150);
        if (s > 30 && s < map.length - 30 && !others.some((o) => Math.abs(o.s - s) < 220) && Math.abs(me.s - s) > 220 && !cars.some((o) => o !== c && Math.abs(o.s - s) < 34)) Object.assign(c, { s, dir: -way, speed: 9, pace: 0.8 + Math.random() * 0.4 });
      }
      let want = c.pace * Math.min(11, map.bendSpeed(c.s + c.dir * 14), map.bendSpeed(c.s + c.dir * 4));
      const room = (s: number, len: number) => {
        const ahead = (s - c.s) * c.dir;
        if (ahead > 0 && ahead < 30) want = Math.min(want, Math.max(0, (ahead - len) * 0.6));
      };
      for (const o of cars) if (o !== c && o.on && o.dir === c.dir) room(o.s, 8);
      for (const o of [me, ...others]) if (Math.abs(o.d - c.dir * LANE) < 1.7) room(o.s, 6);
      c.beam = Math.max(0, c.beam - dt);
      c.held = Math.max(0, c.held - dt);
      if (c.held > 0) want = 0;
      const was = c.speed;
      c.speed += Math.max(-7 * dt, Math.min(2.4 * dt, want - c.speed));
      c.brake = c.speed < was - 0.5 * dt;
      c.s += c.speed * c.dir * dt;
      c.spin += c.speed * dt;
      if (c.s < 12) c.s = me.s + 500;
      if (c.s > map.length - 12 && c.dir > 0) c.s = me.s - 500;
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
  const ranges = own(createRanges(T, sky, { map: "mountain", small: !high, tall: 260, mist: 0.92 }));
  const leaves = own(createLeaves(T, root, !high));
  /** Fog near and far, here in the trees and out at a viewpoint. */
  let air = { near: 70, far: 390, openNear: 60, openFar: 900, color: new T.Color(), open: new T.Color() };
  let sees = 0;
  const clearAir = () => {
    const fog = scene.fog as THREE.Fog;
    fog.near = air.near + (air.openNear - air.near) * sees;
    fog.far = air.far + (air.openFar - air.far) * sees;
    fog.color.copy(air.color).lerp(air.open, sees * 0.7);
    /* Softer, lower mountains behind the forested ridges. */
    ranges.root.scale.y = 1 - 0.5 * sees;
  };
  const setDaylight = (time: TimeOfDay, rain = false) => {
    const [day, dusky, dawn] = [time !== "night", lowSun(time), time === "sunrise"];
    const g = skyCanvas.getContext("2d");
    const [top, low, haze, far, near] = day ? (rain ? ["#66727b", "#aab4b9", "#a3adb1", "#7f8c90", "#56645f"] : dawn ? ["#8294b0", "#e5c4ac", "#d3bdb2", "#a99da0", "#6d7773"] : dusky ? ["#392e59", "#bd87a0", "#967d96", "#695f78", "#444e51"] : ["#3f82c6", "#cfe0e6", "#bfd2d6", "#7f9ba4", "#47655a"]) : ["#010207", "#070a14", "#04060a", "#05070d", "#030508"];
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
      /* The far ridges fade into the haze instead of ending in a line. */
      const fade = g.createLinearGradient(0, 238, 0, 276);
      fade.addColorStop(0, `${haze}00`);
      fade.addColorStop(1, haze);
      g.fillStyle = fade;
      g.fillRect(0, 238, 1024, 274);
      skyTex.needsUpdate = true;
    }
    /* No street lamps out here: past the headlamp the forest closes in. */
    air = { near: day ? (rain ? 34 : dawn ? 24 : dusky ? 55 : 70) : 18, far: (day ? (dawn ? (high ? 260 : 190) : high ? 390 : 280) : 230) * further(), openNear: day ? (dawn ? 32 : 50) : 26, openFar: day ? (rain ? 640 : dawn ? 560 : dusky ? 740 : 880) : 560, color: new T.Color(haze), open: new T.Color(day ? (rain ? 0x8f9db0 : dawn ? 0xd7bdb5 : dusky ? 0xa6829d : 0xa4bbd8) : haze) };
    scene.fog = new T.Fog(new T.Color(haze).getHex(), air.near, air.far);
    clearAir();
    ranges.set(time, rain, new T.Color(haze).getHex());
    leaves.set(day, rain);
    carKit.setNight(!day);
    town.setNight(!day);
    steelMat.color.setHex(day ? 0xffffff : 0x7d8696);
  };
  setDaylight("day");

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
    const wide = (EDGE_AT + 0.75) * 2;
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
  const setLevel = (id: LevelId | null, deal = true) => {
    for (const g of arches) g.visible = id !== null;
    const [from, to] = spanOf(id ?? "full");
    way = 1;
    [from + 7, to].forEach((s, i) => {
      const p = map.pointAt(s);
      arches[i].position.set(p.x, map.heightAt(p.x, p.z), p.z);
      arches[i].rotation.y = -p.yaw;
    });
    /* Different cars in different places every attempt: some alone, some close together. The first
       stretch is always clear, so nobody meets one before the first bend. */
    if (!deal) return;
    let s = from + 150 + Math.random() * 90;
    for (const c of [...cars].sort(() => Math.random() - 0.5)) {
      Object.assign(c, { s, dir: -1, speed: 9, beam: 0, held: 0, pace: 0.8 + Math.random() * 0.4 });
      s += Math.random() < 0.3 ? 36 + Math.random() * 20 : 80 + Math.random() * 130;
    }
  };
  const spawn = startOf(map, o.level);
  setLevel(o.level);
  stream(spawn.x, spawn.z, true);
  let clock = Number.NaN;
  const line = Array.from({ length: Math.floor(map.length / 8) }, (_, i) => {
    const [a, b] = [map.pointAt(i * 8), map.pointAt((i + 1) * 8)];
    return { x1: a.x, z1: a.z, x2: b.x, z2: b.z };
  });
  for (const [a, r, b, q] of [[-6, -36, -6, 78], [65.7, 4, 65.7, 68], [-6, 68, 65.7, 68]]) {
    const [p, e] = [map.corner.at(a, r), map.corner.at(b, q)];
    line.push({ x1: p.x, z1: p.z, x2: e.x, z2: e.z });
  }
  const spurs = map.sides.map((r) => {
    const p = map.pointAt(r.s);
    return { x1: p.x, z1: p.z, x2: p.x + Math.sin(r.yaw) * 34, z2: p.z - Math.cos(r.yaw) * 34 };
  });
  /** A parked car as three rounds along its length. */
  const carsBeside: Obstacle[] = map.parked.flatMap((c) => [-1.5, 0, 1.5].map((k): Obstacle => ({ x: c.x + Math.sin(c.yaw) * k, z: c.z - Math.cos(c.yaw) * k, r: 0.86, kind: "prop", what: "car", h: c.y + 1.4 })));
  for (const p of map.lots.flatMap(map.lotThings)) carsBeside.push({ x: p.x, z: p.z, r: p.what === "bench" ? 0.7 : 0.25, kind: "prop", h: p.y + (p.what === "bench" ? 0.9 : 1.4) });
  carsBeside.push(...town.solids);
  const seats: Seat[] = [...map.lots.flatMap(map.lotThings).filter((p) => p.what === "bench"), ...map.rests.flatMap((p) => p ?? [])];
  /* What stands in a patch never changes, and a crash asks for it hundreds of times a frame. */
  const standingAs = new WeakMap<object, Obstacle[]>();
  const near = (x: number, z: number): Obstacle[] => {
    const list = map.standing(x, z);
    let trunks = standingAs.get(list);
    if (!trunks) {
      trunks = list.map((t): Obstacle => (t.kind === "rock" ? { x: t.x, z: t.z, r: map.trunkOf(t), kind: "prop", h: t.y + t.k * 0.7 } : { x: t.x, z: t.z, r: map.trunkOf(t), kind: "tree" }));
      standingAs.set(list, trunks);
    }
    const cars = carsBeside.filter((o) => Math.abs(o.x - x) < 12 && Math.abs(o.z - z) < 12);
    return cars.length ? [...cars, ...trunks] : trunks;
  };
  const b = map.bounds;
  const box = { x1: b.minX, z1: b.minZ, x2: b.maxX, z2: b.maxZ };
  return {
    map,
    setLevel,
    shine: reflectors.aim,
    beam: (id) => cars[id] && (cars[id].beam = 1),
    /* A driver who hits a bike, or is hit by one, brings the car to a stop. */
    ram: (id, _x, _z, _dx, _dz, _speed, roll = 0) => {
      if (!cars[id]) return false;
      Object.assign(cars[id], { speed: cars[id].speed * roll, held: 6 });
      return true;
    },
    spawn,
    activeChunks: 1,
    totalChunks: last + 1,
    trafficCounts: { cyclists: 0, cars: CARS.length },
    crowd: (list) => {
      others = list.flatMap((o) => map.locate(o.x, o.z) ?? []);
    },
    share: () => cars.flatMap((c) => (c.on ? [c.dir, Math.round(c.s * 10), Math.round(c.speed * 10), Math.ceil(c.held * 10)] : [0, 0, 0, 0])),
    follow: (list, age) => void ([words, wordAge] = [list, age]),
    roadCars: () => cars.filter((c) => c.on),
    roadHalf: HALF_WIDTH,
    bounds: b,
    ramps: [],
    obstacles: [],
    update(x, z, now) {
      const dt = Number.isNaN(clock) ? 0 : Math.min(0.1, Math.max(0, now - clock));
      clock = now;
      const y = map.levelAt(map.locate(x, z)?.s ?? 0);
      sky.position.set(x, y, z);
      leaves.step(x, y, z, now);
      /* A jump to the other end of the road has nothing around it yet. */
      stream(x, z, !chunks.has(Math.min(last, Math.max(0, Math.floor((map.locate(x, z)?.s ?? 0) / CHUNK)))));
      drive(x, z, dt);
      const open = views.step(x, z);
      town.step(x, z);
      walkWoods(x, z);
      for (const p of paths) p.group.visible = Math.hypot(p.mid.x - x, p.mid.z - z) < p.reach + REACH;
      if (open !== sees) (sees = open), clearAir();
      for (const l of laybys.values()) l.group.visible = Math.hypot(l.x - x, l.z - z) < LAYBY * 0.6 + 300;
      waterClock.value = now;
      rippleTex.offset.set(now * 0.02, now * 0.05);
    },
    collides: (x, z, r) => map.collides(x, z, r),
    roofAt: (x, z) => map.roofAt(x, z),
    roadNear: (x, z) => map.roadNear(x, z),
    seatsNear: (x, z, r) => seatsWithin(seats, x, z, r),
    inWater: (x, z) => map.inWater(x, z),
    outOfBounds: map.outOfBounds,
    heightAt: (x, z) => map.heightAt(x, z),
    surfaceAt: (x, z) => map.surfaceAt(x, z),
    sampleMinimap: () => ({ roads: line, bridges: spurs, tunnels: [], intersections: [], lots: [], mounds: [], water: box, bounds: box }),
    obstaclesNear: (x, z, r) => near(x, z).filter((t) => Math.abs(t.x - x) < r + t.r && Math.abs(t.z - z) < r + t.r),
    parkedNear: (x, z) => map.parked.flatMap((c, i) => (Math.hypot(c.x - x, c.z - z) < 6 ? [{ key: `p${i}`, variant: parkedKind.get(c)!, x: c.x, y: c.y, z: c.z, ax: Math.sin(c.yaw), az: -Math.cos(c.yaw) }] : [])),
    trafficNear: (x, z, r): TrafficNear[] =>
      cars
        .filter((c) => c.on && Math.hypot(c.x - x, c.z - z) < r + 3)
        .map((c) => {
          const spec = CAR_SPEC[c.variant];
          /* Same frame as the city's traffic: yaw turns x toward z. */
          const yaw = -c.yaw;
          return { id: c.id, kind: "car", variant: c.variant, x: c.x, y: c.y, z: c.z, yaw, speed: c.speed, radius: spec.wid / 2, halfLen: Math.max(0, spec.len / 2 - spec.wid / 2), vx: Math.cos(yaw) * c.speed, vz: Math.sin(yaw) * c.speed };
        }),
    bringTraffic(x, z, n) {
      const me = map.locate(x, z);
      if (!me || words) return 0;
      let came = 0;
      for (const c of cars.filter((q) => q.on).sort((a, b) => Math.abs(b.s - me.s) - Math.abs(a.s - me.s))) {
        if (came >= n || Math.abs(c.s - me.s) < 110) break;
        for (let far = 34; far < 110; far += 12) {
          const s = me.s + way * far * (came % 3 === 2 ? -1 : 1);
          if (s < 30 || s > map.length - 30 || cars.some((o) => o !== c && Math.abs(o.s - s) < 11)) continue;
          Object.assign(c, { s, dir: came % 2 ? way : -way, speed: 9, held: 0 });
          pose(c);
          came++;
          break;
        }
      }
      return came;
    },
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
