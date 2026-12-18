/**
 * Free-roam city world for Ride Your Setup.
 *
 * A finite, hand-laid city inspired by a downtown river district: seven north-south and
 * seven east-west streets form 49 learnable junctions and 36 blocks (downtown towers in
 * the middle, mid-rise around them, parks and a riverside canal to the south). Two
 * memorable crossings: an arched bridge on the central street over the canal, and a
 * sunken tunnel under a plaza on the east side. Every junction is a real four-way
 * choice, the city has a fixed edge (a low concrete barrier at the limit), and the road
 * network never changes: turn around and the same streets are there.
 *
 * Traffic is route based, not chunk based. A fixed, bounded set of cars (sedans, SUVs,
 * vans and a couple of police cars), cyclists and pedestrians moves continuously along
 * the network and around block sidewalks. Nothing respawns in view, nothing despawns
 * when the player turns around, and no vehicles are motorcycles.
 *
 * Surfaces: road, sidewalk, canal bridge decks and the tunnel floor all come from the
 * same pure height/surface functions the renderer and the ride physics share.
 */
import type * as THREE from "three";

export const CHUNK_SIZE = 64;
const ROAD_HALF = 4.2;
const WALK_W = 2.0;
const SETBACK = 8.5;
const WALK_TOP = 0.16;
const LOT_TOP = 0.04;
const ROAD_TOP = 0.03;
const COIN_R = 1.25;

/** Street grid lines, metres. Seven lines on each axis, 64 m apart. */
export const CITY_LINES = [-192, -128, -64, 0, 64, 128, 192];
/** Reachable limits: the barrier sits at BOUND, a half block beyond the outer street. */
export const CITY_BOUND = 212;
/* Canal runs east-west between the last two street rows. */
const CANAL_Z1 = 144;
const CANAL_Z2 = 176;
const WATER_Y = -1.5;
/* Sunken tunnel on the east street, between two junctions, under a plaza deck. */
const TUNNEL_X = 64;
const TUNNEL_Z1 = 76;
const TUNNEL_Z2 = 116;
const TUNNEL_FLAT1 = 84;
const TUNNEL_FLAT2 = 108;
const TUNNEL_DEPTH = 3.2;
const TUNNEL_RAMP = 8;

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

const DIRT_LOT: DirtLot = {
  id: "dirt-core",
  x1: 8.5,
  z1: 8.5,
  x2: 56,
  z2: 56,
  mounds: [
    { x: 18, z: 16.5, r: 7.0, h: 1.8 },
    { x: 36, z: 34, r: 6.0, h: 1.5 },
    { x: 20, z: 42, r: 4.4, h: 1.05 },
  ],
};

export const DIRT_LOTS: DirtLot[] = [DIRT_LOT];

