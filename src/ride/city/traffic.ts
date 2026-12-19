/**
 * Bounded, continuous traffic for the expanded city.
 *
 * Cars (sedan, SUV, van, police), NPC cyclists and pedestrians are a fixed population.
 * Cars and cyclists drive lane paths: straight along an edge, then a smooth quadratic
 * Bezier through the junction onto the next lane (heading follows the tangent), so they
 * steer through turns instead of snapping onto the next road. They follow a leader in
 * their lane and yield to crossing traffic at junctions.
 *
 * Nothing pops in front of the player: a vehicle is only recycled when it is more than
 * RECYCLE_DIST metres from the player (well beyond the ride's fog), and it reappears on
 * a street 200-300 m from the player. Pedestrians recycle the same way onto sidewalks
 * 110-300 m away. The population counts never change. `setDensity` parks or wakes
 * actors only when they are at least 130 m away, so density changes never erase traffic
 * in front of the player.
 */
import type * as THREE from "three";
import { BLOCKS, CITY_LINES, FREEWAY, GRID_MIN, GRID_N, ROAD_HALF, WALK_TOP, WALK_W, blockIndex, baseHeightAt, freewayY } from "./layout";
import type { TrafficCounts, TrafficNear } from "./layout";

export interface TrafficCtx {
  T: typeof import("three");
  worldRoot: THREE.Group;
  unitBox: THREE.BufferGeometry;
  lambert: (color: number, extra?: Record<string, unknown>) => THREE.Material;
  basic: (color: number, extra?: Record<string, unknown>) => THREE.Material;
  trackGeo: <G extends { dispose(): void }>(g: G) => G;
}

export interface TrafficHandle {
  step(now: number, px: number, pz: number): void;
  near(x: number, z: number, r: number): TrafficNear[];
  counts(): TrafficCounts;
  setDensity(scale: number): void;
  clear(): void;
}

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
  /* Vehicles: grid node they left, direction, progress along the edge in metres. */
  ix: number;
  iz: number;
  dx: number;
  dz: number;
  prog: number;
  lane: number;
  length: number;
  spin: number;
  yaw: number;
  radius: number;
  halfLen: number;
  /* Junction turn state. */
  turning: boolean;
  ndx: number;
  ndz: number;
  /* Freeway traffic: drives the deck line along z, then exits onto the street. */
  fwy: boolean;
  fwyCapable: boolean;
  fwySpeed: number;
  /** Current road height (metres), set by computeVehicle. */
  py: number;
  /* Pedestrians: sidewalk loop around a block. */
  bx: number;
  bz: number;
  perimT: number;
  perim: number;
  wx0: number;
  wx1: number;
  wz0: number;
  wz1: number;
  /* Cached world position and heading from the last step. */
  px: number;
  pz: number;
  hx: number;
  hz: number;
  parked: boolean;
}

const CAR_COUNT = 36;
const FREEWAY_COUNT = 18;
const CYC_COUNT = 12;
const PED_COUNT = 40;
/* Freeway corridor: the x = 512 avenue, from the on-ramp at z = -448 to the exit at z = 512. */
const FWY_IX = Math.round((FREEWAY.x - GRID_MIN) / 64);
const FWY_I0 = Math.round((FREEWAY.z0 - GRID_MIN) / 64);
const FWY_I1 = Math.round((FREEWAY.z1 - GRID_MIN) / 64);
const FWY_LEN = FREEWAY.z1 - FREEWAY.z0;
const FWY_LANES = [2.5, 5.3];
const STREET_LANE = 1.95;
/** Half-length of the junction blend zone: lane curve starts c before the node and ends c after. */
const JUNCTION_C = ROAD_HALF + 1.0;
const RECYCLE_CAR = 430;
const RECYCLE_PED = 380;
const PARK_MIN_DIST = 130;
/** Longest straight-zone start progress, so a recycled vehicle never starts mid-curve. */
const CHUNK_STRAIGHT_MAX = 64 - JUNCTION_C - 12;

const DIRS: { dx: number; dz: number }[] = [
  { dx: 1, dz: 0 },
  { dx: -1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: 0, dz: -1 },
];

const yawOfDir = (dx: number, dz: number) => Math.atan2(-dz, dx);
const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rightVec = (dx: number, dz: number) => ({ x: -dz, z: dx });

