import type * as THREE from "three";
import { RIVER_HALF, RIVERS } from "./river";
import { detailNow } from "../detail";
import { boulderGeometry } from "../ranges";
import { landscape, solid } from "../terrain";
import { bush, createTreeKit, type TreeKind } from "../trees";
import { bend, lifted } from "./layout";
import { createTrails } from "../trails";
import { onOverlook, SHELF, shelfAt } from "./overlooks";

type Three = typeof import("three");

/** The hillside repeats after this many metres. */
export const TILE = 1200;

/* Noise that meets itself after one tile, so the end of one is the start of the next. */
const hash = (i: number, j: number) => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const wrap = (x: number, z: number, cell: number, seed: number) => {
  const n = Math.round(TILE / cell);
  const [u, v] = [x / cell, (z / TILE) * n];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [u - i, v - j].map((t) => t * t * (3 - 2 * t));
  const at = (p: number, q: number) => hash(p + seed, ((q % n) + n) % n);
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
};
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Where the rock wall starts, in metres from the edge of the road. */
export const WALL = 408;
/** The wall stands in ribs and gullies, not in one smooth face. */
const wallAt = (z: number) => WALL + 24 * (wrap(0, z, 150, 17) - 0.5) + 15 * Math.abs(wrap(0, z, 48, 29) * 2 - 1);
/** Height of the hill `out` metres from the edge of the road: a cut bank, then long spurs with gullies between them. */
export const landHeight = (out: number, z: number): number => {
  if (out < 2.5) return -0.05;
  const spur = 1 - Math.abs(wrap(out * 0.35, z, 200, 3) * 2 - 1);
  const fold = 1 - Math.abs(wrap(out * 0.6, z, 75, 11) * 2 - 1);
  const bank = 5.5 * smooth(3, 13, out) * (0.45 + 0.9 * wrap(0, z, 100, 7));
  const slope = Math.max(0, out - 11) ** 1.04 * (0.3 + 0.34 * spur + 0.12 * fold);
  /* Far enough inland the hill stands up into a wall of rock, and that is where this coast ends. */
  const wall = out < 380 ? 0 : smooth(wallAt(z) - 14, wallAt(z) + 26, out) * (110 + 130 * wrap(0, z, 100, 19));
  return wall + bank + slope + (wrap(out, z, 24, 5) - 0.5) * Math.min(5, out * 0.12) + (wrap(out, z, 8, 9) - 0.5) * Math.min(1.2, out * 0.05);
};

