/**
 * Free-roam city world for Ride Your Setup.
 *
 * Roads live on an endless deterministic grid: every intersection sits at
 * (i * CHUNK_SIZE, j * CHUNK_SIZE). Arterial rows and columns are always open, the blocks
 * around the spawn are fully connected (a real four-way junction at (0, 0) with left,
 * right, straight and connecting streets), and the rest of the network opens or closes
 * from a hash of the seed and grid position, giving T-junctions, corners and alternate
 * routes. A few chunks carry a quarter-circle curve road joining two arms. The same seed
 * and location always rebuild the same streets.
 *
 * The world streams in 64 m chunks. Chunks within two cells of the player are generated,
 * chunks further than three cells are unloaded, and the live set is hard-capped so the
 * active chunk count stays bounded on a long ride. Each chunk keeps its own collider,
 * coin, mound and traffic data, and releases its own resources when it unloads. The shared
 * road, scenery, sky, horizon and traffic materials stay alive for the next chunk.
 *
 * City life: loaded chunks spawn deterministic low-poly pedestrians (sidewalks), NPC
 * cyclists and cars (lanes). They move at constant speed and loop inside their chunk, are
 * disposed with their chunk, and the total stays bounded by the chunk cap. `trafficCounts`
 * reports the live total.
 *
 * Dirt lot: a guaranteed sand lot sits in the (0, 0) chunk just past the spawn junction,
 * off the road (east arm, +z side). It carries three low-poly sand mounds. `heightAt`
 * returns the exact heightfield used to build the mound meshes, and `surfaceAt` reports
 * road / dirt / walk / grass for tire sound and handling. Mounds are optional: nothing
 * collides with them, and the lot sits between buildings instead of across a street.
 *
 * Depth: near detail (trees, grass tufts, lamps, crosswalks) is built per chunk and
 * disposed with it. A fixed sky dome, stars, moon, far ground and a bounded ring of
 * distant hills are owned once by the world, so riding farther never grows that set.
 *
 * Surfaces: road, sidewalk and ground are boxes (solid from every angle) with
 * double-sided flat materials. The old single-sided ribbons were wound downward and
 * looked missing from above.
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
const WALK_TOP = 0.16;
const LOT_TOP = 0.04;
const ROAD_TOP = 0.03;

export type SurfaceKind = "road" | "dirt" | "walk" | "grass";

export interface Collider {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

export interface DirtMound {
  x: number;
  z: number;
  r: number;
  h: number;
}

export interface DirtLot {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  mounds: DirtMound[];
}

/** Guaranteed dirt lot in the north-east quadrant of the spawn chunk (world metres). */
const DIRT_LOT_00: DirtLot = {
  id: "dirt-0-0",
  x1: 8.5,
  z1: 8.5,
  x2: 30.5,
  z2: 30.5,
  mounds: [
    { x: 18, z: 16.5, r: 7.0, h: 1.8 },
    { x: 25.5, z: 25.5, r: 4.4, h: 1.15 },
    { x: 13, z: 26, r: 4.0, h: 0.9 },
  ],
};

export const DIRT_LOTS: DirtLot[] = [DIRT_LOT_00];

function dirtLotsInChunk(ci: number, cj: number): DirtLot[] {
  if (ci === 0 && cj === 0) return [DIRT_LOT_00];
  return [];
}

