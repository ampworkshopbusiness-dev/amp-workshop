/**
 * Free-roam city world for Ride Your Setup.
 *
 * The old fixed loop is gone. Roads now live on an endless deterministic grid: every
 * intersection sits at (i * CHUNK, j * CHUNK), arterial rows and columns are always
 * open, and the other segments are opened or closed by a hash of the seed and grid
 * position. That gives four-way intersections, T-junctions, alternate routes and a few
 * quarter-circle curve roads, and the same seed and location always rebuild the same
 * streets when a player comes back.
 *
 * The world streams in 64 m chunks. Chunks within two cells of the player are generated
 * ahead of the bike, chunks further than three cells are unloaded, and the live set is
 * hard-capped so the active chunk count stays bounded on a long ride. Each chunk keeps
 * its own collider and coin data and releases its own resources when it unloads; the
 * shared road, building and scenery materials stay alive for the next chunk.
 *
 * The ground bug this replaces: the old road and sidewalk ribbons were single-sided
 * triangles wound to face downwards, so from above they were back-face culled and the
 * ground looked missing while the box buildings still showed. Surfaces here are boxes
 * (solid from every angle) and every material used on a flat surface is double-sided.
 */
import type * as THREE from "three";

export const CHUNK_SIZE = 64;
const ROAD_HALF = 4.2;
const WALK_W = 2.0;
const SETBACK = 7.6;
const EDGE = CHUNK_SIZE / 2;
const MAX_CHUNKS = 49;
const LOAD_RADIUS = 2;
const KEEP_RADIUS = 3;
const COIN_R = 1.25;

