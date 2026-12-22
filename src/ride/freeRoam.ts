/**
 * Free-roam city world for Ride Your Setup (revision 2: 15 x 15 tiles, 960 m x 960 m).
 *
 * Layout comes from ./city/layout.ts: The Belt ring, the I-64 Crosstown and its interchanges,
 * all surface ramps, closed streets and superblocks, the Jump Yard (3 x 3 tiles), Foothills
 * Raceway (3 x 2 tiles), the rounded perimeter corners, Maple Crescent, the Southbank
 * Diagonal, hills in the Foothills and Southbank, landmarks, signals and stop signs.
 *
 * Build strategy: the city structure (roads, elevated freeways, buildings, landmarks, trees,
 * signals, fence and the backdrop city beyond the fence) is merged into a small set of
 * vertex-coloured meshes built once, so nothing structural pops or blinks when the camera
 * turns. Local clutter (grass tufts, benches, bins, planters) streams per 64 m chunk around
 * the player with a fast-ride look-ahead, and traffic lives in ./city/traffic.ts. Fog and a
 * camera-following skyline ring keep the distance readable.
 */
import type * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BELT,
  BELT_CENTER,
  BLOCKS,
  CHUNK_SIZE,
  CITY_BOUND,
  CITY_LINES,
  CROSSTOWN,
  DIRT_LOTS,
  FENCE,
  FWY_RAMPS,
  GRID_N,
  HALL_SPOT,
  HOSPITAL_SPOT,
  JUMP_YARD,
  LOT_TOP,
  MARKET_SPOT,
  RACETRACK,
  RACETRACK_PATH,
  RAMPS,
  ROAD_HALF,
  ROAD_TOP,
  SIGNAL_JUNCTIONS,
  SPAWN,
  STADIUM_SPOT,
  STOP_JUNCTIONS,
  STREET_RUNS,
  SURFACE_ROADS,
  TOWER_SPOT,
  TRENCH,
  TUNNEL_HILL,
  inTunnel,
  lowDeckAt,
  rampRise,
  WALK_TOP,
  WALK_W,
  WORKS_SPOT,
  allObstacles,
  beltCenterDist,
  blockIndex,
  blockPlan,
  collidesAt,
  crosstownY,
  districtAt,
  freewayColumns,
  hEdgeOpen,
  heightAtPoint,
  inFreewayRampZone,
  inOtherFreewayRampZone,
  inWaterAt,
  jumpParkLift,
  jumpYardSandAt,
  junctionOpen,
  minimapData,
  obstaclesNear,
  outOfBounds,
  rampBaseHalf,
  rampSideRun,
  sidewalkCornerPads,
  sidewalkSegments,
  superblockAt,
  surfaceAtPoint,
  terrainHeight,
  vEdgeOpen,
  type BlockPlan,
  type DirtLot,
  type MinimapData,
  type Obstacle,
  type SandRamp,
  type SurfaceKind,
  type TrafficCounts,
  type FreeWorld,
} from "./city/layout";
import { createCarKit, type CarVariant } from "./city/cars";
import { createCitySurfaces, FACADE_CELLS, type FacadeStyle } from "./city/surfaces";
import { createTreeKit, TREE_KINDS, type TreeKind } from "./trees";
import { createTraffic, PALETTE as CAR_PAINT, signalColors, type TrafficHandle } from "./city/traffic";
import { BUILDING_KIT, type KitGeo } from "./city/buildingKit";

export {
  CHUNK_SIZE,
  CITY_BOUND,
  CITY_LINES,
  DIRT_LOTS,
  FENCE,
  RAMPS,
  SPAWN,
  type SurfaceKind,
  type MinimapRoad,
  type MinimapIntersection,
  type MinimapData,
  type TrafficCounts,
  type FreeWorld,
  type Obstacle,
  type TrafficNear,
  type SandRamp,
} from "./city/layout";

type Scene3D = THREE.Scene;
type Matrix4 = THREE.Matrix4;
type Mat = THREE.Material;

const DETAIL_RADIUS = 3;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

interface P3 {
  x: number;
  z: number;
  y: number;
}