export interface MinimapRoad {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface MinimapCurve {
  /** World centre of the quarter-circle road. */
  cx: number;
  cz: number;
  /** Centreline radius (metres). Road half width is ROAD_HALF. */
  r: number;
  /** Angles in the XZ plane: point = (cx + r cos a, cz + r sin a), a from `from` to `to`. */
  from: number;
  to: number;
}

export interface MinimapIntersection {
  x: number;
  z: number;
  /** Open arms, e.g. ["+x", "-x", "+z", "-z"]. */
  arms: string[];
}

export interface MinimapData {
  roads: MinimapRoad[];
  curves: MinimapCurve[];
  intersections: MinimapIntersection[];
  lots: { x1: number; z1: number; x2: number; z2: number }[];
  mounds: DirtMound[];
}

export interface TrafficCounts {
  peds: number;
  cyclists: number;
  cars: number;
}

export interface FreeWorld {
  readonly spawn: { x: number; z: number; yaw: number };
  readonly activeChunks: number;
  readonly trafficCounts: TrafficCounts;
  /** Road half width in metres, for minimap drawing. */
  readonly roadHalf: number;
  update(px: number, pz: number, now: number): void;
  collides(x: number, z: number, radius: number): boolean;
  collectCoins(x: number, z: number, radius: number): number;
  spinCoins(t: number): void;
  /** Visible ground height at (x, z), metres. Matches sidewalk, sand lot and mound meshes. */
  heightAt(x: number, z: number): number;
  /** Surface kind at (x, z) for tire sound and handling. */
  surfaceAt(x: number, z: number): SurfaceKind;
  /** Local map data around the player: nearby roads, curves, junctions, dirt lots. */
  sampleMinimap(px: number, pz: number, radius: number): MinimapData;
  dispose(): void;
}

const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Deterministic road gate.
 * - Every third row/column (arterials) stays open so the grid is always connected.
 * - The two blocks around spawn (|i|, |j| <= 1) are fully open: the junction at (0, 0)
 *   has all four arms and the nearby blocks have corners and cross streets.
 * - Other segments open about 68% of the time, making T-junctions and alternate routes.
 */
function edgeOpen(seed: number, i: number, j: number, dir: "h" | "v"): boolean {
  if (Math.abs(i) <= 1 && Math.abs(j) <= 1) return true;
  if (dir === "h") {
    if (j % 3 === 0) return true;
    return hash(seed, i, j, 1) > 0.32;
  }
  if (i % 3 === 0) return true;
  return hash(seed, i, j, 2) > 0.32;
}

/**
 * Curved connector in the (+x, +z) quadrant of a chunk, joining its east arm to its
 * +z arm. Forced at (1, 0) and (0, 1) so curves are reachable right after spawn. The
 * spawn chunk (0, 0) keeps that quadrant free for the dirt lot instead.
 */
function curveOpen(seed: number, ci: number, cj: number): boolean {
  if (ci === 0 && cj === 0) return false;
  const e = edgeOpen(seed, ci, cj, "h");
  const n = edgeOpen(seed, ci, cj, "v");
  if (!e || !n) return false;
  if ((ci === 1 && cj === 0) || (ci === 0 && cj === 1)) return true;
  return hash(seed, ci, cj, 9) > 0.42;
}

/** Height above the sand base for one mound (smooth bump, zero slope at centre and rim). */
function moundLift(m: DirtMound, x: number, z: number): number {
  const dx = x - m.x;
  const dz = z - m.z;
  const d2 = (dx * dx + dz * dz) / (m.r * m.r);
  if (d2 >= 1) return 0;
  const k = 1 - d2;
  return m.h * k * k;
}

function lotAt(x: number, z: number): DirtLot | null {
  for (const lot of DIRT_LOTS) {
    if (x >= lot.x1 && x <= lot.x2 && z >= lot.z1 && z <= lot.z2) return lot;
  }
  return null;
}

/** Heightfield for the dirt lot at world (x, z), or null when outside every lot. */
function lotHeightAt(x: number, z: number): number | null {
  const lot = lotAt(x, z);
  if (!lot) return null;
  let h = LOT_TOP;
  for (const m of lot.mounds) {
    const lift = moundLift(m, x, z);
    if (LOT_TOP + lift > h) h = LOT_TOP + lift;
  }
  return h;
}

/**
 * World-space surface classification. Kept pure from the same seed and grid as the chunk
 * generator so it works for any point without needing the chunk to be loaded.
 */
function surfaceAtPoint(seed: number, x: number, z: number): SurfaceKind {
  if (lotAt(x, z)) return "dirt";

  const ci = Math.round(x / CHUNK_SIZE);
  const cj = Math.round(z / CHUNK_SIZE);
  const lx = x - ci * CHUNK_SIZE;
  const lz = z - cj * CHUNK_SIZE;
  const ax = Math.abs(lx);
  const az = Math.abs(lz);

  const openE = edgeOpen(seed, ci, cj, "h");
  const openW = edgeOpen(seed, ci - 1, cj, "h");
  const openN = edgeOpen(seed, ci, cj, "v");
  const openS = edgeOpen(seed, ci, cj - 1, "v");
  const curve = curveOpen(seed, ci, cj);

  /* Intersection box. */
  if (ax <= ROAD_HALF && az <= ROAD_HALF) return "road";

  /* Cross roads through the chunk centre (each chunk owns its own half-arms). */
  if (az <= ROAD_HALF) {
    if (lx > 0 && lx <= EDGE && openE) return "road";
    if (lx < 0 && -lx <= EDGE && openW) return "road";
  }
  if (ax <= ROAD_HALF) {
    if (lz > 0 && lz <= EDGE && openN) return "road";
    if (lz < 0 && -lz <= EDGE && openS) return "road";
  }

  /* Curve arm: quarter annulus centred on the chunk's (+x, +z) corner. */
  if (curve) {
    const dx = lx - EDGE;
    const dz = lz - EDGE;
    if (dx <= 0 && dz <= 0) {
      const d = Math.hypot(dx, dz);
      if (d >= EDGE - ROAD_HALF && d <= EDGE + ROAD_HALF) return "road";
    }
  }

  /* Sidewalk on the curve side is omitted, so that quadrant is grass/park. */
  const curveQuad = curve && lx > 0 && lz > 0;

  /* Corner sidewalk pads around the intersection. */
  if (ax > ROAD_HALF && ax <= ROAD_HALF + WALK_W && az > ROAD_HALF && az <= ROAD_HALF + WALK_W) {
    if (!(curveQuad && lx > 0 && lz > 0)) return "walk";
  }

  /* Sidewalks beside each open arm. */
  if (!curveQuad) {
    if (az > ROAD_HALF && az <= ROAD_HALF + WALK_W) {
      if (lx > 0 && lx <= EDGE && openE) return "walk";
      if (lx < 0 && -lx <= EDGE && openW) return "walk";
    }
    if (ax > ROAD_HALF && ax <= ROAD_HALF + WALK_W) {
      if (lz > 0 && lz <= EDGE && openN) return "walk";
      if (lz < 0 && -lz <= EDGE && openS) return "walk";
    }
  }

  return "grass";
}

interface ChunkCoin {
  mesh: THREE.InstancedMesh;
  list: { x: number; z: number; collected: boolean }[];
  phase: number;
}

interface TrafficActor {
  kind: "ped" | "cyclist" | "car";
  group: THREE.Group;
  axis: "x" | "z";
  dir: 1 | -1;
  /** Perpendicular offset in local chunk coordinates (z for x-axis lanes, x for z-axis). */
  offset: number;
  /** Start coordinate along the lane at time 0 and motion speed, metres/second. */
  t0: number;
  speed: number;
  min: number;
  max: number;
  baseY: number;
  phase: number;
  wheels: THREE.Object3D[];
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
}

interface Chunk {
  key: string;
  ci: number;
  cj: number;
  group: THREE.Group;
  colliders: Collider[];
  coins: ChunkCoin | null;
  actors: TrafficActor[];
  owned: { dispose(): void }[];
  lastSeen: number;
}

interface ActorLane {
  axis: "x" | "z";
  dir: 1 | -1;
  offset: number;
  min: number;
  max: number;
}

const wrapRange = (t: number, min: number, max: number): number => {
  const len = max - min;
  if (len <= 0) return min;
  return ((((t - min) % len) + len) % len) + min;
};

const yawForLane = (axis: "x" | "z", dir: 1 | -1): number => {
  if (axis === "x") return dir > 0 ? 0 : Math.PI;
  return dir > 0 ? -Math.PI / 2 : Math.PI / 2;
};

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
  const sandMat = lambert(0xb59a6b, { side: T.DoubleSide, flatShading: true });
  const rockMat = lambert(0x7d7568, { flatShading: true });
  const tuftMat = lambert(0x2f5a3a, { flatShading: true });
  const trunkGeo = trackGeo(new T.CylinderGeometry(0.22, 0.32, 3.2, 6));
  const leafGeo = trackGeo(new T.ConeGeometry(1.7, 3.6, 7));
  const poleGeo = trackGeo(new T.CylinderGeometry(0.08, 0.11, 5.2, 6));
  const coinGeo = trackGeo(new T.CylinderGeometry(0.26, 0.26, 0.06, 12));
  coinGeo.rotateX(Math.PI / 2);
  const tuftGeo = trackGeo(new T.ConeGeometry(0.14, 0.42, 4));
  const rockGeo = trackGeo(new T.IcosahedronGeometry(0.34, 0));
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
  ) => {
    const m = new T.Mesh(unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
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
    const leaf = new T.Mesh(
      leafGeo,
      leafMats[Math.min(leafMats.length - 1, Math.abs(Math.floor(salt * leafMats.length)) % leafMats.length)],
    );
    leaf.position.y = 4.4;
    g.add(leaf);
    parent.add(g);
  };

  /* ---------------------------------------------------------------- sky + horizon */
  const worldRoot = new T.Group();
  scene.add(worldRoot);
  {
    /* Gradient sky dome: deep navy overhead, cool grey-blue at the horizon, warm glow. */
    const skyGeo = trackGeo(new T.SphereGeometry(360, 24, 12));
    const skyMat = new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new T.Color(0x060d1c) },
        midColor: { value: new T.Color(0x142238) },
        horizonColor: { value: new T.Color(0x4a5568) },
        glowColor: { value: new T.Color(0xd9a066) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 topColor; uniform vec3 midColor; uniform vec3 horizonColor; uniform vec3 glowColor;
        void main(){
          float h = clamp(vDir.y, -0.15, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
          col = mix(col, topColor, smoothstep(0.22, 0.8, h));
          float glow = pow(max(0.0, 1.0 - abs(h) * 5.0), 2.0) * (0.35 + 0.35 * max(0.0, vDir.x));
          col = mix(col, glowColor, clamp(glow * 0.55, 0.0, 0.55));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    ownedWorld.push(skyMat);
    const sky = new T.Mesh(skyGeo, skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    worldRoot.add(sky);

    /* Stars: a fixed, bounded set above the horizon. */
    const starCount = 220;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = hash(seed, i, 3, 81) * Math.PI * 2;
      const elev = 0.12 + hash(seed, i, 7, 82) * 1.25;
      const r = 335;
      starPos[i * 3] = Math.cos(a) * Math.cos(elev) * r;
      starPos[i * 3 + 1] = Math.sin(elev) * r;
      starPos[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * r;
    }
    const starGeo = trackGeo(new T.BufferGeometry());
    starGeo.setAttribute("position", new T.BufferAttribute(starPos, 3));
    const starMat = new T.PointsMaterial({
      color: 0xe8f0ff,
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      fog: false,
    });
    ownedWorld.push(starMat);
    const stars = new T.Points(starGeo, starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    worldRoot.add(stars);

    /* Moon disc low over the skyline. */
    const moonGeo = trackGeo(new T.CircleGeometry(11, 24));
    const moonMat = basic(0xf3ead6, { fog: false, depthWrite: false });
    const moon = new T.Mesh(moonGeo, moonMat);
    moon.position.set(-120, 150, -250);
    moon.lookAt(0, 1, 0);
    moon.renderOrder = -8;
    worldRoot.add(moon);

    /* Far ground disc so gaps past the loaded chunks read as ground, not void. */
    const farGeo = trackGeo(new T.CircleGeometry(420, 32));
    farGeo.rotateX(-Math.PI / 2);
    const farMat = lambert(0x101713);
    const far = new T.Mesh(farGeo, farMat);
    far.position.y = -0.28;
    worldRoot.add(far);

    /* Distant hills: one bounded ring, never grown by riding. */
    const hillGeos = [
      trackGeo(new T.ConeGeometry(46, 34, 5, 1)),
      trackGeo(new T.ConeGeometry(62, 46, 6, 1)),
      trackGeo(new T.ConeGeometry(36, 24, 5, 1)),
    ];
    const hillMats = [lambert(0x1b2a33), lambert(0x20313a), lambert(0x16242d)];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + hash(seed, i, 1, 91) * 0.28;
      const r = 170 + hash(seed, i, 2, 92) * 62;
      const h = hillGeos[Math.floor(hash(seed, i, 4, 93) * hillGeos.length) % hillGeos.length];
      const hill = new T.Mesh(h, hillMats[i % hillMats.length]);
      const scale = 0.8 + hash(seed, i, 5, 94) * 0.6;
      hill.scale.set(scale, scale * (0.85 + hash(seed, i, 6, 95) * 0.5), scale);
      hill.position.set(Math.cos(a) * r, 5, Math.sin(a) * r);
      hill.rotation.y = hash(seed, i, 7, 96) * Math.PI;
      worldRoot.add(hill);
    }
  }

  /* ---------------------------------------------------------------- shared traffic assets */
  const carMats = [0xb03a2e, 0x2e6da4, 0xaeb7c0, 0xc9a23a, 0x2f7d6b, 0x4a4f57, 0x6e5290].map((c) => lambert(c));
  const carGlassMat = lambert(0x0f1822);
  const headLightMat = basic(0xfff4d0);
  const tailLightMat = basic(0xe23b2e);
  const tireMat = lambert(0x12161c);
  const chromeMat = lambert(0x9aa5b1);
  const pedTopMats = [0x3d7ea6, 0xb04a3a, 0x4b8c5a, 0xb58b2e, 0x6e5aa0, 0x2f6f7a].map((c) => lambert(c));
  const pedLegMats = [0x232a36, 0x333b48, 0x2b2f38].map((c) => lambert(c));
  const skinMats = [0xd9a47a, 0xa8704e, 0xe0b18c, 0x8a5c3c].map((c) => lambert(c));
  const hairMat = lambert(0x1b1d22);
  const bikeFrameMats = [0x3dd6c8, 0xe8c14a, 0xd95f3a, 0x5aa9e6].map((c) => lambert(c));
  const helmetMats = [0xf2f4f8, 0xe8c14a, 0xd95f3a].map((c) => lambert(c));

  const carWheelGeo = trackGeo(new T.CylinderGeometry(0.33, 0.33, 0.24, 12));
  carWheelGeo.rotateX(Math.PI / 2);
  const bikeWheelGeo = trackGeo(new T.TorusGeometry(0.31, 0.045, 6, 16));
  const pedLegGeo = trackGeo(new T.BoxGeometry(0.12, 0.72, 0.13));
  pedLegGeo.translate(0, -0.36, 0);
  const pedArmGeo = trackGeo(new T.BoxGeometry(0.085, 0.52, 0.09));
  pedArmGeo.translate(0, -0.26, 0);
  const pedTorsoGeo = trackGeo(new T.CylinderGeometry(0.16, 0.19, 0.62, 7));
  const pedHeadGeo = trackGeo(new T.SphereGeometry(0.14, 8, 6));
  const cylArmGeo = trackGeo(new T.BoxGeometry(0.09, 0.56, 0.1));
  cylArmGeo.translate(0, -0.28, 0);
  const cylLegGeo = trackGeo(new T.BoxGeometry(0.12, 0.6, 0.13));
  cylLegGeo.translate(0, -0.3, 0);

  /* ---------------------------------------------------------------- traffic builders */
  const addLocalBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rz = 0,
  ) => {
    const m = new T.Mesh(unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.rotation.z = rz;
    parent.add(m);
    return m;
  };

  const makePed = (ci: number, cj: number, salt: number): TrafficActor => {
    const g = new T.Group();
    const top = pedTopMats[Math.min(pedTopMats.length - 1, Math.floor(hash(seed, ci, cj, salt) * pedTopMats.length))];
    const legsMat = pedLegMats[Math.min(pedLegMats.length - 1, Math.floor(hash(seed, ci, cj, salt + 1) * pedLegMats.length))];
    const skin = skinMats[Math.min(skinMats.length - 1, Math.floor(hash(seed, ci, cj, salt + 2) * skinMats.length))];
    const torso = new T.Mesh(pedTorsoGeo, top);
    torso.position.y = 1.04;
    g.add(torso);
    const head = new T.Mesh(pedHeadGeo, skin);
    head.position.y = 1.49;
    g.add(head);
    const cap = new T.Mesh(pedHeadGeo, hairMat);
    cap.scale.set(1.04, 0.55, 1.04);
    cap.position.y = 1.56;
    g.add(cap);
    const legs: THREE.Object3D[] = [];
    for (const z of [-0.11, 0.11]) {
      const leg = new T.Mesh(pedLegGeo, legsMat);
      leg.position.set(0, 0.72, z);
      g.add(leg);
      legs.push(leg);
    }
    const arms: THREE.Object3D[] = [];
    for (const z of [-0.25, 0.25]) {
      const arm = new T.Mesh(pedArmGeo, top);
      arm.position.set(0, 1.28, z);
      g.add(arm);
      arms.push(arm);
    }
    return {
      kind: "ped",
      group: g,
      axis: "x",
      dir: 1,
      offset: 0,
      t0: 0,
      speed: 1.2,
      min: 0,
      max: 1,
      baseY: WALK_TOP,
      phase: 0,
      wheels: [],
      legs,
      arms,
    };
  };

  const makeCyclist = (ci: number, cj: number, salt: number): TrafficActor => {
    const g = new T.Group();
    const frameMat = bikeFrameMats[Math.min(bikeFrameMats.length - 1, Math.floor(hash(seed, ci, cj, salt) * bikeFrameMats.length))];
    const jersey = pedTopMats[Math.min(pedTopMats.length - 1, Math.floor(hash(seed, ci, cj, salt + 1) * pedTopMats.length))];
    const skin = skinMats[Math.min(skinMats.length - 1, Math.floor(hash(seed, ci, cj, salt + 2) * skinMats.length))];
    const helmet = helmetMats[Math.min(helmetMats.length - 1, Math.floor(hash(seed, ci, cj, salt + 3) * helmetMats.length))];
    const wheels: THREE.Object3D[] = [];
    for (const wx of [-0.52, 0.52]) {
      const wheel = new T.Mesh(bikeWheelGeo, tireMat);
      wheel.position.set(wx, 0.32, 0);
      g.add(wheel);
      wheels.push(wheel);
      addLocalBox(g, 0.05, 0.32, 0.06, chromeMat, wx, 0.46, 0); // fork / stay stump
    }
    /* Frame triangle (canonical forward +X). */
    addLocalBox(g, 0.64, 0.05, 0.05, frameMat, 0.02, 0.82, 0, 0.12); // top tube
    addLocalBox(g, 0.58, 0.05, 0.05, frameMat, 0.16, 0.6, 0, 0.72); // down tube
    addLocalBox(g, 0.46, 0.05, 0.05, frameMat, -0.18, 0.6, 0, -0.32); // seat tube
    addLocalBox(g, 0.12, 0.05, 0.05, frameMat, -0.32, 0.86, 0); // seat
    addLocalBox(g, 0.06, 0.3, 0.06, chromeMat, 0.42, 0.9, 0, -0.28); // steerer
    addLocalBox(g, 0.07, 0.06, 0.5, chromeMat, 0.44, 1.05, 0); // bar
    /* Rider leaning forward. */
    const torso = new T.Mesh(pedTorsoGeo, jersey);
    torso.scale.set(0.92, 0.9, 0.92);
    torso.rotation.z = -0.55;
    torso.position.set(-0.02, 1.18, 0);
    g.add(torso);
    const head = new T.Mesh(pedHeadGeo, skin);
    head.position.set(0.26, 1.52, 0);
    g.add(head);
    const helm = new T.Mesh(pedHeadGeo, helmet);
    helm.scale.set(1.06, 0.72, 1.06);
    helm.position.set(0.26, 1.6, 0);
    g.add(helm);
    const legs: THREE.Object3D[] = [];
    for (const z of [-0.11, 0.11]) {
      const leg = new T.Mesh(cylLegGeo, pedLegMats[0]);
      leg.position.set(-0.12, 0.98, z);
      leg.rotation.z = 0.5;
      g.add(leg);
      legs.push(leg);
    }
    const arms: THREE.Object3D[] = [];
    for (const z of [-0.2, 0.2]) {
      const arm = new T.Mesh(cylArmGeo, jersey);
      arm.position.set(0.16, 1.28, z);
      arm.rotation.z = -0.9;
      g.add(arm);
      arms.push(arm);
    }
    return {
      kind: "cyclist",
      group: g,
      axis: "x",
      dir: 1,
      offset: 0,
      t0: 0,
      speed: 4.2,
      min: 0,
      max: 1,
      baseY: ROAD_TOP,
      phase: 0,
      wheels,
      legs,
      arms,
    };
  };

  const makeCar = (ci: number, cj: number, salt: number): TrafficActor => {
    const g = new T.Group();
    const paint = carMats[Math.min(carMats.length - 1, Math.floor(hash(seed, ci, cj, salt) * carMats.length))];
    addLocalBox(g, 3.7, 0.6, 1.7, paint, 0, 0.66, 0);
    addLocalBox(g, 3.45, 0.26, 1.56, tireMat, 0, 0.36, 0);
    addLocalBox(g, 1.95, 0.56, 1.52, paint, -0.12, 1.2, 0);
    addLocalBox(g, 1.78, 0.36, 1.56, carGlassMat, -0.1, 1.24, 0); // side glass band
    addLocalBox(g, 0.06, 0.34, 1.3, carGlassMat, 0.86, 1.23, 0, -0.32); // windscreen
    addLocalBox(g, 0.06, 0.3, 1.24, carGlassMat, -1.08, 1.23, 0, 0.3); // rear glass
    addLocalBox(g, 0.06, 0.14, 0.3, headLightMat, 1.86, 0.74, 0.56);
    addLocalBox(g, 0.06, 0.14, 0.3, headLightMat, 1.86, 0.74, -0.56);
    addLocalBox(g, 0.06, 0.12, 0.32, tailLightMat, -1.86, 0.74, 0.56);
    addLocalBox(g, 0.06, 0.12, 0.32, tailLightMat, -1.86, 0.74, -0.56);
    addLocalBox(g, 0.08, 0.1, 1.5, chromeMat, 1.88, 0.42, 0); // bumper
    const wheels: THREE.Object3D[] = [];
    for (const wx of [-1.2, 1.2]) {
      for (const wz of [-0.82, 0.82]) {
        const wheel = new T.Mesh(carWheelGeo, tireMat);
        wheel.position.set(wx, 0.33, wz);
        g.add(wheel);
        wheels.push(wheel);
      }
    }
    return {
      kind: "car",
      group: g,
      axis: "x",
      dir: 1,
      offset: 0,
      t0: 0,
      speed: 8,
      min: 0,
      max: 1,
      baseY: ROAD_TOP,
      phase: 0,
      wheels,
      legs: [],
      arms: [],
    };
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
    const actors: TrafficActor[] = [];

    const openE = edgeOpen(seed, ci, cj, "h");
    const openW = edgeOpen(seed, ci - 1, cj, "h");
    const openN = edgeOpen(seed, ci, cj, "v"); // +z arm
    const openS = edgeOpen(seed, ci, cj - 1, "v"); // -z arm
    const hasCurve = curveOpen(seed, ci, cj);

    /* Ground slab covers the whole chunk; roads and walks sit on top. */
    addBox(group, CHUNK_SIZE, 0.2, CHUNK_SIZE, groundMat, 0, -0.1, 0);

    /* Intersection surface. */
    addBox(group, ROAD_HALF * 2, 0.06, ROAD_HALF * 2, roadMat, 0, 0, 0);

    const armLen = EDGE - ROAD_HALF + 0.02;
    const armMid = ROAD_HALF + armLen / 2;

    const drawArm = (
      axis: "x" | "z",
      sign: 1 | -1,
      skipPlus: boolean,
      skipMinus: boolean,
    ) => {
      /* Road strip. */
      if (axis === "x") {
        addBox(group, armLen, 0.06, ROAD_HALF * 2, roadMat, sign * armMid, 0, 0);
      } else {
        addBox(group, ROAD_HALF * 2, 0.06, armLen, roadMat, 0, 0, sign * armMid);
      }
      /* Sidewalks on both sides of the arm. For an x arm the sides are +/-z; for a z arm
         the sides are +/-x. `skipPlus` / `skipMinus` omit the curve quadrant's side. */
      if (!skipPlus) {
        if (axis === "x") {
          addBox(group, armLen, WALK_TOP, WALK_W, walkMat, sign * armMid, WALK_TOP / 2, ROAD_HALF + WALK_W / 2);
          addBox(group, armLen, 0.05, 0.22, curbMat, sign * armMid, WALK_TOP + 0.005, ROAD_HALF + 0.11);
        } else {
          addBox(group, WALK_W, WALK_TOP, armLen, walkMat, ROAD_HALF + WALK_W / 2, WALK_TOP / 2, sign * armMid);
          addBox(group, 0.22, 0.05, armLen, curbMat, ROAD_HALF + 0.11, WALK_TOP + 0.005, sign * armMid);
        }
      }
      if (!skipMinus) {
        if (axis === "x") {
          addBox(group, armLen, WALK_TOP, WALK_W, walkMat, sign * armMid, WALK_TOP / 2, -(ROAD_HALF + WALK_W / 2));
          addBox(group, armLen, 0.05, 0.22, curbMat, sign * armMid, WALK_TOP + 0.005, -(ROAD_HALF + 0.11));
        } else {
          addBox(group, WALK_W, WALK_TOP, armLen, walkMat, -(ROAD_HALF + WALK_W / 2), WALK_TOP / 2, sign * armMid);
          addBox(group, 0.22, 0.05, armLen, curbMat, -(ROAD_HALF + 0.11), WALK_TOP + 0.005, sign * armMid);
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
      if (axis === "x") {
        addBox(group, 0.28, 0.02, ROAD_HALF - 0.3, paintMat, sign * (ROAD_HALF + 2.15), 0.038, sign * (ROAD_HALF / 2));
      } else {
        addBox(group, ROAD_HALF - 0.3, 0.02, 0.28, paintMat, sign * (ROAD_HALF / 2), 0.038, sign * (ROAD_HALF + 2.15));
      }
    };

    /* The curve sits in the (+x, +z) quadrant, so the +z side of the east arm and the +x
       side of the +z arm have no sidewalk there. */
    if (openE) drawArm("x", 1, hasCurve, false);
    if (openW) drawArm("x", -1, false, false);
    if (openN) drawArm("z", 1, hasCurve, false);
    if (openS) drawArm("z", -1, false, false);

    /* Corner sidewalk pads so the walks join around each intersection. */
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        if (hasCurve && sx > 0 && sz > 0) continue;
        addBox(
          group,
          WALK_W,
          WALK_TOP,
          WALK_W,
          walkMat,
          sx * (ROAD_HALF + WALK_W / 2),
          WALK_TOP / 2,
          sz * (ROAD_HALF + WALK_W / 2),
        );
      }
    }

    /* Curved connector road: quarter ring joining the east and +z arms. */
    if (hasCurve) {
      const ring = new T.RingGeometry(EDGE - ROAD_HALF, EDGE + ROAD_HALF, high ? 18 : 10, 1, Math.PI / 2, Math.PI / 2);
      ring.rotateX(-Math.PI / 2);
      owned.push(ring);
      const arc = new T.Mesh(ring, roadMat);
      /* Ring geometry occupies (-R..0, -R..0) after rotation; placing its centre at
         (+EDGE, +EDGE) joins the east arm end (EDGE, 0) to the +z arm end (0, EDGE). */
      arc.position.set(EDGE, 0.026, EDGE);
      group.add(arc);
    }

    /* Street lamps at the four intersection corners. */
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        if (!high && (sx > 0 || sz > 0)) continue;
        if (hasCurve && sx > 0 && sz > 0) continue;
        const lamp = new T.Group();
        lamp.position.set(sx * (ROAD_HALF + WALK_W + 0.35), WALK_TOP, sz * (ROAD_HALF + WALK_W + 0.35));
        const pole = new T.Mesh(poleGeo, poleMat);
        pole.position.y = 2.6;
        lamp.add(pole);
        addBox(lamp, 1.2, 0.08, 0.08, poleMat, -sx * 0.6, 5.1, 0);
        addBox(lamp, 0.55, 0.14, 0.28, lampMat, -sx * 1.15, 5.02, 0);
        group.add(lamp);
      }
    }

    /* Buildings / parks / dirt lot in each quadrant. */
    const lots = dirtLotsInChunk(ci, cj);
    for (let q = 0; q < 4; q++) {
      const sx = q % 2 === 0 ? 1 : -1;
      const sz = q < 2 ? 1 : -1;
      const curveQuadrant = hasCurve && sx === 1 && sz === 1;
      const lot =
        lots.find((l) => (l.x1 - cx > 0) === (sx > 0) && (l.z1 - cz > 0) === (sz > 0)) ?? null;
      const r0 = hash(seed, ci, cj, 20 + q * 9);
      const r1 = hash(seed, ci, cj, 21 + q * 9);
      const r2 = hash(seed, ci, cj, 22 + q * 9);
      const r3 = hash(seed, ci, cj, 23 + q * 9);

      if (lot) {
        /* Dirt lot: sand base + low-poly mounds built from the same heightfield as heightAt. */
        const lx1 = lot.x1 - cx;
        const lz1 = lot.z1 - cz;
        const lx2 = lot.x2 - cx;
        const lz2 = lot.z2 - cz;
        const lw = lx2 - lx1;
        const ld = lz2 - lz1;
        addBox(group, lw, LOT_TOP * 2, ld, sandMat, (lx1 + lx2) / 2, 0, (lz1 + lz2) / 2);
        for (const m of lot.mounds) {
          const moundGeo = buildMoundGeometry(T, m, cx, cz, high);
          owned.push(moundGeo);
          const mound = new T.Mesh(moundGeo, sandMat);
          group.add(mound);
        }
        /* A couple of boulders at the lot edge for ground detail. */
        for (let i = 0; i < 2; i++) {
          const rock = new T.Mesh(rockGeo, rockMat);
          const rx = lx1 + 1.6 + hash(seed, ci + i, cj, 71) * (lw - 3.2);
          const rz = lz1 + 1.2 + hash(seed, ci, cj + i, 72) * (ld - 2.4);
          rock.position.set(rx, 0.32, rz);
          rock.scale.setScalar(0.7 + hash(seed, ci, cj + i, 73) * 0.6);
          group.add(rock);
        }
        continue;
      }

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
            /* Inside the curve's inner park, clear of the road annulus. */
            const lim = max * 0.45;
            px = sx * (min + ta * (lim - min));
            pz = sz * (min + tr * (lim - min));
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

    /* Grass tufts along the road verges / open ground: one instanced mesh per chunk. */
    {
      const tuftCount = high ? 14 : 7;
      const positions: [number, number][] = [];
      for (let i = 0; i < tuftCount; i++) {
        const a = hash(seed, ci * 11 + i, cj * 13, 53);
        const b = hash(seed, ci * 17, cj * 19 + i, 54);
        const c = hash(seed, ci * 23 + i, cj * 29, 55);
        const side = c > 0.5 ? 1 : -1;
        const along = (b > 0.5 ? 1 : -1) * (ROAD_HALF + 6 + a * (EDGE - 14));
        const out = side * (ROAD_HALF + WALK_W + 0.45 + b * 1.0);
        let px: number;
        let pz: number;
        if (a < 0.5) {
          px = out;
          pz = along;
        } else {
          px = along;
          pz = out;
        }
        positions.push([px, pz]);
      }
      if (positions.length) {
        const inst = new T.InstancedMesh(tuftGeo, tuftMat, positions.length);
        inst.frustumCulled = false;
        for (let i = 0; i < positions.length; i++) {
          const [px, pz] = positions[i];
          const sc = 0.7 + hash(seed, ci + i, cj, 56) * 0.8;
          dummy.position.set(px, 0.21 * sc, pz);
          dummy.rotation.set(0, hash(seed, ci, cj + i, 57) * Math.PI, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        group.add(inst);
        owned.push(inst);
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

    /* ---------------------------------------------------------------- city life */
    const pedLanes: ActorLane[] = [];
    const carLanes: ActorLane[] = [];
    const cyclistLanes: ActorLane[] = [];
    const armPad = 1.5;
    const vehSpan = EDGE - 5;
    const armSpecs: { axis: "x" | "z"; sign: 1 | -1 }[] = [];
    if (openE) armSpecs.push({ axis: "x", sign: 1 });
    if (openW) armSpecs.push({ axis: "x", sign: -1 });
    if (openN) armSpecs.push({ axis: "z", sign: 1 });
    if (openS) armSpecs.push({ axis: "z", sign: -1 });

    for (const arm of armSpecs) {
      const lo = ROAD_HALF + armPad;
      const hi = EDGE - 4;
      const min = arm.sign > 0 ? lo : -hi;
      const max = arm.sign > 0 ? hi : -lo;
      for (const side of [1, -1]) {
        if (hasCurve && arm.sign > 0 && side > 0) continue;
        for (const walkDir of [1, -1] as const) {
          pedLanes.push({
            axis: arm.axis,
            dir: walkDir,
            offset: side * (ROAD_HALF + WALK_W / 2),
            min,
            max,
          });
        }
      }
    }

    const addVehiclePair = (axis: "x" | "z", posOpen: boolean, negOpen: boolean, laneOffset: number, out: ActorLane[]) => {
      const rightFor = (dir: 1 | -1) => {
        if (axis === "x") return dir > 0 ? laneOffset : -laneOffset;
        return dir > 0 ? -laneOffset : laneOffset;
      };
      if (posOpen && negOpen) {
        out.push({ axis, dir: 1, offset: rightFor(1), min: -vehSpan, max: vehSpan });
        out.push({ axis, dir: -1, offset: rightFor(-1), min: -vehSpan, max: vehSpan });
      } else if (posOpen) {
        out.push({ axis, dir: 1, offset: rightFor(1), min: ROAD_HALF + 2, max: vehSpan });
      } else if (negOpen) {
        out.push({ axis, dir: -1, offset: rightFor(-1), min: -vehSpan, max: -(ROAD_HALF + 2) });
      }
    };
    addVehiclePair("x", openE, openW, 1.95, carLanes);
    addVehiclePair("z", openN, openS, 1.95, carLanes);
    addVehiclePair("x", openE, openW, 3.3, cyclistLanes);
    addVehiclePair("z", openN, openS, 3.3, cyclistLanes);

    const nearCore = ci === 0 && cj === 0;
    const spawnActor = (kind: "ped" | "cyclist" | "car", lane: ActorLane, t0: number, speedScale: number, salt: number) => {
      const base =
        kind === "ped" ? makePed(ci, cj, salt) : kind === "cyclist" ? makeCyclist(ci, cj, salt) : makeCar(ci, cj, salt);
      base.axis = lane.axis;
      base.dir = lane.dir;
      base.offset = lane.offset;
      base.min = lane.min;
      base.max = lane.max;
      base.t0 = t0;
      const baseSpeed =
        kind === "ped"
          ? 1.05 + hash(seed, ci, cj, salt + 4) * 0.65
          : kind === "cyclist"
            ? 3.6 + hash(seed, ci, cj, salt + 4) * 1.6
            : 6.5 + hash(seed, ci, cj, salt + 4) * 3.4;
      base.speed = baseSpeed * speedScale;
      base.phase = hash(seed, ci, cj, salt + 5) * 6.28;
      group.add(base.group);
      actors.push(base);
    };

    const pickLane = (lanes: ActorLane[], salt: number): ActorLane | null =>
      lanes.length ? lanes[Math.min(lanes.length - 1, Math.floor(hash(seed, ci, cj, salt) * lanes.length))] : null;

    const seedT0 = (lane: ActorLane, salt: number) => {
      const span = lane.max - lane.min;
      return lane.min + hash(seed, ci, cj, salt) * span;
    };

    if (nearCore) {
      /* Guaranteed life at the spawn junction: two cars, two cyclists, three walkers. */
      const carAhead = carLanes.find((l) => l.axis === "x" && l.dir === 1);
      const carToward = carLanes.find((l) => l.axis === "x" && l.dir === -1);
      if (carAhead) spawnActor("car", carAhead, 3, 1, 101);
      if (carToward) spawnActor("car", carToward, 21, 0.95, 102);
      const cycAhead = cyclistLanes.find((l) => l.axis === "x" && l.dir === 1);
      const cycToward = cyclistLanes.find((l) => l.axis === "x" && l.dir === -1);
      if (cycAhead) spawnActor("cyclist", cycAhead, 10, 1, 111);
      if (cycToward) spawnActor("cyclist", cycToward, 6, 1, 112);
      const peds = pedLanes.filter((l) => l.axis === "x" && l.min > 0);
      const pedA = peds.find((l) => l.offset < 0 && l.dir === -1) ?? peds[0];
      const pedB = peds.find((l) => l.offset > 0 && l.dir === 1) ?? peds[1] ?? peds[0];
      const pedC = peds.find((l) => l.offset > 0 && l.dir === -1) ?? peds[2] ?? peds[0];
      if (pedA) spawnActor("ped", pedA, 9, 1, 121);
      if (pedB) spawnActor("ped", pedB, 14, 1, 122);
      if (pedC) spawnActor("ped", pedC, 22, 1, 123);
    } else {
      const rp = hash(seed, ci, cj, 131);
      const pedTarget = high ? (rp < 0.78 ? 1 + (rp < 0.3 ? 1 : 0) : 0) : rp < 0.42 ? 1 : 0;
      for (let i = 0; i < pedTarget; i++) {
        const lane = pickLane(pedLanes, 140 + i * 7);
        if (!lane) break;
        const t0 = lane.min + hash(seed, ci + i, cj, 150 + i) * (lane.max - lane.min);
        spawnActor("ped", lane, t0, 1, 160 + i);
      }
      const rc = hash(seed, ci, cj, 171);
      const cycTarget = high ? (rc < 0.4 ? 1 + (rc < 0.1 ? 1 : 0) : 0) : rc < 0.22 ? 1 : 0;
      for (let i = 0; i < cycTarget; i++) {
        const lane = pickLane(cyclistLanes, 180 + i * 5);
        if (!lane) break;
        spawnActor("cyclist", lane, seedT0(lane, 190 + i), 1, 200 + i);
      }
      const rcar = hash(seed, ci, cj, 211);
      const carTarget = high ? (rcar < 0.45 ? 1 + (rcar < 0.14 ? 1 : 0) : 0) : rcar < 0.25 ? 1 : 0;
      for (let i = 0; i < carTarget; i++) {
        const lane = pickLane(carLanes, 220 + i * 5);
        if (!lane) break;
        spawnActor("car", lane, seedT0(lane, 230 + i), 1, 240 + i);
      }
    }

    const key = `${ci},${cj}`;
    const chunk: Chunk = { key, ci, cj, group, colliders, coins, actors, owned, lastSeen: now };
    chunks.set(key, chunk);
    placeTraffic(chunk, 0);
    return chunk;
  };

  const placeTraffic = (chunk: Chunk, now: number) => {
    for (const a of chunk.actors) {
      const t = wrapRange(a.t0 + a.dir * a.speed * now, a.min, a.max);
      const yaw = yawForLane(a.axis, a.dir);
      if (a.axis === "x") {
        a.group.position.set(t, a.baseY, a.offset);
      } else {
        a.group.position.set(a.offset, a.baseY, t);
      }
      a.group.rotation.y = yaw;
    }
  };

  const animateTraffic = (now: number) => {
    for (const chunk of chunks.values()) {
      for (const a of chunk.actors) {
        const t = wrapRange(a.t0 + a.dir * a.speed * now, a.min, a.max);
        if (a.axis === "x") {
          a.group.position.set(t, a.baseY, a.offset);
        } else {
          a.group.position.set(a.offset, a.baseY, t);
        }
        if (a.kind === "ped") {
          const swing = Math.sin(now * a.speed * 2.6 + a.phase) * 0.55;
          if (a.legs[0]) a.legs[0].rotation.z = swing;
          if (a.legs[1]) a.legs[1].rotation.z = -swing;
          if (a.arms[0]) a.arms[0].rotation.z = -swing * 0.8;
          if (a.arms[1]) a.arms[1].rotation.z = swing * 0.8;
        } else if (a.kind === "cyclist") {
          for (const w of a.wheels) w.rotation.z = -(now * a.speed) / 0.31;
          const pedal = Math.sin(now * a.speed * 1.6 + a.phase) * 0.28;
          if (a.legs[0]) a.legs[0].rotation.z = 0.5 + pedal;
          if (a.legs[1]) a.legs[1].rotation.z = 0.5 - pedal;
        } else {
          for (const w of a.wheels) w.rotation.z = -(now * a.speed) / 0.33;
        }
      }
    }
  };

  const removeChunk = (chunk: Chunk) => {
    scene.remove(chunk.group);
    for (const o of chunk.owned) o.dispose();
    chunk.group.clear();
    chunk.actors.length = 0;
    chunks.delete(chunk.key);
  };

  /* ---------------------------------------------------------------- streaming */
  let lastCi = Number.NaN;
  let lastCj = Number.NaN;

  const update = (px: number, pz: number, now: number) => {
    spin(now);
    const ci = Math.round(px / CHUNK_SIZE);
    const cj = Math.round(pz / CHUNK_SIZE);
    if (ci !== lastCi || cj !== lastCj) {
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
    }
    animateTraffic(now);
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

  const heightAt = (x: number, z: number): number => {
    const lot = lotHeightAt(x, z);
    if (lot !== null) return lot;
    return surfaceAtPoint(seed, x, z) === "walk" ? WALK_TOP : 0;
  };

  const surfaceAt = (x: number, z: number): SurfaceKind => surfaceAtPoint(seed, x, z);

  const sampleMinimap = (px: number, pz: number, radius: number): MinimapData => {
    const reach = radius + CHUNK_SIZE * 1.25;
    const i0 = Math.floor((px - reach) / CHUNK_SIZE);
    const i1 = Math.ceil((px + reach) / CHUNK_SIZE);
    const j0 = Math.floor((pz - reach) / CHUNK_SIZE);
    const j1 = Math.ceil((pz + reach) / CHUNK_SIZE);
    const roads: MinimapRoad[] = [];
    const intersections: MinimapIntersection[] = [];
    const curves: MinimapCurve[] = [];
    const lots: { x1: number; z1: number; x2: number; z2: number }[] = [];
    const mounds: DirtMound[] = [];

    const segNear = (x1: number, z1: number, x2: number, z2: number) => {
      const mx = (x1 + x2) / 2;
      const mz = (z1 + z2) / 2;
      return Math.hypot(mx - px, mz - pz) <= reach + CHUNK_SIZE * 0.8;
    };
    const pointNear = (x: number, z: number) => Math.hypot(x - px, z - pz) <= reach;

    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const x = i * CHUNK_SIZE;
        const z = j * CHUNK_SIZE;
        const e = edgeOpen(seed, i, j, "h");
        const n = edgeOpen(seed, i, j, "v");
        if (e && segNear(x, z, x + CHUNK_SIZE, z)) {
          roads.push({ x1: x, z1: z, x2: x + CHUNK_SIZE, z2: z });
        }
        if (n && segNear(x, z, x, z + CHUNK_SIZE)) {
          roads.push({ x1: x, z1: z, x2: x, z2: z + CHUNK_SIZE });
        }
        if (pointNear(x, z)) {
          const arms: string[] = [];
          if (e) arms.push("+x");
          if (edgeOpen(seed, i - 1, j, "h")) arms.push("-x");
          if (n) arms.push("+z");
          if (edgeOpen(seed, i, j - 1, "v")) arms.push("-z");
          if (arms.length >= 2) intersections.push({ x, z, arms });
        }
        if (curveOpen(seed, i, j) && pointNear(x + EDGE, z + EDGE)) {
          curves.push({ cx: x + EDGE, cz: z + EDGE, r: EDGE, from: Math.PI, to: Math.PI * 1.5 });
        }
        for (const lot of dirtLotsInChunk(i, j)) {
          if (!pointNear((lot.x1 + lot.x2) / 2, (lot.z1 + lot.z2) / 2)) continue;
          lots.push({ x1: lot.x1, z1: lot.z1, x2: lot.x2, z2: lot.z2 });
          for (const m of lot.mounds) mounds.push({ ...m });
        }
      }
    }
    return { roads, curves, intersections, lots, mounds };
  };

  const dispose = () => {
    for (const chunk of [...chunks.values()]) removeChunk(chunk);
    scene.remove(worldRoot);
    worldRoot.clear();
    for (const o of ownedWorld) o.dispose();
    ownedWorld.length = 0;
  };

  return {
    spawn,
    get activeChunks() {
      return chunks.size;
    },
    get trafficCounts(): TrafficCounts {
      const counts: TrafficCounts = { peds: 0, cyclists: 0, cars: 0 };
      for (const chunk of chunks.values()) {
        for (const a of chunk.actors) {
          if (a.kind === "ped") counts.peds += 1;
          else if (a.kind === "cyclist") counts.cyclists += 1;
          else counts.cars += 1;
        }
      }
      return counts;
    },
    roadHalf: ROAD_HALF,
    update,
    collides,
    collectCoins,
    spinCoins: spin,
    heightAt,
    surfaceAt,
    sampleMinimap,
    dispose,
  };
}

/**
 * Builds a mound mesh from the same smooth bump formula as `lotHeightAt`:
 * height = LOT_TOP + h * (1 - (d / r)^2)^2. Vertices sit exactly on that heightfield
 * (radial rings, low-poly), so the ride physics and the visible sand surface agree.
 */
function buildMoundGeometry(
  T: typeof import("three"),
  m: DirtMound,
  cx: number,
  cz: number,
  high: boolean,
): THREE.BufferGeometry {
  const rings = high ? 7 : 5;
  const segs = high ? 18 : 12;
  const mx = m.x - cx;
  const mz = m.z - cz;
  const positions: number[] = [];
  const point = (ring: number, seg: number): [number, number, number] => {
    const radius = (m.r * ring) / rings;
    const a = (seg / segs) * Math.PI * 2;
    const x = mx + Math.cos(a) * radius;
    const z = mz + Math.sin(a) * radius;
    const k = 1 - (radius / m.r) * (radius / m.r);
    return [x, LOT_TOP + m.h * k * k, z];
  };
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const center: [number, number, number] = [mx, LOT_TOP + m.h, mz];
  for (let s = 0; s < segs; s++) {
    /* Centre fan to the first ring (wound so normals face up). */
    pushTri(center, point(1, s + 1), point(1, s));
    for (let r = 1; r < rings; r++) {
      const a0 = point(r, s);
      const a1 = point(r, s + 1);
      const b0 = point(r + 1, s);
      const b1 = point(r + 1, s + 1);
      pushTri(a0, a1, b0);
      pushTri(a1, b1, b0);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

type Scene3D = THREE.Scene;