export function createTraffic(ctx: TrafficCtx, seed: number): TrafficHandle {
  const { T, worldRoot, unitBox } = ctx;

  /* ---------------------------------------------------------------- materials + geometry */
  const carMats = [0xb03a2e, 0x2e6da4, 0xaeb7c0, 0xc9a23a, 0x2f7d6b, 0x4a4f57, 0x6e5290].map((c) => ctx.lambert(c));
  const policeWhite = ctx.lambert(0xf2f4f8);
  const policeDark = ctx.lambert(0x1b2028);
  const carGlassMat = ctx.lambert(0x0f1822);
  const headLightMat = ctx.basic(0xfff4d0);
  const tailLightMat = ctx.basic(0xe23b2e);
  const blueLightMat = ctx.basic(0x3b82f6);
  const redLightMat = ctx.basic(0xef4444);
  const tireMat = ctx.lambert(0x12161c);
  const chromeMat = ctx.lambert(0x9aa5b1);
  const pedTopMats = [0x3d7ea6, 0xb04a3a, 0x4b8c5a, 0xb58b2e, 0x6e5aa0, 0x2f6f7a].map((c) => ctx.lambert(c));
  const pedLegMats = [0x232a36, 0x333b48, 0x2b2f38].map((c) => ctx.lambert(c));
  const skinMats = [0xd9a47a, 0xa8704e, 0xe0b18c, 0x8a5c3c].map((c) => ctx.lambert(c));
  const hairMat = ctx.lambert(0x1b1d22);
  const bikeFrameMats = [0x3dd6c8, 0xe8c14a, 0xd95f3a, 0x5aa9e6].map((c) => ctx.lambert(c));
  const helmetMats = [0xf2f4f8, 0xe8c14a, 0xd95f3a].map((c) => ctx.lambert(c));

  const carWheelGeo = ctx.trackGeo(new T.CylinderGeometry(0.33, 0.33, 0.24, 12));
  carWheelGeo.rotateX(Math.PI / 2);
  const bikeWheelGeo = ctx.trackGeo(new T.TorusGeometry(0.31, 0.045, 6, 16));
  const pedLegGeo = ctx.trackGeo(new T.BoxGeometry(0.12, 0.72, 0.13));
  pedLegGeo.translate(0, -0.36, 0);
  const pedArmGeo = ctx.trackGeo(new T.BoxGeometry(0.085, 0.52, 0.09));
  pedArmGeo.translate(0, -0.26, 0);
  const pedTorsoGeo = ctx.trackGeo(new T.CylinderGeometry(0.16, 0.19, 0.62, 7));
  const pedHeadGeo = ctx.trackGeo(new T.SphereGeometry(0.14, 8, 6));
  const cylArmGeo = ctx.trackGeo(new T.BoxGeometry(0.09, 0.56, 0.1));
  cylArmGeo.translate(0, -0.28, 0);
  const cylLegGeo = ctx.trackGeo(new T.BoxGeometry(0.12, 0.6, 0.13));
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

  const baseActor = (kind: Actor["kind"], group: THREE.Group): Actor => ({
    id: 0,
    kind,
    group,
    wheels: [],
    legs: [],
    arms: [],
    phase: 0,
    baseSpeed: 1,
    speed: 0,
    ix: 0,
    iz: 0,
    dx: 1,
    dz: 0,
    prog: 0,
    lane: 0,
    length: 0.4,
    spin: 0,
    yaw: 0,
    radius: 0.4,
    halfLen: 0.2,
    turning: false,
    ndx: 1,
    ndz: 0,
    fwy: false,
    fwyCapable: false,
    fwySpeed: 16,
    py: 0,
    bx: 0,
    bz: 0,
    perimT: 0,
    perim: 1,
    wx0: 0,
    wx1: 1,
    wz0: 0,
    wz1: 1,
    px: 0,
    pz: 0,
    hx: 1,
    hz: 0,
    parked: false,
  });

  /* ---------------------------------------------------------------- builders */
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
    const a = baseActor("ped", g);
    a.legs = legs;
    a.arms = arms;
    return a;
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
    const a = baseActor("cyclist", g);
    a.wheels = wheels;
    a.legs = legs;
    a.arms = arms;
    a.lane = 3.2;
    a.length = 1.7;
    a.radius = 0.45;
    a.halfLen = 0.95;
    return a;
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
    const a = baseActor("car", g);
    a.variant = variant;
    a.wheels = wheels;
    a.lane = 1.95;
    a.length = length;
    a.radius = width / 2;
    a.halfLen = length / 2;
    return a;
  };

  /* ---------------------------------------------------------------- population */
  const actors: Actor[] = [];
  const vehicles: Actor[] = [];
  const peds: Actor[] = [];
  let nextId = 1;
  const clampIx = (v: number) => clamp(Math.round(v), 0, GRID_N - 1);

  const vehiclePosAt = (ix: number, iz: number, dir: number, prog: number, lane: number) => {
    const d = DIRS[dir];
    const r = rightVec(d.dx, d.dz);
    return {
      x: CITY_LINES[ix] + d.dx * prog + r.x * lane,
      z: CITY_LINES[iz] + d.dz * prog + r.z * lane,
      dx: d.dx,
      dz: d.dz,
    };
  };

  const pickVehicleStart = (
    salt: number,
    lane: number,
    wantDist: [number, number],
    fromX: number,
    fromZ: number,
  ): { ix: number; iz: number; dir: number; prog: number; x: number; z: number } | null => {
    const pIx = clampIx((fromX - GRID_MIN) / 64);
    const pIz = clampIx((fromZ - GRID_MIN) / 64);
    for (let attempt = 0; attempt < 30; attempt++) {
      const dir = Math.floor(hash(seed, salt, attempt, 812) * 4);
      const d = DIRS[dir];
      const ix = clamp(
        pIx + Math.round((hash(seed, salt, attempt, 813) - 0.5) * 10),
        d.dx === -1 ? 1 : 0,
        d.dx === 1 ? BLOCKS - 1 : GRID_N - 1,
      );
      const iz = clamp(
        pIz + Math.round((hash(seed, salt, attempt, 814) - 0.5) * 10),
        d.dz === -1 ? 1 : 0,
        d.dz === 1 ? BLOCKS - 1 : GRID_N - 1,
      );
      if (ix + d.dx < 0 || ix + d.dx >= GRID_N || iz + d.dz < 0 || iz + d.dz >= GRID_N) continue;
      const prog = 6 + hash(seed, salt, attempt, 815) * (CHUNK_STRAIGHT_MAX);
      const p = vehiclePosAt(ix, iz, dir, prog, lane);
      const dist = Math.hypot(p.x - fromX, p.z - fromZ);
      if (dist < wantDist[0] || dist > wantDist[1]) continue;
      let clear = true;
      for (const o of vehicles) {
        if (Math.hypot(o.px - p.x, o.pz - p.z) < 9) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      return { ix, iz, dir, prog, x: p.x, z: p.z };
    }
    return null;
  };

  /** Freeway start position for a vehicle recycled near the player, or null if none fits. */
  const pickFreewayStart = (
    salt: number,
    fromX: number,
    fromZ: number,
  ): { dz: number; lane: number; prog: number; x: number; z: number } | null => {
    for (let attempt = 0; attempt < 24; attempt++) {
      const dz = hash(seed, salt, attempt, 841) < 0.5 ? 1 : -1;
      const lane = FWY_LANES[Math.floor(hash(seed, salt, attempt, 842) * FWY_LANES.length) % FWY_LANES.length];
      const prog = 30 + hash(seed, salt, attempt, 843) * (FWY_LEN - 60);
      const z = dz > 0 ? FREEWAY.z0 + prog : FREEWAY.z1 - prog;
      const x = FREEWAY.x - dz * lane;
      const dist = Math.hypot(x - fromX, z - fromZ);
      if (dist < 200 || dist > 330) continue;
      let clear = true;
      for (const o of vehicles) {
        if (Math.hypot(o.px - x, o.pz - z) < 10) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      return { dz, lane, prog, x, z };
    }
    return null;
  };

  /** Car plan near the spawn core so the streets around spawn are busy from the start. */
  const variants: CarVariant[] = ["sedan", "suv", "sedan", "van", "suv", "police"];
  for (let i = 0; i < CAR_COUNT; i++) {
    const a = makeCar(variants[i % variants.length], i + 1);
    a.id = nextId++;
    const start =
      pickVehicleStart(1000 + i, a.lane, [26, 300], -17, 0) ??
      pickVehicleStart(1500 + i, a.lane, [0, 600], -17, 0);
    if (start) {
      a.ix = start.ix;
      a.iz = start.iz;
      a.dx = DIRS[start.dir].dx;
      a.dz = DIRS[start.dir].dz;
      a.prog = start.prog;
    }
    a.baseSpeed = [7.2, 7.8, 8.4, 6.8, 7.5][i % 5] + (a.variant === "van" ? -0.8 : 0);
    a.speed = a.baseSpeed;
    a.fwyCapable = true;
    a.fwySpeed = 15 + (i % 5) * 1.1;
    a.phase = i * 1.7;
    computeVehicle(a);
    actors.push(a);
    vehicles.push(a);
  }
  /* Freeway cars: already on the deck, spread along the corridor in both directions. */
  for (let i = 0; i < FREEWAY_COUNT; i++) {
    const a = makeCar(i % 4 === 3 ? "suv" : "sedan", 300 + i);
    a.id = nextId++;
    a.fwy = true;
    a.fwyCapable = true;
    a.ix = FWY_IX;
    a.iz = FWY_I0;
    a.dx = 0;
    a.dz = i % 2 === 0 ? 1 : -1;
    a.lane = FWY_LANES[(i >> 1) % FWY_LANES.length];
    a.prog = 40 + ((i * 173 + 97) % (FWY_LEN - 80));
    a.baseSpeed = [7.4, 8.0, 7.0][i % 3];
    a.fwySpeed = 16.5 + (i % 5) * 1.2;
    a.speed = a.fwySpeed;
    a.phase = i * 2.3;
    computeVehicle(a);
    actors.push(a);
    vehicles.push(a);
  }
  for (let i = 0; i < CYC_COUNT; i++) {
    const a = makeCyclist(500 + i);
    a.id = nextId++;
    const start =
      pickVehicleStart(2000 + i, a.lane, [14, 230], -17, 0) ??
      pickVehicleStart(2500 + i, a.lane, [0, 500], -17, 0);
    if (start) {
      a.ix = start.ix;
      a.iz = start.iz;
      a.dx = DIRS[start.dir].dx;
      a.dz = DIRS[start.dir].dz;
      a.prog = start.prog;
    }
    a.baseSpeed = 4.4 + hash(seed, i, 2, 511) * 1.2;
    a.speed = a.baseSpeed;
    a.phase = i * 2.1;
    computeVehicle(a);
    actors.push(a);
    vehicles.push(a);
  }
  {
    /* Pedestrian blocks: closest non-canal blocks around the spawn, 32 of them. */
    const pedCandidates: [number, number, number][] = [];
    for (let bx = 10; bx <= 20; bx++) {
      for (let bz = 10; bz <= 21; bz++) {
        if (bx < 0 || bx >= BLOCKS || bz < 0 || bz >= BLOCKS) continue;
        if (bz === 17) continue;
        const dist = Math.hypot(CITY_LINES[bx] + 32 + 17, CITY_LINES[bz] + 32);
        pedCandidates.push([bx, bz, dist + hash(seed, bx, bz, 601) * 60]);
      }
    }
    pedCandidates.sort((u, v) => u[2] - v[2]);
    for (let i = 0; i < PED_COUNT; i++) {
      const pick = pedCandidates[i % pedCandidates.length];
      const a = makePed(600 + i);
      a.id = nextId++;
      const inset = ROAD_HALF + WALK_W / 2;
      a.bx = pick[0];
      a.bz = pick[1];
      a.wx0 = CITY_LINES[a.bx] + inset;
      a.wx1 = CITY_LINES[a.bx + 1] - inset;
      a.wz0 = CITY_LINES[a.bz] + inset;
      a.wz1 = CITY_LINES[a.bz + 1] - inset;
      a.perim = 2 * (a.wx1 - a.wx0 + (a.wz1 - a.wz0));
      a.perimT = hash(seed, i, 3, 611) * a.perim;
      a.baseSpeed = 1.05 + hash(seed, i, 4, 612) * 0.6;
      a.speed = a.baseSpeed;
      a.phase = hash(seed, i, 5, 613) * 6.28;
      actors.push(a);
      peds.push(a);
    }
  }

  /* ---------------------------------------------------------------- placement */
  function placePed(a: Actor) {
    const W = a.wx1 - a.wx0;
    const H = a.wz1 - a.wz0;
    const t = a.perimT;
    let x: number;
    let z: number;
    let dx = 1;
    let dz = 0;
    if (t < W) {
      x = a.wx0 + t;
      z = a.wz0;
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
    a.px = x;
    a.pz = z;
    a.hx = dx;
    a.hz = dz;
    a.yaw = yawOfDir(dx, dz);
    a.group.position.set(x, WALK_TOP, z);
    a.group.rotation.y = a.yaw;
  }

  /** Smooth Bezier through the junction ahead, or the straight lane line. */
  function computeVehicle(a: Actor) {
    const c = JUNCTION_C;
    if (a.fwy) {
      const z = a.dz > 0 ? FREEWAY.z0 + a.prog : FREEWAY.z1 - a.prog;
      const x = FREEWAY.x - a.dz * a.lane;
      a.px = x;
      a.pz = z;
      a.hx = 0;
      a.hz = a.dz;
      a.yaw = Math.atan2(-a.dz, 0);
      a.py = (freewayY(z) ?? 0) + 0.01;
      a.group.position.set(x, a.py, z);
      a.group.rotation.y = a.yaw;
      return;
    }
    if (a.turning && a.prog > 64 - c) {
      const dinx = a.dx;
      const dinz = a.dz;
      const doutx = a.ndx;
      const doutz = a.ndz;
      const rIn = rightVec(dinx, dinz);
      const rOut = rightVec(doutx, doutz);
      const Bx = CITY_LINES[a.ix + dinx];
      const Bz = CITY_LINES[a.iz + dinz];
      const p0x = Bx - dinx * c + rIn.x * a.lane;
      const p0z = Bz - dinz * c + rIn.z * a.lane;
      const p2x = Bx + doutx * c + rOut.x * a.lane;
      const p2z = Bz + doutz * c + rOut.z * a.lane;
      let p1x: number;
      let p1z: number;
      if (doutx === dinx && doutz === dinz) {
        p1x = Bx + rIn.x * a.lane;
        p1z = Bz + rIn.z * a.lane;
      } else {
        const ex = p2x - p0x;
        const ez = p2z - p0z;
        const det = dinx * doutz - dinz * doutx;
        const s = det !== 0 ? (ex * doutz - ez * doutx) / det : 0;
        p1x = p0x + dinx * s;
        p1z = p0z + dinz * s;
      }
      const tau = clamp((a.prog - (64 - c)) / (2 * c), 0, 1);
      const u = 1 - tau;
      const x = u * u * p0x + 2 * u * tau * p1x + tau * tau * p2x;
      const z = u * u * p0z + 2 * u * tau * p1z + tau * tau * p2z;
      let tx = 2 * u * (p1x - p0x) + 2 * tau * (p2x - p1x);
      let tz = 2 * u * (p1z - p0z) + 2 * tau * (p2z - p1z);
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      a.px = x;
      a.pz = z;
      a.hx = tx;
      a.hz = tz;
      a.yaw = Math.atan2(-tz, tx);
    } else {
      const nx = CITY_LINES[a.ix];
      const nz = CITY_LINES[a.iz];
      const r = rightVec(a.dx, a.dz);
      a.px = nx + a.dx * a.prog + r.x * a.lane;
      a.pz = nz + a.dz * a.prog + r.z * a.lane;
      a.hx = a.dx;
      a.hz = a.dz;
      a.yaw = yawOfDir(a.dx, a.dz);
    }
    const gy = baseHeightAt(a.px, a.pz);
    a.py = gy + (a.kind === "cyclist" ? 0.02 : 0.01);
    a.group.position.set(a.px, a.py, a.pz);
    a.group.rotation.y = a.yaw;
  }
  for (const a of peds) placePed(a);

  /* ---------------------------------------------------------------- decisions */
  const pickNextDir = (a: Actor): { dx: number; dz: number } => {
    const nIx = a.ix + a.dx;
    const nIz = a.iz + a.dz;
    /* A freeway-capable car already on the avenue stays straight to the on-ramp. */
    if (a.fwyCapable && a.dx === 0 && nIx === FWY_IX) {
      if ((a.dz === 1 && nIz >= FWY_I0 && nIz <= FWY_I1) || (a.dz === -1 && nIz >= FWY_I0 && nIz <= FWY_I1)) {
        return { dx: 0, dz: a.dz };
      }
    }
    const options: { dx: number; dz: number; w: number }[] = [];
    for (const d of DIRS) {
      if (d.dx === -a.dx && d.dz === -a.dz) continue;
      const tIx = nIx + d.dx;
      const tIz = nIz + d.dz;
      if (tIx < 0 || tIx >= GRID_N || tIz < 0 || tIz >= GRID_N) continue;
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

  /* ---------------------------------------------------------------- recycling */
  const relocateVehicle = (a: Actor, px: number, pz: number): boolean => {
    const fwyStart = a.fwyCapable ? pickFreewayStart(a.id * 7 + 31, px, pz) : null;
    if (fwyStart) {
      a.fwy = true;
      a.ix = FWY_IX;
      a.iz = FWY_I0;
      a.dx = 0;
      a.dz = fwyStart.dz;
      a.lane = fwyStart.lane;
      a.prog = fwyStart.prog;
      a.turning = false;
      a.speed = a.fwySpeed;
      computeVehicle(a);
      return true;
    }
    const start = pickVehicleStart(a.id * 7 + 31, a.lane, [200, 310], px, pz);
    if (!start) return false;
    a.fwy = false;
    a.lane = a.kind === "car" ? STREET_LANE : a.lane;
    a.ix = start.ix;
    a.iz = start.iz;
    a.dx = DIRS[start.dir].dx;
    a.dz = DIRS[start.dir].dz;
    a.prog = start.prog;
    a.turning = false;
    a.speed = a.baseSpeed;
    computeVehicle(a);
    return true;
  };

  const relocatePed = (a: Actor, px: number, pz: number): boolean => {
    const pBx = blockIndex(px);
    const pBz = blockIndex(pz);
    for (let attempt = 0; attempt < 20; attempt++) {
      const bx = clamp(pBx + Math.round((hash(seed, a.id, attempt, 831) - 0.5) * 8), 0, BLOCKS - 1);
      const bz = clamp(pBz + Math.round((hash(seed, a.id, attempt, 832) - 0.5) * 8), 0, BLOCKS - 1);
      if (bz === 17) continue;
      const cx = CITY_LINES[bx] + 32;
      const cz = CITY_LINES[bz] + 32;
      const dist = Math.hypot(cx - px, cz - pz);
      if (dist < 120 || dist > 320) continue;
      const inset = ROAD_HALF + WALK_W / 2;
      a.bx = bx;
      a.bz = bz;
      a.wx0 = CITY_LINES[bx] + inset;
      a.wx1 = CITY_LINES[bx + 1] - inset;
      a.wz0 = CITY_LINES[bz] + inset;
      a.wz1 = CITY_LINES[bz + 1] - inset;
      a.perim = 2 * (a.wx1 - a.wx0 + (a.wz1 - a.wz0));
      a.perimT = hash(seed, a.id, attempt, 833) * a.perim;
      placePed(a);
      return true;
    }
    return false;
  };

  /* ---------------------------------------------------------------- density */
  let density = 1;
  const targetFor = (total: number) => Math.max(0, Math.min(total, Math.round(total * density)));

  /* ---------------------------------------------------------------- step */
  let lastNow = Number.NaN;

  const step = (now: number, px: number, pz: number) => {
    const dt = Number.isNaN(lastNow) ? 0 : clamp(now - lastNow, 0, 0.05);
    lastNow = now;

    if (dt > 0) {
      for (const a of actors) {
        if (a.parked) continue;
        if (a.kind === "ped") {
          a.perimT = (a.perimT + a.baseSpeed * dt) % a.perim;
          placePed(a);
          const t = now * a.baseSpeed * 2.6 + a.phase;
          const swing = Math.sin(t) * 0.55;
          if (a.legs[0]) a.legs[0].rotation.z = swing;
          if (a.legs[1]) a.legs[1].rotation.z = -swing;
          if (a.arms[0]) a.arms[0].rotation.z = -swing * 0.8;
          if (a.arms[1]) a.arms[1].rotation.z = swing * 0.8;
          continue;
        }
        const c = JUNCTION_C;
        let desired = a.fwy ? a.fwySpeed : a.baseSpeed;
        if (a.fwy) {
          /* Freeway deck: cruise in lane, ease down for the exit at the end. */
          const left = FWY_LEN - a.prog;
          if (left < 90) desired = Math.min(desired, a.baseSpeed + ((a.fwySpeed - a.baseSpeed) * Math.max(0, left - 20)) / 70);
        }
        if (a.turning) {
          /* Slow in proportion to how sharp the turn is (straight through stays fast). */
          const dot = a.dx * a.ndx + a.dz * a.ndz;
          const turnSlow = dot > 0.5 ? 1 : 0.62;
          desired *= turnSlow;
        }
        /* Follow a leader in the same lane, on the same road level. */
        for (const o of vehicles) {
          if (o.id === a.id || o.parked) continue;
          if (Math.abs(o.py - a.py) > 2) continue;
          const ddx = o.px - a.px;
          const ddz = o.pz - a.pz;
          const ahead = ddx * a.hx + ddz * a.hz;
          if (ahead <= 0 || ahead > 12 + a.length) continue;
          const lat = -ddx * a.hz + ddz * a.hx;
          if (Math.abs(lat) > 1.35) continue;
          const gap = ahead - (a.length / 2 + o.length / 2);
          const follow = clamp((gap - 1.6) * 2.2, 0, a.baseSpeed);
          if (follow < desired) desired = follow;
        }
        /* Yield at the next junction while crossing traffic is in the box. */
        if (!a.turning && !a.fwy) {
          const toNode = 64 - c - a.prog;
          if (toNode > 0.3 && toNode < 8 && a.kind === "car") {
            const nodeX = CITY_LINES[a.ix + a.dx];
            const nodeZ = CITY_LINES[a.iz + a.dz];
            let blocked = false;
            for (const o of vehicles) {
              if (o.id === a.id || o.parked || o.fwy) continue;
              const distO = Math.hypot(o.px - nodeX, o.pz - nodeZ);
              if (distO > 6.2) continue;
              const crossing = Math.abs(o.dx * a.dx + o.dz * a.dz) < 0.5 || (o.turning && distO < 4.6);
              if (!crossing) continue;
              if (o.id < a.id || distO < 4.4) {
                blocked = true;
                break;
              }
            }
            if (blocked) desired = 0;
          }
        }
        const accel = desired > a.speed ? 3.2 : 7.5;
        if (a.speed < desired) a.speed = Math.min(desired, a.speed + accel * dt);
        else a.speed = Math.max(desired, a.speed - accel * dt);
        const stepLen = a.speed * dt;
        a.prog += stepLen;
        a.spin += stepLen;
        if (a.fwy) {
          if (a.prog >= FWY_LEN) {
            /* Exit ramp: leave the deck onto the avenue at the far end. */
            a.fwy = false;
            a.ix = FWY_IX;
            a.iz = a.dz > 0 ? FWY_I1 : FWY_I0;
            a.dx = 0;
            a.prog = 0;
            a.lane = STREET_LANE;
            a.turning = false;
            a.speed = Math.min(a.speed, a.baseSpeed);
          }
        } else {
          if (!a.turning && a.prog >= 64 - c) {
            const nd = pickNextDir(a);
            a.ndx = nd.dx;
            a.ndz = nd.dz;
            a.turning = true;
          }
          if (a.turning && a.prog >= 64 + c) {
            /* Handoff: the curve's end (distance c past the node) is progress c on the new
               edge, so the path stays continuous (subtract one edge length, not 64 + c). */
            a.ix += a.dx;
            a.iz += a.dz;
            a.dx = a.ndx;
            a.dz = a.ndz;
            a.prog -= 64;
            a.turning = false;
            /* On-ramp: a freeway-capable car heading onto the avenue climbs to the deck. */
            if (a.fwyCapable && a.dx === 0 && a.ix === FWY_IX && ((a.dz === 1 && a.iz === FWY_I0) || (a.dz === -1 && a.iz === FWY_I1))) {
              a.fwy = true;
              a.lane = FWY_LANES[a.id % FWY_LANES.length];
            }
          }
        }
        computeVehicle(a);
        if (a.kind === "cyclist") {
          for (const w of a.wheels) w.rotation.z = -a.spin / 0.31;
          const pedal = Math.sin(a.spin * 1.2 + a.phase) * 0.28;
          if (a.legs[0]) a.legs[0].rotation.z = 0.5 + pedal;
          if (a.legs[1]) a.legs[1].rotation.z = 0.5 - pedal;
        } else {
          for (const w of a.wheels) w.rotation.z = -a.spin / 0.33;
        }
      }
    }

    /* Recycle actors that are far outside the view, and apply the density target. */
    const activeCars = vehicles.reduce((n, a) => n + (a.kind === "car" && !a.parked ? 1 : 0), 0);
    const activeCyc = vehicles.reduce((n, a) => n + (a.kind === "cyclist" && !a.parked ? 1 : 0), 0);
    const activePeds = peds.reduce((n, a) => n + (!a.parked ? 1 : 0), 0);
    let cars = activeCars;
    let cyc = activeCyc;
    let pedsOn = activePeds;

    /* Density: park only far actors; wake parked actors far from the player. */
    const parkFar = (list: Actor[], kind: "car" | "cyclist" | "ped", target: number, active: number) => {
      let count = active;
      if (count > target) {
        const far = list
          .filter((a) => !a.parked && Math.hypot(a.px - px, a.pz - pz) > PARK_MIN_DIST)
          .sort((u, v) => Math.hypot(v.px - px, v.pz - pz) - Math.hypot(u.px - px, u.pz - pz));
        for (const a of far) {
          if (count <= target) break;
          a.parked = true;
          a.group.visible = false;
          count -= 1;
        }
      } else if (count < target) {
        const asleep = kind === "ped" ? peds.filter((a) => a.parked) : vehicles.filter((a) => a.kind === kind && a.parked);
        for (const a of asleep) {
          if (count >= target) break;
          const ok = kind === "ped" ? relocatePed(a, px, pz) : relocateVehicle(a, px, pz);
          if (!ok) continue;
          a.parked = false;
          a.group.visible = true;
          count += 1;
        }
      }
      return count;
    };
    cars = parkFar(vehicles.filter((a) => a.kind === "car"), "car", targetFor(CAR_COUNT + FREEWAY_COUNT), cars);
    cyc = parkFar(vehicles.filter((a) => a.kind === "cyclist"), "cyclist", targetFor(CYC_COUNT), cyc);
    pedsOn = parkFar(peds, "ped", targetFor(PED_COUNT), pedsOn);

    /* Recycle far actors onto streets/sidewalks out of view. Skip when density is 0. */
    if (dt > 0) {
      for (const a of actors) {
        if (a.parked) continue;
        const dist = Math.hypot(a.px - px, a.pz - pz);
        if (a.kind === "ped") {
          if (dist > RECYCLE_PED) relocatePed(a, px, pz);
        } else if (!a.fwy && dist > RECYCLE_CAR) {
          /* Freeway cars keep looping the corridor; they exit and re-enter on their own. */
          relocateVehicle(a, px, pz);
        }
      }
    }
    void cyc;
    void pedsOn;
  };

  const near = (x: number, z: number, r: number): TrafficNear[] => {
    const out: TrafficNear[] = [];
    for (const a of vehicles) {
      if (a.parked) continue;
      const dx = a.px - x;
      const dz = a.pz - z;
      if (Math.abs(dx) > r + a.halfLen + 1 || Math.abs(dz) > r + a.halfLen + 1) continue;
      if (dx * dx + dz * dz > (r + a.halfLen) * (r + a.halfLen)) continue;
      out.push({
        id: a.id,
        kind: a.kind as "car" | "cyclist",
        x: a.px,
        z: a.pz,
        y: a.py,
        yaw: a.yaw,
        speed: a.speed,
        radius: a.radius,
        halfLen: a.halfLen,
        vx: a.hx * a.speed,
        vz: a.hz * a.speed,
      });
    }
    return out;
  };

  const counts = (): TrafficCounts => {
    const c: TrafficCounts = { peds: 0, cyclists: 0, cars: 0 };
    for (const a of actors) {
      if (a.parked) continue;
      if (a.kind === "ped") c.peds += 1;
      else if (a.kind === "cyclist") c.cyclists += 1;
      else c.cars += 1;
    }
    return c;
  };

  const setDensity = (scale: number) => {
    density = clamp(Number.isFinite(scale) ? scale : 1, 0, 1);
  };

  const clear = () => {
    actors.length = 0;
    vehicles.length = 0;
    peds.length = 0;
  };

  return { step, near, counts, setDensity, clear };
}