/* A narrow, half forgotten dirt trail cut into the cliff, leading gently down from the shoulder and flaring out onto the beach. It repeats with the tile. */
export const TRAIL = { over: 0.4, t: 46, y: -0.108, run: 22 - 0.4, along: 210 - 46, half: 2.1, flare: 1.8, blend: 7.5, bottom: -26.02, end: 34 };
/* The beach profile past the cliff foot, in world height: the apron of the trail lies on it. */
const BEACH_ROWS: [number, number][] = [[0, -0.06], [6, -0.5], [14, -1.7], [24, -2.7], [48, -3.7]];
const apronY = (out: number) => {
  const x = Math.min(48, Math.max(0, out));
  const i = Math.max(1, BEACH_ROWS.findIndex((b) => b[0] >= x));
  const [[x0, y0], [x1, y1]] = [BEACH_ROWS[i - 1], BEACH_ROWS[i]];
  return -26 + y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) + 0.03;
};
/* World height of the sand and sea bed past the cliff foot, with the slope the ride uses under open water. */
const sandFloor = (over: number) => (over <= 22 ? apronY(0) : over <= 70 ? apronY(over - 22) : apronY(48) - (over - 70) * 0.11);
/** How much the trail shapes the cliff at (`over`, `z`): 1 on the track, 0 on the untouched cliff, and the track's own height there. */
export const cliffTrail = (over: number, z: number): { w: number; y: number } => {
  if (over < TRAIL.over || over > TRAIL.end) return { w: 0, y: 0 };
  const t = ((-z % TILE) + TILE) % TILE;
  let dt = t - TRAIL.t;
  if (dt > TILE / 2) dt -= TILE;
  if (dt < -TILE / 2) dt += TILE;
  const len2 = TRAIL.run * TRAIL.run + TRAIL.along * TRAIL.along;
  const u = Math.min(1, Math.max(0, ((over - TRAIL.over) * TRAIL.run + dt * TRAIL.along) / len2));
  const dist = Math.hypot(over - (TRAIL.over + TRAIL.run * u), dt - TRAIL.along * u);
  /* The track widens into an apron where it meets the sand. */
  const half = TRAIL.half + TRAIL.flare * smooth(0.82, 1, u);
  /* The apron fades out along the sand too, so its end is no slab edge. */
  const w = (1 - smooth(half, half + TRAIL.blend, dist)) * (u >= 1 ? 1 - smooth(TRAIL.end - 9, TRAIL.end, over) : 1);
  if (w <= 0) return { w: 0, y: 0 };
  /* The fall eases in from the shoulder and flattens out at the beach, so neither end has a sharp kink.
     From the cliff foot on it lies just above the sand, following the same beach profile all the way
     down, so it never stands proud of the beach. */
  const fall = u * u * (3 - 2 * u);
  const y = u < 1 ? TRAIL.y + (TRAIL.bottom - TRAIL.y) * fall : apronY(over - 22);
  return { w, y };
};
/** Height of the sea cliff `over` metres past the ocean edge of the road, down to where the beach takes over. */
export const cliffHeight = (seaward: number, z: number): number => {
  /* Beside a parking lot the cliff stands farther out, and falls to the same beach in less room. */
  const shelf = SHELF * shelfAt(z);
  const over = seaward >= 22 ? seaward : (Math.max(0, seaward - shelf) * 22) / (22 - shelf);
  /* The shoulder rounds over into the cliff face instead of breaking on a hard lip. */
  const past = Math.max(0, over - 2.4);
  const k = smooth(2.4, 6.2, over);
  const rock =
    -0.06 - over * 0.12 - past * 1.45 * k +
    ((wrap(over, z, 30, 51) - 0.5) * Math.min(8, past * 1.1) + (wrap(over, z, 8, 55) - 0.5) * Math.min(1.6, past * 0.3)) * k;
  /* At the foot the rock stops just under the sand and sea bed instead of plunging into the void:
     the cliff mesh hugs the beach all the way out, so no gap opens at the bottom of the cliff. */
  const base = Math.max(rock, over > 17 ? sandFloor(over) - 0.06 : -Infinity);
  const tr = cliffTrail(seaward, z);
  return tr.w > 0 ? base + (tr.y - base) * tr.w : base;
};

/**
 * The land side of the coast road: steep chaparral like Big Sur's, golden where the grass has dried
 * and red where the bank is cut, with brush, cypress and firs. One stretch is built once and laid
 * end to end around the rider, so a four mile road costs no more than the part in sight.
 */
/** Ground kept clear on the hill side for buildings and fields: middle and half length along each tile, and how far out from the road's edge. */
const CLEAR: [t: number, half: number, out: number][] = [[330, 31, 46], [1010, 31, 46], [170, 11, 14], [520, 11, 14], [690, 11, 14], [26, 62, 14], [820, 94, 14]];
const cleared = (out: number, z: number, pad = 0): boolean => {
  const t = ((-z % TILE) + TILE) % TILE;
  return CLEAR.some(([m, half, to]) => out < to + pad && Math.abs(((t - m + TILE * 1.5) % TILE) - TILE / 2) < half + pad);
};

/**
 * Two footpaths on every tile, each climbing away from the road at a walker's pace, turning once, and ending at a bench over the sea.
 * `out` is metres from the edge of the road and `t` metres along the tile.
 */