export function createFreeWorld(
  T: typeof import("three"),
  scene: Scene3D,
  opts: { seed: number; accent: number; quality?: "high" | "low" },
): FreeWorld {
  const seed = opts.seed;
  const high = opts.quality !== "low";
  const worldRoot = new T.Group();
  scene.add(worldRoot);
  const staticRoot = new T.Group();
  worldRoot.add(staticRoot);
  const ownedWorld: { dispose(): void }[] = [];

  /* Distance: fog reaches further than before, and setDaylight keeps it that way. */
  const fogNight = { color: 0x0a1016, near: 125, far: 395 };
  const fogDay = { color: 0xb4cbdd, near: 150, far: 430 };
  scene.fog = new T.Fog(fogNight.color, fogNight.near, fogNight.far);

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
  /* Selective gloss: painted metal, glass and vehicle finishes take a low roughness so the
     sun and sky lights give them a highlight. Dirt, sand, tyres and most asphalt stay matte. */
  const standard = (color: number, roughness: number, metalness = 0, extra: Record<string, unknown> = {}) => {
    const m = new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    ownedWorld.push(m);
    return m;
  };
  const trackGeo = <G extends { dispose(): void }>(g: G): G => {
    ownedWorld.push(g);
    return g;
  };

  const surfaces = createCitySurfaces(T);
  const treeKit = createTreeKit(T);
  const carKit = createCarKit(T, trackGeo, surfaces);
  ownedWorld.push(surfaces, treeKit);
  /** Ribbons and planar boxes carry their position in metres as texture coordinates. */
  const metres = (t: THREE.Texture, size: number): THREE.Texture => {
    t.repeat.set(1 / size, 1 / size);
    return t;
  };
  metres(surfaces.asphalt, 6);
  metres(surfaces.paving, 3);
  metres(surfaces.grass, 5);
  metres(surfaces.sand, 7);
  /* Daylight and streetlight need different paint: real colors by day, dimmed by night. */
  const tones: { mat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial | THREE.MeshBasicMaterial; day: THREE.Color; night: THREE.Color }[] = [];
  const tone = <M extends (typeof tones)[number]["mat"]>(mat: M, day: number, night: number | null = null, dim = 0.24): M => {
    const d = new T.Color(day);
    tones.push({ mat, day: d, night: night === null ? d.clone().multiplyScalar(dim) : new T.Color(night) });
    return mat;
  };
  tone(treeKit.leaves, 0xffffff, null, 0.3);
  tone(treeKit.bark, 0xffffff, null, 0.3);

  const groundMat = tone(lambert(0xffffff, { vertexColors: true, map: surfaces.grass }), 0xffffff, null, 0.2);
  const roadMat = tone(standard(0x262c35, 0.88, 0.0, { side: T.DoubleSide, map: surfaces.asphalt }), 0x7b7d80, 0x3e444d);
  const fwyMat = tone(standard(0x2b3340, 0.82, 0.02, { side: T.DoubleSide, map: surfaces.asphalt }), 0x9b9a96, 0x474f5a);
  /* Only ever seen from below, where no light reaches: a flat shaded concrete. */
  const fwyDark = tone(basic(0x1b212a, { side: T.DoubleSide }), 0x6f6e6a, 0x11161d);
  const walkMat = tone(standard(0x3d444f, 0.86, 0.0, { side: T.DoubleSide, map: surfaces.paving }), 0xd0cbc1, 0x59606b);
  const curbMat = tone(standard(0x535c69, 0.76, 0.02), 0xb5b1a8, 0x59616d);
  const barrierMat = tone(standard(0x8a8f98, 0.6, 0.06), 0xb8b6b0, 0x5d626b);
  /* 3D guard rails: grey posts, light steel beams and a bright top tube. */
  const railPostMat = standard(0x39414c, 0.48, 0.45);
  const railBeamMat = standard(0x9ba4af, 0.3, 0.6);
  const railCapMat = standard(0xc9d1db, 0.22, 0.65);
  const poleMat = standard(0x343a43, 0.42, 0.5);
  const paintMat = tone(basic(0xd5dbe4), 0xe9e7e0, 0x9aa0a8);
  const yellowMat = tone(basic(0xe8c14a), 0xe6b32e, 0xa88a34);
  const headSignMat = lambert(0x1d2a22);
  const lampMat = tone(basic(0xfff0cc), 0xd9d5c8, 0xfff0cc);
  const towerCrown = basic(opts.accent);
  const tunnelLampMat = basic(0xffe2a8);
  const hazardYellow = lambert(0xf2b705);
  const hazardDark = lambert(0x17191c);
  const rampWallMat = lambert(0x9a9b96, { side: T.DoubleSide });
  const trackRedMat = basic(0xc23a30);
  const trackWhiteMat = basic(0xe9e7df);

  /* Facades, trims and storefront finishes. */
  const bldMats = [
    0x2a303a, 0x333a46, 0x232932, 0x3a414d, 0x2e3642, 0x3d3540,
    0x5a3a32, 0x6b4a3a, 0x4a5a6e, 0x384a5e, 0x7a6a52, 0x545c66,
  ].map((c) => standard(c, 0.66, 0.1));
  /* Building walls: a window sheet per style in several paints. Rooms light up at night. */
  const WALLS: Record<FacadeStyle, number[]> = {
    brick: [0xb5654c, 0x96513f, 0xc79a72, 0xa88f7c],
    concrete: [0xd2cabb, 0xb3b7b9, 0xe0d3bb, 0x99a4ad],
    glass: [0xd6e6f0, 0xa9c4d4, 0xc9cabd],
    siding: [0xe6e0cf, 0xa9bcc3, 0xd2bd97, 0x9caf98, 0xc98a7c, 0xf0ede6],
    metal: [0xb6c0c4, 0x8aa1b0, 0xc9b897],
    shop: [0xe2dccf, 0xc3bdb2, 0xcdb69c, 0xb4b9bd],
  };
  const facadeMats = {} as Record<FacadeStyle, THREE.MeshStandardMaterial[]>;
  for (const style of Object.keys(WALLS) as FacadeStyle[]) {
    const { map, glow } = surfaces.facade[style];
    const shiny = style === "glass";
    facadeMats[style] = WALLS[style].map((c) =>
      tone(
        standard(c, shiny ? 0.1 : 0.88, shiny ? 0.55 : 0, {
          map,
          emissive: 0xffffff,
          emissiveMap: glow,
          ...(shiny ? { envMap: surfaces.reflection, envMapIntensity: 0.9 } : {}),
        }),
        c,
        null,
        0.17,
      ),
    );
  }
  const roofMats = [0x7a5a4c, 0x5d6168, 0x86705a, 0x4c4a4d].map((c) => tone(lambert(c, { map: surfaces.asphalt }), c));
  const groundBandMats = [0x5a5d62, 0x6e6a63, 0x7a6b5c, 0x4c5762].map((c) => tone(standard(c, 0.6, 0.06), c, null, 0.3));
  const corniceMats = [0xc4beb1, 0x9f9484, 0x8b929a].map((c) => tone(standard(c, 0.76, 0.02), c));
  const awningMats = [0x9a3b34, 0x2f6b58, 0xb08a2e, 0x35557f, 0x7a3a5e].map((c) => tone(standard(c, 0.8, 0), c, null, 0.4));
  const doorMat = standard(0x141a22, 0.36, 0.35);
  const winMat = standard(0x445a72, 0.09, 0.4, { emissive: 0x1b2837, emissiveIntensity: 0.6 });
  const winLitMat = tone(basic(0xffcf8a), 0x5b7488, 0xffcf8a);
  const brickMat = tone(lambert(0x7a3d30), 0x99523f, null, 0.32);
  const stoneMat = tone(lambert(0x9a927f), 0xc9c0aa, null, 0.32);
  const copperMat = tone(lambert(0x3f7a66), 0x5fa58c, null, 0.32);
  const hospitalRed = basic(0xd62828);
  const glassMat = standard(0x1b2634, 0.07, 0.35, { emissive: 0x0c1725, emissiveIntensity: 0.55 });
  /* Street-level kit materials (meshes authored in Blender, scripts/city/build_building_kit.py). */
  const kitTrimMat = standard(0x8b8880, 0.62, 0.08);
  const kitTrimDarkMat = standard(0x2b313a, 0.34, 0.55);
  const kitGlassMat = standard(0x20364c, 0.06, 0.38, { emissive: 0x0e1b2b, emissiveIntensity: 0.75 });
  const kitDoorMat = standard(0x1b212a, 0.36, 0.38);
  const kitRoofMat = standard(0x4b4741, 0.78, 0.03);
  const marketRoofMat = lambert(0x4c5a52);
  const clockFaceMat = basic(0xf1ead8);
  const clockHandMat = basic(0x1a1f26);
  const stadiumMat = lambert(0x8a94a2, { side: T.DoubleSide });
  const fieldMat = tone(lambert(0x1f4a35, { map: surfaces.grass }), 0x7fae5c, 0x2c5f45);
  const sandMat = lambert(0xb59a6b, { side: T.DoubleSide, flatShading: true });
  const sandSmoothMat = lambert(0xcfb482, { map: surfaces.sand });
  const rampMat = lambert(0xdcb67e, { map: surfaces.sand, side: T.DoubleSide, flatShading: true });
  const lipMat = lambert(0x6b4a2a);
  const rockMat = lambert(0x7d7568, { flatShading: true });
  const tuftMat = tone(lambert(0x2f5a3a, { side: T.DoubleSide }), 0x7d9450, 0x2b4027);
  const asphaltMat = tone(lambert(0x1e232a, { map: surfaces.asphalt }), 0x77787a, 0x363c45);
  const fencePanelMat = lambert(0x707c8a, { transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false });
  const skylineMat = basic(0x1a2533, { fog: false, depthWrite: false });
  const clutterMat = tone(lambert(0xffffff, { vertexColors: true }), 0xffffff, 0x777f8a);
  const PARK_COLORS = CAR_PAINT.map((c) => new T.Color(c));

  /* Depth lights: a cool fill from the side opposite the sun and a faint sky bounce. They
     are owned by the world, travel with worldRoot and are tuned per daylight state. */
  const fillLight = new T.DirectionalLight(0xa9c8ff, 0.42);
  fillLight.position.set(11, 9, -9);
  worldRoot.add(fillLight);
  const bounceLight = new T.HemisphereLight(0x93a9c9, 0x1b1d22, 0.22);
  worldRoot.add(bounceLight);

  const unitBox = trackGeo(new T.BoxGeometry(1, 1, 1));
  const dummy = new T.Object3D();
  const tmpM = new T.Matrix4();
  const tmpQ = new T.Quaternion();
  const tmpE = new T.Euler();
  const tmpV = new T.Vector3();
  const oneV = new T.Vector3(1, 1, 1);

  /* ---------------------------------------------------------------- merged static batches */
  const bins = new Map<Mat, THREE.BufferGeometry[]>();
  const ribbonBins = new Map<Mat, THREE.BufferGeometry[]>();
  const tmpM2 = new T.Matrix4();
  const tmpQ2 = new T.Quaternion();
  const tmpE2 = new T.Euler();
  const tmpV2 = new T.Vector3();
  const oneV2 = new T.Vector3(1, 1, 1);

  /** Queue one box into the merged geometry for its material. */
  const batchBox = (
    mat: Mat,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => {
    tmpE2.set(rx, ry, rz);
    tmpQ2.setFromEuler(tmpE2);
    tmpV2.set(x, y, z);
    tmpM2.compose(tmpV2, tmpQ2, oneV2);
    const g = unitBox.clone();
    g.scale(w, h, d);
    g.applyMatrix4(tmpM2);
    if (planar.has(mat)) metreUv(g);
    queue(mat, g);
  };
  const queue = (mat: Mat, g: THREE.BufferGeometry): void => {
    const list = bins.get(mat);
    if (list) list.push(g);
    else bins.set(mat, [g]);
  };
  /** Boxes lying on the ground take their texture from where they are, like the roads do. */
  const planar = new Set<Mat>([walkMat, asphaltMat, ...roofMats]);
  const metreUv = (g: THREE.BufferGeometry): void => {
    const at = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i), at.getZ(i));
  };

  /**
   * One block of a building in a window sheet. Bays and floors are whole numbers on every
   * side, so no window is ever cut by a corner. `base` is the height where the floors begin.
   */
  const batchFacade = (
    style: FacadeStyle,
    paint: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y0: number,
    z: number,
    o: { base?: number; floor?: number; bay?: number } = {},
  ): void => {
    const base = o.base ?? 0;
    const floors = Math.max(1, Math.round((h - base) / (o.floor ?? 3.5)));
    const g = unitBox.clone();
    g.scale(w, h, d);
    g.translate(x, y0 + h / 2, z);
    const uv = g.attributes.uv;
    const shift = Math.floor(hash(seed, Math.round(x * 3), Math.round(z * 3), 731) * 8);
    for (let f = 0; f < 6; f++) {
      const bays = Math.max(1, Math.round((f < 2 ? d : w) / (o.bay ?? 3.3)));
      for (let i = f * 4; i < f * 4 + 4; i++) {
        if (f === 2 || f === 3) uv.setXY(i, 0.006, 0.006);
        else uv.setXY(i, (uv.getX(i) * bays + shift + f) / FACADE_CELLS, (((uv.getY(i) * h - base) / (h - base)) * floors + shift) / FACADE_CELLS);
      }
    }
    const mats = facadeMats[style];
    queue(mats[Math.abs(Math.round(paint)) % mats.length], g);
  };

  /** Pitched roof with eaves; the ridge runs along the longer side. */
  const batchGable = (style: FacadeStyle, paint: number, roof: Mat, w: number, d: number, x: number, y: number, z: number): void => {
    const long = w >= d;
    const L = (long ? w : d) / 2;
    const S = (long ? d : w) / 2;
    const rise = Math.min(3.2, S * 0.62);
    const over = 0.45;
    const at = (l: number, up: number, across: number): [number, number, number] => (long ? [x + l, y + up, z + across] : [x + across, y + up, z + l]);
    const solid = (tris: [number, number, number][], uvOf: (p: [number, number, number]) => [number, number]): THREE.BufferGeometry => {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(tris.flat(), 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(tris.flatMap(uvOf), 2));
      g.setIndex(tris.map((_, i) => i));
      g.computeVertexNormals();
      return g;
    };
    const drop = (over / S) * rise;
    const t = 0.16;
    const faces: [number, number, number][] = [];
    const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], e: [number, number, number], flip: boolean) =>
      faces.push(...(flip === long ? [a, b, c, a, c, e] : [a, c, b, a, e, c]));
    for (const s of [-1, 1]) {
      const eave = S + over;
      quad(at(-L - over, t - drop, s * eave), at(L + over, t - drop, s * eave), at(L + over, rise + t, 0), at(-L - over, rise + t, 0), s > 0);
      quad(at(-L - over, -drop, s * eave), at(L + over, -drop, s * eave), at(L + over, t - drop, s * eave), at(-L - over, t - drop, s * eave), s > 0);
      for (const e of [-1, 1])
        quad(at(e * (L + over), -drop, s * eave), at(e * (L + over), t - drop, s * eave), at(e * (L + over), rise + t, 0), at(e * (L + over), rise, 0), s * e < 0);
    }
    queue(roof, solid(faces, (p) => [p[0], p[2]]));
    const ends: [number, number, number][] = [];
    for (const e of [-1, 1]) {
      const a = at(e * L, 0, -S);
      const b = at(e * L, 0, S);
      const c = at(e * L, rise, 0);
      ends.push(...((e > 0) === long ? [a, c, b] : [a, b, c]));
    }
    const mats = facadeMats[style];
    queue(mats[Math.abs(Math.round(paint)) % mats.length], solid(ends, () => [0.006, 0.006]));
  };

  /* Soft dark edge where a wall meets the ground. */
  const skirtPos: number[] = [];
  const skirtCol: number[] = [];
  const groundSkirt = (x: number, z: number, w: number, d: number, reach = 1.5): void => {
    const corner = (sx: number, sz: number, r: number): [number, number, number] => {
      const px = x + sx * (w / 2 + r);
      const pz = z + sz * (d / 2 + r);
      return [px, terrainHeight(px, pz) + 0.055, pz];
    };
    const loop = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = loop[i];
      const [bx, bz] = loop[(i + 1) % 4];
      const a = corner(ax, az, 0);
      const b = corner(bx, bz, 0);
      const c = corner(bx, bz, reach);
      const e = corner(ax, az, reach);
      skirtPos.push(...a, ...c, ...b, ...a, ...e, ...c);
      for (const alpha of [0.5, 0, 0.5, 0.5, 0, 0]) skirtCol.push(0, 0, 0, alpha);
    }
  };

  /* Blender-authored facade detail kit (buildingKit.ts). Geometry is built once per
     module/role, cloned per placement and merged into the material bins by flushBins. */
  const kitRoleMat: Record<string, Mat | undefined> = {
    trim: kitTrimMat,
    trimDark: kitTrimDarkMat,
    glass: kitGlassMat,
    door: kitDoorMat,
    roof: kitRoofMat,
  };
  const kitGeoCache = new Map<string, THREE.BufferGeometry>();
  const kitGeometry = (module: string, role: string, geo: KitGeo): THREE.BufferGeometry => {
    const key = `${module}:${role}`;
    let g = kitGeoCache.get(key);
    if (!g) {
      g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(geo.pos, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(geo.nor, 3));
      const n = geo.pos.length / 3;
      g.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(n * 2), 2));
      const idx: number[] = [];
      for (let i = 0; i < n; i++) idx.push(i);
      g.setIndex(idx);
      ownedWorld.push(g);
      kitGeoCache.set(key, g);
    }
    return g;
  };
  /** Place one kit module on a facade: wall point (x, y, z), yaw ry, scale (width, height, depth). */
  const batchKit = (
    module: string,
    awningMat: Mat | undefined,
    x: number,
    y: number,
    z: number,
    ry: number,
    sx: number,
    sy: number,
    sz: number,
  ): void => {
    const def = BUILDING_KIT[module];
    if (!def) return;
    tmpE2.set(0, ry, 0);
    tmpQ2.setFromEuler(tmpE2);
    tmpV2.set(x, y, z);
    tmpM2.compose(tmpV2, tmpQ2, new T.Vector3(sx, sy, sz));
    for (const role of Object.keys(def) as (keyof typeof def)[]) {
      const geo = def[role];
      if (!geo) continue;
      const m = module === "awning" && role === "awning" ? awningMat : kitRoleMat[role];
      if (!m) continue;
      const g = kitGeometry(module, role, geo).clone();
      g.applyMatrix4(tmpM2);
      const list = bins.get(m);
      if (list) list.push(g);
      else bins.set(m, [g]);
    }
  };

  /** A single unbatched mesh (for pieces that stay separate). */
  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: Mat,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };
  const flushRibbons = (root: THREE.Object3D): void => {
    for (const [mat, parts] of ribbonBins) {
      if (!parts.length) continue;
      const merged = mergeGeometries(parts, false);
      for (const p of parts) p.dispose();
      if (merged) {
        const mesh = new T.Mesh(merged, mat);
        mesh.frustumCulled = false;
        root.add(mesh);
        ownedWorld.push(merged);
      }
    }
    ribbonBins.clear();
  };

  const flushBins = (root: THREE.Object3D): void => {
    for (const [mat, parts] of bins) {
      if (!parts.length) continue;
      const merged = mergeGeometries(parts, false);
      for (const p of parts) p.dispose();
      if (merged) {
        const mesh = new T.Mesh(merged, mat);
        mesh.frustumCulled = false;
        root.add(mesh);
        ownedWorld.push(merged);
      }
    }
    bins.clear();
  };

  /* Instanced mark helpers. */
  const pushMark = (
    list: Matrix4[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    ry = 0,
    rz = 0,
    rx = 0,
  ): void => {
    tmpE.set(rx, ry, rz);
    tmpQ.setFromEuler(tmpE);
    tmpV.set(x, y, z);
    tmpM.compose(tmpV, tmpQ, oneV);
    const m = tmpM.clone();
    m.multiply(new T.Matrix4().makeScale(w, h, d));
    list.push(m);
  };
  /* ---------------------------------------------------------------- sky (follows the player) */
  const skyDrift = { value: 0 };
  const skyRoot = new T.Group();
  worldRoot.add(skyRoot);
  /** Lamp pools and halos, hidden by day. */
  const nightOnly: THREE.Object3D[] = [];
  let applyDaylight: (day: boolean) => void = () => {};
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
        cloudColor: { value: new T.Color(0xffffff) },
        cloudMap: { value: surfaces.clouds },
        sunDir: { value: new T.Vector3(-8, 16, 6).normalize() },
        sunAmount: { value: 0 },
        drift: skyDrift,
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 topColor; uniform vec3 midColor; uniform vec3 horizonColor; uniform vec3 glowColor; uniform vec3 cloudColor; uniform sampler2D cloudMap; uniform vec3 sunDir; uniform float sunAmount; uniform float drift;
        void main(){
          float h = clamp(vDir.y, -0.15, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.16, h));
          col = mix(col, midColor * 1.06, smoothstep(0.10, 0.34, h));
          col = mix(col, topColor, smoothstep(0.26, 0.86, h));
          float side = max(0.0, vDir.x * 0.75 + vDir.z * 0.35);
          float glow = pow(max(0.0, 1.0 - abs(h) * 5.5), 2.2) * (0.22 + 0.78 * side);
          col = mix(col, glowColor, clamp(glow * 0.6, 0.0, 0.6));
          col *= 1.0 - 0.12 * smoothstep(0.55, 1.0, h);
          vec3 d = normalize(vDir);
          float toSun = max(0.0, dot(d, sunDir));
          col += sunAmount * (vec3(1.0, 0.93, 0.78) * smoothstep(0.9992, 0.9997, toSun) + vec3(0.5, 0.42, 0.28) * pow(toSun, 90.0) + vec3(0.16, 0.14, 0.1) * pow(toSun, 8.0));
          /* A flat cloud deck seen in perspective, shaded on the side away from the sun. */
          vec2 uv = d.xz / (max(d.y, 0.0) + 0.16) * 0.13 + vec2(drift, drift * 0.4);
          float c = texture2D(cloudMap, uv).r * smoothstep(0.03, 0.22, d.y);
          float shade = texture2D(cloudMap, uv + sunDir.xz * 0.025).r;
          col = mix(col, cloudColor * (1.04 - 0.3 * shade), c * 0.85);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    ownedWorld.push(skyMat);
    const skyDome = new T.Mesh(skyGeo, skyMat);
    skyDome.frustumCulled = false;
    skyDome.renderOrder = -10;
    skyRoot.add(skyDome);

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
    const starMat = new T.PointsMaterial({ color: 0xe8f0ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.7, depthWrite: false, fog: false });
    ownedWorld.push(starMat);
    const stars = new T.Points(starGeo, starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    skyRoot.add(stars);

    const moonGeo = trackGeo(new T.CircleGeometry(11, 24));
    const moonMat = basic(0xf3ead6, { fog: false, depthWrite: false });
    const moon = new T.Mesh(moonGeo, moonMat);
    moon.position.set(-120, 150, -250);
    moon.lookAt(0, 1, 0);
    moon.renderOrder = -8;
    skyRoot.add(moon);

    const farGeo = trackGeo(new T.CircleGeometry(392, 32));
    farGeo.rotateX(-Math.PI / 2);
    const far = addMesh(skyRoot, farGeo, tone(basic(0x101713, { fog: false, depthWrite: false }), 0xa9bcb4, 0x0b1114), 0, -0.34, 0);
    far.renderOrder = -7;

    /* Two rows of distant hills, paler with distance. They and the skyline are painted before
       the city without depth, so a real building always stands in front of them. */
    const hillMats = [basic(0xffffff, { fog: false, depthWrite: false, side: T.DoubleSide }), basic(0xffffff, { fog: false, depthWrite: false, side: T.DoubleSide })];
    tone(hillMats[0], 0x93acbf, 0x10171f);
    tone(hillMats[1], 0x7a9389, 0x0c1218);
    hillMats.forEach((mat, row) => {
      const n = 220;
      const pos: number[] = [];
      const top = (i: number): number => {
        const a = ((i % n) / n) * Math.PI * 2;
        const w = Math.sin(a * 3 + row * 2.1) * 0.5 + Math.sin(a * 7 + 1.3 + row) * 0.28 + Math.sin(a * 17 + row * 4) * 0.13 + Math.sin(a * 41) * 0.05;
        return (row ? 13 : 30) + w * (row ? 13 : 24);
      };
      for (let i = 0; i < n; i++) {
        const r = row ? 345 : 368;
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        const p0 = [Math.cos(a0) * r, Math.sin(a0) * r];
        const p1 = [Math.cos(a1) * r, Math.sin(a1) * r];
        pos.push(p0[0], -1, p0[1], p1[0], -1, p1[1], p1[0], top(i + 1), p1[1], p0[0], -1, p0[1], p1[0], top(i + 1), p1[1], p0[0], top(i), p0[1]);
      }
      const g = trackGeo(new T.BufferGeometry());
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      const hill = addMesh(skyRoot, g, mat);
      hill.frustumCulled = false;
      hill.renderOrder = -6.8 + row * 0.1;
    });
    /* Far skyline ring: a taller cluster toward the east and south so the city reads from afar. */
    {
      const n = 130;
      const skyline = new T.InstancedMesh(unitBox, skylineMat, n);
      skyline.frustumCulled = false;
      skyline.renderOrder = -6.5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hash(seed, i, 8, 111) * 0.05;
        const cluster = 0.3 + 0.45 * Math.max(0, Math.sin(a * 2.0 + 0.8)) + (i % 13 === 0 ? 0.25 : 0);
        const r = 322 + hash(seed, i, 9, 112) * 72;
        const w = 7 + hash(seed, i, 10, 113) * 9;
        const h = 12 + hash(seed, i, 11, 114) * (16 + 34 * cluster);
        const d = 7 + hash(seed, i, 12, 115) * 8;
        dummy.position.set(Math.cos(a) * r, h / 2 - 0.5, Math.sin(a) * r);
        dummy.rotation.set(0, -a, 0);
        dummy.scale.set(w, h, d);
        dummy.updateMatrix();
        skyline.setMatrixAt(i, dummy.matrix);
      }
      skyline.instanceMatrix.needsUpdate = true;
      skyRoot.add(skyline);
    }
    applyDaylight = (day: boolean) => {
      const u = skyMat.uniforms;
      u.topColor.value.setHex(day ? 0x2f6db8 : 0x03060d);
      u.midColor.value.setHex(day ? 0x79aede : 0x0a1322);
      u.horizonColor.value.setHex(day ? 0xc6d9e6 : 0x1a2533);
      u.glowColor.value.setHex(day ? 0xf4ead2 : 0x6a5138);
      u.cloudColor.value.setHex(day ? 0xffffff : 0x1b2536);
      u.sunAmount.value = day ? 1 : 0;
      for (const t of tones) t.mat.color.copy(day ? t.day : t.night);
      for (const list of Object.values(facadeMats))
        for (const m of list) {
          m.emissiveIntensity = day ? 0 : 0.95;
          m.envMapIntensity = day ? 0.9 : 0.1;
        }
      carKit.setNight(!day);
      for (const n of nightOnly) n.visible = !day;
      stars.visible = !day;
      moon.visible = !day;
      skylineMat.color.setHex(day ? 0x9db4c6 : 0x111a25);
      fillLight.intensity = day ? 0.35 : 0.38;
      bounceLight.intensity = day ? 0.2 : 0.24;
      const f = day ? fogDay : fogNight;
      scene.fog = new T.Fog(f.color, f.near, f.far);
    };
  }

  /* ---------------------------------------------------------------- terrain (gentle hills) */
  {
    const size = 1640;
    const segs = 82;
    const tg = trackGeo(new T.PlaneGeometry(size, size, segs, segs));
    tg.rotateX(-Math.PI / 2);
    const pos = tg.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const base = new T.Color(0x7f9353);
    const hill = new T.Color(0xa09a63);
    const cc = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h - 0.06);
      cc.copy(base).lerp(hill, clamp(h / 4.5, 0, 1) * 0.85);
      const n = (hash(seed, Math.round(x * 0.05), Math.round(z * 0.05), 77) - 0.5) * 0.09;
      cols[i * 3] = clamp(cc.r + n, 0, 1);
      cols[i * 3 + 1] = clamp(cc.g + n, 0, 1);
      cols[i * 3 + 2] = clamp(cc.b + n, 0, 1);
    }
    /* The ground sheet is one flat plane, so it has to be opened over the tunnel cut or it roofs
       the whole thing. Drop the squares that touch the cut and fill in around its edges. */
    const cut = { x0: TRENCH.x - TRENCH.halfW, x1: TRENCH.x + TRENCH.halfW, z0: TRENCH.z0, z1: TRENCH.z1 };
    const cell = size / segs;
    const down = (v: number) => Math.floor((v + size / 2) / cell) * cell - size / 2;
    const hole = { x0: down(cut.x0), x1: down(cut.x1 - 1e-3) + cell, z0: down(cut.z0), z1: down(cut.z1 - 1e-3) + cell };
    const idx = tg.index ? Array.from(tg.index.array) : [];
    const kept: number[] = [];
    for (let i = 0; i < idx.length; i += 3) {
      const mx = (pos.getX(idx[i]) + pos.getX(idx[i + 1]) + pos.getX(idx[i + 2])) / 3;
      const mz = (pos.getZ(idx[i]) + pos.getZ(idx[i + 1]) + pos.getZ(idx[i + 2])) / 3;
      if (mx > hole.x0 && mx < hole.x1 && mz > hole.z0 && mz < hole.z1) continue;
      kept.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    tg.setIndex(kept);
    for (const [x0, x1, z0, z1] of [
      [hole.x0, cut.x0, hole.z0, hole.z1],
      [cut.x1, hole.x1, hole.z0, hole.z1],
      [cut.x0, cut.x1, hole.z0, cut.z0],
      [cut.x0, cut.x1, cut.z1, hole.z1],
    ]) {
      const g = trackGeo(new T.PlaneGeometry(x1 - x0, z1 - z0));
      g.rotateX(-Math.PI / 2);
      g.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: 12 }, (_, i) => [base.r, base.g, base.b][i % 3]), 3));
      addMesh(staticRoot, g, groundMat, (x0 + x1) / 2, -0.06, (z0 + z1) / 2);
    }
    metreUv(tg);
    tg.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
    tg.computeVertexNormals();
    addMesh(staticRoot, tg, groundMat);
  }

  /* Every tree in the city ends up in one list per kind, drawn as instances. */
  const treeMarks = Object.fromEntries(TREE_KINDS.map((k) => [k, [] as Matrix4[]])) as Record<TreeKind, Matrix4[]>;
  const shadeMarks: Matrix4[] = [];
  const plantTree = (kind: TreeKind, x: number, z: number, scale: number): void => {
    const y = terrainHeight(x, z);
    pushMark(treeMarks[kind], x, y, z, scale, scale * (0.92 + hash(seed, Math.round(x), Math.round(z), 58) * 0.2), scale, hash(seed, Math.round(z), Math.round(x), 59) * 6.28);
    const r = (kind === "oak" ? 6.6 : kind === "palm" ? 4.6 : 4.8) * scale;
    pushMark(shadeMarks, x, y + 0.06, z, r, 1, r);
  };

  /* ---------------------------------------------------------------- perimeter fence + backdrop city */
  {
    const h = 6.9;
    const yMid = 2.85;
    /* Mesh panels: one long thin semi-transparent box per side. */
    batchBox(fencePanelMat, FENCE * 2, h, 0.08, 0, yMid, FENCE);
    batchBox(fencePanelMat, FENCE * 2, h, 0.08, 0, yMid, -FENCE);
    batchBox(fencePanelMat, 0.08, h, FENCE * 2, FENCE, yMid, 0);
    batchBox(fencePanelMat, 0.08, h, FENCE * 2, -FENCE, yMid, 0);
    /* Concrete base + posts + rails + top warning stripe. */
    for (const s of [-1, 1]) {
      batchBox(barrierMat, FENCE * 2 + 0.5, 0.7, 0.7, 0, 0.05, s * FENCE);
      batchBox(barrierMat, 0.7, 0.7, FENCE * 2 + 0.5, s * FENCE, 0.05, 0);
      batchBox(poleMat, FENCE * 2, 0.2, 0.2, 0, 6.35, s * FENCE);
      batchBox(poleMat, 0.2, 0.2, FENCE * 2, s * FENCE, 6.35, 0);
      batchBox(poleMat, FENCE * 2, 0.1, 0.1, 0, 2.0, s * FENCE);
      batchBox(poleMat, 0.1, 0.1, FENCE * 2, s * FENCE, 2.0, 0);
      batchBox(poleMat, FENCE * 2, 0.1, 0.1, 0, 4.2, s * FENCE);
      batchBox(poleMat, 0.1, 0.1, FENCE * 2, s * FENCE, 4.2, 0);
      batchBox(towerCrown, FENCE * 2, 0.14, 0.24, 0, 6.55, s * FENCE);
      batchBox(towerCrown, 0.24, 0.14, FENCE * 2, s * FENCE, 6.55, 0);
    }
    for (let t = -FENCE; t <= FENCE + 0.01; t += 8) {
      for (const s of [-1, 1]) {
        batchBox(poleMat, 0.22, 7.6, 0.22, t, 3.0, s * FENCE);
        batchBox(poleMat, 0.22, 7.6, 0.22, s * FENCE, 3.0, t);
      }
    }
    /* Non-playable backdrop city behind the fence: instanced boxes + trees. */
    interface BdBld {
      x: number;
      z: number;
      w: number;
      d: number;
      h: number;
      c: number;
    }
    const bd: BdBld[] = [];
    const bdTrees: { x: number; z: number; s: number }[] = [];
    for (let gx = -720; gx <= 720; gx += 26) {
      for (let gz = -720; gz <= 720; gz += 26) {
        const gx0 = gx + 13;
        const gz0 = gz + 13;
        const edge = Math.max(Math.abs(gx0), Math.abs(gz0));
        if (edge < FENCE + 9 || edge > 715) continue;
        const r1 = hash(seed, gx, gz, 701);
        if (r1 < 0.7) {
          const w = 12 + hash(seed, gx, gz, 702) * 13;
          const d = 12 + hash(seed, gx, gz, 703) * 13;
          const tall = hash(seed, gx, gz, 704) < 0.14 ? 16 + hash(seed, gx, gz, 705) * 26 : 0;
          const hh = 7 + hash(seed, gx, gz, 706) * 11 + tall + (edge < FENCE + 70 ? 4 : 0);
          bd.push({ x: gx0 + (hash(seed, gx, gz, 707) - 0.5) * 6, z: gz0 + (hash(seed, gx, gz, 708) - 0.5) * 6, w, d, h: hh, c: Math.floor(r1 * 170) });
        } else if (r1 < 0.93) {
          bdTrees.push({ x: gx0 + (hash(seed, gx, gz, 709) - 0.5) * 10, z: gz0 + (hash(seed, gx, gz, 710) - 0.5) * 10, s: 0.8 + hash(seed, gx, gz, 711) * 0.9 });
        }
      }
    }
    for (const b of bd) {
      const style: FacadeStyle = b.h > 24 ? (b.c % 2 ? "glass" : "concrete") : b.c % 3 ? "brick" : "concrete";
      const y = terrainHeight(b.x, b.z) - 0.3;
      batchFacade(style, b.c, b.w, b.h, b.d, b.x, y, b.z);
      batchBox(corniceMats[b.c % corniceMats.length], b.w + 0.4, 0.4, b.d + 0.4, b.x, y + b.h + 0.2, b.z);
    }
    for (const t of bdTrees) plantTree(t.x * 31 < t.z * 17 ? "pine" : "oak", t.x, t.z, t.s * 0.9);
  }

  /* ---------------------------------------------------------------- signs */
  const makeSignMat = (
    lines: { text: string; size?: number }[],
    opts: { bg: string; fg?: string; border?: string },
  ): Mat => {
    const cvs = document.createElement("canvas");
    cvs.width = 512;
    cvs.height = 192;
    const ctx = cvs.getContext("2d");
    if (!ctx) return lambert(0x1f6b45);
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, 512, 192);
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 9;
      ctx.strokeRect(9, 9, 494, 174);
    }
    ctx.fillStyle = opts.fg ?? "#f4f7fa";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const n = lines.length;
    lines.forEach((ln, i) => {
      let size = ln.size ?? (n === 1 ? 92 : n === 2 ? 66 : 50);
      ctx.font = `700 ${size}px Arial, Helvetica, sans-serif`;
      while (ctx.measureText(ln.text).width > 480 && size > 16) {
        size -= 3;
        ctx.font = `700 ${size}px Arial, Helvetica, sans-serif`;
      }
      ctx.fillText(ln.text, 256, (192 / (n + 1)) * (i + 1) + (n === 1 ? 2 : 0));
    });
    const tex = new T.CanvasTexture(cvs);
    tex.colorSpace = T.SRGBColorSpace;
    const mat = new T.MeshBasicMaterial({ map: tex, toneMapped: false });
    ownedWorld.push(tex, mat);
    return mat;
  };
  const SIGN_GREEN = "#1b6444";
  const SIGN_ACCENT = `#${opts.accent.toString(16).padStart(6, "0")}`;
  const SIGN_DARK = "#11161d";
  const stopSignMat = makeSignMat([{ text: "STOP", size: 96 }], { bg: "#b3261e", border: "#f4f7fa" });

  const addSignPost = (
    x: number,
    z: number,
    w: number,
    h: number,
    mat: Mat,
    ry: number,
    postH = 4.2,
    yBase?: number,
  ): void => {
    const gy = yBase ?? terrainHeight(x, z);
    batchBox(poleMat, 0.15, postH + h, 0.15, x, gy + (postH + h) / 2, z);
    batchBox(mat, w, h, 0.1, x, gy + postH + h / 2 - 0.2, z, 0, ry, 0);
  };

  /** Overhead gantry. axis "x": posts along x, sign faces z. axis "z": posts along z, sign faces x. */
  const addGantry = (
    x: number,
    yBase: number,
    z: number,
    halfSpan: number,
    axis: "x" | "z",
    mat: Mat,
    plateW = 5.0,
    plateH = 1.9,
  ): void => {
    const H = 5.9;
    if (axis === "x") {
      for (const s of [-1, 1]) batchBox(poleMat, 0.2, H + 0.8, 0.2, x + s * halfSpan, yBase + (H + 0.8) / 2, z);
      batchBox(poleMat, halfSpan * 2 + 0.3, 0.16, 0.16, x, yBase + H, z);
      batchBox(mat, plateW, plateH, 0.1, x, yBase + H - 0.9, z);
    } else {
      for (const s of [-1, 1]) batchBox(poleMat, 0.2, H + 0.8, 0.2, x, yBase + (H + 0.8) / 2, z + s * halfSpan);
      batchBox(poleMat, 0.16, 0.16, halfSpan * 2 + 0.3, x, yBase + H, z);
      batchBox(mat, 0.1, plateH, plateW, x, yBase + H - 0.9, z);
    }
  };

  /** Arch board for a place entrance (two posts + wide sign). */
  const addArch = (x: number, z: number, halfSpan: number, mat: Mat, ry = 0): void => {
    const gy = terrainHeight(x, z);
    const H = 6.4;
    const px = Math.cos(ry);
    const pz = -Math.sin(ry);
    for (const s of [-1, 1]) batchBox(poleMat, 0.3, H + 0.6, 0.3, x + px * s * halfSpan, gy + (H + 0.6) / 2, z + pz * s * halfSpan);
    batchBox(mat, halfSpan * 2 + 0.4, 2.5, 0.22, x, gy + H - 0.6, z, 0, ry, 0);
  };

  /* ---------------------------------------------------------------- road geometry helpers */
  const ribbon = (
    pts: P3[],
    halfW: number,
    mat: Mat,
    yOff = 0,
    closed = false,
    lateral = 0,
    parent: THREE.Object3D = staticRoot,
  ): THREE.Mesh | null => {
    const n = pts.length;
    if (n < 2) return null;
    const nx: number[] = [];
    const nz: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      nx.push(-tz);
      nz.push(tx);
    }
    const pos: number[] = [];
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const acx = pts[i].x + nx[i] * lateral;
      const acz = pts[i].z + nz[i] * lateral;
      const acy = pts[i].y + yOff;
      const bcx = pts[j].x + nx[j] * lateral;
      const bcz = pts[j].z + nz[j] * lateral;
      const bcy = pts[j].y + yOff;
      const alx = acx - nx[i] * halfW;
      const alz = acz - nz[i] * halfW;
      const arx = acx + nx[i] * halfW;
      const arz = acz + nz[i] * halfW;
      const blx = bcx - nx[j] * halfW;
      const blz = bcz - nz[j] * halfW;
      const brx = bcx + nx[j] * halfW;
      const brz = bcz + nz[j] * halfW;
      pos.push(alx, acy, alz, brx, bcy, brz, blx, bcy, blz);
      pos.push(alx, acy, alz, arx, acy, arz, brx, bcy, brz);
    }
    void parent;
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    metreUv(geo);
    geo.computeVertexNormals();
    const list = ribbonBins.get(mat);
    if (list) list.push(geo);
    else ribbonBins.set(mat, [geo]);
    return null;
  };

  const offsetPts = (pts: P3[], lateral: number, yMode: "terrain" | "keep", yAdd: number): P3[] => {
    const n = pts.length;
    const out: P3[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const x = pts[i].x + -tz * lateral;
      const z = pts[i].z + tx * lateral;
      out.push({ x, z, y: yMode === "terrain" ? terrainHeight(x, z) + yAdd : pts[i].y + yAdd });
    }
    return out;
  };

  /* 3D guard rails: a resampled deck edge with square posts, a main beam, a lower rail
     and a bright top tube. Every piece is a real box, so rails have height, thickness and
     shading from every camera angle instead of a flat ribbon. */
  const resampleEdge = (pts: P3[], closed: boolean, step: number): P3[] => {
    const out: P3[] = [];
    const n = pts.length;
    if (n < 2) return out;
    out.push({ ...pts[0] });
    const segs = closed ? n : n - 1;
    let carry = 0;
    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      let s = step - carry;
      while (s < len - 0.05) {
        const t = s / len;
        out.push({ x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t });
        s += step;
      }
      carry = len - (s - step);
    }
    if (!closed) out.push({ ...pts[n - 1] });
    return out;
  };

  /* `gap` cuts the rail wherever a ramp joins or leaves the freeway: posts and beam segments
     that touch the gap are skipped, so the rail ends and resumes around a real opening. */
  const addGuardRail = (
    pts: P3[],
    closed: boolean,
    lateral: number,
    opts: { height?: number; step?: number; gap?: (x: number, z: number) => boolean } = {},
  ): void => {
    if (pts.length < 2) return;
    const H = opts.height ?? 1.02;
    const step = opts.step ?? 5.0;
    const gap = opts.gap;
    const base = offsetPts(pts, lateral, "keep", 0);
    const path = resampleEdge(base, closed, step);
    const n = path.length;
    if (n < 2) return;
    for (let i = 0; i < n; i++) {
      const p = path[i];
      if (gap && gap(p.x, p.z)) continue;
      batchBox(railPostMat, 0.17, H + 0.12, 0.17, p.x, p.y + (H + 0.12) / 2, p.z);
    }
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = path[i];
      const b = path[(i + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dz);
      if (len < 0.06) continue;
      const yaw = Math.atan2(-dz, dx);
      const slope = Math.atan2(dy, len);
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      if (gap && (gap(a.x, a.z) || gap(b.x, b.z) || gap(mx, mz))) continue;
      const my = (a.y + b.y) / 2;
      const L = len + 0.08;
      batchBox(railBeamMat, L, 0.34, 0.10, mx, my + H * 0.72, mz, 0, yaw, slope);
      batchBox(railCapMat, L, 0.11, 0.16, mx, my + H * 0.93, mz, 0, yaw, slope);
      batchBox(railBeamMat, L, 0.12, 0.08, mx, my + H * 0.32, mz, 0, yaw, slope);
    }
  };

  /* ---------------------------------------------------------------- ground road network (grid runs) */
  const dashMarks: Matrix4[] = [];
  const paintMarks: Matrix4[] = [];
  const walkSegs = sidewalkSegments();
  const cornerPads = sidewalkCornerPads();

  const wearMat = basic(0x000000, { transparent: true, opacity: 0.08, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const scarMat = tone(lambert(0xffffff, { map: surfaces.scars, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 0xffffff, 0x8a9098);
  const scarPos: number[] = [];
  const scarUv: number[] = [];
  const scar = (x: number, z: number, along: number, across: number, horiz: boolean, cell: number): void => {
    const u0 = (cell % 2) * 0.5;
    const v0 = cell < 2 ? 0.5 : 0;
    const hx = horiz ? along : across;
    const hz = horiz ? across : along;
    for (const [a, b] of [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) {
      const px = x + a * hx;
      const pz = z + b * hz;
      scarPos.push(px, terrainHeight(px, pz) + ROAD_TOP + 0.012, pz);
      scarUv.push(u0 + (((horiz ? a : b) + 1) / 2) * 0.5, v0 + (((horiz ? b : a) + 1) / 2) * 0.5);
    }
  };

  for (const run of STREET_RUNS) {
    const horiz = run.axis === "h";
    const fixed = horiz ? run.z1 : run.x1;
    const a0 = horiz ? run.x1 : run.z1;
    const a1 = horiz ? run.x2 : run.z2;
    const steps = Math.max(2, Math.ceil((a1 - a0) / 8));
    const road: P3[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = a0 + ((a1 - a0) * i) / steps;
      const x = horiz ? t : fixed;
      const z = horiz ? fixed : t;
      road.push({ x, z, y: terrainHeight(x, z) + ROAD_TOP });
    }
    ribbon(road, ROAD_HALF, roadMat);
    /* Worn wheel paths down both lanes, and repairs scattered along the street. */
    for (const lat of [-2.75, -1.15, 1.15, 2.75]) ribbon(road, 0.34, wearMat, 0.006, false, lat);
    for (let s = a0 + 11; s < a1 - 8; s += 19) {
      const k = hash(seed, Math.round(s), Math.round(fixed) + (horiz ? 7 : 0), 741);
      if (k < 0.3) continue;
      const cell = Math.floor(k * 97) % 4;
      const side = (hash(seed, Math.round(s), Math.round(fixed), 742) - 0.5) * 2 * (ROAD_HALF - 1.6);
      const size = cell === 2 ? 0.5 : 0.9 + hash(seed, Math.round(s), 5, 743) * 0.6;
      scar(horiz ? s : fixed + side, horiz ? fixed + side : s, size * (cell === 2 ? 1 : 1.5), size, horiz, cell);
    }
    for (let s = a0 + 4; s < a1 - 2; s += 8) {
      const x = horiz ? s : fixed;
      const z = horiz ? fixed : s;
      /* No center line across a junction or its crosswalks. */
      const near = CITY_LINES.findIndex((l) => Math.abs(l - s) < ROAD_HALF + 4);
      const own = CITY_LINES.findIndex((l) => Math.abs(l - fixed) < 0.5);
      if (near >= 0 && own >= 0 && (horiz ? junctionOpen(near, own) : junctionOpen(own, near))) continue;
      pushMark(dashMarks, x, terrainHeight(x, z) + ROAD_TOP + 0.014, z, 2.6, 0.02, 0.13, horiz ? 0 : Math.PI / 2);
    }
    /* Sidewalks and curbs follow sidewalkSegments(): a side only breaks where a cross street
       exists on that side (so T-junctions and closed cross streets stay continuous), a
       dead end finishes with an end curb, and a crossing ends cleanly at the kerb line. */
    for (const seg of walkSegs) {
      if (seg.axis !== run.axis || seg.line !== run.line || seg.p0 < a0 - 0.01 || seg.p1 > a1 + 0.01) continue;
      const p0 = seg.p0;
      const p1 = seg.p1;
      const side = seg.side;
      const sw = Math.max(2, Math.ceil((p1 - p0) / 8));
      const pts: P3[] = [];
      for (let i = 0; i <= sw; i++) {
        const t = p0 + ((p1 - p0) * i) / sw;
        const ox = horiz ? t : fixed + side * (ROAD_HALF + WALK_W / 2);
        const oz = horiz ? fixed + side * (ROAD_HALF + WALK_W / 2) : t;
        pts.push({ x: ox, z: oz, y: terrainHeight(ox, oz) + WALK_TOP });
      }
      ribbon(pts, WALK_W / 2, walkMat);
      const edgeOff = side * (ROAD_HALF + 0.1);
      const curbPts: P3[] = [];
      for (let i = 0; i <= sw; i++) {
        const t = p0 + ((p1 - p0) * i) / sw;
        const ox = horiz ? t : fixed + edgeOff;
        const oz = horiz ? fixed + edgeOff : t;
        curbPts.push({ x: ox, z: oz, y: terrainHeight(ox, oz) + ROAD_TOP + 0.07 });
      }
      ribbon(curbPts, 0.12, curbMat);
      /* Clean kerb across the sidewalk where it dead-ends at a closed street line. */
      for (const [open, tEnd] of [[seg.open0, p0], [seg.open1, p1]] as [boolean, number][]) {
        if (open) continue;
        const a = horiz
          ? { x: tEnd, z: fixed + side * ROAD_HALF, y: terrainHeight(tEnd, fixed + side * ROAD_HALF) + WALK_TOP + 0.06 }
          : { x: fixed + side * ROAD_HALF, z: tEnd, y: terrainHeight(fixed + side * ROAD_HALF, tEnd) + WALK_TOP + 0.06 };
        const b = horiz
          ? { x: tEnd, z: fixed + side * (ROAD_HALF + WALK_W), y: terrainHeight(tEnd, fixed + side * (ROAD_HALF + WALK_W)) + WALK_TOP + 0.06 }
          : { x: fixed + side * (ROAD_HALF + WALK_W), z: tEnd, y: terrainHeight(fixed + side * (ROAD_HALF + WALK_W), tEnd) + WALK_TOP + 0.06 };
        ribbon([a, b], 0.1, curbMat);
      }
    }
  }

  /* Kerb returns: a pad fills each junction quadrant where two road arms meet, joining the
     two sidewalk arms around the corner, with curbs along its two road-facing edges. */
  for (const pad of cornerPads) {
    const jx = CITY_LINES[pad.ix];
    const jz = CITY_LINES[pad.iz];
    const cz = jz + pad.qz * (ROAD_HALF + WALK_W / 2);
    ribbon(
      [
        { x: jx + pad.qx * ROAD_HALF, z: cz, y: terrainHeight(jx + pad.qx * ROAD_HALF, cz) + WALK_TOP },
        { x: jx + pad.qx * (ROAD_HALF + WALK_W), z: cz, y: terrainHeight(jx + pad.qx * (ROAD_HALF + WALK_W), cz) + WALK_TOP },
      ],
      WALK_W / 2,
      walkMat,
    );
    ribbon(
      [
        { x: jx + pad.qx * ROAD_HALF, z: jz + pad.qz * (ROAD_HALF + 0.1), y: terrainHeight(jx + pad.qx * ROAD_HALF, jz + pad.qz * (ROAD_HALF + 0.1)) + ROAD_TOP + 0.07 },
        { x: jx + pad.qx * (ROAD_HALF + WALK_W), z: jz + pad.qz * (ROAD_HALF + 0.1), y: terrainHeight(jx + pad.qx * (ROAD_HALF + WALK_W), jz + pad.qz * (ROAD_HALF + 0.1)) + ROAD_TOP + 0.07 },
      ],
      0.12,
      curbMat,
    );
    ribbon(
      [
        { x: jx + pad.qx * (ROAD_HALF + 0.1), z: jz + pad.qz * ROAD_HALF, y: terrainHeight(jx + pad.qx * (ROAD_HALF + 0.1), jz + pad.qz * ROAD_HALF) + ROAD_TOP + 0.07 },
        { x: jx + pad.qx * (ROAD_HALF + 0.1), z: jz + pad.qz * (ROAD_HALF + WALK_W), y: terrainHeight(jx + pad.qx * (ROAD_HALF + 0.1), jz + pad.qz * (ROAD_HALF + WALK_W)) + ROAD_TOP + 0.07 },
      ],
      0.12,
      curbMat,
    );
  }

  /* Crosswalks at open junctions, on open arms only. */
  for (let ix = 0; ix < GRID_N; ix++) {
    for (let iz = 0; iz < GRID_N; iz++) {
      if (!junctionOpen(ix, iz)) continue;
      const x = CITY_LINES[ix];
      const z = CITY_LINES[iz];
      const gy = terrainHeight(x, z) + ROAD_TOP + 0.016;
      for (const sx of [-1, 1]) {
        const hOpen = sx > 0 ? hEdgeOpen(ix, iz) : hEdgeOpen(ix - 1, iz);
        if (hOpen) {
          for (let k = -3; k <= 3; k++) {
            pushMark(paintMarks, x + sx * (ROAD_HALF + 1.35), gy, z + k * 1.15, 2.0, 0.02, 0.5);
          }
          pushMark(paintMarks, x + sx * (ROAD_HALF + 3.1), gy, z - sx * ROAD_HALF * 0.5, 0.4, 0.02, ROAD_HALF - 0.5);
        }
        const vOpen = sx > 0 ? vEdgeOpen(ix, iz) : vEdgeOpen(ix, iz - 1);
        if (vOpen) {
          for (let k = -3; k <= 3; k++) {
            pushMark(paintMarks, x + k * 1.15, gy, z + sx * (ROAD_HALF + 1.35), 0.5, 0.02, 2.0);
          }
          pushMark(paintMarks, x + sx * ROAD_HALF * 0.5, gy, z + sx * (ROAD_HALF + 3.1), ROAD_HALF - 0.5, 0.02, 0.4);
        }
      }
    }
  }

  /* ---------------------------------------------------------------- extra surface roads */
  /* Trim the last ROAD_HALF of an extra road's sidewalk and curb so they finish at the
     kerb line of the grid street they join instead of running into the junction. */
  const trimEnds = (pts: P3[], trim: number): P3[] => {
    const out = pts.map((p) => ({ ...p }));
    let rem = trim;
    while (out.length > 2 && rem > 0) {
      const a = out[0];
      const b = out[1];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > rem) {
        const t = rem / d;
        out[0] = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t };
        rem = 0;
      } else {
        out.shift();
        rem -= d;
      }
    }
    rem = trim;
    while (out.length > 2 && rem > 0) {
      const a = out[out.length - 1];
      const b = out[out.length - 2];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > rem) {
        const t = rem / d;
        out[out.length - 1] = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t };
        rem = 0;
      } else {
        out.pop();
        rem -= d;
      }
    }
    return out;
  };
  for (const sr of SURFACE_ROADS) {
    const pts: P3[] = sr.pts.map((p) => ({ x: p.x, z: p.z, y: terrainHeight(p.x, p.z) + ROAD_TOP }));
    const walkPts = trimEnds(pts, ROAD_HALF);
    ribbon(pts, sr.halfW, roadMat);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const lx = b.x - a.x;
      const lz = b.z - a.z;
      const l = Math.hypot(lx, lz);
      if (l < 1.5) continue;
      pushMark(
        dashMarks,
        (a.x + b.x) / 2,
        (a.y + b.y) / 2 + 0.016,
        (a.z + b.z) / 2,
        Math.min(2.8, l * 0.55),
        0.02,
        0.13,
        Math.atan2(-lz, lx),
      );
    }
    for (const side of [-1, 1]) {
      const lat = side * (sr.halfW + WALK_W / 2);
      ribbon(offsetPts(walkPts, lat, "terrain", WALK_TOP), WALK_W / 2, walkMat);
      ribbon(offsetPts(walkPts, side * (sr.halfW + 0.1), "terrain", ROAD_TOP + 0.07), 0.12, curbMat);
      if (sr.kind === "straight") {
        ribbon(offsetPts(walkPts, side * (sr.halfW - 0.35), "terrain", ROAD_TOP + 0.03), 0.07, paintMat);
      }
      if (sr.id === "maple-crescent") {
        ribbon(offsetPts(walkPts, side * 0.16, "terrain", ROAD_TOP + 0.03), 0.06, yellowMat);
      }
    }
  }

  /* ---------------------------------------------------------------- freeway: The Belt, I-64 Crosstown, ramps */
  const beltPts: P3[] = BELT_CENTER.map((s) => ({ x: s.x, z: s.z, y: BELT.y }));
  ribbon(beltPts, BELT.halfW, fwyMat, 0, true);
  ribbon(beltPts, BELT.halfW - 0.35, fwyDark, -0.55, true);
  /* A ramp mouth is an opening 2 * (ramp halfW + 0.35) wide in the mainline rail; it matches the
     collision opening (0.15 m inside the deck edge, with the ramp layer carrying the rider). */
  const mouthGap = (x: number, z: number) => inFreewayRampZone(x, z, 0.35);
  for (const side of [-1, 1]) {
    addGuardRail(beltPts, true, side * (BELT.halfW + 0.05), { height: 1.04, step: 5.0, gap: mouthGap });
    ribbon(beltPts, 0.08, paintMat, 0.04, true, side * (BELT.halfW - 0.42));
  }
  ribbon(beltPts, 0.07, yellowMat, 0.04, true, 0.2);
  ribbon(beltPts, 0.07, yellowMat, 0.04, true, -0.2);
  for (let i = 0; i < BELT_CENTER.length; i++) {
    const s = BELT_CENTER[i];
    const yaw = Math.atan2(-s.tz, s.tx);
    for (const off of [-3.8, 3.8]) {
      pushMark(paintMarks, s.x + -s.tz * off, BELT.y + 0.045, s.z + s.tx * off, 2.8, 0.02, 0.13, yaw);
    }
  }

  const crossPts: P3[] = [];
  {
    const x0 = CROSSTOWN.x0;
    const x1 = CROSSTOWN.x1;
    const steps = Math.max(8, Math.ceil((x1 - x0) / 8));
    for (let i = 0; i <= steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps;
      crossPts.push({ x, z: 0, y: crosstownY(x) });
    }
    ribbon(crossPts, CROSSTOWN.halfW, fwyMat);
    ribbon(crossPts, CROSSTOWN.halfW - 0.35, fwyDark, -0.55, false);
    for (const side of [-1, 1]) {
      addGuardRail(crossPts, false, side * (CROSSTOWN.halfW + 0.05), { height: 1.04, step: 5.0, gap: mouthGap });
      ribbon(crossPts, 0.08, paintMat, 0.04, false, side * (CROSSTOWN.halfW - 0.42));
    }
    ribbon(crossPts, 0.07, yellowMat, 0.04, false, 0.2);
    ribbon(crossPts, 0.07, yellowMat, 0.04, false, -0.2);
    for (let x = x0 + 6; x < x1 - 4; x += 8) {
      const y = crosstownY(x) + 0.045;
      for (const z of [-3.8, 3.8]) pushMark(paintMarks, x, y, z, 2.8, 0.02, 0.13);
    }
  }

  /* The low end of a ramp stands on solid concrete, as deep as a rider would hit (lowDeckAt). */
  const addRampWalls = (pts: P3[], halfW: number): void => {
    const pos: number[] = [];
    const edge = (i: number, side: number) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const x = pts[i].x - ((b.z - a.z) / l) * side * halfW;
      const z = pts[i].z + ((b.x - a.x) / l) * side * halfW;
      return { x, z, top: pts[i].y - 0.02, foot: terrainHeight(x, z) - 0.05 };
    };
    const tall = (i: number) => pts[i].y - terrainHeight(pts[i].x, pts[i].z);
    let last = -1;
    for (let i = 0; i + 1 < pts.length; i++) {
      const low = Math.min(tall(i), tall(i + 1));
      if (low > 2.45 || Math.max(tall(i), tall(i + 1)) < 0.12) continue;
      for (const side of [-1, 1]) {
        const a = edge(i, side);
        const b = edge(i + 1, side);
        pos.push(a.x, a.foot, a.z, b.x, b.foot, b.z, b.x, b.top, b.z, a.x, a.foot, a.z, b.x, b.top, b.z, a.x, a.top, a.z);
      }
      if (last < 0 || tall(i + 1) > tall(last)) last = i + 1;
      if (tall(i) > tall(last)) last = i;
    }
    if (last < 0) return;
    /* Close the hollow end under the deck. */
    const p = edge(last, -1);
    const q = edge(last, 1);
    pos.push(p.x, p.foot, p.z, q.x, q.foot, q.z, q.x, q.top, q.z, p.x, p.foot, p.z, q.x, q.top, q.z, p.x, p.top, p.z);
    const g = trackGeo(new T.BufferGeometry());
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    addMesh(staticRoot, g, rampWallMat);
  };
  addRampWalls(crossPts.filter((p) => p.x < -300), CROSSTOWN.halfW);
  addRampWalls(crossPts.filter((p) => p.x > 300), CROSSTOWN.halfW);

  const onMainDeck = (x: number, z: number, pad: number) =>
    beltCenterDist(x, z) <= BELT.halfW + pad || (Math.abs(z) <= CROSSTOWN.halfW + pad && Math.abs(x) <= CROSSTOWN.x1 + 1);
  for (const r of FWY_RAMPS) {
    const pts: P3[] = r.pts.map((p) => ({ x: p.x, z: p.z, y: p.y }));
    ribbon(pts, r.halfW, fwyMat);
    ribbon(pts, r.halfW - 0.25, fwyDark, -0.45);
    addRampWalls(pts, r.halfW);
    const i0 = r.divergesFrom ? Math.min(pts.length - 2, 3) : 0;
    const i1 = r.mergesInto ? Math.max(2, pts.length - 3) : pts.length;
    const railPts = pts.slice(i0, i1);
    /* Ramp rails stop at the mainline deck, at another ramp's mouth and at the surface street
       junction, so an on-ramp entrance and every merge or diverge is an open lane, not a box. */
    const rampGap = (x: number, z: number) => {
      if (onMainDeck(x, z, 0.2)) return true;
      if (inOtherFreewayRampZone(x, z, 0.35, r.id)) return true;
      const surf = surfaceAtPoint(x, z);
      return surf === "road" || surf === "walk";
    };
    for (const side of [-1, 1]) {
      if (railPts.length > 1) addGuardRail(railPts, false, side * (r.halfW + 0.02), { height: 0.96, step: 4.5, gap: rampGap });
      ribbon(pts.slice(1, Math.max(2, pts.length - 1)), 0.07, paintMat, 0.04, false, side * (r.halfW - 0.35));
    }
    let acc = 6;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const lx = b.x - a.x;
      const lz = b.z - a.z;
      const l = Math.hypot(lx, lz);
      if (l < 0.4) continue;
      acc += l;
      if (acc >= 9) {
        acc = 0;
        pushMark(paintMarks, (a.x + b.x) / 2, (a.y + b.y) / 2 + 0.045, (a.z + b.z) / 2, 2.4, 0.02, 0.12, Math.atan2(-lz, lx));
      }
    }
  }

  /* Support columns under decks, ramps and interchange links. */
  for (const c of freewayColumns()) {
    const hh = Math.max(0.6, c.h - 0.5);
    batchBox(barrierMat, Math.max(0.6, c.r * 2.0), hh, Math.max(0.6, c.r * 2.0), c.x, c.y - 0.5 - hh / 2, c.z);
    batchBox(poleMat, Math.max(1.4, c.r * 5.5), 0.4, Math.max(1.4, c.r * 5.5), c.x, c.y - 0.72, c.z);
  }

  /* Freeway signs: mainline advance boards and one gantry per surface ramp. */
  {
    const mainSign = (l1: string, l2: string) => makeSignMat([{ text: l1, size: 52 }, { text: l2, size: 42 }], { bg: SIGN_GREEN, border: "#f4f7fa" });
    addGantry(-96, BELT.y, -BELT.straight, BELT.halfW + 0.5, "z", mainSign("THE BELT · CLOCKWISE", "DOWNTOWN / EASTSIDE →"), 6.0, 1.95);
    addGantry(BELT.straight, BELT.y, -88, BELT.halfW + 0.5, "x", mainSign("THE BELT · CLOCKWISE", "SOUTHBANK / WORKS →"), 6.0, 1.95);
    addGantry(96, BELT.y, BELT.straight, BELT.halfW + 0.5, "z", mainSign("THE BELT · CLOCKWISE", "← STADIUM / WESTGATE"), 6.0, 1.95);
    addGantry(-BELT.straight, BELT.y, 88, BELT.halfW + 0.5, "x", mainSign("THE BELT · CLOCKWISE", "← FOOTHILLS / CAMPUS"), 6.0, 1.95);
    addGantry(-404, crosstownY(-404), 0, CROSSTOWN.halfW + 0.5, "x", mainSign("I-64 CROSSTOWN · EAST", "DOWNTOWN / INTERCHANGE EAST →"), 6.0, 1.95);
    addGantry(404, crosstownY(404), 0, CROSSTOWN.halfW + 0.5, "x", mainSign("I-64 CROSSTOWN · WEST", "← DOWNTOWN / INTERCHANGE WEST"), 6.0, 1.95);
    for (const r of FWY_RAMPS) {
      if (r.system === "interchange") continue;
      const pts = r.pts;
      const idx = r.kind === "off" ? Math.min(pts.length - 2, 2) : Math.min(pts.length - 2, Math.max(2, Math.floor(pts.length * 0.16)));
      const p = pts[idx];
      const q = pts[Math.min(pts.length - 1, idx + 1)];
      const alongZ = Math.abs(q.z - p.z) >= Math.abs(q.x - p.x);
      const lines = r.kind === "on"
        ? [{ text: `FREEWAY ENTRANCE · ${r.name.toUpperCase()}`, size: 42 }, { text: r.destination.toUpperCase(), size: 38 }]
        : [{ text: `EXIT · ${r.name.toUpperCase()}`, size: 44 }, { text: r.destination.toUpperCase(), size: 38 }];
      const mat = makeSignMat(lines, { bg: SIGN_GREEN, border: "#f4f7fa" });
      addGantry(p.x, p.y, p.z, r.halfW + 0.55, alongZ ? "x" : "z", mat, 5.6, 1.95);
    }

    /* Directional signs at every ramp end: green FREEWAY ENTRANCE / EXIT boards facing the
       traffic that should use the ramp, and red WRONG WAY / DO NOT ENTER boards facing the
       wrong-direction approach (top of each on-ramp, bottom of each off-ramp, link noses). */
    {
      const wrongWayMat = makeSignMat([{ text: "WRONG WAY", size: 74 }], { bg: "#a51f1f", border: "#f4f7fa" });
      const noEntryMat = makeSignMat([{ text: "DO NOT", size: 66 }, { text: "ENTER", size: 66 }], { bg: "#a51f1f", border: "#f4f7fa" });
      const dirAt = (pts: { x: number; z: number; y: number }[], i: number) => {
        const k = Math.max(0, Math.min(pts.length - 2, i));
        const a = pts[k];
        const b = pts[k + 1];
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        return { tx: (b.x - a.x) / l, tz: (b.z - a.z) / l };
      };
      /* Sign box readable by traffic moving along (tx, tz): its +z face points back at them. */
      const faceApproach = (tx: number, tz: number) => Math.atan2(-tx, -tz);
      /* Sign box readable by a wrong-way driver coming against (tx, tz). */
      const faceReverse = (tx: number, tz: number) => Math.atan2(tx, tz);
      /* A sign post on the ramp's own shoulder (0.22 m inside its deck edge). `clearMain` keeps
         it off the mainline deck; its own ramp corridor is allowed, other ramps are not. */
      const deckPost = (
        r: (typeof FWY_RAMPS)[number],
        i: number,
        w: number,
        h: number,
        mat: Mat,
        ry: number,
        postH: number,
        clearMain = true,
      ): boolean => {
        const p = r.pts[Math.max(0, Math.min(r.pts.length - 1, i))];
        const d = dirAt(r.pts, i);
        const lat = r.halfW - 0.22;
        for (const s of [lat, -lat]) {
          const x = p.x + -d.tz * s;
          const z = p.z + d.tx * s;
          if (inOtherFreewayRampZone(x, z, 0.3, r.id)) continue;
          if (clearMain && onMainDeck(x, z, 0.5)) continue;
          addSignPost(x, z, w, h, mat, ry, postH, p.y);
          return true;
        }
        return false;
      };
      /* Ground post beside a ramp end: the nearest sidewalk or grass point around the ramp
         mouth (never a street lane), preferring the approach side of the ramp for an
         entrance board. A junction has street lanes on every side, so a fixed lateral
         offset can stay on the road; the ring search always finds the kerb corner. */
      const shoulderPost = (
        p: { x: number; z: number },
        d: { tx: number; tz: number },
        w: number,
        h: number,
        mat: Mat,
        ry: number,
        postH: number,
        approach: boolean,
      ): boolean => {
        let best: { x: number; z: number; score: number } | null = null;
        for (let rad = 4.5; rad <= 18; rad += 1.5) {
          for (let k = 0; k < 24; k++) {
            const ang = (k / 24) * Math.PI * 2;
            const x = p.x + Math.cos(ang) * rad;
            const z = p.z + Math.sin(ang) * rad;
            const surf = surfaceAtPoint(x, z);
            if (surf === "road") continue;
            const ahead = (x - p.x) * d.tx + (z - p.z) * d.tz;
            let score = rad + (surf === "walk" ? 0 : 3);
            if (approach && ahead > 1) score += 6;
            if (!approach && ahead < -1) score += 3;
            if (!best || score < best.score) best = { x, z, score };
          }
          if (best && rad >= best.score + 3) break;
        }
        if (!best) return false;
        addSignPost(best.x, best.z, w, h, mat, ry, postH, terrainHeight(best.x, best.z));
        return true;
      };
      for (const r of FWY_RAMPS) {
        const pts = r.pts;
        const n = pts.length;
        if (r.kind === "on") {
          /* FREEWAY ENTRANCE board for a driver about to climb the on-ramp. */
          const d0 = dirAt(pts, 0);
          const entranceMat = makeSignMat(
            [{ text: "FREEWAY ENTRANCE", size: 44 }, { text: r.destination.toUpperCase(), size: 36 }],
            { bg: SIGN_GREEN, border: "#f4f7fa" },
          );
          shoulderPost(pts[0], d0, 3.6, 1.35, entranceMat, faceApproach(d0.tx, d0.tz), 3.2, true);
          /* WRONG WAY at the top of the on-ramp, facing down-ramp. */
          let iTop = 0;
          for (let i = n - 2; i >= 0; i--) {
            if (!onMainDeck(pts[i].x, pts[i].z, 0.3)) {
              iTop = i;
              break;
            }
          }
          const dt = dirAt(pts, iTop);
          if (!deckPost(r, iTop, 2.6, 1.0, wrongWayMat, faceReverse(dt.tx, dt.tz), 2.5)) {
            deckPost(r, iTop, 2.6, 1.0, wrongWayMat, faceReverse(dt.tx, dt.tz), 2.5, false);
          }
        } else if (r.kind === "off") {
          /* EXIT board on the ramp shoulder just past the diverge, read by mainline traffic. */
          let iTop = n - 2;
          for (let i = 0; i < n - 1; i++) {
            if (!onMainDeck(pts[i].x, pts[i].z, 0.3)) {
              iTop = i;
              break;
            }
          }
          const dt = dirAt(pts, iTop);
          const exitMat = makeSignMat(
            [{ text: `EXIT · ${r.name.toUpperCase()}`, size: 42 }, { text: r.destination.toUpperCase(), size: 36 }],
            { bg: SIGN_GREEN, border: "#f4f7fa" },
          );
          if (!deckPost(r, iTop, 3.4, 1.3, exitMat, faceApproach(dt.tx, dt.tz), 2.6)) {
            deckPost(r, iTop, 3.4, 1.3, exitMat, faceApproach(dt.tx, dt.tz), 2.6, false);
          }
          /* DO NOT ENTER at the bottom of the exit, facing the surface junction. */
          const dB = dirAt(pts, n - 2);
          shoulderPost(pts[n - 1], dB, 2.9, 1.2, noEntryMat, faceReverse(dB.tx, dB.tz), 2.7, false);
        } else {
          /* Interchange link: WRONG WAY on its own deck mid-link (the link flies over the two
             mainlines there), facing against the link travel. */
          const iMid = Math.max(1, Math.round((n - 1) * 0.45));
          const dt = dirAt(pts, iMid);
          deckPost(r, iMid, 2.6, 1.0, wrongWayMat, faceReverse(dt.tx, dt.tz), 2.5, false);
        }
      }
    }
    const board = (x: number, z: number, w: number, h: number, lines: { text: string; size?: number }[], ry: number, bg: string, fg = "#f4f7fa") =>
      addSignPost(x, z, w, h, makeSignMat(lines, { bg, fg, border: fg }), ry, 4.0, terrainHeight(x, z));
    board(263.6, -11.8, 4.8, 1.7, [{ text: "INTERCHANGE EAST", size: 56 }, { text: "I-64 ↔ THE BELT", size: 44 }], -Math.PI / 2, SIGN_DARK, "#ffd54a");
    board(-263.6, -11.8, 4.8, 1.7, [{ text: "INTERCHANGE WEST", size: 56 }, { text: "I-64 ↔ THE BELT", size: 44 }], Math.PI / 2, SIGN_DARK, "#ffd54a");
    /* Place entrances, landmarks and district boards. */
    addArch(JUMP_YARD.entrance.x, JUMP_YARD.entrance.z + 8, 8.6, makeSignMat([{ text: "JUMP YARD", size: 70 }, { text: "SAND RAMPS · BIG AIR · OPEN ENTRY", size: 32 }], { bg: SIGN_ACCENT, fg: SIGN_DARK, border: SIGN_DARK }));
    board(TRENCH.x + 8, TRENCH.z0 + 4, 4.6, 1.5, [{ text: "TUNNEL HILL", size: 62 }, { text: "UNDER IT OR OVER IT", size: 38 }], 0, SIGN_DARK, "#ffd54a");
    addArch(-320, -135, 6.8, makeSignMat([{ text: "FOOTHILLS RACEWAY", size: 62 }, { text: "3 x 2 TILE OVAL · RACE ENTRY", size: 32 }], { bg: SIGN_ACCENT, fg: SIGN_DARK, border: SIGN_DARK }));
    board(-12, -141, 4.6, 1.6, [{ text: "AMP TOWER", size: 64 }, { text: "OBSERVATION PLAZA", size: 40 }], -0.4, SIGN_DARK, "#ffd54a");
    board(-146, -44, 4.6, 1.6, [{ text: "CLOCK TOWER PARK", size: 56 }, { text: "HERITAGE LANDMARK", size: 38 }], 0.3, SIGN_GREEN);
    board(-270, -274, 4.6, 1.6, [{ text: "CAMPUS HALL", size: 62 }, { text: "FOOTHILLS COLLEGE", size: 40 }], 0.4, SIGN_GREEN);
    board(-326, 326, 4.6, 1.6, [{ text: "AMP STADIUM", size: 62 }, { text: "EVENTS · GATE A", size: 40 }], 0.3, SIGN_GREEN);
    board(326, 262, 4.6, 1.6, [{ text: "BRICK WORKS", size: 62 }, { text: "WORKS DISTRICT", size: 40 }], 0.4, SIGN_GREEN);
    board(78, 82, 4.6, 1.6, [{ text: "MARKET HALL", size: 62 }, { text: "FOOD · CRAFTS · OPEN DAILY", size: 36 }], 0.4, SIGN_GREEN);
    board(264, 84, 4.8, 1.7, [{ text: "ST. AMP HOSPITAL", size: 56 }, { text: "EMERGENCY →", size: 44 }], 0.5, "#a51f1f");
    board(-114, 22, 4.6, 1.6, [{ text: "CIVIC PARK", size: 64 }, { text: "GREEN SPACE", size: 40 }], 0.2, SIGN_GREEN);
    board(46, -300, 4.6, 1.5, [{ text: "MAPLE HEIGHTS", size: 62 }, { text: "RESIDENTIAL", size: 40 }], -0.2, SIGN_GREEN);
    board(-46, 300, 4.6, 1.5, [{ text: "SOUTHBANK", size: 62 }, { text: "HILLS & SUPERBLOCKS", size: 38 }], 0.2, SIGN_GREEN);
    board(-300, -44, 4.6, 1.5, [{ text: "WESTGATE", size: 62 }, { text: "DOWNTOWN WEST", size: 40 }], Math.PI / 2, SIGN_GREEN);
    board(300, 44, 4.6, 1.5, [{ text: "EASTGATE", size: 62 }, { text: "INTERCHANGE EAST", size: 40 }], -Math.PI / 2, SIGN_GREEN);
  }

  /* ---------------------------------------------------------------- signals, stop signs and street lamps */
  interface SigLamp {
    x: number;
    y: number;
    z: number;
    jx: number;
    jz: number;
    head: 0 | 1;
    slot: 0 | 1 | 2;
  }
  const poolMarks: Matrix4[] = [];
  const sigLamps: SigLamp[] = [];
  {
    const off = ROAD_HALF + WALK_W + 0.4;
    for (const j of SIGNAL_JUNCTIONS) {
      const corners: [number, number, 0 | 1][] = [[off, off, 0], [-off, -off, 1]];
      for (const [ox, oz, head] of corners) {
        const px = j.x + ox;
        const pz = j.z + oz;
        const base = terrainHeight(px, pz);
        batchBox(poleMat, 0.16, 5.9, 0.16, px, base + 2.95, pz);
        const hx = px - Math.sign(ox) * 1.7;
        batchBox(poleMat, 1.7, 0.1, 0.1, px - Math.sign(ox) * 0.85, base + 5.75, pz);
        const hy = base + 5.1;
        batchBox(headSignMat, 0.54, 1.3, 0.54, hx, hy, pz);
        for (let slot = 0; slot < 3; slot++) {
          const ly = hy + 0.4 - slot * 0.4;
          for (const [dx, dz] of [[0.29, 0], [-0.29, 0], [0, 0.29], [0, -0.29]] as [number, number][]) {
            sigLamps.push({ x: hx + dx, y: ly, z: pz + dz, jx: j.ix, jz: j.iz, head, slot: slot as 0 | 1 | 2 });
          }
        }
      }
    }
    for (const j of STOP_JUNCTIONS) {
      for (const [ox, oz] of [[off, off], [-off, -off]] as [number, number][]) {
        const px = j.x + ox;
        const pz = j.z + oz;
        const base = terrainHeight(px, pz);
        batchBox(poleMat, 0.09, 2.8, 0.09, px, base + 1.4, pz);
        batchBox(stopSignMat, 0.78, 0.78, 0.07, px, base + 3.0, pz, 0, 0, Math.PI / 4);
      }
    }
    /* Street lamps at the corners of every open junction, staggered NE / SW. */
    for (let ix = 0; ix < GRID_N; ix++) {
      for (let iz = 0; iz < GRID_N; iz++) {
        if (!junctionOpen(ix, iz)) continue;
        for (const s of [-1, 1]) {
          if ((ix + iz) % 2 !== (s > 0 ? 0 : 1)) continue;
          const px = CITY_LINES[ix] + s * (ROAD_HALF + WALK_W + 0.45);
          const pz = CITY_LINES[iz] + s * (ROAD_HALF + WALK_W + 0.45);
          const base = terrainHeight(px, pz);
          batchBox(poleMat, 0.14, 5.4, 0.14, px, base + 2.7, pz);
          batchBox(poleMat, 1.5, 0.08, 0.08, px - s * 0.7, base + 5.35, pz);
          batchBox(lampMat, 0.6, 0.13, 0.3, px - s * 1.35, base + 5.27, pz);
          pushMark(poolMarks, px - s * 2.2, base + ROAD_TOP + 0.09, pz, 19, 1, 19);
        }
      }
    }
  }
  const sigLampGeo = trackGeo(new T.BoxGeometry(0.17, 0.24, 0.17));
  const sigLampMat = basic(0xffffff);
  const sigLampMesh = new T.InstancedMesh(sigLampGeo, sigLampMat, Math.max(1, sigLamps.length));
  sigLampMesh.frustumCulled = false;
  for (let i = 0; i < sigLamps.length; i++) {
    dummy.position.set(sigLamps[i].x, sigLamps[i].y, sigLamps[i].z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sigLampMesh.setMatrixAt(i, dummy.matrix);
    sigLampMesh.setColorAt(i, new T.Color(0x201010));
  }
  sigLampMesh.count = sigLamps.length;
  sigLampMesh.instanceMatrix.needsUpdate = true;
  staticRoot.add(sigLampMesh);
  ownedWorld.push(sigLampMesh);
  const SIG_ON = [new T.Color(0xff3b30), new T.Color(0xffb020), new T.Color(0x2ee65a)];
  const SIG_OFF = [new T.Color(0x3a1512), new T.Color(0x3a2c10), new T.Color(0x103a1c)];
  let lastSignalAt = -1;
  const updateSignals = (now: number): void => {
    if (Math.abs(now - lastSignalAt) < 0.05) return;
    lastSignalAt = now;
    for (let i = 0; i < sigLamps.length; i++) {
      const L = sigLamps[i];
      const c = signalColors(L.jx, L.jz, now);
      const col = L.head === 0 ? c.ns : c.ew;
      const lit = (col === "red" && L.slot === 0) || (col === "yellow" && L.slot === 1) || (col === "green" && L.slot === 2);
      sigLampMesh.setColorAt(i, lit ? SIG_ON[L.slot] : SIG_OFF[L.slot]);
    }
    if (sigLampMesh.instanceColor) sigLampMesh.instanceColor.needsUpdate = true;
  };

  /* ---------------------------------------------------------------- city content (buildings, landmarks, parks, lots) */
  const winLitMarks: Matrix4[] = [];
  const parkedList: { x: number; z: number; yaw: number; color: number; variant: number }[] = [];
  const shopSignMats = [
    ["CAFE", "#7a2f28"], ["MARKET", "#1f5a45"], ["BOOKS", "#2c4c74"], ["CYCLES", "#3b3f47"],
    ["HARDWARE", "#6b4a1e"], ["PHARMACY", "#1f5e5e"], ["DINER", "#8a3a2a"], ["LAUNDRY", "#2f5f7a"],
    ["STUDIO", "#4a3a66"], ["GARAGE", "#43372c"], ["BAKERY", "#7a5a1e"], ["OPTICS", "#2a4a5a"],
  ].map(([text, bg]) => makeSignMat([{ text, size: 78 }], { bg, border: "#f4f7fa" }));

  const addBuilding = (
    px: number,
    pz: number,
    w: number,
    d: number,
    h: number,
    matIdx: number,
    baseY: number,
    kind: string,
  ): void => {
    const mi = Math.abs(Math.round(matIdx)) % bldMats.length;
    const y0 = baseY;
    const homes = kind === "homes";
    const pick = hash(seed, Math.round(px), Math.round(pz), 751);
    const style: FacadeStyle =
      homes ? (pick < 0.76 ? "siding" : "brick")
      : kind === "industrial" ? (pick < 0.7 ? "metal" : "brick")
      : h > 28 ? (pick < 0.55 ? "glass" : "concrete")
      : kind === "campus" ? "brick"
      : pick < 0.55 ? "brick" : "concrete";
    const paint = mi + Math.floor(pick * 50);
    const roof = roofMats[paint % roofMats.length];
    /* Shops have a tall stone ground floor, sheds a low plinth, houses just a footing. */
    const band = homes ? 0.3 : kind === "industrial" ? 1 : 4.2;
    const layout = homes ? { base: 0, floor: 3, bay: 3.2 } : kind === "industrial" ? { base: 1, floor: 4.4, bay: 4.2 } : { base: 4.4, floor: 3.5, bay: 3.3 };
    batchFacade(style, paint, w, h, d, px, y0, pz, layout);
    const lip = homes ? 0.08 : 0.3;
    if (band > 4) batchFacade("shop", paint, w + lip, band, d + lip, px, y0, pz, { floor: band, bay: 4.4 });
    else batchBox(groundBandMats[mi % groundBandMats.length], w + lip, band, d + lip, px, y0 + band / 2, pz);
    if (homes) batchGable(style, paint, roof, w, d, px, y0 + h, pz);
    else batchBox(corniceMats[mi % corniceMats.length], w + 0.55, 0.46, d + 0.55, px, y0 + h + 0.22, pz);
    groundSkirt(px, pz, w + lip, d + lip);
    const rSeed = hash(seed, bx0, bz0, 68);
    void rSeed;
    /* Setback tiers and roof plant give each block a different silhouette. */
    if (h > 17) {
      const tiers = h > 34 ? 2 : 1;
      let tw = w;
      let td = d;
      let ty = y0 + h;
      for (let t = 0; t < tiers; t++) {
        tw *= 0.68;
        td *= 0.68;
        const th = t === 0 ? h * 0.2 : h * 0.13;
        batchFacade(style, paint, tw, th, td, px, ty, pz);
        batchBox(corniceMats[(mi + 1) % corniceMats.length], tw + 0.4, 0.34, td + 0.4, px, ty + th + 0.12, pz);
        ty += th;
      }
      batchBox(poleMat, 0.3, 9, 0.3, px, ty + 4.5, pz);
      batchBox(towerCrown, 0.5, 0.5, 0.5, px, ty + 9.2, pz);
    } else if (h > 9) {
      const n = 1 + Math.floor(hash(seed, Math.round(px), Math.round(pz), 61) * 3);
      for (let k = 0; k < n; k++) {
        const ax = px + (hash(seed, k + Math.round(px), Math.round(pz), 62) - 0.5) * w * 0.55;
        const az = pz + (hash(seed, k, Math.round(px + pz), 63) - 0.5) * d * 0.55;
        batchBox(corniceMats[(mi + k) % corniceMats.length], 1.8, 1.0 + hash(seed, k, Math.round(px), 69) * 0.8, 1.5, ax, y0 + h + 0.9, az);
      }
    }
    if (homes && pick < 0.6) batchBox(brickMat, 0.8, 2.6, 0.8, px + w * 0.22, y0 + h + 1.1, pz - d * 0.18);
    const faceInfo = (f: number) =>
      f === 0 ? { ox: 0, oz: 1, ry: 0 } : f === 1 ? { ox: 0, oz: -1, ry: Math.PI } : f === 2 ? { ox: 1, oz: 0, ry: Math.PI / 2 } : { ox: -1, oz: 0, ry: -Math.PI / 2 };
    const putOn = (f: number, m: Mat, bw: number, bh: number, bd: number, u: number, y: number, out: number): void => {
      const fi = faceInfo(f);
      const halfDepth = f < 2 ? d / 2 : w / 2;
      const qx = px + fi.ox * (halfDepth + out) + (f < 2 ? u : 0);
      const qz = pz + fi.oz * (halfDepth + out) + (f < 2 ? 0 : u);
      batchBox(m, bw, bh, bd, qx, y0 + y, qz, 0, fi.ry, 0);
    };
    const front = Math.floor(hash(seed, Math.round(px) * 7, Math.round(pz) * 3, 64) * 4) % 4;
    const span = front < 2 ? w : d;
    const doorU = (hash(seed, Math.round(px), Math.round(pz), 65) - 0.5) * span * 0.34;
    /* Blender kit: real depth on the facade - recessed doorway with glazed leaf and step,
       shopfront windows with projecting sills, bracketed awnings, a storefront cornice
       ledge and a parapet/coping roofline. Simple blocks (homes, industry) get a scaled
       door and porch awning so street level stays detailed without looking like a shop. */
    const simple = kind === "homes" || kind === "industrial";
    const putKit = (
      f: number,
      module: string,
      awningMat: Mat | undefined,
      sx: number,
      sy: number,
      sz: number,
      u: number,
      y: number,
      /* Street-level modules sit 0.16 m out, on the front face of the 0.3 m ground band. */
      out = 0.16,
    ): void => {
      const fi = faceInfo(f);
      const halfDepth = f < 2 ? d / 2 : w / 2;
      const qx = px + fi.ox * (halfDepth + out) + (f < 2 ? u : 0);
      const qz = pz + fi.oz * (halfDepth + out) + (f < 2 ? 0 : u);
      batchKit(module, awningMat, qx, y0 + y, qz, fi.ry, sx, sy, sz);
    };
    if (simple) {
      putKit(front, "door", undefined, 0.8, 0.84, 0.85, doorU, 0.02);
      if (homes) {
        /* A small porch: roof, two posts and a step. */
        putOn(front, roof, 2.6, 0.14, 1.5, doorU, 2.62, 0.75);
        for (const off of [-1.15, 1.15]) putOn(front, corniceMats[0], 0.12, 2.6, 0.12, doorU + off, 1.3, 1.38);
        putOn(front, stoneMat, 2.6, 0.16, 1.5, doorU, 0.08, 0.75);
      } else putKit(front, "awning", awningMats[Math.abs(Math.round(px + pz * 3)) % awningMats.length], Math.min(3.0, Math.max(2.0, span * 0.32)), 0.9, 0.72, doorU, 2.42);
    } else {
      putKit(front, "door", undefined, 1.0, 1.0, 1.0, doorU, 0.02);
      putKit(front, "awning", awningMats[Math.abs(Math.round(px + pz * 3)) % awningMats.length], Math.min(5.4, Math.max(3.6, span * 0.55)), 1.0, 1.0, doorU, 2.88);
    }
    if (!homes) putOn(front, shopSignMats[Math.abs(Math.round(px * 3 + pz * 5 + mi)) % shopSignMats.length], Math.min(4.4, span * 0.55), 0.75, 0.14, doorU, 4.0, 0.13);
    if (!homes) for (const off of [-1, 1]) {
      const u = doorU + off * Math.min(4.6, span * 0.3);
      if (Math.abs(u) < span / 2 - 1.9) {
        if (simple) {
          const litW = hash(seed, Math.round(px) + off * 3, Math.round(pz) + front, 66) > 0.5;
          putOn(front, litW ? winLitMat : winMat, 2.5, 1.85, 0.14, u, 1.95, 0.12);
        } else {
          putKit(front, "window", undefined, 1.0, 1.0, 1.0, u, 0.55);
        }
      }
    }
    /* Corner shops get a second decorated face on taller blocks. */
    if (h >= 9 && !simple) {
      const side = (front + (hash(seed, Math.round(px), Math.round(pz), 67) > 0.5 ? 1 : 3)) % 4;
      const sSpan = side < 2 ? w : d;
      putKit(side, "awning", awningMats[(mi + 2) % awningMats.length], Math.min(4.4, sSpan * 0.5), 1.0, 1.0, sSpan * 0.14, 2.88);
      putOn(side, shopSignMats[(Math.abs(Math.round(px * 5 + pz * 3 + mi)) + 3) % shopSignMats.length], Math.min(3.8, sSpan * 0.45), 0.7, 0.14, sSpan * 0.14, 4.0, 0.13);
      for (const su of [-sSpan * 0.3, sSpan * 0.3]) {
        if (Math.abs(su - sSpan * 0.14) > 2.9 && Math.abs(su) < sSpan / 2 - 1.5) putKit(side, "window", undefined, 1.0, 1.0, 1.0, su, 0.55);
      }
    }
    /* Storefront cornice ledge over the shopfront, then roofline caps and upper-floor bays. */
    if (!simple && span > 3.2) putKit(front, "ledge", undefined, span * 0.97, 1.0, 1.0, 0, 4.36, 0.03);
    if (h >= 9 && !simple) {
      const sideL = (front + 1) % 4;
      const sLen = sideL < 2 ? w : d;
      if (sLen > 3.2) putKit(sideL, "ledge", undefined, sLen * 0.97, 1.0, 1.0, 0, 4.36, 0.03);
    }
    if (homes) return;
    if (h <= 17) {
      putKit(front, "roofcap", undefined, span * 0.98, 1.0, 1.0, 0, h + 0.45, 0.04);
    } else if (!simple && span >= 7 && style !== "glass") {
      for (const bu of [-span * 0.24, span * 0.24]) {
        if (Math.abs(bu) + 1.0 < span / 2) putKit(front, "bay", undefined, 1.0, 1.0, 1.0, bu, 5.35, 0.02);
      }
    }

  };
  /* Block coordinates used by addBuilding for deterministic variation. */
  let bx0 = 0;
  let bz0 = 0;

  /** A flat round of grass whose texture is laid in metres, `rx` by `rz`. */
  const disc = (seg: number, rx: number, rz: number, r: number): THREE.CircleGeometry => {
    const g = new T.CircleGeometry(r, seg);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * rx, uv.getY(i) * 2 * rz);
    return g;
  };
  const rampGeos = RAMPS.map((r) => trackGeo(buildRampGeometry(T, r)));
  const rockGeo = trackGeo(new T.IcosahedronGeometry(0.36, 1));
  const colGeo = trackGeo(new T.CylinderGeometry(0.6, 0.72, 9.0, 10));

  const buildBlockContent = (plan: BlockPlan, bx: number, bz: number): void => {
    const g = superblockAt(bx, bz);
    if (g && (g.bx0 !== bx || g.bz0 !== bz)) return;
    bx0 = bx;
    bz0 = bz;
    const wx0 = CITY_LINES[bx];
    const wz0 = CITY_LINES[bz];
    const cx = wx0 + 32;
    const cz = wz0 + 32;
    const kind = plan.kind;
    /* Downtown lots are paved to the sidewalk; lawns belong to the outer blocks. */
    const paved = kind === "core" || kind === "mid" || kind === "superblock" || kind === "market";
    const addParcels = (): void => {
      for (const par of plan.parcels) {
        if (paved) {
          const reach = par.w / 2 + 2.35;
          const n = Math.max(1, Math.ceil(reach / 4));
          const pad: P3[] = [];
          for (let i = -n; i <= n; i++) pad.push({ x: par.x + (reach * i) / n, z: par.z, y: terrainHeight(par.x + (reach * i) / n, par.z) + 0.045 });
          ribbon(pad, par.d / 2 + 2.35, walkMat);
        }
        addBuilding(par.x, par.z, par.w, par.d, par.h, par.mat, terrainHeight(par.x, par.z), kind);
      }
    };

    if (kind === "dirt") {
      /* Jump Yard: 3 x 3 tile sand launch park. One continuous sand heightfield covers the
         whole lot with the same smooth mound formula as the ride surface, and a short skirt
         tucks the edge under the ground so there are no steps, gaps or pits. */
      const lot = DIRT_LOTS[0] ?? { x1: JUMP_YARD.x1, z1: JUMP_YARD.z1, x2: JUMP_YARD.x2, z2: JUMP_YARD.z2, mounds: [] };
      addMesh(staticRoot, trackGeo(buildSandGeometry(T, lot, high)), sandSmoothMat);
      for (const rk of plan.rocks) {
        const rm = addMesh(staticRoot, rockGeo, rockMat, rk.x, terrainHeight(rk.x, rk.z) + LOT_TOP + 0.16 * rk.scale, rk.z);
        rm.scale.setScalar(rk.scale);
      }
      RAMPS.forEach((r, ri) => {
        if (r.x < JUMP_YARD.x1 || r.x > JUMP_YARD.x2 || r.z < JUMP_YARD.z1 || r.z > JUMP_YARD.z2) return;
        const gy = terrainHeight(r.x, r.z) + LOT_TOP;
        const cs = Math.cos(r.yaw);
        const sn = Math.sin(r.yaw);
        addMesh(staticRoot, rampGeos[ri], rampMat, r.x, gy, r.z, 0, -r.yaw, 0);
        const lx = r.x + cs * (r.length / 2);
        const lz = r.z + sn * (r.length / 2);
        /* Lip board across the lip, flush with the sand. */
        batchBox(lipMat, r.width + 0.4, 0.16, 0.42, lx - cs * 0.21, gy + r.height + 0.01, lz - sn * 0.21, 0, -r.yaw, 0);
        /* Low edge boards along both sides, following the curve of the face. */
        const parts = 6;
        for (let k = 0; k < parts; k++) {
          const ua = r.length * (k / parts - 0.5);
          const ya = r.height * rampRise(k / parts);
          const yb = r.height * rampRise((k + 1) / parts);
          const run = r.length / parts;
          const um = ua + run / 2;
          for (const side of [-1, 1]) {
            const v = side * (r.width / 2 + 0.07);
            batchBox(lipMat, Math.hypot(run, yb - ya) + 0.05, 0.16, 0.14, r.x + cs * um - sn * v, gy + (ya + yb) / 2 + 0.01, r.z + sn * um + cs * v, 0, -r.yaw, Math.atan2(yb - ya, run));
          }
        }
      });
      /* The tunnel: a cut with rock walls, a lit bore under Tunnel Hill and a striped portal at
         each mouth, so it reads as a tunnel from across the yard. */
      const tr = TRENCH;
      const tGround = terrainHeight(tr.x, (tr.z0 + tr.z1) / 2) + LOT_TOP;
      const boreLen = tr.bridgeZ1 - tr.bridgeZ0;
      const boreMid = (tr.bridgeZ0 + tr.bridgeZ1) / 2;
      const hillTop = tGround + TUNNEL_HILL.height;
      addMesh(staticRoot, trackGeo(buildTrenchGeometry(T)), roadMat);
      for (const sx of [-1, 1]) {
        batchBox(rockMat, 0.5, tr.depth + 0.4, tr.z1 - tr.z0, tr.x + sx * (tr.halfW + 0.25), tGround - tr.depth / 2 - 0.18, (tr.z0 + tr.z1) / 2);
        for (const [za, zb] of [[tr.z0, tr.bridgeZ0], [tr.bridgeZ1, tr.z1]] as [number, number][]) {
          batchBox(barrierMat, 0.34, 0.5, zb - za, tr.x + sx * (tr.halfW + 0.2), tGround + 0.2, (za + zb) / 2);
        }
        /* Edge line and a glowing strip down each wall of the bore. */
        batchBox(paintMat, 0.12, 0.02, boreLen, tr.x + sx * (tr.halfW - 0.5), tGround - tr.depth + 0.03, boreMid);
        batchBox(tunnelLampMat, 0.06, 0.12, boreLen - 1, tr.x + sx * (tr.halfW - 0.04), tGround - 0.95, boreMid);
      }
      /* Roof slab: the hill's sand sits on top of it. */
      batchBox(stoneMat, 2 * (tr.halfW + 0.4), 0.3, boreLen, tr.x, tGround - 0.17, boreMid);
      for (let z = tr.bridgeZ0 + 4; z < tr.bridgeZ1 - 2; z += 7) {
        batchBox(tunnelLampMat, 1.8, 0.06, 0.36, tr.x, tGround - 0.36, z);
        batchBox(stoneMat, 2 * tr.halfW, 0.22, 0.4, tr.x, tGround - 0.42, z + 3.5);
      }
      for (const [z, out] of [[tr.bridgeZ0, -1], [tr.bridgeZ1, 1]] as [number, number][]) {
        const f = z + out * 0.3;
        const hw = TUNNEL_HILL.topHalf + TUNNEL_HILL.side;
        /* Headwall: two wings beside the mouth and a beam over it. */
        for (const sx of [-1, 1]) {
          const w = hw - tr.halfW;
          batchBox(stoneMat, w, TUNNEL_HILL.height + 0.5, 0.6, tr.x + sx * (tr.halfW + w / 2), tGround + TUNNEL_HILL.height / 2, f);
          batchBox(stoneMat, 0.7, tr.depth + TUNNEL_HILL.height + 0.9, 0.8, tr.x + sx * (tr.halfW + 0.35), hillTop - (tr.depth + TUNNEL_HILL.height) / 2 + 0.3, f);
        }
        batchBox(stoneMat, 2 * hw + 0.5, 0.45, 0.9, tr.x, hillTop + 0.4, f);
        batchBox(barrierMat, 2 * tr.halfW, TUNNEL_HILL.height + 0.2, 0.5, tr.x, tGround + TUNNEL_HILL.height / 2, f);
        /* Hazard stripes along the lip of the mouth, then a lamp bar over them. */
        for (let k = 0; k < 10; k++) {
          batchBox(k % 2 ? hazardDark : hazardYellow, (2 * tr.halfW) / 10, 0.42, 0.1, tr.x - tr.halfW + (tr.halfW / 5) * (k + 0.5), tGround + 0.12, f + out * 0.28);
        }
        batchBox(tunnelLampMat, 2 * tr.halfW - 1, 0.1, 0.16, tr.x, tGround + 0.42, f + out * 0.32);
        const sign = addMesh(staticRoot, unitBox, makeSignMat([{ text: "TUNNEL", size: 78 }, { text: "RIDE THROUGH", size: 40 }], { bg: SIGN_DARK, fg: "#ffd54a", border: "#ffd54a" }), tr.x, tGround + 1.5, f + out * 0.3);
        sign.scale.set(4.6, 1.5, 0.1);
      }
      /* Yard floodlights. */
      for (const [fx, fz] of [[-117, 74], [53, 74], [-117, 245], [53, 245]] as [number, number][]) {
        const fy = terrainHeight(fx, fz) + LOT_TOP;
        batchBox(poleMat, 0.35, 12, 0.35, fx, fy + 6, fz);
        batchBox(lampMat, 1.4, 0.4, 0.8, fx, fy + 12.1, fz);
      }
    } else if (kind === "racetrack") {
      /* Foothills Raceway: 3 x 2 tile oval with curbs, centre dashes and infield. */
      const path: P3[] = RACETRACK_PATH.map((p) => ({ x: p.x, z: p.z, y: terrainHeight(p.x, p.z) + ROAD_TOP + 0.01 }));
      const infield = addMesh(staticRoot, trackGeo(disc(40, RACETRACK.rx, RACETRACK.rz, 1)), fieldMat, RACETRACK.x, 0.06, RACETRACK.z, -Math.PI / 2, 0, 0);
      infield.scale.set(RACETRACK.rx - RACETRACK.halfW - 1, RACETRACK.rz - RACETRACK.halfW - 1, 1);
      ribbon(path, RACETRACK.halfW, roadMat, 0, true);
      ribbon(path, 0.34, trackRedMat, 0.06, true, RACETRACK.halfW + 0.3);
      ribbon(path, 0.34, trackWhiteMat, 0.06, true, -(RACETRACK.halfW + 0.3));
      for (let i = 0; i < path.length; i += 2) {
        const a = path[i];
        const b = path[(i + 1) % path.length];
        const lx = b.x - a.x;
        const lz = b.z - a.z;
        pushMark(paintMarks, (a.x + b.x) / 2, a.y + 0.05, (a.z + b.z) / 2, 3.4, 0.02, 0.16, Math.atan2(-lz, lx));
      }
      addParcels();
    } else if (kind === "park" || kind === "ramp-park") {
      batchBox(walkMat, 2.4, 0.06, 2.4, cx, terrainHeight(cx, cz) + 0.03, cz);
      batchBox(poleMat, 0.95, 0.1, 0.42, cx + 3, terrainHeight(cx + 3, cz + 2) + 0.32, cz + 2);
      if (kind === "ramp-park") {
        RAMPS.forEach((r, ri) => {
          if (blockIndex(r.x) !== bx || blockIndex(r.z) !== bz) return;
          batchBox(sandMat, r.length + 6, 0.08, r.width + 5, r.x, terrainHeight(r.x, r.z) + 0.02, r.z, 0, -r.yaw, 0);
          addMesh(staticRoot, rampGeos[ri], rampMat, r.x, terrainHeight(r.x, r.z) + 0.03, r.z, 0, -r.yaw, 0);
        });
      }
    } else if (kind === "tower") {
      const tx = TOWER_SPOT.x;
      const tz = TOWER_SPOT.z;
      batchBox(bldMats[3], 22, 2.4, 22, tx, 1.2, tz);
      batchFacade("glass", 0, 16, 16, 16, tx, 2.4, tz);
      batchFacade("glass", 1, 12, 26, 12, tx, 18.4, tz);
      batchFacade("glass", 0, 8.5, 14, 8.5, tx, 44.4, tz);
      batchBox(towerCrown, 9.5, 0.5, 9.5, tx, 58.6, tz);
      batchBox(barrierMat, 1.2, 12, 1.2, tx, 64.8, tz);
      batchBox(lampMat, 0.6, 2.2, 0.6, tx, 71.4, tz);
      for (const side of [-1, 1]) {
        batchBox(towerCrown, 0.35, 24, 0.5, tx + side * 6.15, 31.4, tz);
        batchBox(towerCrown, 0.5, 24, 0.35, tx, 31.4, tz + side * 6.15);
      }
    } else if (kind === "stadium") {
      const sx = STADIUM_SPOT.x;
      const sz = STADIUM_SPOT.z;
      addMesh(staticRoot, trackGeo(new T.CylinderGeometry(24, 26.5, 12, 28, 1, true)), stadiumMat, sx, 6, sz);
      addMesh(staticRoot, trackGeo(new T.TorusGeometry(24.5, 1.5, 6, 28)), bldMats[1], sx, 12.4, sz, Math.PI / 2, 0, 0);
      addMesh(staticRoot, trackGeo(disc(28, 21.5, 21.5, 21.5)), fieldMat, sx, 0.09, sz, -Math.PI / 2, 0, 0);
      for (const [ox, oz] of [[-27, -27], [27, -27], [-27, 27], [27, 27]] as [number, number][]) {
        batchBox(poleMat, 0.35, 20, 0.35, sx + ox, 10, sz + oz);
        batchBox(lampMat, 3.2, 1.6, 0.5, sx + ox, 20.2, sz + oz);
      }
      for (const z of [-1, 1]) for (let k = -2; k <= 2; k++) pushMark(winLitMarks, sx + k * 6.4, 7.5, sz + z * 26.6, 1.8, 2.4, 0.08);
    } else if (kind === "clockpark") {
      const tx = cx;
      const tz = cz;
      batchBox(walkMat, 34, 0.06, 34, tx, 0.03, tz);
      batchBox(stoneMat, 7.4, 1.1, 7.4, tx, 0.55, tz);
      batchBox(brickMat, 4.6, 17, 4.6, tx, 9.6, tz);
      batchBox(stoneMat, 5.4, 0.5, 5.4, tx, 12, tz);
      batchBox(stoneMat, 6.2, 1.3, 6.2, tx, 18.6, tz);
      batchBox(stoneMat, 5.8, 5.2, 5.8, tx, 21.9, tz);
      const faceGeo = trackGeo(new T.CircleGeometry(1, 26));
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const f = addMesh(staticRoot, faceGeo, clockFaceMat, tx + Math.sin(a) * 2.96, 22.1, tz + Math.cos(a) * 2.96, 0, a, 0);
        f.scale.setScalar(1.9);
        batchBox(clockHandMat, 0.14, 0.95, 0.07, tx + Math.sin(a) * 3.06, 22.36, tz + Math.cos(a) * 3.06, 0, a, 0);
        batchBox(clockHandMat, 0.68, 0.11, 0.07, tx + Math.sin(a) * 3.06 + Math.cos(a) * 0.26, 22.04, tz + Math.cos(a) * 3.06 - Math.sin(a) * 0.26, 0, a, 0);
      }
      addMesh(staticRoot, trackGeo(new T.ConeGeometry(4.7, 4.6, 4)), copperMat, tx, 26.8, tz, 0, Math.PI / 4, 0);
      batchBox(towerCrown, 0.3, 2.6, 0.3, tx, 30.4, tz);
    } else if (kind === "hall") {
      const hx = HALL_SPOT.x;
      const hz = HALL_SPOT.z;
      batchBox(stoneMat, 40, 0.5, 33, hx, 0.25, hz);
      batchBox(stoneMat, 34, 12, 22, hx, 6.5, hz);
      batchBox(corniceMats[1], 35.4, 0.8, 23.4, hx, 12.9, hz);
      for (let i = 0; i < 6; i++) addMesh(staticRoot, colGeo, stoneMat, hx - 11 + i * 4.4, 5.7, hz - 13.2);
      batchBox(stoneMat, 25, 1.5, 3.6, hx, 10.9, hz - 13.2);
      batchBox(corniceMats[1], 24.6, 2.4, 1.4, hx, 12.6, hz - 13.4);
      for (let s = 0; s < 3; s++) batchBox(stoneMat, 27 - s * 1.4, 0.42, 1.1, hx, 0.24 + s * 0.4, hz - 16.6 + s * 1.0);
      batchBox(doorMat, 4.6, 4.2, 0.2, hx, 3.4, hz - 11.15);
      batchBox(corniceMats[1], 5.6, 0.5, 0.4, hx, 5.75, hz - 11.2);
      addMesh(staticRoot, trackGeo(new T.CylinderGeometry(8.6, 8.8, 3.6, 18)), stoneMat, hx, 15.0, hz);
      addMesh(staticRoot, trackGeo(new T.SphereGeometry(8.4, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)), copperMat, hx, 16.8, hz);
      addMesh(staticRoot, trackGeo(new T.CylinderGeometry(1.4, 1.6, 2.6, 10)), stoneMat, hx, 26.6, hz);
      batchBox(towerCrown, 0.32, 3.0, 0.32, hx, 29.4, hz);
    } else if (kind === "works") {
      const fx = WORKS_SPOT.x - 4;
      const fz = WORKS_SPOT.z + 2;
      batchBox(brickMat, 32, 9.6, 22, fx, 4.8, fz);
      batchBox(corniceMats[0], 32.8, 0.5, 22.8, fx, 9.85, fz);
      for (let i = 0; i < 5; i++) {
        const px2 = fx - 11.2 + i * 5.6;
        batchBox(groundBandMats[0], 5.4, 0.24, 22.2, px2, 11.0, fz, 0, 0, 0.66);
        batchBox(bldMats[2], 0.9, 2.3, 22.0, px2 + 2.0, 11.1, fz);
      }
      for (let i = 0; i < 7; i++) batchBox(winMat, 2.2, 4.2, 0.14, fx - 12 + i * 4.0, 5.4, fz - 11.08);
      batchBox(doorMat, 5.4, 4.6, 0.2, fx, 2.8, fz - 11.1);
      const chX = WORKS_SPOT.x + 15;
      const chZ = WORKS_SPOT.z - 9;
      addMesh(staticRoot, trackGeo(new T.CylinderGeometry(1.7, 2.2, 30, 14)), brickMat, chX, 15, chZ);
      for (const yy of [8.5, 18.5, 26.5]) batchBox(corniceMats[0], 4.4, 0.8, 4.4, chX, yy, chZ);
      batchBox(groundBandMats[0], 4.6, 1.0, 4.6, chX, 30.4, chZ);
      addParcels();
    } else if (kind === "hospital") {
      const hx = HOSPITAL_SPOT.x;
      const hz = HOSPITAL_SPOT.z;
      batchFacade("concrete", 1, 34, 15, 22, hx, 0, hz, { base: 0, floor: 3.7 });
      batchFacade("concrete", 1, 12, 6, 14, hx + 5, 15, hz);
      batchBox(glassMat, 34.3, 2.4, 22.3, hx, 5.2, hz);
      batchBox(hospitalRed, 6.4, 0.5, 1.9, hx + 5, 21.4, hz);
      batchBox(hospitalRed, 1.9, 0.5, 6.4, hx + 5, 21.4, hz);
      batchBox(corniceMats[0], 35, 0.5, 23, hx, 15.2, hz);
      batchBox(hospitalRed, 9.5, 0.3, 4.2, hx, 3.35, hz + 13.4);
      for (const x of [-4, 4]) batchBox(poleMat, 0.22, 3.3, 0.22, hx + x, 1.65, hz + 15.2);
      batchBox(doorMat, 5.2, 3.0, 0.2, hx, 1.5, hz + 11.15);
      batchBox(hospitalRed, 1.8, 2.2, 0.1, hx + 5, 12.5, hz + 7.1);
      batchBox(hospitalRed, 2.2, 0.6, 0.1, hx + 5, 12.5, hz + 7.1);
    } else if (kind === "market") {
      const mx = MARKET_SPOT.x;
      const mz = MARKET_SPOT.z;
      batchBox(brickMat, 28, 10, 20, mx, 5, mz);
      batchBox(stoneMat, 29, 0.6, 21, mx, 10.3, mz);
      batchBox(marketRoofMat, 15.6, 0.5, 21.2, mx - 7.2, 11.6, mz, 0, 0, 0.55);
      batchBox(marketRoofMat, 15.6, 0.5, 21.2, mx + 7.2, 11.6, mz, 0, 0, -0.55);
      batchBox(doorMat, 4.8, 3.8, 0.2, mx, 1.9, mz - 10.1);
      batchBox(glassMat, 24, 2.0, 0.16, mx, 2.2, mz - 10.06);
      for (const x of [-12, -6, 0, 6, 12]) batchBox(stoneMat, 0.6, 6.6, 0.6, mx + x, 3.3, mz - 10.9);
      addParcels();
    } else if (kind === "parking" && plan.parking) {
      const L = plan.parking;
      const ly = terrainHeight((L.x1 + L.x2) / 2, (L.z1 + L.z2) / 2);
      batchBox(asphaltMat, L.x2 - L.x1 + 1.0, 0.07, L.z2 - L.z1 + 0.8, (L.x1 + L.x2) / 2, ly + 0.04, (L.z1 + L.z2) / 2);
      for (const b of plan.bays) {
        const s = b.yaw > 0 ? 1 : -1;
        const by = terrainHeight(b.x, b.z) + 0.085;
        pushMark(paintMarks, b.x - 1.45, by, b.z, 0.1, 0.02, 5.2);
        pushMark(paintMarks, b.x + 1.45, by, b.z, 0.1, 0.02, 5.2);
        pushMark(paintMarks, b.x, by, b.z + s * 2.6, 2.9, 0.02, 0.1);
      }
      for (const c of plan.parkedCars) parkedList.push({ x: c.x, z: c.z, yaw: c.yaw, color: c.color, variant: c.variant });
      addParcels();
    } else {
      addParcels();
    }
  };

  for (let bx = 0; bx < BLOCKS; bx++) {
    for (let bz = 0; bz < BLOCKS; bz++) {
      buildBlockContent(blockPlan(bx, bz), bx, bz);
    }
  }

  /* Trees from every root block become instanced canopies (no LOD pop). */
  for (let bx = 0; bx < BLOCKS; bx++) {
    for (let bz = 0; bz < BLOCKS; bz++) {
      const g = superblockAt(bx, bz);
      if (g && (g.bx0 !== bx || g.bz0 !== bz)) continue;
      const plan = blockPlan(bx, bz);
      const wide = plan.kind === "park" || plan.kind === "ramp-park" || plan.kind === "clockpark";
      const palms = plan.kind === "market" || plan.kind === "hall" || plan.kind === "stadium" || plan.kind === "hospital";
      for (const t of plan.trees) {
        const r = hash(seed, Math.round(t.x) + bx, Math.round(t.z) + bz, 57);
        const kind: TreeKind =
          palms ? "palm"
          : wide ? (r < 0.62 ? "oak" : r < 0.82 ? "pine" : "elm")
          : plan.kind === "homes" ? (r < 0.42 ? "oak" : r < 0.7 ? "elm" : "pine")
          : r < 0.7 ? "elm" : "oak";
        plantTree(kind, t.x, t.z, t.scale * 1.12);
      }
    }
  }

  /* ---------------------------------------------------------------- flush merged structure, build instanced layers */
  const instanced = (list: Matrix4[], mat: Mat, geo: THREE.BufferGeometry = unitBox): THREE.InstancedMesh => {
    const im = new T.InstancedMesh(geo, mat, Math.max(1, list.length));
    for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
    im.count = list.length;
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    staticRoot.add(im);
    ownedWorld.push(im);
    return im;
  };

  /* Parked cars in the surface lots use the same bodies as traffic. */
  if (parkedList.length) {
    const KINDS: CarVariant[] = ["sedan", "suv", "van", "ambulance", "sports", "pickup", "truck"];
    const lot = carKit.fleet(staticRoot, parkedList.length, false);
    lot.begin();
    parkedList.forEach((c, i) =>
      lot.add(
        { variant: KINDS[c.variant % 7] === "ambulance" ? "van" : KINDS[c.variant % 7], x: c.x, y: terrainHeight(c.x, c.z) + 0.075, z: c.z, yaw: c.yaw, pitch: 0, paint: PARK_COLORS[(c.color + i * 5) % PARK_COLORS.length], spin: i },
        null,
        true,
      ),
    );
    lot.end();
  }

  /* Merge every queued static box, then bake instanced windows, trees and road marks. */
  flushBins(staticRoot);
  flushRibbons(staticRoot);
  instanced(winLitMarks, winLitMat, unitBox);
  for (const k of TREE_KINDS) {
    if (!treeMarks[k].length) continue;
    instanced(treeMarks[k], treeKit.bark, treeKit.parts[k].bark);
    instanced(treeMarks[k], treeKit.leaves, treeKit.parts[k].leaves);
  }
  const flat = trackGeo(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const softMat = basic(0x000000, { map: surfaces.soft, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  instanced(shadeMarks, softMat, flat).renderOrder = 1;
  const poolMat = basic(0x6b5836, { map: surfaces.soft, transparent: true, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const pools = instanced(poolMarks, poolMat, flat);
  pools.renderOrder = 2;
  nightOnly.push(pools);
  {
    const g = trackGeo(new T.BufferGeometry());
    g.setAttribute("position", new T.Float32BufferAttribute(skirtPos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(skirtCol, 4));
    addMesh(staticRoot, g, basic(0xffffff, { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })).frustumCulled = false;
    const marks = trackGeo(new T.BufferGeometry());
    marks.setAttribute("position", new T.Float32BufferAttribute(scarPos, 3));
    marks.setAttribute("uv", new T.Float32BufferAttribute(scarUv, 2));
    marks.computeVertexNormals();
    addMesh(staticRoot, marks, scarMat).frustumCulled = false;
  }
  /* Road paint is only ever seen from above, so a flat card does the work of a box. */
  instanced(paintMarks, paintMat, flat);
  instanced(dashMarks, yellowMat, flat);

  /* ---------------------------------------------------------------- traffic */
  const traffic: TrafficHandle = createTraffic({ T, worldRoot, unitBox, lambert, basic, trackGeo, cars: carKit.fleet(worldRoot, 240, true) }, seed);
  const minimapCache: MinimapData = minimapData();

  /* ---------------------------------------------------------------- streamed local detail with fast-ride look-ahead */
  interface DetailChunk {
    root: THREE.Group;
    meshes: THREE.InstancedMesh[];
  }
  const detailChunks = new Map<number, DetailChunk>();
  const chunksRoot = new T.Group();
  worldRoot.add(chunksRoot);
  const tuftGeo = trackGeo(buildTuft(T));
  const furniture = buildFurniture(T).map(trackGeo);
  const buildDetail = (bx: number, bz: number): DetailChunk => {
    const root = new T.Group();
    chunksRoot.add(root);
    const wx0 = CITY_LINES[bx];
    const wz0 = CITY_LINES[bz];
    const meshes: THREE.InstancedMesh[] = [];
    const tuftMarks: Matrix4[] = [];
    const blockKind = blockPlan(bx, bz).kind;
    const pavedBlock = blockKind === "core" || blockKind === "mid";
    for (let i = 0; i < 16; i++) {
      const tx = wx0 + 1.0 + hash(seed, bx * 17 + i, bz, 53) * (CHUNK_SIZE - 2.0);
      const tz = wz0 + 1.0 + hash(seed, 7 + i, bz * 19, 54) * (CHUNK_SIZE - 2.0);
      if (surfaceAtPoint(tx, tz) !== "grass" || pavedBlock) continue;
      const sc = 0.7 + hash(seed, i, 9, 56) * 0.9;
      pushMark(tuftMarks, tx, terrainHeight(tx, tz) + 0.23 * sc, tz, sc, sc, sc);
    }
    const tufts = new T.InstancedMesh(tuftGeo, tuftMat, Math.max(1, tuftMarks.length));
    for (let i = 0; i < tuftMarks.length; i++) tufts.setMatrixAt(i, tuftMarks[i]);
    tufts.count = tuftMarks.length;
    tufts.instanceMatrix.needsUpdate = true;
    tufts.frustumCulled = false;
    root.add(tufts);
    meshes.push(tufts);
    /* Sidewalk clutter: bins, planters and benches along the kerb. */
    const clutter: { x: number; y: number; z: number; ry: number; c: number; type: number }[] = [];
    const cols = [0x5b6470, 0x6f8a68, 0xa58560, 0x5d6a72];
    for (let k = 0; k < 6; k++) {
      const edge = Math.floor(hash(seed, bx * 11 + k, bz * 7, 551) * 4) % 4;
      const t = 8 + hash(seed, bx, bz * 13 + k, 552) * 48;
      let x = 0;
      let z = 0;
      let ry = 0;
      if (edge === 0) {
        x = wx0 + t;
        z = wz0 + ROAD_HALF + WALK_W / 2;
      } else if (edge === 1) {
        x = wx0 + t;
        z = wz0 + CHUNK_SIZE - ROAD_HALF - WALK_W / 2;
      } else if (edge === 2) {
        x = wx0 + ROAD_HALF + WALK_W / 2;
        z = wz0 + t;
        ry = Math.PI / 2;
      } else {
        x = wx0 + CHUNK_SIZE - ROAD_HALF - WALK_W / 2;
        z = wz0 + t;
        ry = Math.PI / 2;
      }
      if (surfaceAtPoint(x, z) !== "walk") continue;
      const type = Math.floor(hash(seed, bx + k * 3, bz, 554) * 3) % 3;
      const gy = terrainHeight(x, z) + WALK_TOP;
      const c = cols[Math.floor(hash(seed, bx * 5 + k, bz, 555) * cols.length) % cols.length];
      clutter.push({ x, y: gy, z, ry, c, type });
    }
    /* Three pieces of street furniture, one draw each. */
    furniture.forEach((geo, type) => {
      const list = clutter.filter((q) => q.type === type);
      if (!list.length) return;
      const cm = new T.InstancedMesh(geo, clutterMat, list.length);
      const col = new T.Color();
      list.forEach((q, i) => {
        dummy.position.set(q.x, q.y, q.z);
        dummy.rotation.set(0, q.ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cm.setMatrixAt(i, dummy.matrix);
        cm.setColorAt(i, col.setHex(q.c));
      });
      cm.frustumCulled = false;
      root.add(cm);
      meshes.push(cm);
    });
    return { root, meshes };
  };
  let streamCx = 9999;
  let streamCz = 9999;
  const ensureDetail = (cx: number, cz: number): void => {
    if (cx === streamCx && cz === streamCz) return;
    streamCx = cx;
    streamCz = cz;
    const want = new Set<number>();
    for (let dbx = -DETAIL_RADIUS; dbx <= DETAIL_RADIUS; dbx++) {
      for (let dbz = -DETAIL_RADIUS; dbz <= DETAIL_RADIUS; dbz++) {
        const bx = cx + dbx;
        const bz = cz + dbz;
        if (bx < 0 || bx >= BLOCKS || bz < 0 || bz >= BLOCKS) continue;
        const key = bx * 100 + bz;
        want.add(key);
        if (!detailChunks.has(key)) detailChunks.set(key, buildDetail(bx, bz));
      }
    }
    for (const [key, c] of detailChunks) {
      if (want.has(key)) continue;
      chunksRoot.remove(c.root);
      for (const m of c.meshes) m.dispose();
      c.root.clear();
      detailChunks.delete(key);
    }
  };
  ensureDetail(clamp(blockIndex(SPAWN.x), 0, BLOCKS - 1), clamp(blockIndex(SPAWN.z), 0, BLOCKS - 1));

  /* ---------------------------------------------------------------- runtime API */
  const outOfBoundsFn = (x: number, z: number) => outOfBounds(x, z);
  const inWaterFn = (x: number, z: number, hintY?: number) => inWaterAt(x, z, hintY);
  const collidesFn = (x: number, z: number, radius: number, hintY?: number) => collidesAt(x, z, radius, hintY);
  const heightAtFn = (x: number, z: number, hintY?: number) => heightAtPoint(x, z, hintY);
  const surfaceAtFn = (x: number, z: number, hintY?: number): SurfaceKind => surfaceAtPoint(x, z, hintY);

  let prevPx = SPAWN.x;
  let prevPz = SPAWN.z;
  let prevNow = Number.NaN;
  let vxS = 0;
  let vzS = 0;

  const update = (px: number, pz: number, now: number): void => {
    const dt = Number.isNaN(prevNow) ? 0 : clamp(now - prevNow, 0, 0.1);
    prevNow = now;
    if (dt > 0) {
      const vx = (px - prevPx) / dt;
      const vz = (pz - prevPz) / dt;
      if (Math.hypot(vx, vz) < 140) {
        const k = Math.min(1, dt * 5);
        vxS += (vx - vxS) * k;
        vzS += (vz - vzS) * k;
      }
    }
    prevPx = px;
    prevPz = pz;
    skyRoot.position.set(px, 0, pz);
    skyDrift.value = now * 0.0012;
    const pbx = clamp(blockIndex(px), 0, BLOCKS - 1);
    const pbz = clamp(blockIndex(pz), 0, BLOCKS - 1);
    const sp = Math.hypot(vxS, vzS);
    const look = Math.min(175, sp * 1.5);
    const lx = sp > 0.5 ? px + (vxS / sp) * look : px;
    const lz = sp > 0.5 ? pz + (vzS / sp) * look : pz;
    const tbx = clamp(blockIndex(lx), 0, BLOCKS - 1);
    const tbz = clamp(blockIndex(lz), 0, BLOCKS - 1);
    ensureDetail(clamp(tbx, pbx - 2, pbx + 2), clamp(tbz, pbz - 2, pbz + 2));
    traffic.step(now, px, pz);
    updateSignals(now);
  };

  const sampleMinimap = (_px: number, _pz: number, _radius: number): MinimapData => minimapCache;

  applyDaylight(false);

  const dispose = (): void => {
    for (const c of detailChunks.values()) {
      chunksRoot.remove(c.root);
      for (const m of c.meshes) m.dispose();
      c.root.clear();
    }
    detailChunks.clear();
    traffic.clear();
    scene.remove(worldRoot);
    chunksRoot.clear();
    worldRoot.clear();
    for (const o of ownedWorld) o.dispose();
    ownedWorld.length = 0;
  };

  return {
    spawn: { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw },
    get activeChunks() {
      return detailChunks.size;
    },
    totalChunks: BLOCKS * BLOCKS,
    get trafficCounts(): TrafficCounts {
      return traffic.counts();
    },
    roadHalf: ROAD_HALF,
    bounds: { minX: -CITY_BOUND, maxX: CITY_BOUND, minZ: -CITY_BOUND, maxZ: CITY_BOUND },
    ramps: RAMPS,
    get obstacles(): Obstacle[] {
      return allObstacles();
    },
    update,
    collides: collidesFn,
    inWater: inWaterFn,
    outOfBounds: outOfBoundsFn,
    lowDeck: lowDeckAt,
    inTunnel,
    heightAt: heightAtFn,
    surfaceAt: surfaceAtFn,
    sampleMinimap,
    obstaclesNear,
    trafficNear: (x, z, r) => traffic.near(x, z, r),
    setTrafficDensity: (scale) => traffic.setDensity(scale),
    setDaylight: (day: boolean) => applyDaylight(day),
    districtAt,
    dispose,
  };
}

/** Street furniture: litter bin, planter with a shrub, bench. Vertex colors tint the instance. */
function buildFurniture(T: typeof import("three")): THREE.BufferGeometry[] {
  const piece = (parts: [THREE.BufferGeometry, number, number, number, number][]): THREE.BufferGeometry => {
    const col = new T.Color();
    const list = parts.map(([src, x, y, z, hex]) => {
      const g = src.index ? src.toNonIndexed() : src;
      if (g !== src) src.dispose();
      g.translate(x, y, z);
      col.setHex(hex);
      const n = g.attributes.position.count;
      g.setAttribute("color", new T.Float32BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [col.r, col.g, col.b][i % 3]), 3));
      return g;
    });
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    return merged ?? new T.BoxGeometry(0.5, 0.5, 0.5);
  };
  const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);
  const shrub = (r: number) => new T.IcosahedronGeometry(r, 1);
  const wood = 0xe0b98a;
  return [
    piece([[new T.CylinderGeometry(0.29, 0.25, 0.86, 12), 0, 0.45, 0, 0xffffff], [new T.CylinderGeometry(0.31, 0.31, 0.07, 12), 0, 0.91, 0, 0x55585c], [new T.CylinderGeometry(0.17, 0.17, 0.03, 10), 0, 0.96, 0, 0x111214]]),
    piece([[box(1.3, 0.5, 0.6), 0, 0.25, 0, 0xd8d4cc], [box(1.18, 0.05, 0.48), 0, 0.5, 0, 0x3a2c20], [shrub(0.34), -0.36, 0.68, 0, 0x5f9440], [shrub(0.39), 0.05, 0.72, 0.02, 0x6ca448], [shrub(0.32), 0.42, 0.67, -0.02, 0x568a3a]]),
    piece([
      ...[-0.17, 0, 0.17].map((z): [THREE.BufferGeometry, number, number, number, number] => [box(1.7, 0.045, 0.13), 0, 0.46, z, wood]),
      ...[0.66, 0.84].map((y): [THREE.BufferGeometry, number, number, number, number] => [box(1.7, 0.12, 0.04), 0, y, -0.27, wood]),
      ...[-0.7, 0.7].flatMap((x): [THREE.BufferGeometry, number, number, number, number][] => [
        [box(0.06, 0.45, 0.46), x, 0.22, 0, 0x2a2d31],
        [box(0.06, 0.9, 0.05), x, 0.47, -0.24, 0x2a2d31],
      ]),
    ]),
  ];
}

/** Grass tuft: seven bent blades. */
function buildTuft(T: typeof import("three")): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const lean = 0.12 + (i % 3) * 0.07;
    const h = 0.28 + (i % 4) * 0.07;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    pos.push(c * 0.05 - s * 0.03, -0.22, s * 0.05 + c * 0.03, c * 0.05 + s * 0.03, -0.22, s * 0.05 - c * 0.03, c * lean, h, s * lean);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Sand ramp wedge: rises along yaw to the lip, with a sloped shoulder on each side and a
 * vertical back face under the lip. Matches rampLift / rampSideRun in layout.ts. */
/** Texture coordinates in metres, seen from above, so sand carries on across every piece. */
function groundUv(T: typeof import("three"), geo: THREE.BufferGeometry): void {
  const at = geo.attributes.position;
  const uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    uv[i * 2] = at.getX(i);
    uv[i * 2 + 1] = at.getZ(i);
  }
  geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
}

function buildRampGeometry(T: typeof import("three"), r: SandRamp): THREE.BufferGeometry {
  const topHalf = r.width / 2;
  const side = rampSideRun(r);
  const baseHalf = rampBaseHalf(r);
  const hl = r.length / 2;
  const h = r.height;
  const pos: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const quad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
  ) => {
    tri(p0, p1, p2);
    tri(p0, p2, p3);
  };
  const steps = Math.max(8, Math.ceil(r.length / 1.5));
  for (let i = 0; i < steps; i++) {
    const u0 = -hl + (r.length * i) / steps;
    const u1 = -hl + (r.length * (i + 1)) / steps;
    const y0 = h * rampRise(i / steps);
    const y1 = h * rampRise((i + 1) / steps);
    /* Top plateau, then the two sloped sand shoulders. */
    quad([u0, y0, -topHalf], [u1, y1, -topHalf], [u1, y1, topHalf], [u0, y0, topHalf]);
    quad([u0, 0, -baseHalf], [u1, 0, -baseHalf], [u1, y1, -topHalf], [u0, y0, -topHalf]);
    quad([u0, y0, topHalf], [u1, y1, topHalf], [u1, 0, baseHalf], [u0, 0, baseHalf]);
  }
  /* Vertical back face under the lip (the steep face the bike must not climb). */
  const vSteps = 8;
  for (let j = 0; j < vSteps; j++) {
    const v0 = -baseHalf + (2 * baseHalf * j) / vSteps;
    const v1 = -baseHalf + (2 * baseHalf * (j + 1)) / vSteps;
    const k0 = 1 - Math.max(0, Math.abs(v0) - topHalf) / side;
    const k1 = 1 - Math.max(0, Math.abs(v1) - topHalf) / side;
    const h0 = h * Math.max(0, k0);
    const h1 = h * Math.max(0, k1);
    tri([hl, 0, v0], [hl, h0, v0], [hl, h1, v1]);
    tri([hl, 0, v0], [hl, h1, v1], [hl, 0, v1]);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  groundUv(T, geo);
  geo.computeVertexNormals();
  return geo;
}

/** Jump Yard sand heightfield: mounds, ramps, tabletops, rollers and the banked turn come
 * from jumpParkLift / jumpYardSandAt in layout.ts (same source as the ride surface). The
 * grid is cut open over the underpass trench and trimmed clear of the freeway exit
 * corridor, with a 1.1 m skirt that tucks the sand edge under the surrounding ground. */
function buildSandGeometry(T: typeof import("three"), lot: DirtLot, high: boolean): THREE.BufferGeometry {
  const skirt = 1.1;
  const cell = high ? 1.1 : 1.8;
  const x0 = lot.x1 - skirt;
  const x1 = lot.x2 + skirt;
  const z0 = lot.z1 - skirt;
  const z1 = lot.z2 + skirt;
  /* Even spacing, plus a line exactly on every sheer edge, so walls are drawn as walls. */
  const lines = (a: number, b: number, folds: number[]): number[] => {
    const n = Math.max(2, Math.ceil((b - a) / cell));
    const out = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).filter((v) => folds.every((f) => Math.abs(v - f) > 0.12));
    for (const f of folds) out.push(f - 0.01, f + 0.01);
    return out.sort((p, q) => p - q);
  };
  const xs = lines(x0, x1, [TRENCH.x - TRENCH.halfW, TRENCH.x + TRENCH.halfW]);
  const zs = lines(z0, z1, [TRENCH.z0, TRENCH.bridgeZ0, TRENCH.bridgeZ1, TRENCH.z1]);
  const nx = xs.length - 1;
  const nz = zs.length - 1;
  const positions: number[] = [];
  const tr = TRENCH;
  /* The open part of the cut; over the bore the hill's own sand carries on. */
  const inTrench = (x: number, z: number): boolean =>
    Math.abs(x - tr.x) < tr.halfW && z > tr.z0 && z < tr.z1 && (z < tr.bridgeZ0 || z > tr.bridgeZ1);
  const heightAt = (x: number, z: number): number => {
    const t = terrainHeight(x, z);
    if (inTrench(x, z)) return t + LOT_TOP;
    if (!jumpYardSandAt(x, z)) return t - 0.07;
    return t + LOT_TOP + jumpParkLift(x, z, false);
  };
  const grid: number[][] = [];
  for (let iz = 0; iz <= nz; iz++) {
    const row: number[] = [];
    for (let ix = 0; ix <= nx; ix++) row.push(heightAt(xs[ix], zs[iz]));
    grid.push(row);
  }
  type V3 = [number, number, number];
  const sandy = (p: V3): boolean => inTrench(p[0], p[2]) || jumpYardSandAt(p[0], p[2]);
  /** Where the sand stops between a sandy point and one that is not. */
  const shore = (from: V3, to: V3): V3 => {
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 7; k++) {
      const t = (lo + hi) / 2;
      if (jumpYardSandAt(from[0] + (to[0] - from[0]) * t, from[2] + (to[2] - from[2]) * t)) lo = t;
      else hi = t;
    }
    const x = from[0] + (to[0] - from[0]) * lo;
    const z = from[2] + (to[2] - from[2]) * lo;
    return [x, heightAt(x, z), z];
  };
  /** Add one triangle, cut along the edge of the sand so the border is a line, not stairs. */
  const clip = (tri: V3[]): void => {
    const poly: V3[] = [];
    for (let k = 0; k < 3; k++) {
      const p = tri[k];
      const q = tri[(k + 1) % 3];
      const pin = sandy(p);
      const qin = sandy(q);
      if (pin) poly.push(p);
      if (pin !== qin) poly.push(pin ? shore(p, q) : shore(q, p));
    }
    for (let k = 1; k + 1 < poly.length; k++) positions.push(...poly[0], ...poly[k], ...poly[k + 1]);
  };
  const vx = (ix: number): number => xs[ix];
  const vz = (iz: number): number => zs[iz];
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const xa = vx(ix);
      const xb = vx(ix + 1);
      const za = vz(iz);
      const zb = vz(iz + 1);
      if (inTrench((xa + xb) / 2, (za + zb) / 2)) continue;
      const a: V3 = [xa, grid[iz][ix], za];
      const b: V3 = [xb, grid[iz][ix + 1], za];
      const c: V3 = [xa, grid[iz + 1][ix], zb];
      const d: V3 = [xb, grid[iz + 1][ix + 1], zb];
      clip([a, c, d]);
      clip([a, d, b]);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  groundUv(T, geo);
  geo.computeVertexNormals();
  return geo;
}