export interface MinimapRoad {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface MinimapIntersection {
  x: number;
  z: number;
  arms: string[];
}

export interface MinimapData {
  roads: MinimapRoad[];
  /** Bridge decks and tunnel bores, drawn in their own colour. */
  bridges: MinimapRoad[];
  tunnels: MinimapRoad[];
  intersections: MinimapIntersection[];
  lots: { x1: number; z1: number; x2: number; z2: number }[];
  mounds: DirtMound[];
  water: { x1: number; z1: number; x2: number; z2: number };
  bounds: { x1: number; z1: number; x2: number; z2: number };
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
  readonly roadHalf: number;
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  update(px: number, pz: number, now: number): void;
  collides(x: number, z: number, radius: number): boolean;
  /** True when (x, z) is in the canal (not on a bridge). */
  inWater(x: number, z: number): boolean;
  /** True when (x, z) is outside the city barrier. */
  outOfBounds(x: number, z: number): boolean;
  collectCoins(x: number, z: number, radius: number): number;
  spinCoins(t: number): void;
  heightAt(x: number, z: number): number;
  surfaceAt(x: number, z: number): SurfaceKind;
  sampleMinimap(px: number, pz: number, radius: number): MinimapData;
  dispose(): void;
}

const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/* ------------------------------------------------------------------ layout queries */

function nearestLine(v: number): { dist: number; line: number } {
  let best = Infinity;
  let line = 0;
  for (const l of CITY_LINES) {
    const d = Math.abs(v - l);
    if (d < best) {
      best = d;
      line = l;
    }
  }
  return { dist: best, line };
}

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

const inCanalZ = (z: number) => z > CANAL_Z1 && z < CANAL_Z2;

/** Deck height of the canal bridges: an arch on the central street, gentle humps elsewhere. */
function bridgeHeight(lineX: number, z: number): number {
  const t = clamp((z - CANAL_Z1) / (CANAL_Z2 - CANAL_Z1), 0, 1);
  if (lineX === 0) return ROAD_TOP + 2.2 * Math.pow(Math.sin(Math.PI * t), 1.15);
  return ROAD_TOP + 0.55 * Math.sin(Math.PI * t);
}

function inTunnelCorridor(x: number, z: number): boolean {
  return Math.abs(x - TUNNEL_X) <= ROAD_HALF && z >= TUNNEL_Z1 && z <= TUNNEL_Z2;
}

function tunnelDepthAt(z: number): number {
  if (z <= TUNNEL_FLAT1) return TUNNEL_DEPTH * smooth((z - TUNNEL_Z1) / TUNNEL_RAMP);
  if (z >= TUNNEL_FLAT2) return TUNNEL_DEPTH * smooth((TUNNEL_Z2 - z) / TUNNEL_RAMP);
  return TUNNEL_DEPTH;
}

/** Surface classification shared by physics and the renderer. */
function surfaceAtPoint(x: number, z: number): SurfaceKind {
  if (lotAt(x, z)) return "dirt";
  if (inTunnelCorridor(x, z)) return "road";
  if (inCanalZ(z)) {
    const nx = nearestLine(x);
    if (nx.dist <= ROAD_HALF) return "road";
    if (nx.dist <= ROAD_HALF + WALK_W) return "walk";
    return "grass";
  }
  if (Math.abs(x) > CITY_BOUND || Math.abs(z) > CITY_BOUND) return "grass";
  const nx = nearestLine(x);
  const nz = nearestLine(z);
  const insideX = Math.abs(x) <= CITY_LINES[CITY_LINES.length - 1] + ROAD_HALF + WALK_W;
  const insideZ = Math.abs(z) <= CITY_LINES[CITY_LINES.length - 1] + ROAD_HALF + WALK_W;
  if (nz.dist <= ROAD_HALF && insideX) return "road";
  if (nx.dist <= ROAD_HALF && insideZ) return "road";
  if (nz.dist > ROAD_HALF && nz.dist <= ROAD_HALF + WALK_W && insideX) return "walk";
  if (nx.dist > ROAD_HALF && nx.dist <= ROAD_HALF + WALK_W && insideZ) return "walk";
  return "grass";
}

function heightAtPoint(x: number, z: number): number {
  const lot = lotHeightAt(x, z);
  if (lot !== null) return lot;
  if (inTunnelCorridor(x, z)) return ROAD_TOP - tunnelDepthAt(z);
  if (inCanalZ(z)) {
    const nx = nearestLine(x);
    if (nx.dist <= ROAD_HALF) return bridgeHeight(nx.line, z) + ROAD_TOP;
    if (nx.dist <= ROAD_HALF + WALK_W) return bridgeHeight(nx.line, z) + WALK_TOP;
    return WATER_Y;
  }
  if (Math.abs(x) > CITY_BOUND || Math.abs(z) > CITY_BOUND) return 0;
  return surfaceAtPoint(x, z) === "walk" ? WALK_TOP : 0;
}

/* ------------------------------------------------------------------ traffic */

type CarVariant = "sedan" | "suv" | "van" | "police";

interface Actor {
  id: number;
  kind: "car" | "cyclist" | "ped";
  variant?: CarVariant;
  group: THREE.Group;
  wheels: THREE.Object3D[];
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  phase: number;
  baseSpeed: number;
  speed: number;
  /* Vehicles: grid node, direction, progress 0..64 along the edge. */
  ix: number;
  iz: number;
  dx: number;
  dz: number;
  prog: number;
  lane: number;
  turnSlow: number;
  length: number;
  spin: number;
  /* Pedestrians: block loop and distance along its perimeter. */
  bx: number;
  bz: number;
  perimT: number;
  perim: number;
  wx0: number;
  wx1: number;
  wz0: number;
  wz1: number;
  yaw: number;
}

const DIRS: { dx: number; dz: number }[] = [
  { dx: 1, dz: 0 },
  { dx: -1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: 0, dz: -1 },
];

const yawOfDir = (dx: number, dz: number) => Math.atan2(-dz, dx);

export function createFreeWorld(
  T: typeof import("three"),
  scene: Scene3D,
  opts: { seed: number; accent: number; quality?: "high" | "low" },
): FreeWorld {
  const seed = opts.seed;
  const high = opts.quality !== "low";
  const worldRoot = new T.Group();
  scene.add(worldRoot);
  const ownedWorld: { dispose(): void }[] = [];

  /* ---------------------------------------------------------------- materials */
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
  const tunnelMat = lambert(0x1b2028, { side: T.DoubleSide });
  const walkMat = lambert(0x3d444f, { side: T.DoubleSide });
  const curbMat = lambert(0x535c69);
  const barrierMat = lambert(0x8a8f98);
  const waterMat = lambert(0x123545, { emissive: 0x05202c, emissiveIntensity: 0.4 });
  const quayMat = lambert(0x4c535e);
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

  /* Spawn just west of the central junction, facing east into it. */
  const spawn = { x: -17, z: 0, yaw: Math.PI / 2 };

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const m = new T.Mesh(unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  const addTree = (parent: THREE.Object3D, x: number, z: number, y: number, scale: number, salt: number) => {
    const g = new T.Group();
    g.position.set(x, y, z);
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

  /* ---------------------------------------------------------------- sky, horizon */
  {
    const skyGeo = trackGeo(new T.SphereGeometry(380, 24, 12));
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
    const skyDome = new T.Mesh(skyGeo, skyMat);
    skyDome.frustumCulled = false;
    skyDome.renderOrder = -10;
    worldRoot.add(skyDome);

    const starCount = 220;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = hash(seed, i, 3, 81) * Math.PI * 2;
      const elev = 0.12 + hash(seed, i, 7, 82) * 1.25;
      const r = 350;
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

    const moonGeo = trackGeo(new T.CircleGeometry(11, 24));
    const moonMat = basic(0xf3ead6, { fog: false, depthWrite: false });
    const moon = new T.Mesh(moonGeo, moonMat);
    moon.position.set(-120, 150, -250);
    moon.lookAt(0, 1, 0);
    moon.renderOrder = -8;
    worldRoot.add(moon);

    const farGeo = trackGeo(new T.CircleGeometry(440, 32));
    farGeo.rotateX(-Math.PI / 2);
    const farMat = lambert(0x101713);
    const far = new T.Mesh(farGeo, farMat);
    far.position.y = -0.28;
    worldRoot.add(far);

    const hillGeos = [
      trackGeo(new T.ConeGeometry(46, 34, 5, 1)),
      trackGeo(new T.ConeGeometry(62, 46, 6, 1)),
      trackGeo(new T.ConeGeometry(36, 24, 5, 1)),
    ];
    const hillMats = [lambert(0x1b2a33), lambert(0x20313a), lambert(0x16242d)];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + hash(seed, i, 1, 91) * 0.28;
      const r = 185 + hash(seed, i, 2, 92) * 62;
      const h = hillGeos[Math.floor(hash(seed, i, 4, 93) * hillGeos.length) % hillGeos.length];
      const hill = new T.Mesh(h, hillMats[i % hillMats.length]);
      const scale = 0.8 + hash(seed, i, 5, 94) * 0.6;
      hill.scale.set(scale, scale * (0.85 + hash(seed, i, 6, 95) * 0.5), scale);
      hill.position.set(Math.cos(a) * r, 5, Math.sin(a) * r);
      hill.rotation.y = hash(seed, i, 7, 96) * Math.PI;
      worldRoot.add(hill);
    }
  }

  /* ---------------------------------------------------------------- shared instance marks */
  const dashMats: THREE.Matrix4[] = [];
  const paintMats: THREE.Matrix4[] = [];
  const winLitMats: THREE.Matrix4[] = [];
  const winDarkMats: THREE.Matrix4[] = [];
  const tuftMats: THREE.Matrix4[] = [];
  const pushMark = (
    list: THREE.Matrix4[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    list.push(dummy.matrix.clone());
  };
  const bakeMarks = (list: THREE.Matrix4[], mat: THREE.Material, geo: THREE.BufferGeometry = unitBox) => {
    if (!list.length) return;
    const inst = new T.InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) inst.setMatrixAt(i, list[i]);
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    worldRoot.add(inst);
  };

  const colliders: Collider[] = [];
  const coins: { x: number; z: number; collected: boolean }[] = [];

  /* ---------------------------------------------------------------- ground + water */
  addBox(worldRoot, 520, 0.2, 520, groundMat, 0, -0.2, 0);
  /* Canal water + quay walls. */
  addBox(worldRoot, 470, 0.1, CANAL_Z2 - CANAL_Z1, waterMat, 0, WATER_Y, (CANAL_Z1 + CANAL_Z2) / 2);
  for (const zEdge of [CANAL_Z1, CANAL_Z2]) {
    for (let s = 0; s < CITY_LINES.length + 1; s++) {
      const from = s === 0 ? -CITY_BOUND : CITY_LINES[s - 1] + ROAD_HALF + WALK_W + 0.2;
      const to = s === CITY_LINES.length ? CITY_BOUND : CITY_LINES[s] - ROAD_HALF - WALK_W - 0.2;
      if (to - from > 1) {
        addBox(worldRoot, to - from, 1.9, 0.5, quayMat, (from + to) / 2, 0.35, zEdge + (zEdge === CANAL_Z1 ? -0.25 : 0.25));
      }
    }
  }

  /* City limit barrier: low concrete barrier and chain posts at the reachable edge. */
  for (const side of [-1, 1]) {
    addBox(worldRoot, CITY_BOUND * 2 + 2, 0.85, 0.5, barrierMat, 0, 0.425, side * (CITY_BOUND + 0.25));
    addBox(worldRoot, 0.5, 0.85, CITY_BOUND * 2 + 2, barrierMat, side * (CITY_BOUND + 0.25), 0.425, 0);
    addBox(worldRoot, CITY_BOUND * 2 + 2, 0.06, 0.06, yellowMat, 0, 0.92, side * (CITY_BOUND + 0.25));
    addBox(worldRoot, 0.06, 0.06, CITY_BOUND * 2 + 2, yellowMat, side * (CITY_BOUND + 0.25), 0.92, 0);
  }

  /* ---------------------------------------------------------------- road network */
  const surfaceStrip = (
    points: { x: number; z: number; y: number }[],
    halfW: number,
    mat: THREE.Material,
    axis: "x" | "z",
  ) => {
    const geo = new T.BufferGeometry();
    const pos: number[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const quad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number) => {
        pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
      };
      if (axis === "z") {
        /* strip running along z; halfW is along x */
        quad(a.x - halfW, a.y, a.z, a.x + halfW, a.y, a.z, b.x + halfW, b.y, b.z, b.x - halfW, b.y, b.z);
      } else {
        quad(a.x, a.y, a.z - halfW, a.x, a.y, a.z + halfW, b.x, b.y, b.z + halfW, b.x, b.y, b.z - halfW);
      }
    }
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    ownedWorld.push(geo);
    const mesh = new T.Mesh(geo, mat);
    worldRoot.add(mesh);
    return mesh;
  };

  const drawIntersection = (x: number, z: number) => {
    addBox(worldRoot, ROAD_HALF * 2, 0.06, ROAD_HALF * 2, roadMat, x, 0.0, z);
    /* Crosswalk stripes on all four approaches + stop bars. */
    for (const sx of [-1, 1]) {
      for (let k = -3; k <= 3; k++) {
        pushMark(paintMats, x + sx * (ROAD_HALF + 1.3), 0.038, z + k * 1.15, 0.55, 0.02, 0.58);
        pushMark(paintMats, x + k * 1.15, 0.038, z + sx * (ROAD_HALF + 1.3), 0.58, 0.02, 0.55);
      }
    }
  };

  const drawHorizontalRoad = (z: number, x0: number, x1: number) => {
    const len = x1 - x0;
    const mid = (x0 + x1) / 2;
    addBox(worldRoot, len, 0.06, ROAD_HALF * 2, roadMat, mid, 0.0, z);
    for (const side of [-1, 1]) {
      addBox(worldRoot, len, WALK_TOP, WALK_W, walkMat, mid, WALK_TOP / 2, z + side * (ROAD_HALF + WALK_W / 2));
      addBox(worldRoot, len, 0.05, 0.22, curbMat, mid, WALK_TOP + 0.005, z + side * (ROAD_HALF + 0.11));
    }
    const dashCount = Math.floor(len / 8);
    for (let i = 0; i < dashCount; i++) {
      pushMark(dashMats, x0 + 5 + i * 8, 0.036, z, 2.6, 0.02, 0.12);
    }
  };

  /** Vertical road segment at x from z0 to z1. `mode` handles tunnel ramps and canal bridges. */
  const drawVerticalRoad = (x: number, z0: number, z1: number) => {
    if (z1 <= z0) return;
    if (x === TUNNEL_X && z0 >= 64 && z1 <= 128) {
      /* Split around the sunken tunnel under the plaza. */
      addBox(worldRoot, ROAD_HALF * 2, 0.06, TUNNEL_Z1 - z0, roadMat, x, 0.0, (z0 + TUNNEL_Z1) / 2);
      for (const side of [-1, 1]) {
        addBox(worldRoot, WALK_W, WALK_TOP, TUNNEL_Z1 - z0, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, (z0 + TUNNEL_Z1) / 2);
      }
      /* Tunnel floor following the exact height profile of heightAt. */
      const pts: { x: number; z: number; y: number }[] = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const z = TUNNEL_Z1 + ((TUNNEL_Z2 - TUNNEL_Z1) * i) / steps;
        pts.push({ x, z, y: ROAD_TOP - tunnelDepthAt(z) });
      }
      surfaceStrip(pts, ROAD_HALF, tunnelMat, "z");
      /* Tunnel walls, ceiling/plaza deck, portal frames. */
      const wallLen = TUNNEL_Z2 - TUNNEL_Z1;
      const wallMat = lambert(0x232a33);
      for (const side of [-1, 1]) {
        addBox(worldRoot, 0.55, 4.0, wallLen, wallMat, x + side * (ROAD_HALF + 0.28), -1.5, (TUNNEL_Z1 + TUNNEL_Z2) / 2);
        addBox(worldRoot, 0.08, 0.32, wallLen, yellowMat, x + side * (ROAD_HALF - 0.02), ROAD_TOP - 0.35, (TUNNEL_Z1 + TUNNEL_Z2) / 2 - 6);
      }
      addBox(worldRoot, ROAD_HALF * 2 + 1.1, 0.5, TUNNEL_FLAT2 - TUNNEL_FLAT1 + 2, walkMat, x, 0.25, (TUNNEL_FLAT1 + TUNNEL_FLAT2) / 2);
      /* Plaza floor on top of the tunnel. */
      addBox(worldRoot, ROAD_HALF * 2 + 1.1, 0.1, TUNNEL_Z2 - TUNNEL_Z1, quayMat, x, 0.55, (TUNNEL_Z1 + TUNNEL_Z2) / 2);
      for (const zf of [TUNNEL_Z1, TUNNEL_Z2]) {
        addBox(worldRoot, ROAD_HALF * 2 + 1.3, 0.5, 0.5, walkMat, x, 0.56, zf + (zf === TUNNEL_Z1 ? -0.15 : 0.15));
      }
      /* Plaza trees on the deck. */
      for (const [tx, tz, sc] of [
        [x - 2.8, 90, 0.62],
        [x + 2.9, 98, 0.7],
        [x - 2.6, 104, 0.66],
      ] as [number, number, number][]) {
        addTree(worldRoot, tx, tz, 0.6, sc, tz);
      }
      /* Road resumes at grade on the far side. */
      addBox(worldRoot, ROAD_HALF * 2, 0.06, z1 - TUNNEL_Z2, roadMat, x, 0.0, (TUNNEL_Z2 + z1) / 2);
      for (const side of [-1, 1]) {
        addBox(worldRoot, WALK_W, WALK_TOP, z1 - TUNNEL_Z2, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, (TUNNEL_Z2 + z1) / 2);
      }
      for (let d = 0; d < 2; d++) {
        pushMark(dashMats, x, 0.036, z0 + 4 + d * 6, 0.12, 0.02, 2.6);
        pushMark(dashMats, x, 0.036, z1 - 4 - d * 6, 0.12, 0.02, 2.6);
      }
      return;
    }
    if (z1 <= CANAL_Z1 || z0 >= CANAL_Z2) {
      const len = z1 - z0;
      const mid = (z0 + z1) / 2;
      addBox(worldRoot, ROAD_HALF * 2, 0.06, len, roadMat, x, 0.0, mid);
      for (const side of [-1, 1]) {
        addBox(worldRoot, WALK_W, WALK_TOP, len, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, mid);
        addBox(worldRoot, 0.22, 0.05, len, curbMat, x + side * (ROAD_HALF + 0.11), WALK_TOP + 0.005, mid);
      }
      const dashCount = Math.floor(len / 8);
      for (let i = 0; i < dashCount; i++) {
        pushMark(dashMats, x, 0.036, z0 + 5 + i * 8, 0.12, 0.02, 2.6);
      }
      return;
    }
    /* Segment crosses the canal: approach + bridge deck + continuation. */
    const aEnd = Math.min(z1, CANAL_Z1);
    const bStart = Math.max(z0, CANAL_Z2);
    if (aEnd > z0) {
      addBox(worldRoot, ROAD_HALF * 2, 0.06, aEnd - z0, roadMat, x, 0.0, (z0 + aEnd) / 2);
      for (const side of [-1, 1]) {
        addBox(worldRoot, WALK_W, WALK_TOP, aEnd - z0, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, (z0 + aEnd) / 2);
      }
    }
    if (z1 > bStart) {
      addBox(worldRoot, ROAD_HALF * 2, 0.06, z1 - bStart, roadMat, x, 0.0, (bStart + z1) / 2);
      for (const side of [-1, 1]) {
        addBox(worldRoot, WALK_W, WALK_TOP, z1 - bStart, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, (bStart + z1) / 2);
      }
    }
    /* Bridge deck (strip follows bridgeHeight), plus raised sidewalks and railings. */
    const pts: { x: number; z: number; y: number }[] = [];
    const steps = high ? 20 : 12;
    for (let i = 0; i <= steps; i++) {
      const z = CANAL_Z1 + ((CANAL_Z2 - CANAL_Z1) * i) / steps;
      pts.push({ x, z, y: bridgeHeight(x, z) });
    }
    surfaceStrip(pts, ROAD_HALF, roadMat, "z");
    for (const side of [-1, 1]) {
      const walkPts = pts.map((p) => ({ x: p.x + side * (ROAD_HALF + WALK_W / 2), z: p.z, y: p.y + WALK_TOP }));
      surfaceStrip(walkPts, WALK_W / 2, walkMat, "z");
      /* Railings + posts along the bridge edge. */
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = x + side * (ROAD_HALF + WALK_W + 0.08);
        const mz = (a.z + b.z) / 2;
        const my = (a.y + b.y) / 2 + WALK_TOP + 0.85;
        const len = Math.hypot(b.z - a.z, b.y - a.y);
        addBox(worldRoot, 0.12, 0.14, len, poleMat, mx, my, mz, Math.atan2(b.y - a.y, b.z - a.z));
      }
      for (const zPost of [CANAL_Z1 + 1, CANAL_Z1 + 8, CANAL_Z1 + 16, CANAL_Z1 + 24, CANAL_Z2 - 1]) {
        const y = bridgeHeight(x, zPost) + WALK_TOP;
        addBox(worldRoot, 0.14, 1.0, 0.14, poleMat, x + side * (ROAD_HALF + WALK_W + 0.08), y + 0.5, zPost);
      }
    }
    /* Arch bridge landmark: two lamp pylons on the central street. */
    if (x === 0) {
      for (const zp of [CANAL_Z1 + 4, CANAL_Z2 - 4]) {
        for (const side of [-1, 1]) {
          const y = bridgeHeight(x, zp) + WALK_TOP;
          const pylon = new T.Group();
          pylon.position.set(x + side * (ROAD_HALF + WALK_W + 0.3), y, zp);
          const post = new T.Mesh(poleGeo, poleMat);
          post.position.y = 3.2;
          post.scale.set(1.4, 1.25, 1.4);
          pylon.add(post);
          addBox(pylon, 0.55, 0.16, 0.34, lampMat, 0, 6.2, 0);
          worldRoot.add(pylon);
        }
      }
    }
    /* Yellow centre dashes across the deck. */
    for (let i = 0; i < 4; i++) {
      const z = CANAL_Z1 + 3 + i * 7.5;
      pushMark(dashMats, x, bridgeHeight(x, z) + 0.035, z, 0.12, 0.02, 2.6);
    }
  };

  for (const z of CITY_LINES) {
    for (let i = 0; i < CITY_LINES.length - 1; i++) {
      drawHorizontalRoad(z, CITY_LINES[i] + ROAD_HALF, CITY_LINES[i + 1] - ROAD_HALF);
    }
  }
  for (const x of CITY_LINES) {
    for (let i = 0; i < CITY_LINES.length - 1; i++) {
      const z0 = CITY_LINES[i];
      const z1 = CITY_LINES[i + 1];
      drawVerticalRoad(x, z0 + ROAD_HALF, z1 - ROAD_HALF);
    }
  }
  for (const x of CITY_LINES) {
    for (const z of CITY_LINES) drawIntersection(x, z);
  }

  /* Street lamps at the inner junctions (corners), scaled down outside the core. */
  for (let ix = 0; ix < CITY_LINES.length; ix++) {
    for (let iz = 0; iz < CITY_LINES.length; iz++) {
      const x = CITY_LINES[ix];
      const z = CITY_LINES[iz];
      const core = ix >= 1 && ix <= 5 && iz >= 1 && iz <= 5;
      if (!core) continue;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const lamp = new T.Group();
          lamp.position.set(x + sx * (ROAD_HALF + WALK_W + 0.35), WALK_TOP, z + sz * (ROAD_HALF + WALK_W + 0.35));
          const pole = new T.Mesh(poleGeo, poleMat);
          pole.position.y = 2.6;
          lamp.add(pole);
          addBox(lamp, 1.2, 0.08, 0.08, poleMat, -sx * 0.6, 5.1, 0);
          addBox(lamp, 0.55, 0.14, 0.28, lampMat, -sx * 1.15, 5.02, 0);
          worldRoot.add(lamp);
        }
      }
    }
  }

  /* ---------------------------------------------------------------- blocks + buildings */
  const parkBlocks = new Set(["1,3", "2,2", "4,3"]);
  const innerLo = SETBACK;
  const innerHi = CHUNK_SIZE - SETBACK;

  const addBuilding = (cx: number, cz: number, w: number, d: number, h: number, matIdx: number, bx: number, bz: number) => {
    const mat = bldMats[Math.abs(matIdx) % bldMats.length];
    addBox(worldRoot, w, h, d, mat, cx, h / 2, cz);
    addBox(worldRoot, w + 0.5, 0.45, d + 0.5, bldMats[(Math.abs(matIdx) + 1) % bldMats.length], cx, h + 0.22, cz);
    /* Rooftop plant box on taller blocks. */
    if (h > 16) addBox(worldRoot, w * 0.32, 1.6, d * 0.32, bldMats[(Math.abs(matIdx) + 2) % bldMats.length], cx + w * 0.12, h + 1.2, cz - d * 0.1);
    colliders.push({ x: cx, z: cz, hx: w / 2, hz: d / 2 });
    /* Window grids on the four faces as shared instanced panes. */
    const rows = Math.min(high ? 7 : 3, Math.max(1, Math.floor(h / 4.4)));
    const colsX = Math.max(1, Math.min(7, Math.floor(w / 3.6)));
    const colsZ = Math.max(1, Math.min(7, Math.floor(d / 3.6)));
    for (let r = 0; r < rows; r++) {
      const wy = 2.4 + r * 4.0;
      if (wy > h - 1) break;
      for (let c = 0; c < colsX; c++) {
        const px = cx + (c - (colsX - 1) / 2) * (w / colsX);
        for (const side of [-1, 1]) {
          const lit = hash(seed, bx * 7 + Math.round(px), bz * 9 + r * 5 + c + side, 42) > 0.52;
          pushMark(lit ? winLitMats : winDarkMats, px, wy, cz + side * (d / 2 + 0.035), 1.45, 0.95, 0.06);
        }
      }
      for (let c = 0; c < colsZ; c++) {
        const pz = cz + (c - (colsZ - 1) / 2) * (d / colsZ);
        for (const side of [-1, 1]) {
          const lit = hash(seed, bx * 13 + Math.round(pz), bz * 11 + r * 7 + c + side, 43) > 0.52;
          pushMark(lit ? winLitMats : winDarkMats, cx + side * (w / 2 + 0.035), wy, pz, 0.06, 0.95, 1.45);
        }
      }
    }
  };

  for (let bx = 0; bx < CITY_LINES.length - 1; bx++) {
    for (let bz = 0; bz < CITY_LINES.length - 1; bz++) {
      const wx0 = CITY_LINES[bx];
      const wz0 = CITY_LINES[bz];
      const key = `${bx},${bz}`;
      /* Riverside blocks (the row cut by the canal) stay parkland. */
      if (bz === CITY_LINES.length - 2) {
        for (let t = 0; t < 4; t++) {
          const tx = wx0 + innerLo + hash(seed, bx, t, 301 + bz) * (innerHi - innerLo);
          const tz1 = CANAL_Z1 - 10;
          const tz = (t % 2 === 0 ? wz0 + innerLo : CANAL_Z2 + 2) + hash(seed, bx, t, 302) * 10;
          const tzClamped = t % 2 === 0 ? Math.min(tz, tz1) : tz;
          if (tzClamped > wz0 + 4 && tzClamped < wz0 + CHUNK_SIZE - 4) {
            if (Math.abs(tx - TUNNEL_X) > 8) addTree(worldRoot, tx, tzClamped, 0, 0.85 + hash(seed, bx, t, 303) * 0.4, t);
          }
        }
        continue;
      }
      /* Dirt lot block: sand base, mounds from the heightfield, boulders. */
      if (wx0 === 0 && wz0 === 0) {
        const lot = DIRT_LOT;
        const lw = lot.x2 - lot.x1;
        const ld = lot.z2 - lot.z1;
        addBox(worldRoot, lw, LOT_TOP * 2, ld, sandMat, (lot.x1 + lot.x2) / 2, 0, (lot.z1 + lot.z2) / 2);
        for (const m of lot.mounds) {
          const geo = buildMoundGeometry(T, m, high);
          ownedWorld.push(geo);
          worldRoot.add(new T.Mesh(geo, sandMat));
        }
        for (let i = 0; i < 2; i++) {
          const rock = new T.Mesh(rockGeo, rockMat);
          rock.position.set(lot.x1 + 1.6 + hash(seed, i, bx, 71) * (lw - 3.2), 0.32, lot.z1 + 1.2 + hash(seed, bx, i, 72) * (ld - 2.4));
          rock.scale.setScalar(0.7 + hash(seed, bx, bz + i, 73) * 0.6);
          worldRoot.add(rock);
        }
        continue;
      }
      const cx = wx0 + CHUNK_SIZE / 2;
      const cz = wz0 + CHUNK_SIZE / 2;
      if (parkBlocks.has(key)) {
        /* Park: trees, paths and benches, no buildings. */
        const n = high ? 7 : 4;
        for (let t = 0; t < n; t++) {
          const tx = cx + (hash(seed, bx * 3 + t, bz, 311) - 0.5) * (CHUNK_SIZE - 2 * innerLo);
          const tz = cz + (hash(seed, bx, bz * 5 + t, 312) - 0.5) * (CHUNK_SIZE - 2 * innerLo);
          addTree(worldRoot, tx, tz, 0, 0.8 + hash(seed, bx + t, bz, 313) * 0.55, t);
        }
        addBox(worldRoot, 2.2, 0.05, 2.2, walkMat, cx, 0.03, cz);
        addBox(worldRoot, 0.9, 0.08, 0.4, poleMat, cx + 3, 0.3, cz + 2);
        continue;
      }
      const core = wx0 >= -64 && wx0 + CHUNK_SIZE <= 128 && wz0 >= -128 && wz0 + CHUNK_SIZE <= 64;
      const mid = Math.abs(wx0) <= 128 && Math.abs(wz0) <= 128;
      /* Split the block interior into 1, 2 or 4 buildings. */
      const split = hash(seed, bx, bz, 321);
      const parcels: { x: number; z: number; w: number; d: number }[] = [];
      const ax0 = wx0 + innerLo;
      const ax1 = wx0 + innerHi;
      const az0 = wz0 + innerLo;
      const az1 = wz0 + innerHi;
      if (split < 0.3) {
        parcels.push({ x: cx, z: cz, w: ax1 - ax0 - 1, d: az1 - az0 - 1 });
      } else if (split < 0.72) {
        const vertical = hash(seed, bx, bz, 322) > 0.5;
        if (vertical) {
          const gap = 2.4;
          const w = (ax1 - ax0 - gap) / 2;
          parcels.push({ x: ax0 + w / 2, z: cz, w: w - 1, d: az1 - az0 - 1 });
          parcels.push({ x: ax1 - w / 2, z: cz, w: w - 1, d: az1 - az0 - 1 });
        } else {
          const gap = 2.4;
          const d = (az1 - az0 - gap) / 2;
          parcels.push({ x: cx, z: az0 + d / 2, w: ax1 - ax0 - 1, d: d - 1 });
          parcels.push({ x: cx, z: az1 - d / 2, w: ax1 - ax0 - 1, d: d - 1 });
        }
      } else {
        const gap = 2.0;
        const w = (ax1 - ax0 - gap) / 2;
        const d = (az1 - az0 - gap) / 2;
        parcels.push({ x: ax0 + w / 2, z: az0 + d / 2, w: w - 1.5, d: d - 1.5 });
        parcels.push({ x: ax1 - w / 2, z: az0 + d / 2, w: w - 1.5, d: d - 1.5 });
        parcels.push({ x: ax0 + w / 2, z: az1 - d / 2, w: w - 1.5, d: d - 1.5 });
        parcels.push({ x: ax1 - w / 2, z: az1 - d / 2, w: w - 1.5, d: d - 1.5 });
      }
      parcels.forEach((par, pi) => {
        const shrink = 0.7 + hash(seed, bx * 5 + pi, bz * 3, 331) * 0.25;
        const w = par.w * shrink;
        const d = par.d * (0.75 + hash(seed, bx + pi, bz * 7, 332) * 0.2);
        let h: number;
        if (core) h = 20 + hash(seed, bx * 9 + pi, bz * 11, 333) * 24;
        else if (mid) h = 10 + hash(seed, bx * 9 + pi, bz * 11, 333) * 13;
        else h = 6.5 + hash(seed, bx * 9 + pi, bz * 11, 333) * 8;
        if (!high) h *= 0.8;
        addBuilding(par.x, par.z, w, Math.min(d, par.d * 0.95), h, bx * 3 + bz + pi, bx, bz);
      });
      /* A street tree or two on the block corners. */
      for (let t = 0; t < 2; t++) {
        const tx = t === 0 ? wx0 + ROAD_HALF + WALK_W + 1.0 : wx0 + CHUNK_SIZE - ROAD_HALF - WALK_W - 1.0;
        const tz = t === 0 ? wz0 + CHUNK_SIZE - ROAD_HALF - WALK_W - 1.0 : wz0 + ROAD_HALF + WALK_W + 1.0;
        if (hash(seed, bx * 7 + t, bz, 341) < 0.55) {
          addTree(worldRoot, tx, tz, 0, 0.55 + hash(seed, bx, bz + t, 342) * 0.3, bx + t);
        }
      }
    }
  }

  /* Grass tufts along the verges. */
  {
    const n = high ? 90 : 40;
    for (let i = 0; i < n; i++) {
      const px = (hash(seed, i, 5, 53) - 0.5) * CITY_BOUND * 1.9;
      const pz = (hash(seed, 7, i, 54) - 0.5) * CITY_BOUND * 1.9;
      if (inCanalZ(pz) || lotAt(px, pz)) continue;
      if (surfaceAtPoint(px, pz) !== "grass") continue;
      const sc = 0.7 + hash(seed, i, 9, 56) * 0.8;
      pushMark(tuftMats, px, 0.21 * sc, pz, sc, sc, sc);
    }
  }

  bakeMarks(dashMats, yellowMat);
  bakeMarks(paintMats, paintMat);
  bakeMarks(winLitMats, winLitMat);
  bakeMarks(winDarkMats, winMat);
  bakeMarks(tuftMats, tuftMat, tuftGeo);

  /* Coins: two per block along the central routes. */
  const coinPositions: { x: number; z: number }[] = [];
  for (let i = 0; i < CITY_LINES.length; i++) {
    for (const along of [-32, 0, 32]) {
      if (i % 2 === 0) {
        coinPositions.push({ x: CITY_LINES[i], z: CITY_LINES[3] + along - 32 });
        coinPositions.push({ x: CITY_LINES[3] + along + 32, z: CITY_LINES[i] });
      }
    }
  }
  for (const p of coinPositions) {
    if (Math.abs(p.x) > CITY_LINES[6] || Math.abs(p.z) > CITY_LINES[6]) continue;
    if (inCanalZ(p.z) || (Math.abs(p.x - TUNNEL_X) < 5 && p.z > TUNNEL_Z1 && p.z < TUNNEL_Z2)) continue;
    coins.push({ x: p.x, z: p.z, collected: false });
  }
  const coinInst = new T.InstancedMesh(coinGeo, coinMat, Math.max(1, coins.length));
  coinInst.frustumCulled = false;
  for (let i = 0; i < coins.length; i++) {
    dummy.position.set(coins[i].x, 0.95, coins[i].z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    coinInst.setMatrixAt(i, dummy.matrix);
  }
  coinInst.count = coins.length;
  coinInst.instanceMatrix.needsUpdate = true;
  worldRoot.add(coinInst);

  /* ---------------------------------------------------------------- traffic builders */
  const carMats = [0xb03a2e, 0x2e6da4, 0xaeb7c0, 0xc9a23a, 0x2f7d6b, 0x4a4f57, 0x6e5290].map((c) => lambert(c));
  const policeWhite = lambert(0xf2f4f8);
  const policeDark = lambert(0x1b2028);
  const carGlassMat = lambert(0x0f1822);
  const headLightMat = basic(0xfff4d0);
  const tailLightMat = basic(0xe23b2e);
  const blueLightMat = basic(0x3b82f6);
  const redLightMat = basic(0xef4444);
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

  const makePed = (salt: number): Actor => {
    const g = new T.Group();
    const top = pedTopMats[Math.min(pedTopMats.length - 1, Math.floor(hash(seed, salt, 1, 401) * pedTopMats.length))];
    const legsMat = pedLegMats[Math.min(pedLegMats.length - 1, Math.floor(hash(seed, salt, 2, 402) * pedLegMats.length))];
    const skin = skinMats[Math.min(skinMats.length - 1, Math.floor(hash(seed, salt, 3, 403) * skinMats.length))];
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
    worldRoot.add(g);
    return {
      id: 0,
      kind: "ped",
      group: g,
      wheels: [],
      legs,
      arms,
      phase: 0,
      baseSpeed: 1.05,
      speed: 1.2,
      ix: 0,
      iz: 0,
      dx: 1,
      dz: 0,
      prog: 0,
      lane: 0,
      turnSlow: 1,
      length: 0.4,
      spin: 0,
      bx: 0,
      bz: 0,
      perimT: 0,
      perim: 1,
      wx0: 0,
      wx1: 1,
      wz0: 0,
      wz1: 1,
      yaw: 0,
    };
  };

  const makeCyclist = (salt: number): Actor => {
    const g = new T.Group();
    const frameMat = bikeFrameMats[Math.min(bikeFrameMats.length - 1, Math.floor(hash(seed, salt, 1, 411) * bikeFrameMats.length))];
    const jersey = pedTopMats[Math.min(pedTopMats.length - 1, Math.floor(hash(seed, salt, 2, 412) * pedTopMats.length))];
    const skin = skinMats[Math.min(skinMats.length - 1, Math.floor(hash(seed, salt, 3, 413) * skinMats.length))];
    const helmet = helmetMats[Math.min(helmetMats.length - 1, Math.floor(hash(seed, salt, 4, 414) * helmetMats.length))];
    const wheels: THREE.Object3D[] = [];
    for (const wx of [-0.52, 0.52]) {
      const wheel = new T.Mesh(bikeWheelGeo, tireMat);
      wheel.position.set(wx, 0.32, 0);
      g.add(wheel);
      wheels.push(wheel);
      addLocalBox(g, 0.05, 0.32, 0.06, chromeMat, wx, 0.46, 0);
    }
    addLocalBox(g, 0.64, 0.05, 0.05, frameMat, 0.02, 0.82, 0, 0.12);
    addLocalBox(g, 0.58, 0.05, 0.05, frameMat, 0.16, 0.6, 0, 0.72);
    addLocalBox(g, 0.46, 0.05, 0.05, frameMat, -0.18, 0.6, 0, -0.32);
    addLocalBox(g, 0.12, 0.05, 0.05, frameMat, -0.32, 0.86, 0);
    addLocalBox(g, 0.06, 0.3, 0.06, chromeMat, 0.42, 0.9, 0, -0.28);
    addLocalBox(g, 0.07, 0.06, 0.5, chromeMat, 0.44, 1.05, 0);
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
    worldRoot.add(g);
    return {
      id: 0,
      kind: "cyclist",
      group: g,
      wheels,
      legs,
      arms,
      phase: 0,
      baseSpeed: 4.4,
      speed: 0,
      ix: 0,
      iz: 0,
      dx: 1,
      dz: 0,
      prog: 0,
      lane: 3.2,
      turnSlow: 1,
      length: 1.6,
      spin: 0,
      bx: 0,
      bz: 0,
      perimT: 0,
      perim: 1,
      wx0: 0,
      wx1: 1,
      wz0: 0,
      wz1: 1,
      yaw: 0,
    };
  };

  const makeCar = (variant: CarVariant, salt: number): Actor => {
    const g = new T.Group();
    const paint =
      variant === "police"
        ? policeWhite
        : carMats[Math.min(carMats.length - 1, Math.floor(hash(seed, salt, 1, 421) * carMats.length))];
    let length = 3.9;
    let width = 1.74;
    if (variant === "suv") {
      length = 4.35;
      width = 1.86;
      addLocalBox(g, length, 0.72, width, paint, 0, 0.72, 0);
      addLocalBox(g, 2.9, 0.72, width - 0.1, paint, -0.2, 1.36, 0);
      addLocalBox(g, 2.5, 0.4, width - 0.02, carGlassMat, -0.18, 1.42, 0);
      addLocalBox(g, 0.07, 0.4, width - 0.3, carGlassMat, 1.2, 1.4, 0, -0.22);
      addLocalBox(g, length * 0.94, 0.2, width - 0.2, tireMat, 0, 0.34, 0);
    } else if (variant === "van") {
      length = 5.0;
      width = 1.95;
      addLocalBox(g, length, 0.8, width, paint, 0, 0.74, 0);
      addLocalBox(g, length - 1.05, 1.28, width, paint, -0.22, 1.68, 0);
      addLocalBox(g, 0.08, 0.52, width - 0.28, carGlassMat, length / 2 - 0.98, 1.78, 0, -0.16);
      addLocalBox(g, 1.2, 0.46, width + 0.02, carGlassMat, 1.1, 1.72, 0);
      addLocalBox(g, length * 0.92, 0.2, width - 0.22, tireMat, 0, 0.34, 0);
    } else if (variant === "police") {
      length = 4.4;
      width = 1.8;
      addLocalBox(g, length, 0.62, width, policeWhite, 0, 0.68, 0);
      addLocalBox(g, length * 0.44, 0.64, width + 0.01, policeDark, 0.62, 0.68, 0);
      addLocalBox(g, 2.1, 0.58, width - 0.14, policeWhite, -0.1, 1.24, 0);
      addLocalBox(g, 1.9, 0.36, width, carGlassMat, -0.08, 1.26, 0);
      addLocalBox(g, 0.06, 0.34, width - 0.32, carGlassMat, 0.98, 1.25, 0, -0.28);
      /* Roof light bar: red on the left, blue on the right (in model space). */
      addLocalBox(g, 0.24, 0.12, 1.32, chromeMat, -0.1, 1.58, 0);
      addLocalBox(g, 0.16, 0.1, 0.5, redLightMat, -0.1, 1.66, -0.34);
      addLocalBox(g, 0.16, 0.1, 0.5, blueLightMat, -0.1, 1.66, 0.34);
    } else {
      addLocalBox(g, 3.7, 0.6, 1.7, paint, 0, 0.66, 0);
      addLocalBox(g, 3.45, 0.26, 1.56, tireMat, 0, 0.36, 0);
      addLocalBox(g, 1.95, 0.56, 1.52, paint, -0.12, 1.2, 0);
      addLocalBox(g, 1.78, 0.36, 1.56, carGlassMat, -0.1, 1.24, 0);
      addLocalBox(g, 0.06, 0.34, 1.3, carGlassMat, 0.86, 1.23, 0, -0.32);
      addLocalBox(g, 0.06, 0.3, 1.24, carGlassMat, -1.08, 1.23, 0, 0.3);
    }
    const front = length / 2 + 0.02;
    addLocalBox(g, 0.06, 0.14, 0.3, headLightMat, front, 0.74, 0.56);
    addLocalBox(g, 0.06, 0.14, 0.3, headLightMat, front, 0.74, -0.56);
    addLocalBox(g, 0.06, 0.12, 0.32, tailLightMat, -front, 0.74, 0.56);
    addLocalBox(g, 0.06, 0.12, 0.32, tailLightMat, -front, 0.74, -0.56);
    addLocalBox(g, 0.08, 0.1, width - 0.16, chromeMat, front + 0.02, 0.42, 0);
    const wheels: THREE.Object3D[] = [];
    const axles = length > 4.4 ? [-1.55, 1.5] : [-1.25, 1.25];
    for (const wx of axles) {
      for (const wz of [-(width / 2 - 0.06), width / 2 - 0.06]) {
        const wheel = new T.Mesh(carWheelGeo, tireMat);
        wheel.position.set(wx, 0.33, wz);
        g.add(wheel);
        wheels.push(wheel);
      }
    }
    worldRoot.add(g);
    return {
      id: 0,
      kind: "car",
      variant,
      group: g,
      wheels,
      legs: [],
      arms: [],
      phase: 0,
      baseSpeed: 7.5,
      speed: 0,
      ix: 0,
      iz: 0,
      dx: 1,
      dz: 0,
      prog: 0,
      lane: 1.95,
      turnSlow: 1,
      length,
      spin: 0,
      bx: 0,
      bz: 0,
      perimT: 0,
      perim: 1,
      wx0: 0,
      wx1: 1,
      wz0: 0,
      wz1: 1,
      yaw: 0,
    };
  };

  /* ---------------------------------------------------------------- population (bounded) */
  const actors: Actor[] = [];
  let nextId = 1;
  /* Cars: 14 spread across the map, all four variants present. */
  const carPlan: { ix: number; iz: number; dir: number; variant: CarVariant; along: number }[] = [
    { ix: 1, iz: 3, dir: 0, variant: "sedan", along: 24 },
    { ix: 3, iz: 3, dir: 2, variant: "suv", along: 40 },
    { ix: 4, iz: 2, dir: 1, variant: "van", along: 30 },
    { ix: 2, iz: 4, dir: 0, variant: "police", along: 12 },
    { ix: 0, iz: 5, dir: 3, variant: "sedan", along: 18 },
    { ix: 5, iz: 4, dir: 2, variant: "suv", along: 50 },
    { ix: 2, iz: 1, dir: 1, variant: "sedan", along: 34 },
    { ix: 5, iz: 1, dir: 0, variant: "van", along: 8 },
    { ix: 4, iz: 5, dir: 3, variant: "police", along: 44 },
    { ix: 0, iz: 1, dir: 2, variant: "sedan", along: 54 },
    { ix: 1, iz: 5, dir: 1, variant: "suv", along: 26 },
    { ix: 5, iz: 5, dir: 0, variant: "sedan", along: 36 },
    { ix: 2, iz: 6, dir: 1, variant: "van", along: 16 },
    { ix: 6, iz: 2, dir: 3, variant: "suv", along: 22 },
  ];
  const carBase = [7.2, 7.8, 8.4, 6.8, 7.5];
  carPlan.forEach((c, i) => {
    const a = makeCar(c.variant, i + 1);
    a.id = nextId++;
    a.ix = c.ix;
    a.iz = c.iz;
    a.dx = DIRS[c.dir].dx;
    a.dz = DIRS[c.dir].dz;
    a.prog = c.along;
    a.baseSpeed = carBase[i % carBase.length] + (c.variant === "van" ? -0.8 : 0);
    a.speed = a.baseSpeed;
    a.phase = i * 1.7;
    actors.push(a);
  });

  /* Cyclists: 5 in the slower lane. */
  const cycPlan: { ix: number; iz: number; dir: number; along: number }[] = [
    { ix: 3, iz: 2, dir: 2, along: 32 },
    { ix: 2, iz: 3, dir: 0, along: 8 },
    { ix: 4, iz: 3, dir: 3, along: 46 },
    { ix: 1, iz: 4, dir: 1, along: 20 },
    { ix: 4, iz: 5, dir: 2, along: 12 },
  ];
  cycPlan.forEach((c, i) => {
    const a = makeCyclist(500 + i);
    a.id = nextId++;
    a.ix = c.ix;
    a.iz = c.iz;
    a.dx = DIRS[c.dir].dx;
    a.dz = DIRS[c.dir].dz;
    a.prog = c.along;
    a.baseSpeed = 4.4 + hash(seed, i, 2, 511) * 1.2;
    a.speed = a.baseSpeed;
    a.phase = i * 2.1;
    actors.push(a);
  });

  /* Pedestrians: 16 walkers on block sidewalk loops around the core. */
  const pedBlocks: [number, number][] = [
    [1, 2], [2, 2], [2, 3], [3, 2], [4, 3], [3, 4], [4, 4], [1, 3],
    [2, 4], [3, 5], [1, 4], [4, 2], [0, 3], [5, 3], [2, 5], [5, 4],
  ];
  pedBlocks.forEach(([bx, bz], i) => {
    if (bz === CITY_LINES.length - 2) return;
    const a = makePed(600 + i);
    a.id = nextId++;
    const inset = ROAD_HALF + WALK_W / 2;
    a.bx = bx;
    a.bz = bz;
    a.wx0 = CITY_LINES[bx] + inset;
    a.wx1 = CITY_LINES[bx + 1] - inset;
    a.wz0 = CITY_LINES[bz] + inset;
    a.wz1 = CITY_LINES[bz + 1] - inset;
    a.perim = 2 * (a.wx1 - a.wx0 + (a.wz1 - a.wz0));
    a.perimT = hash(seed, i, 3, 611) * a.perim;
    a.baseSpeed = 1.05 + hash(seed, i, 4, 612) * 0.6;
    a.speed = a.baseSpeed;
    a.phase = hash(seed, i, 5, 613) * 6.28;
    actors.push(a);
  });

  /* ---------------------------------------------------------------- actor placement */
  const rightVec = (dx: number, dz: number) => ({ x: -dz, z: dx });

  const placeActor = (a: Actor) => {
    if (a.kind === "ped") {
      const W = a.wx1 - a.wx0;
      const H = a.wz1 - a.wz0;
      let t = a.perimT;
      let x: number;
      let z: number;
      let dx = 1;
      let dz = 0;
      if (t < W) {
        x = a.wx0 + t;
        z = a.wz0;
        dx = 1;
        dz = 0;
      } else if (t < W + H) {
        x = a.wx1;
        z = a.wz0 + (t - W);
        dx = 0;
        dz = 1;
      } else if (t < 2 * W + H) {
        x = a.wx1 - (t - W - H);
        z = a.wz1;
        dx = -1;
        dz = 0;
      } else {
        x = a.wx0;
        z = a.wz1 - (t - 2 * W - H);
        dx = 0;
        dz = -1;
      }
      a.yaw = yawOfDir(dx, dz);
      a.group.position.set(x, WALK_TOP, z);
      a.group.rotation.y = a.yaw;
      return;
    }
    const nx = CITY_LINES[a.ix];
    const nz = CITY_LINES[a.iz];
    const r = rightVec(a.dx, a.dz);
    const x = nx + a.dx * a.prog + r.x * a.lane;
    const z = nz + a.dz * a.prog + r.z * a.lane;
    a.yaw = yawOfDir(a.dx, a.dz);
    const y = heightAtPoint(x, z) + (a.kind === "cyclist" ? 0.02 : 0.01);
    a.group.position.set(x, y, z);
    a.group.rotation.y = a.yaw;
  };

  const pickNextDir = (a: Actor): { dx: number; dz: number } => {
    const nIx = a.ix + a.dx;
    const nIz = a.iz + a.dz;
    const options: { dx: number; dz: number; w: number }[] = [];
    for (const d of DIRS) {
      if (d.dx === -a.dx && d.dz === -a.dz) continue;
      if (a.kind === "cyclist" && (d.dx === -a.dx && d.dz === -a.dz)) continue;
      const tIx = nIx + d.dx;
      const tIz = nIz + d.dz;
      if (tIx < 0 || tIx >= CITY_LINES.length || tIz < 0 || tIz >= CITY_LINES.length) continue;
      const straight = d.dx === a.dx && d.dz === a.dz;
      options.push({ dx: d.dx, dz: d.dz, w: straight ? 0.56 : 0.22 });
    }
    if (!options.length) return { dx: -a.dx, dz: -a.dz };
    const roll = hash(seed, a.id, nIx * 7 + nIz, Math.floor(a.prog / 8) + 701);
    let acc = 0;
    const total = options.reduce((s, o) => s + o.w, 0);
    for (const o of options) {
      acc += o.w / total;
      if (roll <= acc) return { dx: o.dx, dz: o.dz };
    }
    return options[options.length - 1];
  };

  let lastNow = Number.NaN;

  const stepTraffic = (now: number) => {
    const dt = Number.isNaN(lastNow) ? 0 : clamp(now - lastNow, 0, 0.05);
    lastNow = now;

    /* First compute world positions so vehicles can see each other. */
    const vehiclePos = new Map<number, { x: number; z: number; dx: number; dz: number; kind: string }>();
    for (const a of actors) {
      if (a.kind === "ped") continue;
      const nx = CITY_LINES[a.ix];
      const nz = CITY_LINES[a.iz];
      const r = rightVec(a.dx, a.dz);
      vehiclePos.set(a.id, {
        x: nx + a.dx * a.prog + r.x * a.lane,
        z: nz + a.dz * a.prog + r.z * a.lane,
        dx: a.dx,
        dz: a.dz,
        kind: a.kind,
      });
    }

    for (const a of actors) {
      if (a.kind === "ped") {
        if (dt > 0) a.perimT = (a.perimT + a.baseSpeed * dt) % a.perim;
        placeActor(a);
        const t = now * a.baseSpeed * 2.6 + a.phase;
        const swing = Math.sin(t) * 0.55;
        if (a.legs[0]) a.legs[0].rotation.z = swing;
        if (a.legs[1]) a.legs[1].rotation.z = -swing;
        if (a.arms[0]) a.arms[0].rotation.z = -swing * 0.8;
        if (a.arms[1]) a.arms[1].rotation.z = swing * 0.8;
        continue;
      }
      if (dt === 0) {
        placeActor(a);
        continue;
      }
      const me = vehiclePos.get(a.id)!;
      const r = rightVec(a.dx, a.dz);
      let desired = a.baseSpeed * a.turnSlow;

      /* Yield to a leader in the same lane. */
      for (const o of actors) {
        if (o.id === a.id || o.kind === "ped") continue;
        const op = vehiclePos.get(o.id)!;
        const ddx = op.x - me.x;
        const ddz = op.z - me.z;
        const ahead = ddx * a.dx + ddz * a.dz;
        const lat = ddx * r.x + ddz * r.z;
        if (ahead > 0 && ahead < 11 + a.length && Math.abs(lat) < 1.3) {
          const gap = ahead - (a.length / 2 + o.length / 2);
          const follow = clamp((gap - 1.6) * 2.2, 0, a.baseSpeed);
          if (follow < desired) desired = follow;
        }
      }
      /* Yield at the next junction: wait while a crossing vehicle is inside the box. */
      const toNode = CHUNK_SIZE - a.prog;
      if (toNode < 7 && a.kind === "car") {
        const nodeX = CITY_LINES[a.ix + a.dx];
        const nodeZ = CITY_LINES[a.iz + a.dz];
        let blocked = false;
        for (const o of actors) {
          if (o.id === a.id || o.kind === "ped") continue;
          const op = vehiclePos.get(o.id)!;
          if (Math.hypot(op.x - nodeX, op.z - nodeZ) < 5.6) {
            const sameAxis = (op.dx === a.dx && op.dz === a.dz) || (op.dx === -a.dx && op.dz === -a.dz);
            if (!sameAxis || o.id < a.id) {
              blocked = true;
              break;
            }
          }
        }
        if (blocked && toNode > 0.6) desired = 0;
      }

      const accel = desired > a.speed ? 3.2 : 7.5;
      if (a.speed < desired) a.speed = Math.min(desired, a.speed + accel * dt);
      else a.speed = Math.max(desired, a.speed - accel * dt);

      const step = a.speed * dt;
      a.prog += step;
      a.spin += step;
      if (a.prog > 16) a.turnSlow = 1;

      if (a.prog >= CHUNK_SIZE) {
        const nIx = a.ix + a.dx;
        const nIz = a.iz + a.dz;
        const nd = pickNextDir(a);
        const turned = nd.dx !== a.dx || nd.dz !== a.dz;
        a.ix = nIx;
        a.iz = nIz;
        a.dx = nd.dx;
        a.dz = nd.dz;
        a.prog -= CHUNK_SIZE;
        if (a.prog < 0) a.prog = 0;
        if (turned) a.turnSlow = 0.52;
      }

      placeActor(a);
      if (a.kind === "cyclist") {
        for (const w of a.wheels) w.rotation.z = -a.spin / 0.31;
        const pedal = Math.sin(a.spin * 1.2 + a.phase) * 0.28;
        if (a.legs[0]) a.legs[0].rotation.z = 0.5 + pedal;
        if (a.legs[1]) a.legs[1].rotation.z = 0.5 - pedal;
      } else {
        for (const w of a.wheels) w.rotation.z = -a.spin / 0.33;
      }
    }
  };

  for (const a of actors) placeActor(a);

  /* ---------------------------------------------------------------- minimap data */
  const minimapCache: MinimapData = (() => {
    const roads: MinimapRoad[] = [];
    const bridges: MinimapRoad[] = [];
    const tunnels: MinimapRoad[] = [];
    const intersections: MinimapIntersection[] = [];
    for (const z of CITY_LINES) {
      for (let i = 0; i < CITY_LINES.length - 1; i++) {
        roads.push({ x1: CITY_LINES[i], z1: z, x2: CITY_LINES[i + 1], z2: z });
      }
    }
    for (const x of CITY_LINES) {
      for (let i = 0; i < CITY_LINES.length - 1; i++) {
        roads.push({ x1: x, z1: CITY_LINES[i], x2: x, z2: CITY_LINES[i + 1] });
      }
      bridges.push({ x1: x, z1: CANAL_Z1, x2: x, z2: CANAL_Z2 });
      if (x === TUNNEL_X) tunnels.push({ x1: x, z1: TUNNEL_Z1, x2: x, z2: TUNNEL_Z2 });
    }
    for (const x of CITY_LINES) {
      for (const z of CITY_LINES) intersections.push({ x, z, arms: ["+x", "-x", "+z", "-z"] });
    }
    return {
      roads,
      bridges,
      tunnels,
      intersections,
      lots: DIRT_LOTS.map((l) => ({ x1: l.x1, z1: l.z1, x2: l.x2, z2: l.z2 })),
      mounds: DIRT_LOTS.flatMap((l) => l.mounds.map((m) => ({ ...m }))),
      water: { x1: -230, z1: CANAL_Z1, x2: 230, z2: CANAL_Z2 },
      bounds: { x1: -CITY_BOUND, z1: -CITY_BOUND, x2: CITY_BOUND, z2: CITY_BOUND },
    };
  })();

  /* ---------------------------------------------------------------- runtime API */
  const outOfBounds = (x: number, z: number) => Math.abs(x) > CITY_BOUND || Math.abs(z) > CITY_BOUND;
  const inWater = (x: number, z: number) => {
    if (!inCanalZ(z)) return false;
    return nearestLine(x).dist > ROAD_HALF + 0.05;
  };

  const update = (_px: number, _pz: number, now: number) => {
    stepTraffic(now);
    spin(now);
  };

  const collides = (x: number, z: number, radius: number): boolean => {
    if (outOfBounds(x, z) || inWater(x, z)) return true;
    for (const b of colliders) {
      if (Math.abs(x - b.x) < b.hx + radius && Math.abs(z - b.z) < b.hz + radius) return true;
    }
    return false;
  };

  const collectCoins = (x: number, z: number, radius: number): number => {
    let got = 0;
    let changed = false;
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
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
        coinInst.setMatrixAt(i, dummy.matrix);
      }
    }
    if (changed) coinInst.instanceMatrix.needsUpdate = true;
    return got;
  };

  const spin = (t: number) => {
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (c.collected) continue;
      dummy.position.set(c.x, 0.95 + Math.sin(t * 2 + i * 0.4) * 0.05, c.z);
      dummy.rotation.set(0, t * 2.8 + i * 0.5, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coinInst.setMatrixAt(i, dummy.matrix);
    }
    coinInst.instanceMatrix.needsUpdate = true;
  };

  const heightAt = (x: number, z: number): number => heightAtPoint(x, z);
  const surfaceAt = (x: number, z: number): SurfaceKind => surfaceAtPoint(x, z);
  const sampleMinimap = (_px: number, _pz: number, _radius: number): MinimapData => minimapCache;

  const dispose = () => {
    scene.remove(worldRoot);
    worldRoot.clear();
    for (const o of ownedWorld) o.dispose();
    ownedWorld.length = 0;
    actors.length = 0;
  };

  return {
    spawn,
    get activeChunks() {
      return 1;
    },
    get trafficCounts(): TrafficCounts {
      const counts: TrafficCounts = { peds: 0, cyclists: 0, cars: 0 };
      for (const a of actors) {
        if (a.kind === "ped") counts.peds += 1;
        else if (a.kind === "cyclist") counts.cyclists += 1;
        else counts.cars += 1;
      }
      return counts;
    },
    roadHalf: ROAD_HALF,
    bounds: { minX: -CITY_BOUND, maxX: CITY_BOUND, minZ: -CITY_BOUND, maxZ: CITY_BOUND },
    update,
    collides,
    inWater,
    outOfBounds,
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
 * height = LOT_TOP + h * (1 - (d / r)^2)^2.
 */
function buildMoundGeometry(T: typeof import("three"), m: DirtMound, high: boolean): THREE.BufferGeometry {
  const rings = high ? 7 : 5;
  const segs = high ? 18 : 12;
  const mx = m.x;
  const mz = m.z;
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