const climb = (from: number, turn: number, back: number, grade: number) => {
  const points: { out: number; t: number }[] = [{ out: 2, t: from }];
  let out = 5;
  let t = from;
  let goal = landHeight(5, -from);
  for (const to of [turn, back])
    for (const way = Math.sign(to - t); (to - t) * way > 0; ) {
      t += way * 9;
      goal += grade * 9;
      let best = out;
      for (let d = -3; d <= 8; d += 0.5) if (out + d > 4 && Math.abs(landHeight(out + d, -t) - goal) < Math.abs(landHeight(best, -t) - goal)) best = out + d;
      /* Round the turn it has to get clear of the way up. */
      out = best;
      points.push({ out, t });
    }
  return points;
};
export const COAST_TRAILS = [climb(395, 655, 430, 0.17), climb(1050, 1185, 900, 0.17)];
const walked = createTrails(COAST_TRAILS.map((line, name) => ({ name, points: line.map((p) => [p.out, p.t] as const) })));
/** On the hill side: how far the nearest footpath is, up to about 12 m. */
export const pathGap = (out: number, z: number): number => walked.gap(out, ((-z % TILE) + TILE) % TILE);
const tops = COAST_TRAILS.map((l) => l[l.length - 1]);
/** How tall something may stand at a spot before it blocks the view from a bench. */
const viewOver = (out: number, z: number): number => {
  const t = ((-z % TILE) + TILE) % TILE;
  const top = tops.find((p) => out < p.out + 3 && Math.abs(t - p.t) < 9 + (p.out - out) * 0.7);
  return top ? landHeight(top.out, -top.t) + 0.5 - landHeight(out, z) : Infinity;
};