export interface Collider {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

export interface FreeWorld {
  readonly spawn: { x: number; z: number; yaw: number };
  readonly activeChunks: number;
  update(px: number, pz: number, now: number): void;
  collides(x: number, z: number, radius: number): boolean;
  collectCoins(x: number, z: number, radius: number): number;
  spinCoins(t: number): void;
  dispose(): void;
}

const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Deterministic road gate. Arterials every third row/column stay open so the grid is
 *  always connected; other segments open about 68% of the time, making T-junctions. */
function edgeOpen(seed: number, i: number, j: number, dir: "h" | "v"): boolean {
  if (dir === "h") {
    if (j % 3 === 0) return true;
    return hash(seed, i, j, 1) > 0.32;
  }
  if (i % 3 === 0) return true;
  return hash(seed, i, j, 2) > 0.32;
}

interface ChunkCoin {
  mesh: THREE.InstancedMesh;
  list: { x: number; z: number; collected: boolean }[];
  phase: number;
}

interface Chunk {
  key: string;
  ci: number;
  cj: number;
  group: THREE.Group;
  colliders: Collider[];
  coins: ChunkCoin | null;
  owned: { dispose(): void }[];
  lastSeen: number;
}

export function createFreeWorld(
  T: typeof import("three"),
  scene: Scene3D,
  opts: { seed: number; accent: number; quality?: "high" | "low" },
): FreeWorld {
  const seed = opts.seed;
  const high = opts.quality !== "low";
  const chunks = new Map<string, Chunk>();
  const ownedWorld: { dispose(): void }[] = [];

  /* ---------------------------------------------------------------- shared assets */
  const lambert = (color: number, extra: Record<string, unknown> = {}) => {
    const m = new T.MeshLambertMaterial({ color, ...extra });
    ownedWorld.push(m);
    return m;
  };
  const basic = (color: number, extra: Record<string, unknown> = {}) => {
    const m = new T.MeshBasicMaterial({ color, ...extra });
    ownedWorld.push(m);
    return m;
  };
  const trackGeo = <G extends { dispose(): void }>(g: G): G => {
    ownedWorld.push(g);
    return g;
  };

  const unitBox = trackGeo(new T.BoxGeometry(1, 1, 1));
  const groundMat = lambert(0x121a16, { side: T.DoubleSide });
  const roadMat = lambert(0x262c35, { side: T.DoubleSide });
  const walkMat = lambert(0x3d444f, { side: T.DoubleSide });
  const curbMat = lambert(0x535c69);
  const paintMat = basic(0xd5dbe4);
  const yellowMat = basic(0xe8c14a);
  const bldMats = [0x2a303a, 0x333a46, 0x232932, 0x3a414d, 0x2e3642, 0x3d3540].map((c) => lambert(c));
  const winMat = basic(0x7d90a5);
  const winLitMat = basic(opts.accent);
  const trunkMat = lambert(0x3c2f24);
  const leafMats = [lambert(0x214534), lambert(0x2a5238), lambert(0x1c3b2c), lambert(0x31553a)];
  const poleMat = lambert(0x3b414a);
  const lampMat = basic(0xfff0cc);
  const coinMat = lambert(0xffc63d, { emissive: 0x8a5c00, emissiveIntensity: 0.8 });
  const trunkGeo = trackGeo(new T.CylinderGeometry(0.22, 0.32, 3.2, 6));
  const leafGeo = trackGeo(new T.ConeGeometry(1.7, 3.6, 7));
  const poleGeo = trackGeo(new T.CylinderGeometry(0.08, 0.11, 5.2, 6));
  const coinGeo = trackGeo(new T.CylinderGeometry(0.26, 0.26, 0.06, 12));
  coinGeo.rotateX(Math.PI / 2);
  const dummy = new T.Object3D();

  const spawn = { x: -17, z: 0, yaw: Math.PI / 2 };

  /* ---------------------------------------------------------------- helpers */
  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    cast = false,
  ) => {
    const m = new T.Mesh(unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    if (cast) m.castShadow = false;
    parent.add(m);
    return m;
  };

  const addTree = (parent: THREE.Object3D, x: number, z: number, scale: number, salt: number) => {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    const trunk = new T.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.6;
    g.add(trunk);
    const leaf = new T.Mesh(leafGeo, leafMats[Math.abs(Math.floor(salt * leafMats.length)) % leafMats.length]);
    leaf.position.y = 4.4;
    g.add(leaf);
    parent.add(g);
  };

  /* ---------------------------------------------------------------- chunk generator */
  const generate = (ci: number, cj: number, now: number): Chunk => {
    const cx = ci * CHUNK_SIZE;
    const cz = cj * CHUNK_SIZE;
    const group = new T.Group();
    group.position.set(cx, 0, cz);
    scene.add(group);
    const colliders: Collider[] = [];
    const owned: { dispose(): void }[] = [];

    const openE = edgeOpen(seed, ci, cj, "h");
    const openW = edgeOpen(seed, ci - 1, cj, "h");
    const openN = edgeOpen(seed, ci, cj, "v");
    const openS = edgeOpen(seed, ci, cj - 1, "v");

    /* Curved shortcut in the south-east quadrant when both its roads are open. */
    const hasCurve =
      openE && openS && hash(seed, ci, cj, 9) > 0.42;

    /* Ground slab covers the whole chunk; roads and walks sit on top, so ground can
       never show a gap at a chunk boundary. */
    addBox(group, CHUNK_SIZE, 0.2, CHUNK_SIZE, groundMat, 0, -0.1, 0);

    /* Intersection surface. */
    addBox(group, ROAD_HALF * 2, 0.06, ROAD_HALF * 2, roadMat, 0, 0, 0);

    const armLen = EDGE - ROAD_HALF + 0.02;
    const armMid = ROAD_HALF + armLen / 2;

    const drawArm = (axis: "x" | "z", sign: 1 | -1, skipWalkMinus: boolean, skipWalkPlus: boolean) => {
      /* Road strip. */
      if (axis === "x") {
        addBox(group, armLen, 0.06, ROAD_HALF * 2, roadMat, sign * armMid, 0, 0);
      } else {
        addBox(group, ROAD_HALF * 2, 0.06, armLen, roadMat, 0, 0, sign * armMid);
      }
      /* Sidewalks on both sides of the arm. */
      if (!skipWalkPlus) {
        if (axis === "x") {
          addBox(group, armLen, 0.16, WALK_W, walkMat, sign * armMid, 0.08, ROAD_HALF + WALK_W / 2);
          addBox(group, armLen, 0.05, 0.22, curbMat, sign * armMid, 0.17, ROAD_HALF + 0.11);
        } else {
          addBox(group, WALK_W, 0.16, armLen, walkMat, ROAD_HALF + WALK_W / 2, 0.08, sign * armMid);
          addBox(group, 0.22, 0.05, armLen, curbMat, ROAD_HALF + 0.11, 0.17, sign * armMid);
        }
      }
      if (!skipWalkMinus) {
        if (axis === "x") {
          addBox(group, armLen, 0.16, WALK_W, walkMat, sign * armMid, 0.08, -(ROAD_HALF + WALK_W / 2));
          addBox(group, armLen, 0.05, 0.22, curbMat, sign * armMid, 0.17, -(ROAD_HALF + 0.11));
        } else {
          addBox(group, WALK_W, 0.16, armLen, walkMat, -(ROAD_HALF + WALK_W / 2), 0.08, sign * armMid);
          addBox(group, 0.22, 0.05, armLen, curbMat, -(ROAD_HALF + 0.11), 0.17, sign * armMid);
        }
      }
      /* Centre dashes. */
      const dashCount = 4;
      for (let i = 0; i < dashCount; i++) {
        const along = sign * (ROAD_HALF + 5 + i * 6.4);
        if (axis === "x") addBox(group, 2.6, 0.02, 0.12, yellowMat, along, 0.036, 0);
        else addBox(group, 0.12, 0.02, 2.6, yellowMat, 0, 0.036, along);
      }
      /* Crosswalk stripes near the intersection. */
      const crossAt = sign * (ROAD_HALF + 1.3);
      for (let k = -3; k <= 3; k++) {
        const off = k * 1.15;
        if (axis === "x") addBox(group, 0.55, 0.02, 0.58, paintMat, crossAt, 0.038, off);
        else addBox(group, 0.58, 0.02, 0.55, paintMat, off, 0.038, crossAt);
      }
      /* Stop bar on the approach lane. */
      if (axis === "x") addBox(group, 0.28, 0.02, ROAD_HALF - 0.3, paintMat, sign * (ROAD_HALF + 2.15), 0.038, sign * (ROAD_HALF / 2));
      else addBox(group, ROAD_HALF - 0.3, 0.02, 0.28, paintMat, sign * (ROAD_HALF / 2), 0.038, sign * (ROAD_HALF + 2.15));
    };

    if (openE) drawArm("x", 1, hasCurve, false);
    if (openW) drawArm("x", -1, false, false);
    if (openN) drawArm("z", 1, false, false);
    if (openS) drawArm("z", -1, false, hasCurve);

    /* Corner sidewalk pads so the walks join around each intersection. */
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          WALK_W,
          0.16,
          WALK_W,
          walkMat,
          sx * (ROAD_HALF + WALK_W / 2),
          0.08,
          sz * (ROAD_HALF + WALK_W / 2),
        );
      }
    }

    /* Curved connector road: quarter ring joining the east and south arms. */
    if (hasCurve) {
      const ring = new T.RingGeometry(EDGE - ROAD_HALF, EDGE + ROAD_HALF, high ? 18 : 10, 1, Math.PI / 2, Math.PI / 2);
      ring.rotateX(-Math.PI / 2);
      owned.push(ring);
      const arc = new T.Mesh(ring, roadMat);
      arc.position.set(EDGE, 0.026, -EDGE);
      group.add(arc);
    }

    /* Street lamps at the four intersection corners. */
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        if (!high && (sx > 0 || sz > 0)) continue;
        const lamp = new T.Group();
        lamp.position.set(sx * (ROAD_HALF + WALK_W + 0.35), 0.16, sz * (ROAD_HALF + WALK_W + 0.35));
        const pole = new T.Mesh(poleGeo, poleMat);
        pole.position.y = 2.6;
        lamp.add(pole);
        addBox(lamp, 1.2, 0.08, 0.08, poleMat, -sx * 0.6, 5.1, 0);
        addBox(lamp, 0.55, 0.14, 0.28, lampMat, -sx * 1.15, 5.02, 0);
        group.add(lamp);
      }
    }

    /* Buildings / parks in each quadrant. */
    for (let q = 0; q < 4; q++) {
      const sx = q % 2 === 0 ? 1 : -1;
      const sz = q < 2 ? 1 : -1;
      const curveQuadrant = hasCurve && sx === 1 && sz === -1;
      const r0 = hash(seed, ci, cj, 20 + q * 9);
      const r1 = hash(seed, ci, cj, 21 + q * 9);
      const r2 = hash(seed, ci, cj, 22 + q * 9);
      const r3 = hash(seed, ci, cj, 23 + q * 9);

      if (curveQuadrant || r0 < 0.16) {
        /* Park: trees, no building, so the curve road stays clear. */
        const treeCount = curveQuadrant ? 2 : 3 + Math.floor(r1 * 3);
        for (let t = 0; t < treeCount; t++) {
          const tr = hash(seed, ci * 7 + q, cj * 5 + t, 31);
          const ta = hash(seed, ci * 3 + t, cj * 11 + q, 32);
          const min = SETBACK + 3;
          const max = EDGE - 3;
          let px: number;
          let pz: number;
          if (curveQuadrant) {
            /* Keep trees inside the arc or near the outer corner. */
            px = sx * (min + ta * (max - min) * 0.45);
            pz = sz * (min + tr * (max - min) * 0.45);
          } else {
            px = sx * (min + ta * (max - min));
            pz = sz * (min + tr * (max - min));
          }
          addTree(group, px, pz, 0.75 + tr * 0.5, tr);
        }
        continue;
      }

      /* One or two buildings per quadrant, axis-aligned for simple collision. */
      const w = 12 + r1 * 8;
      const d = 11 + r2 * 6;
      const h = 6.5 + r3 * (high ? 19 : 12);
      const bx = sx * (SETBACK + w / 2 + 0.6);
      const bz = sz * (SETBACK + d / 2 + 0.6);
      const mat = bldMats[q + Math.floor(r1 * 3)];
      addBox(group, w, h, d, mat, bx, h / 2, bz);
      /* Roof parapet. */
      addBox(group, w + 0.4, 0.4, d + 0.4, bldMats[(q + 1) % bldMats.length], bx, h + 0.2, bz);
      /* Windows on the two faces toward the street. */
      const rows = Math.max(1, Math.floor(h / 4.2));
      const colsX = Math.max(1, Math.floor(d / 3.4));
      const colsZ = Math.max(1, Math.floor(w / 3.4));
      const maxRows = high ? rows : Math.min(1, rows);
      for (let r = 0; r < maxRows; r++) {
        for (let c = 0; c < colsX; c++) {
          if (hash(seed, ci * 13 + q, cj * 17 + r * 5 + c, 41) < 0.28) continue;
          const lit = hash(seed, ci + q, cj + r * 3 + c, 42) > 0.5;
          addBox(
            group,
            0.06,
            0.9,
            1.5,
            lit ? winLitMat : winMat,
            bx - sx * (w / 2 + 0.035),
            2.2 + r * 3.8,
            bz + (c - (colsX - 1) / 2) * (d / colsX),
          );
        }
        for (let c = 0; c < colsZ; c++) {
          if (hash(seed, ci * 19 + c, cj * 23 + r * 7, 43) < 0.28) continue;
          const lit = hash(seed, ci + c, cj + r * 5, 44) > 0.5;
          addBox(
            group,
            1.5,
            0.9,
            0.06,
            lit ? winLitMat : winMat,
            bx + (c - (colsZ - 1) / 2) * (w / colsZ),
            2.2 + r * 3.8,
            bz - sz * (d / 2 + 0.035),
          );
        }
      }
      colliders.push({ x: cx + bx, z: cz + bz, hx: w / 2, hz: d / 2 });
    }

    /* Roadside trees on the verge of the arms. */
    if (high) {
      for (let k = 0; k < 2; k++) {
        const s = hash(seed, ci * 5 + k, cj * 7, 51);
        if (s > 0.55) continue;
        if (hash(seed, ci + k, cj * 3, 52) > 0.5 && openE) {
          addTree(group, EDGE * (0.35 + s * 0.5), -(ROAD_HALF + WALK_W + 0.9), 0.55 + s * 0.3, s);
        } else if (openW) {
          addTree(group, -EDGE * (0.35 + s * 0.5), ROAD_HALF + WALK_W + 0.9, 0.55 + s * 0.3, s);
        }
      }
    }

    /* Coins along the open arms (two per arm). */
    const coinList: { x: number; z: number; collected: boolean }[] = [];
    const addCoins = (axis: "x" | "z", sign: 1 | -1) => {
      for (const along of [15, 23]) {
        const px = axis === "x" ? sign * along : 0;
        const pz = axis === "x" ? 0 : sign * along;
        coinList.push({ x: cx + px, z: cz + pz, collected: false });
      }
    };
    if (openE) addCoins("x", 1);
    if (openW) addCoins("x", -1);
    if (openN) addCoins("z", 1);
    if (openS) addCoins("z", -1);

    let coins: ChunkCoin | null = null;
    if (coinList.length) {
      const inst = new T.InstancedMesh(coinGeo, coinMat, coinList.length);
      inst.frustumCulled = false;
      for (let i = 0; i < coinList.length; i++) {
        dummy.position.set(coinList[i].x - cx, 0.95, coinList[i].z - cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
      owned.push(inst);
      coins = { mesh: inst, list: coinList, phase: hash(seed, ci, cj, 61) * 6.28 };
    }

    const key = `${ci},${cj}`;
    const chunk: Chunk = { key, ci, cj, group, colliders, coins, owned, lastSeen: now };
    chunks.set(key, chunk);
    return chunk;
  };

  const removeChunk = (chunk: Chunk) => {
    scene.remove(chunk.group);
    for (const o of chunk.owned) o.dispose();
    chunk.group.clear();
    chunks.delete(chunk.key);
  };

  /* ---------------------------------------------------------------- streaming */
  let lastCi = Number.NaN;
  let lastCj = Number.NaN;

  const update = (px: number, pz: number, now: number) => {
    spin(now);
    const ci = Math.round(px / CHUNK_SIZE);
    const cj = Math.round(pz / CHUNK_SIZE);
    if (ci === lastCi && cj === lastCj) return;
    lastCi = ci;
    lastCj = cj;
    for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) {
      for (let dz = -LOAD_RADIUS; dz <= LOAD_RADIUS; dz++) {
        const key = `${ci + dx},${cj + dz}`;
        const existing = chunks.get(key);
        if (existing) existing.lastSeen = now;
        else generate(ci + dx, cj + dz, now);
      }
    }
    /* Unload chunks that are beyond the keep radius, or evict the farthest oldest ones
       so the live set never grows with distance travelled. */
    for (const chunk of [...chunks.values()]) {
      const dist = Math.max(Math.abs(chunk.ci - ci), Math.abs(chunk.cj - cj));
      if (dist > KEEP_RADIUS) removeChunk(chunk);
    }
    if (chunks.size > MAX_CHUNKS) {
      const far = [...chunks.values()].sort((a, b) => {
        const da = Math.max(Math.abs(a.ci - ci), Math.abs(a.cj - cj));
        const db = Math.max(Math.abs(b.ci - ci), Math.abs(b.cj - cj));
        return db - da || a.lastSeen - b.lastSeen;
      });
      while (chunks.size > MAX_CHUNKS && far.length) removeChunk(far.shift()!);
    }
  };

  const collides = (x: number, z: number, radius: number): boolean => {
    for (const chunk of chunks.values()) {
      if (Math.abs(x - chunk.ci * CHUNK_SIZE) > CHUNK_SIZE || Math.abs(z - chunk.cj * CHUNK_SIZE) > CHUNK_SIZE) continue;
      for (const b of chunk.colliders) {
        if (Math.abs(x - b.x) < b.hx + radius && Math.abs(z - b.z) < b.hz + radius) return true;
      }
    }
    return false;
  };

  const collectCoins = (x: number, z: number, radius: number): number => {
    let got = 0;
    for (const chunk of chunks.values()) {
      if (!chunk.coins) continue;
      const list = chunk.coins.list;
      let changed = false;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.collected) continue;
        const dx = c.x - x;
        const dz = c.z - z;
        if (dx * dx + dz * dz < (radius + COIN_R) * (radius + COIN_R)) {
          c.collected = true;
          got += 1;
          changed = true;
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.0001, 0.0001, 0.0001);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          chunk.coins.mesh.setMatrixAt(i, dummy.matrix);
        }
      }
      if (changed) chunk.coins.mesh.instanceMatrix.needsUpdate = true;
    }
    return got;
  };

  const spin = (t: number) => {
    for (const chunk of chunks.values()) {
      if (!chunk.coins) continue;
      const cx = chunk.ci * CHUNK_SIZE;
      const cz = chunk.cj * CHUNK_SIZE;
      const { mesh, list, phase } = chunk.coins;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.collected) continue;
        dummy.position.set(c.x - cx, 0.95 + Math.sin(t * 2 + phase + i * 0.4) * 0.05, c.z - cz);
        dummy.rotation.set(0, t * 2.8 + i * 0.5 + phase, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const chunk of [...chunks.values()]) removeChunk(chunk);
    for (const o of ownedWorld) o.dispose();
    ownedWorld.length = 0;
  };

  return {
    spawn,
    get activeChunks() {
      return chunks.size;
    },
    update,
    collides,
    collectCoins,
    spinCoins: spin,
    dispose,
  };
}

type Scene3D = THREE.Scene;