/** Underpass floor and its two sloped ramps, from z0 (ground) down to the floor and back up
 * to z1 (ground), matching trenchLift in layout.ts. World coordinates. */
function buildTrenchGeometry(T: typeof import("three")): THREE.BufferGeometry {
  const tr = TRENCH;
  const pos: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const zs = [tr.z0, tr.z0 + tr.rampLen, tr.z1 - tr.rampLen, tr.z1];
  const lift = (z: number): number =>
    z <= zs[1]
      ? -tr.depth * ((z - tr.z0) / tr.rampLen)
      : z >= zs[2]
        ? -tr.depth * ((tr.z1 - z) / tr.rampLen)
        : -tr.depth;
  const yAt = (x: number, z: number): number => terrainHeight(x, z) + LOT_TOP + lift(z) + 0.005;
  for (let i = 0; i < zs.length - 1; i++) {
    const za = zs[i];
    const zb = zs[i + 1];
    const xa = tr.x - tr.halfW;
    const xb = tr.x + tr.halfW;
    const a: [number, number, number] = [xa, yAt(xa, za), za];
    const b: [number, number, number] = [xb, yAt(xb, za), za];
    const c: [number, number, number] = [xb, yAt(xb, zb), zb];
    const d: [number, number, number] = [xa, yAt(xa, zb), zb];
    tri(a, d, c);
    tri(a, c, b);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}