export function createLand(T: Three, root: THREE.Object3D, o: { edge: number; small: boolean; rand: () => number }) {
  const { edge, small, rand } = o;
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  const cols = [0, 1.4, 2.6, 4, 6, 8.5, 11.5, 15, 19, 24, 30, 37, 45, 54, 65, 78, 93, 111, 132, 157, 186, 220, 262, 300, 345, 380, 394, 406, 417, 428, 440, 462, 520];
  const drops = small ? [0, 0.8, 1.7, 2.6, 3.6, 4.6, 5.6, 6.8, 8, 9.4, 11, 12.6, 14.4, 16.4, 18.6, 21, 24, 27, 30, 34] : [0, 0.8, 1.7, 2.6, 3.6, 4.6, 5.6, 6.8, 8, 9.4, 11, 12.6, 14.4, 16.4, 18.6, 21, 22.6, 24.5, 26.5, 28.5, 31, 34, 37, 45, 54, 65, 78, 93, 111, 132, 157, 186, 220, 262];
  const step = small ? 10 : 4;
  /** A tile is laid in pieces short enough for the camera to skip the ones behind it. */
  const PIECES = 4;
  const long = TILE / PIECES;
  const mat = own(landscape(T, solid(T, !small, { vertexColors: true }), { dry: 0xb39a55, soil: 0x9a5f3c, rock: 0x94775b, dryness: 0.44, bare: 0.3, bump: 1.2, crag: edge + 328 }));
  mat.userData.wet = 0.15;
  const kit = own(createTreeKit(T));
  const [scrub, straw, red, moss, iceplant, stone] = [0x45592f, 0x8c8449, 0x8a5b3f, 0x5f7335, 0x7d7a3a, 0xa8977d].map((c) => new T.Color(c));
  const soil = new T.Color(0x7a5a38);
  const trailDirt = new T.Color(0xd9c194);
  const c = new T.Color();
  /* Inland rock is grayer than the cliffs the sea cuts. */
  const wallGray = new T.Color(0.7, 0.84, 1.02);
  const build = (n: number) => {
    const g = new T.Group();
    const [pos, col, idx]: number[][] = [[], [], []];
    const rows = Math.round(long / step);
    for (let k = 0; k <= rows; k++) {
      const z = -(n * long + (k / rows) * long);
      cols.forEach((out, i) => {
        pos.push(-edge - out + bend(z), lifted(landHeight(out, z), z), z + n * long);
        const patch = wrap(out, z, 40, 21) * 0.6 + wrap(out, z, 15, 25) * 0.4;
        c.copy(scrub).lerp(moss, smooth(0.4, 0.75, patch)).lerp(straw, smooth(0.62, 0.8, wrap(out, z, 60, 33)) * 0.85);
        if (out > 12 && cleared(out, z)) c.lerp(soil, 0.85);
        else if (out < 12 && out > 2.5) c.lerp(red, 0.75 * smooth(0.3, 0.6, wrap(out, z, 30, 41)));
        if (out <= 2.6) c.lerp(red, 0.5).multiplyScalar(1.15);
        if (out > 380) c.lerp(stone, smooth(385, 415, out) * (0.72 + 0.28 * wrap(out * 2, z, 30, 23))).multiplyScalar(0.86 + 0.14 * Math.sin(landHeight(out, z) * 0.35)).multiply(wallGray);
        col.push(c.r, c.g, c.b);
        if (k && i) {
          const a = k * cols.length + i;
          idx.push(a - 1, a, a - cols.length - 1, a, a - cols.length, a - cols.length - 1);
        }
      });
    }
    const seen = pos.length / 3;
    for (let k = 0; k <= rows; k++) {
      const z = -(n * long + (k / rows) * long);
      drops.forEach((over, i) => {
        pos.push(edge + over + bend(z), lifted(cliffHeight(over, z), z), z + n * long);
        c.copy(scrub).lerp(straw, wrap(over, z, 40, 61) * 0.7).lerp(red, over > 3 ? 0.35 : 0.1);
        /* Ice plant spilling over the lip, bare rock ribs below it, and layers of paler stone further down. */
        c.lerp(iceplant, (over > 0.8 && over < 9 ? 0.75 : 0) * smooth(0.52, 0.68, wrap(over, z, 24, 71)));
        if (over > 4) c.lerp(stone, 0.85 * smooth(0.46, 0.66, wrap(over * 0.5, z, 15, 75))).multiplyScalar(0.9 + 0.16 * Math.sin(cliffHeight(over, z) * 2.1));
        /* Green on the cut beside the trail, and pale worn earth down the middle of it. */
        const tr = cliffTrail(over, z);
        if (tr.w > 0.02) c.lerp(iceplant, 0.5 * smooth(0, 0.3, tr.w) * wrap(over, z, 15, 91));
        if (tr.w > 0.55) c.lerp(trailDirt, smooth(0.7, 0.97, tr.w));
        col.push(c.r, c.g, c.b);
        if (k && i) {
          const a = seen + k * drops.length + i;
          idx.push(a - 1, a - drops.length - 1, a, a, a - drops.length - 1, a - drops.length);
        }
      });
    }
    const geo = own(new T.BufferGeometry());
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(new T.Mesh(geo, mat));
    return g;
  };
  /** Height of the ground exactly as it is drawn, for whatever falls on it. Level between the two edges. */
  const heightAt = (x: number, z: number): number => {
    const out = Math.abs(x) - edge;
    if (out <= 0) return 0;
    const [list, up] = x < 0 ? ([cols, landHeight] as const) : ([drops, cliffHeight] as const);
    const i = Math.max(1, list.findIndex((c) => c >= out));
    if (out >= list[list.length - 1]) return up(out, z);
    const k = Math.floor(-z / step);
    const [u, w] = [(out - list[i - 1]) / (list[i] - list[i - 1]), -z / step - k];
    const at = (row: number, col: number) => up(list[col], -row * step);
    const [near, far] = [at(k, i - 1), at(k + 1, i)];
    if (w >= u) {
      const c = at(k + 1, i - 1);
      return near + (c - near) * w + (far - c) * u;
    }
    const c = at(k, i);
    return near + (c - near) * u + (far - c) * w;
  };
  const pieces = Array.from({ length: PIECES }, (_, n) => build(n));
  /* Each piece worked out its light alone, so share it along the joins or the hillside shows a hard line there. */
  const faces = pieces.map((g) => (g.children[0] as THREE.Mesh).geometry.attributes.normal);
  const last = Math.round(long / step);
  faces.forEach((here, n) => {
    const next = faces[(n + 1) % PIECES];
    let from = 0;
    for (const wide of [cols.length, drops.length]) {
      for (let i = 0; i < wide; i++) {
        const [a, b] = [from + last * wide + i, from + i];
        const sum = new T.Vector3(here.getX(a) + next.getX(b), here.getY(a) + next.getY(b), here.getZ(a) + next.getZ(b)).normalize();
        here.setXYZ(a, sum.x, sum.y, sum.z);
        next.setXYZ(b, sum.x, sum.y, sum.z);
      }
      from += (last + 1) * wide;
    }
  });

  /* ---- what grows on it */
  const obj = new T.Object3D();
  const spot = (from: number, to: number, lean = 1) => {
    const out = from + rand() ** lean * (to - from);
    const z = -rand() * long;
    return { out, z };
  };
  /* Smaller than this share of its distance and a plant is left out. */
  const least = { low: 0.006, medium: 0.0045, high: 0.003, ultra: 0.0016 }[detailNow()];
  const plant = (parts: [THREE.BufferGeometry, THREE.Material][], count: number, where: () => { out: number; z: number }, size: (out: number) => [number, number], tint: number[], sink = 0.15, shade = false) =>
    pieces.forEach((g, n) => {
      const at: THREE.Matrix4[] = [];
      for (let i = 0; i < count; i++) {
        let p = where();
        /* Nothing grows on the dirt trail: try a few other spots, or leave this one bare. */
        for (let tries = 0; p.out < 0 && cliffTrail(-p.out - across, p.z - n * long).w > 0.6 && tries < 6; tries++) p = where();
        if (p.out < 0 && cliffTrail(-p.out - across, p.z - n * long).w > 0.6) continue;
        /* Nor in a field or through a house. */
        for (let tries = 0; p.out > 0 && cleared(p.out, p.z - n * long) && tries < 8; tries++) p = where();
        if (p.out > 0 && (cleared(p.out, p.z - n * long) || pathGap(p.out, p.z - n * long) < 2.2 || viewOver(p.out, p.z - n * long) < 6)) continue;
        /* Nor on an overlook, or close enough to one to hang over it. */
        if (p.out < 0 && onOverlook(-p.out - edge, p.z - n * long, 1.6)) continue;
        const [s, tall] = size(p.out);
        const y = p.out < 0 ? cliffHeight(-p.out - across, p.z - n * long) : landHeight(p.out, p.z - n * long);
        obj.position.set(-edge - p.out + bend(p.z - n * long), lifted(y, p.z - n * long) - sink * s, p.z);
        obj.rotation.set(0, rand() * 6.283, 0);
        obj.scale.set(s, s * tall, s);
        obj.updateMatrix();
        at.push(obj.matrix.clone());
      }
      for (const [geo, m] of parts) {
        const mesh = own(new T.InstancedMesh(geo, m, at.length));
        at.forEach((q, i) => {
          mesh.setMatrixAt(i, q);
          mesh.setColorAt(i, c.setHex(tint[i % tint.length]).multiplyScalar(0.85 + ((i * 7) % 10) * 0.03));
        });
        mesh.computeBoundingSphere();
        if (!shade) mesh.userData.noShade = true;
        mesh.userData.reach = (geo.boundingSphere?.radius ?? 1) * Math.max(...at.map((q) => q.getMaxScaleOnAxis())) / least;
        g.add(mesh);
      }
    });
  /** The seaward edge, where `out` is negative: past the rail and over the lip. */
  const across = edge * 2;
  const seaward = () => ({ out: -(across + 1 + rand() ** 1.5 * 19), z: -rand() * long });
  const green = [0xe4efc4, 0xc6d79c, 0xf4ecb0, 0xb9cba0, 0xd9c98a];
  const sage = [0xc9d2bd, 0xe6dfae, 0xb4c2a6];
  const brush = [own(bush(T, 3, small ? 9 : 15, 1)), own(bush(T, 8, small ? 9 : 14, 0))];
  const k = small ? 0.4 : 1;
  plant([[brush[0], kit.leaves]], Math.round(230 * k), () => spot(3.5, 62, 1.5), (out) => [0.8 + rand() * 1 + out * 0.012, 0.8 + rand() * 0.4], green);
  plant([[brush[1], kit.leaves]], Math.round(130 * k), () => spot(3.2, 50, 1.5), (out) => [0.7 + rand() * 0.9 + out * 0.012, 0.75 + rand() * 0.4], sage);
  plant([[brush[0], kit.leaves]], Math.round(110 * k), seaward, () => [0.5 + rand() * 0.8, 0.7], green);
  plant([[brush[1], kit.leaves]], Math.round(60 * k), seaward, () => [0.5 + rand() * 0.7, 0.6], sage);
  /* The ocean side up close: more brush, rocks breaking through, and a few cypress leaning over the edge. */
  const lip = (from: number, to: number) => () => ({ out: -(across + from + rand() ** 1.4 * (to - from)), z: -rand() * long });
  plant([[brush[0], kit.leaves]], Math.round(130 * k), lip(1.2, 9), () => [0.35 + rand() * 0.55, 0.65], [0xa9b45c, 0xc4b860, 0xd8875a, 0x8fa552], 0.2);
  plant([[own(boulderGeometry(T)), own(new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }))]], Math.round(90 * k), lip(1.4, 24), () => [0.25 + rand() ** 2 * 1.9, 0.85], [0xb7a68c, 0x9a8871, 0xc6b595, 0x857462], 0.35);
  plant([[kit.parts.cypress.bark, kit.bark], [kit.parts.cypress.leaves, kit.leaves]], Math.max(1, Math.round(4 * k)), lip(3, 9), () => [0.6 + rand() * 0.35, 0.8 + rand() * 0.2], [0xffffff, 0xe6f0d0, 0xd2e4c4], 0.12, true);
  /* Up beside the footpaths too, where somebody on foot stands right next to it. */
  plant([[brush[0], kit.leaves]], Math.round(210 * k), () => spot(55, 165), () => [1.3 + rand() * 1.7, 0.7 + rand() * 0.3], green);
  /* Past those the same brush is only a rounded lump. */
  const lump = own(new T.IcosahedronGeometry(1, 1));
  const lumpMat = own(new T.MeshLambertMaterial({ color: 0xffffff, flatShading: false }));
  plant([[lump, lumpMat]], Math.round(420 * k), () => spot(160, 330), () => [1.4 + rand() * 2.6, 0.6 + rand() * 0.3], [0x3c5029, 0x4d6433, 0x6d7440, 0x33482a, 0x837d45], 0.2);
  /* ---- forest with distance detail. Trees by the road are the full tree close up and a picture of the
     same tree, same size, farther off. The forest up on the hill is never close, so it is all pictures.
     Each tree always uses its nearest copy along the repeating tile. */
  const KINDS: TreeKind[] = ["fir", "redwood", "liveoak", "cypress", "madrone"];
  /* How tall the hill trees stand, in metres, for the first four kinds. */
  const spans: [number, number][] = [[32, 50], [42, 63], [18, 29], [17, 27]];
  const pictures = kit.pictures(Object.fromEntries(KINDS.map((n) => [n, { bark: kit.parts[n].bark, leaves: [kit.parts[n].leaves] }])) as Record<TreeKind, { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry[] }>);
  const cardTints = [0xdbe6bd, 0xc8d8ae, 0xe6dcae, 0xbdd0a0, 0xd2e0c0];
  const kitTints = [0xffffff, 0xe6f0d0, 0xf6e6b8, 0xd2e4c4];
  type Tree = { out: number; x: number; z0: number; yaw: number; s: number; sy: number; sink: number; near: boolean; kind: TreeKind; tier: number; slot: number; lastZ: number };
  type Bucket = { meshes: THREE.InstancedMesh[]; free: number[]; tints: THREE.Color[] | null };
  const ZERO = new T.Matrix4().makeScale(0, 0, 0);
  const treeGroup = new T.Group();
  root.add(treeGroup);
  const makeTreeMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number) => {
    const m = own(new T.InstancedMesh(geo, mat, Math.max(1, cap)));
    for (let i = 0; i < m.count; i++) m.setMatrixAt(i, ZERO);
    m.frustumCulled = false;
    m.userData.noShade = true;
    treeGroup.add(m);
    return m;
  };
  const makeBucket = (meshes: THREE.InstancedMesh[], cap: number, tints: number[] | null = null): Bucket => ({
    meshes,
    free: Array.from({ length: cap }, (_, i) => cap - 1 - i),
    tints: tints ? tints.map((c) => new T.Color(c)) : null,
  });
  /* Close: the full tree kit, a free place kept for each kind of tree. */
  const c4 = new T.Color();
  const nearBuckets: Record<string, Bucket> = {};
  const farBuckets: Record<string, Bucket> = {};
  for (const kind of KINDS) {
    const cap = small ? 12 : 32;
    nearBuckets[kind] = makeBucket([makeTreeMesh(kit.parts[kind].bark, kit.bark, cap), makeTreeMesh(kit.parts[kind].leaves, kit.leaves, cap)], cap, kitTints);
    const many = Math.round((kind === "madrone" ? 70 : 1100) * k) + 2;
    const mesh = makeTreeMesh(pictures.cards[kind], pictures.mat, many);
    mesh.setColorAt(0, c4);
    farBuckets[kind] = makeBucket([mesh], many, cardTints);
    /* The same forest again one tile up and one tile down the road, or the hills would run out of trees 600 m off. */
    for (const way of [-1, 1]) {
      const twin = own(new T.InstancedMesh(pictures.cards[kind], pictures.mat, many));
      twin.instanceMatrix = mesh.instanceMatrix;
      twin.instanceColor = mesh.instanceColor;
      twin.position.z = way * TILE;
      twin.frustumCulled = false;
      twin.userData.noShade = true;
      treeGroup.add(twin);
    }
  }
  const trees: Tree[] = [];
  const free = (out: number, tall: number): number => {
    let z = rand() * TILE;
    for (let n = 0; n < 14 && (cleared(out, z, 2.5) || pathGap(out, z) < 2.4 || viewOver(out, z) < tall); n++) z = rand() * TILE;
    return z;
  };
  const addTree = (out: number, kind: TreeKind, near: boolean, s: number, sy: number, sink: number) =>
    trees.push({ out, x: -edge - out, z0: free(out, kit.parts[kind].height * s * sy), yaw: rand() * 6.283, s, sy, sink, near, kind, tier: -1, slot: -1, lastZ: NaN });
  /* Near the road: the kit's own species, as before. */
  for (const [kind, count, from, to, s0] of [
    ["cypress", 88, 7, 42, 1.15],
    ["liveoak", 88, 9, 62, 1.05],
    ["fir", 80, 20, 95, 1],
    ["madrone", 60, 8, 52, 1],
    ["redwood", 64, 34, 105, 1],
  ] as [TreeKind, number, number, number, number][]) {
    for (let i = 0, n = Math.max(2, Math.round(count * k)); i < n; i++)
      addTree(from + rand() ** 1.3 * (to - from), kind, true, s0 * (0.75 + rand() * 0.5), 0.9 + rand() * 0.25, 0.1);
  }
  /* The forest that climbs the hills: four kinds of picture. */
  for (let v = 0; v < 4; v++) {
    const [lo, hi] = spans[v];
    for (let i = 0, n = Math.round(1000 * k); i < n; i++) addTree(100 + rand() ** 1.15 * 285, KINDS[v], false, (lo + rand() * (hi - lo)) / kit.parts[KINDS[v]].height, 1, 0.28);
  }
  const NEAR_D = small ? 45 : 75;
  const m4 = new T.Matrix4();
  const q4 = new T.Quaternion();
  const e4 = new T.Euler();
  const p4 = new T.Vector3();
  const s4 = new T.Vector3();
  const bucketOf = (t: Tree, tier: number) => (tier === 0 ? nearBuckets : farBuckets)[t.kind];
  const release = (t: Tree, tier: number) => {
    if (t.slot < 0) return;
    const b = bucketOf(t, tier);
    for (const mesh of b.meshes) {
      mesh.setMatrixAt(t.slot, ZERO);
      mesh.instanceMatrix.addUpdateRange(t.slot * 16, 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
    b.free.push(t.slot);
    t.slot = -1;
  };
  const acquire = (t: Tree, tier: number): boolean => {
    const b = bucketOf(t, tier);
    const slot = b.free.pop();
    if (slot === undefined) return false;
    t.slot = slot;
    if (b.tints) {
      const tint = b.tints[(slot * 7 + Math.floor(t.z0)) % b.tints.length];
      for (const mesh of b.meshes) {
        c4.copy(tint);
        mesh.setColorAt(slot, c4);
        mesh.instanceColor?.addUpdateRange(slot * 3, 3);
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    return true;
  };
  const writeTree = (t: Tree, z: number) => {
    if (t.slot < 0) return;
    p4.set(t.x + bend(z), lifted(landHeight(t.out, z), z) - t.sink * t.s, z);
    q4.setFromEuler(e4.set(0, t.yaw, 0));
    s4.set(t.s, t.s * t.sy, t.s);
    m4.compose(p4, q4, s4);
    for (const mesh of bucketOf(t, t.tier).meshes) {
      mesh.setMatrixAt(t.slot, m4);
      mesh.instanceMatrix.addUpdateRange(t.slot * 16, 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
    t.lastZ = z;
  };
  /** Pick each tree's nearest repeating copy and its level of detail for where the camera is now. */
  const stepTrees = (camX: number, camZ: number) => {
    for (const t of trees) {
      let z = t.z0 - Math.round((t.z0 - camZ) / TILE) * TILE;
      /* None stands in a river: those move over to its bank. */
      if (t.out < 125) for (const r of RIVERS) if (Math.abs(z - r.z) < RIVER_HALF + 5) z += Math.sign(z - r.z || 1) * (RIVER_HALF + 7);
      const dx = t.x - camX;
      const dz = z - camZ;
      const d2 = dx * dx + dz * dz;
      let want = t.near && d2 < NEAR_D * NEAR_D ? 0 : 1;
      if (want !== t.tier) {
        if (t.slot >= 0) release(t, t.tier);
        /* If the closer detail has no free place, its picture stands in. */
        let got = acquire(t, want);
        if (!got && want === 0) got = acquire(t, (want = 1));
        t.tier = got ? want : -1;
        t.lastZ = NaN;
      }
      if (t.lastZ !== z) writeTree(t, z);
    }
  };
  plant([[own(boulderGeometry(T)), own(new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }))]], Math.round(42 * k), () => spot(3, 60, 1.4), (out) => [0.4 + rand() ** 2 * 2.2 + out * 0.01, 0.9], [0xa39078, 0x8c7a66, 0xb29a7c], 0.3);
  /* Grass along both shoulders. */
  const blade: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    blade.push(x * 0.1 - z * 0.05, 0, z * 0.1 + x * 0.05, x * 0.1 + z * 0.05, 0, z * 0.1 - x * 0.05, x * 0.5, 0.8 - (i % 3) * 0.2, z * 0.5);
  }
  const tuft = own(new T.BufferGeometry());
  tuft.setAttribute("position", new T.Float32BufferAttribute(blade, 3));
  tuft.setAttribute("normal", new T.Float32BufferAttribute(blade.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const grass = own(new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide }));
  plant([[tuft, grass]], Math.round(640 * k), () => (rand() < 0.6 ? { out: -(across + 0.7 + rand() ** 1.4 * 9), z: -rand() * long } : spot(1.4, 16, 1.6)), () => [0.5 + rand() * 0.8, 1], [0xb5a55c, 0x8f9650, 0xc9b56a, 0x74833f], 0.05);

  /* ---- laid end to end. Two of each piece, so any stretch of road can be covered; eight show at a time. */
  const laid = [...pieces, ...pieces.map((g) => g.clone())].map((g, i) => {
    g.userData.moves = true;
    g.visible = false;
    root.add(g);
    return { g, n: i % PIECES };
  });
  const grown = laid.map((l) => ({ g: l.g, plants: l.g.children.filter((o) => o.userData.reach) }));
  /** Plants too small to see from here, or past the fog, are left out. Layers, so the loading screen still draws them once. */
  const thin = (z: number, sight: number) => {
    for (const { g, plants } of grown) {
      if (!g.visible) continue;
      const gap = Math.max(0, z - g.position.z, g.position.z - long - z);
      for (const o of plants) {
        if (gap < Math.min(o.userData.reach as number, sight)) o.layers.enable(0);
        else o.layers.disable(0);
      }
    }
  };
  let from = NaN;
  let thinned = NaN;
  return {
    kit,
    brush,
    heightAt,
    /** Keep one piece behind the rider and at least 1.8 km ahead covered, and the trees at the right detail. */
    step(z: number, camX = 0, sight = Infinity) {
      stepTrees(camX, z);
      const at = Math.floor(-z / long);
      if (at === from) return Math.abs(z - thinned) < 12 ? undefined : thin((thinned = z), sight);
      from = at;
      for (const l of laid) l.g.visible = false;
      for (let slot = at - 1; slot < at + 7; slot++) {
        const l = laid.find((o) => !o.g.visible && o.n === ((slot % PIECES) + PIECES) % PIECES);
        if (!l) continue;
        l.g.visible = true;
        l.g.position.z = -slot * long;
      }
      thin((thinned = z), sight);
    },
    dispose() {
      for (const l of laid) root.remove(l.g);
      root.remove(treeGroup);
      for (const x of owned) x.dispose();
    },
  };
}
