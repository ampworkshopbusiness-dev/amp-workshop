/**
 * Free-roam city world for Ride Your Setup: 20 x 20 blocks, 1,280 m across.
 *
 * Layout comes from ./city/layout.ts (streets, tunnels, superblocks, the Jump Yard, Foothills
 * Raceway, corners, hills, landmarks, signals). Tunnels, neon signs and the light-rail plaza
 * are drawn by ./city/downtown.ts, traffic by ./city/traffic.ts.
 *
 * Build strategy: the city is merged once into one mesh per material per SECTOR, so nothing
 * pops, and sectors behind the camera or past the fog are skipped. Local clutter (grass
 * tufts, benches, bins, planters) streams per 64 m block around the player with a fast-ride
 * look-ahead. Fog and a camera-following skyline ring keep the distance readable.
 */
import { CELL, HILLS_FROM, HILLS_TO, cliffAt, corner, hillTrees, paths } from "./city/hills";
import { createSkyline } from "./city/skyline";
import { further, sendDrawn } from "./detail";
import type { TimeOfDay } from "../config/rooms";
import { AFTER_DARK, lowSun, sunAt } from "./sunlight";
import type { FelledTree } from "./damage";
import { createStreetMarks, type Plate, type Word } from "./city/streetMarks";
import type * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PROP_KINDS, benchesNear, mendProps, propHit, propsOf, type StreetProp } from "./city/street";
import {
  BLOCKS,
  CHUNK_SIZE,
  CITY_LINES,
  DIRT_LOTS,
  GRID_MIN,
  GRID_N,
  HALL_SPOT,
  HOSPITAL_SPOT,
  JUMP_YARD,
  LOT_TOP,
  MARKET_SPOT,
  RACETRACK,
  RACETRACK_PATH,
  RAIL,
  RAMPS,
  ROAD_HALF,
  ROAD_TOP,
  RAIL_PILLARS,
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
  rampRise,
  WALK_TOP,
  WALK_W,
  WORKS_SPOT,
  allObstacles,
  blockIndex,
  blockPlan,
  collidesAt,
  districtAt,
  hEdgeOpen,
  heightAtPoint,
  inWaterAt,
  jumpParkLift,
  jumpYardSandAt,
  junctionOpen,
  minimapData,
  obstaclesNear,
  outOfBounds,
  roadNear,
  roofAt,
  rampBaseHalf,
  rampSideRun,
  sidewalkCornerPads,
  sidewalkSegments,
  PLAZA_PALMS,
  streetPalms,
  UNDERPASSES,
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
import { createAds } from "./city/ads";
import { NEON, buildUnderpasses, createNeonSigns, type DowntownKit } from "./city/downtown";
import { buildTransit, createTrains } from "./city/transit";
import { skywayOver } from "./city/skyway";
import { createAircraft } from "./city/aircraft";
import { createSight, type Eye } from "./city/occlude";
import { buildSkyway } from "./city/skywayMesh";
import { buildJunkyard } from "./city/junkyard";
import { realWindows, type WindowLook } from "./city/windows";
import { BUILDING_KIT, type KitGeo } from "./city/buildingKit";

export {
  CHUNK_SIZE,
  CITY_BOUND,
  CITY_LINES,
  DIRT_LOTS,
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
/** Merged meshes are cut into squares this wide, so only the ones in view are drawn. */
const SECTOR = 164;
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
  opts: { seed: number; /** Where the traffic starts. Its own seed, so the city stays put and the cars do not. */ trafficSeed?: number; accent: number; quality?: "high" | "low" },
): FreeWorld {
  const seed = opts.seed;
  const high = opts.quality !== "low";
  const worldRoot = new T.Group();
  scene.add(worldRoot);
  const staticRoot = new T.Group();
  worldRoot.add(staticRoot);
  /* Thousands of things that stand still: working out where each one is took time in every picture, for nothing.
     The turning signs are kept up to date, and now and then everything is, in case something was moved. */
  let [stood, kept] = [0, -1];
  staticRoot.updateMatrixWorld = (force) => {
    if (force || kept !== staticRoot.children.length || ++stood > 240) {
      [stood, kept] = [0, staticRoot.children.length];
      T.Group.prototype.updateMatrixWorld.call(staticRoot, force);
    } else for (const m of holos) m.updateMatrixWorld(true);
  };
  const ownedWorld: { dispose(): void }[] = [];

  /* Distance: fog reaches further than before, and setDaylight keeps it that way. */
  /* A phone sees a shorter way down the street, so it draws far fewer buildings. */
  const fogNight = { color: 0x0c0719, near: high ? 90 : 55, far: high ? 395 * further() : 225 };
  const fogDay = { color: 0xb4cbdd, near: high ? 150 : 95, far: high ? 430 * further() : 250 };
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
    /* Matte things look the same with the simple light, which a phone draws much faster. */
    const matte = roughness >= 0.48 && metalness <= 0.12;
    const m = matte ? new T.MeshLambertMaterial({ color, ...extra }) : new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    ownedWorld.push(m);
    return m;
  };
  const trackGeo = <G extends { dispose(): void }>(g: G): G => {
    ownedWorld.push(g);
    return g;
  };

  const surfaces = createCitySurfaces(T, high);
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

  const cityTime = { value: 0 };
  const groundMat = tone(lambert(0xffffff, { vertexColors: true, map: surfaces.grass }), 0xffffff, null, 0.2);
  const roadMat = tone(standard(0x262c35, 0.62, 0.0, { side: T.DoubleSide, map: surfaces.asphalt }), 0x7b7d80, 0x343a45);
  /* Other surfaces, so one street does not look like the next. */
  const roadMats = [roadMat, tone(standard(0x262c35, 0.5, 0.0, { side: T.DoubleSide, map: surfaces.asphalt }), 0x5f6369, 0x232833), tone(standard(0x262c35, 0.7, 0.0, { side: T.DoubleSide, map: surfaces.asphalt }), 0x8d8478, 0x4a4246)];
  const bikeLaneMat = tone(standard(0x2fae6a, 0.6, 0, { side: T.DoubleSide, map: surfaces.asphalt }), 0x4fbf7c, 0x1fa562);
  const busLaneMat = tone(standard(0x8e2f3c, 0.7, 0, { side: T.DoubleSide, map: surfaces.asphalt }), 0xb0525a, 0x7a2438);
  const brickLaneMat = tone(standard(0xa0583f, 0.8, 0, { side: T.DoubleSide, map: surfaces.paving }), 0xb9785c, 0x7c4636);
  const walkMat = tone(standard(0x3d444f, 0.86, 0.0, { side: T.DoubleSide, map: surfaces.paving }), 0xd0cbc1, 0x59606b);
  /* How much rain each surface holds. */
  for (const m of [...roadMats, bikeLaneMat, busLaneMat]) m.userData.wet = 1;
  for (const m of [brickLaneMat, walkMat]) m.userData.wet = 0.7;
  groundMat.userData.wet = 0.2;
  const curbMat = tone(standard(0x535c69, 0.76, 0.02), 0xb5b1a8, 0x59616d);
  const barrierMat = tone(standard(0x8a8f98, 0.6, 0.06), 0xb8b6b0, 0x5d626b);
  const poleMat = standard(0x343a43, 0.42, 0.5);
  const paintMat = tone(basic(0xd5dbe4), 0xe9e7e0, 0x9aa0a8);
  const yellowMat = tone(basic(0xe8c14a), 0xe6b32e, 0xa88a34);
  const headSignMat = lambert(0x1d2a22);
  const lampMat = tone(basic(0xfff0cc), 0xd9d5c8, 0xfff0cc);
  const towerCrown = basic(opts.accent);
  /* Neon: one glowing material for every tube, colored per corner, and one sheet of signs. */
  const neonMat = tone(basic(0xffffff, { vertexColors: true, toneMapped: false }), 0xa8a8b0, 0xffffff);
  const neonSigns = createNeonSigns(T);
  ownedWorld.push(neonSigns.texture);
  const neonSignMat = tone(basic(0xffffff, { map: neonSigns.texture, toneMapped: false }), 0xc0c0c8, 0xffffff);
  const ads = createAds(T, cityTime, high);
  ownedWorld.push(ads.texture);
  const adMat = tone(basic(0xffffff, { map: ads.texture, toneMapped: false }), 0xd2d2da, 0xffffff);
  ads.screen(adMat);
  /* Neon breathes along its length, and a few signs have a bad tube. */
  neonMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = cityTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;\nuniform float uTime;")
      .replace("#include <color_fragment>", "#include <color_fragment>\nfloat run = 0.5 + 0.5 * sin(uTime * 2.4 + vAt.y * 0.32 + (vAt.x + vAt.z) * 0.12);\ndiffuseColor.rgb *= 0.72 + 0.5 * run * run;");
  };
  neonSignMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = cityTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;\nuniform float uTime;")
      .replace("#include <map_fragment>", "#include <map_fragment>\nfloat id = fract(sin(dot(floor(vAt.xz / 24.0), vec2(12.9, 78.2))) * 43758.5);\nfloat t = uTime * (0.6 + id);\nfloat bad = step(0.7, id) * step(0.93, fract(sin(floor(t * 9.0) * 7.1 + id * 90.0) * 437.5));\ndiffuseColor.rgb *= (1.0 - 0.75 * bad) * (0.9 + 0.2 * sin(t * 3.0 + id * 40.0));");
  };
  const tunnelLampMat = basic(0xffe2a8);
  const hazardYellow = lambert(0xf2b705);
  const hazardDark = lambert(0x17191c);
  const tunnelWallMat = basic(0x4a4658);
  const tunnelRoofMat = basic(0x2c2937);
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
  const windowLook: WindowLook = { time: cityTime, night: { value: 1 }, high: { value: new T.Color() }, low: { value: new T.Color() }, sun: { value: new T.Vector3(...sunAt("city", "day")).normalize() }, flash: { value: 0 } };
  const LIT: Record<FacadeStyle, number> = { brick: 0.36, concrete: 0.34, glass: 0.4, siding: 0.45, metal: 0.24, shop: 0.8 };
  const facadeMats = {} as Record<FacadeStyle, THREE.MeshLambertMaterial[]>;
  for (const style of Object.keys(WALLS) as FacadeStyle[])
    facadeMats[style] = WALLS[style].map((c) => realWindows(tone(lambert(c, { map: surfaces.facade[style] }), c, null, 0.13), windowLook, LIT[style]));
  const roofMats = [0x7a5a4c, 0x5d6168, 0x86705a, 0x4c4a4d].map((c) => tone(lambert(c, { map: surfaces.asphalt }), c));
  const groundBandMats = [0x5a5d62, 0x6e6a63, 0x7a6b5c, 0x4c5762].map((c) => tone(standard(c, 0.6, 0.06), c, null, 0.3));
  const corniceMats = [0xc4beb1, 0x9f9484, 0x8b929a].map((c) => tone(standard(c, 0.76, 0.02), c));
  const reliefMat = tone(lambert(0xb9b3a7), 0xcfc9bc, null, 0.15);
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
  const sandMat = tone(lambert(0xb59a6b, { side: T.DoubleSide, flatShading: true }), 0xb59a6b, null, 0.42);
  kitTrimMat.userData.near = kitTrimDarkMat.userData.near = 130;
  kitGlassMat.userData.near = 170;
  treeKit.leaves.userData.near = treeKit.bark.userData.near = high ? 230 : 130;
  const sandSmoothMat = tone(lambert(0xcfb482, { map: surfaces.sand }), 0xcfb482, null, 0.42);
  const rampMat = tone(lambert(0xdcb67e, { map: surfaces.sand, side: T.DoubleSide, flatShading: true }), 0xdcb67e, null, 0.6);
  const lipMat = lambert(0x6b4a2a);
  const rockMat = lambert(0x7d7568, { flatShading: true });
  const tuftMat = tone(lambert(0x2f5a3a, { side: T.DoubleSide }), 0x7d9450, 0x2b4027);
  const asphaltMat = tone(lambert(0x1e232a, { map: surfaces.asphalt }), 0x77787a, 0x363c45);
  asphaltMat.userData.wet = 1;
  const clutterMat = tone(lambert(0xffffff, { vertexColors: true }), 0xffffff, 0x777f8a);
  const PARK_COLORS = CAR_PAINT.map((c) => new T.Color(c));

  /* Depth lights: a cool fill from the side opposite the sun and a faint sky bounce. They
     are owned by the world, travel with worldRoot and are tuned per daylight state. */
  const fillLight = new T.DirectionalLight(0xa9c8ff, 0.42);
  fillLight.position.set(11, 9, -9);
  worldRoot.add(fillLight);
  const bounceLight = new T.HemisphereLight(0x93a9c9, 0x1b1d22, 0.22);
  worldRoot.add(bounceLight);

  /* Real colored light from the nearest signs and gates. A few lamps follow the rider from one
     neon spot to the next, so the bike and the road take the color of whatever they pass. */
  const cityLights = Array.from({ length: high ? 3 : 1 }, () => {
    const l = new T.PointLight(0xffffff, 0, 34, 1.4);
    worldRoot.add(l);
    return { light: l, at: -1, get visible() { return l.visible; }, set visible(v: boolean) { l.visible = v; } };
  });
  const lightAim = new T.Color();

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
  const neonColor = new T.Color();
  const glow = (color: number, w: number, h: number, d: number, x: number, y: number, z: number, rz = 0, ry = 0): void => {
    const g = unitBox.clone();
    neonColor.setHex(color);
    g.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [neonColor.r, neonColor.g, neonColor.b]).flat(), 3));
    g.scale(w, h, d);
    g.rotateZ(rz);
    g.rotateY(ry);
    g.translate(x, y, z);
    queue(neonMat, g);
  };
  const neonCard = (kind: "blade" | "board", pick: number, w: number, h: number, d: number, x: number, y: number, z: number, ry: number): void => {
    const g = neonSigns.card(kind, pick);
    g.scale(w, h, d);
    g.rotateY(ry);
    g.translate(x, y, z);
    queue(neonSignMat, g);
  };
  const adScreen = (tall: boolean, pick: number, w: number, x: number, y: number, z: number, ry: number): void => {
    const g = ads.card(tall, pick, w, tall ? w * 2 : w / 2, 0.4);
    g.rotateY(ry);
    g.translate(x, y, z);
    queue(adMat, g);
  };
  /** Colored light on the street, only at night. */
  const glows: NonNullable<FreeWorld["glows"]> = [];
  const neonPools: { at: Matrix4; color: number }[] = [];
  const neonPool = (color: number, x: number, y: number, z: number, r: number): void => {
    glows.push({ x, y: y + 3.4, z, color, size: 0.5 });
    neonPools.push({ at: new T.Matrix4().makeScale(r, 1, r).setPosition(x, y, z), color });
  };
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

  /** The plan of a tower that is not a plain box: corners cut off, or round. */
  const planOf = (shape: "cut" | "round", w: number, d: number): [number, number][] => {
    if (shape === "round") return Array.from({ length: 20 }, (_, i) => [(Math.cos((i / 20) * Math.PI * 2) * w) / 2, (Math.sin((i / 20) * Math.PI * 2) * d) / 2]);
    const c = Math.min(w, d) * 0.2;
    const [x, z] = [w / 2, d / 2];
    return [[x, -z + c], [x, z - c], [x - c, z], [-x + c, z], [-x, z - c], [-x, -z + c], [-x + c, -z], [x - c, -z]];
  };
  /** Walls standing on `plan`, in at the top by `taper`. `color` makes them a band of neon instead. */
  const batchPlan = (mat: Mat, plan: [number, number][], x: number, y0: number, z: number, h: number, o: { base?: number; floor?: number; bay?: number; taper?: number; color?: number } = {}): void => {
    const base = o.base ?? 0;
    const floors = Math.max(1, Math.round((h - base) / (o.floor ?? 3.5)));
    const top = o.taper ?? 1;
    const [pos, nor, uv, idx]: number[][] = [[], [], [], []];
    let along = Math.floor(hash(seed, Math.round(x * 3), Math.round(z * 3), 733) * 8);
    const v = (y: number) => (((y - base) / (h - base)) * floors) / FACADE_CELLS;
    plan.forEach(([ax, az], i) => {
      const [bx, bz] = plan[(i + 1) % plan.length];
      const len = Math.hypot(bx - ax, bz - az);
      const [nx, nz] = [(bz - az) / len, -(bx - ax) / len];
      const bays = Math.max(1, Math.round(len / (o.bay ?? 3.3)));
      const n = pos.length / 3;
      /* Seen from outside, the sheet runs left to right along (nz, -nx), so it starts at b. */
      for (const [px, pz, u] of [[bx, bz, along], [ax, az, along + bays]]) {
        pos.push(x + px, y0, z + pz, x + px * top, y0 + h, z + pz * top);
        nor.push(nx, 0, nz, nx, 0, nz);
        uv.push(u / FACADE_CELLS, v(0), u / FACADE_CELLS, v(h));
      }
      idx.push(n, n + 2, n + 3, n, n + 3, n + 1);
      along += bays;
    });
    const c = pos.length / 3;
    plan.forEach(([ax, az]) => {
      pos.push(x + ax * top, y0 + h, z + az * top);
      nor.push(0, 1, 0);
      uv.push(0.006, 0.006);
    });
    for (let i = 1; i + 1 < plan.length; i++) idx.push(c, c + i + 1, c + i);
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    if (o.color !== undefined) {
      neonColor.setHex(o.color);
      g.setAttribute("color", new T.Float32BufferAttribute(pos.map((_, i) => [neonColor.r, neonColor.g, neonColor.b][i % 3]), 3));
    }
    g.setIndex(idx);
    queue(mat, g);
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
     module/role, cloned per placement and merged into the material bins by flush. */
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
  /** Meshes hidden once they are wholly past the fog. */
  const sight = createSight();
  const sectors: { mesh: THREE.Object3D; x: number; z: number; r: number; near: number; past?: number; box: [number, number, number, number] }[] = [];
  const inSector = (mesh: THREE.Mesh | THREE.InstancedMesh, bounds: THREE.Sphere | null): void => {
    const whole = mesh instanceof T.InstancedMesh ? (mesh.computeBoundingBox(), mesh.boundingBox!) : (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox!);
    /* A little inside its edges, so a kerb on the line does not count as the block next door. */
    const box: [number, number, number, number] = [whole.min.x + 3, whole.max.x - 3, whole.min.z + 3, whole.max.z - 3];
    if (bounds) sectors.push({ mesh, x: bounds.center.x, z: bounds.center.z, r: bounds.radius, near: nearOf(mesh.material as Mat), box });
  };
  /** Small detail is cut finer and drawn only this close: `userData.near`, in metres. */
  const nearOf = (mat: Mat): number => ((mat.userData.near as number | undefined) ?? Infinity) * further();
  const sectorOf = (x: number, z: number): number => Math.floor((x + SECTOR * 6) / SECTOR) * 100 + Math.floor((z + SECTOR * 6) / SECTOR);
  const flush = (from: Map<Mat, THREE.BufferGeometry[]>, root: THREE.Object3D): void => {
    for (const [mat, parts] of from) {
      const bySector = new Map<number, THREE.BufferGeometry[]>();
      /* A material with little in it is cheaper as one draw than as one per sector. */
      const small = parts.reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count), 0) < (high ? 60_000 : 15_000);
      for (const g of parts) {
        const at = g.attributes.position;
        const key = small ? 0 : sectorOf(at.getX(0), at.getZ(0));
        const list = bySector.get(key);
        if (list) list.push(g);
        else bySector.set(key, [g]);
      }
      for (const list of bySector.values()) {
        const merged = mergeGeometries(list, false);
        if (!merged) continue;
        merged.computeBoundingSphere();
        const mesh = new T.Mesh(merged, mat);
        inSector(mesh, merged.boundingSphere);
        root.add(mesh);
        ownedWorld.push(merged);
      }
      for (const g of parts) g.dispose();
    }
    from.clear();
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
  let stepSkyline: (now: number) => void = () => {};
  const skyRoot = new T.Group();
  worldRoot.add(skyRoot);
  /** Lamp pools and halos, hidden by day. */
  const nightOnly: THREE.Object3D[] = [];
  let applyDaylight: (time: TimeOfDay, rain?: boolean) => void = () => {};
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
        sunDir: windowLook.sun,
        sunAmount: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 topColor; uniform vec3 midColor; uniform vec3 horizonColor; uniform vec3 glowColor; uniform vec3 sunDir; uniform float sunAmount;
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

    /* The rest of the city stands all round, painted before the real one so a real building is always in front. */
    const skyline = createSkyline(T, skyRoot, { small: !high, colors: NEON });
    trackGeo(skyline);
    stepSkyline = skyline.step;
    applyDaylight = (time: TimeOfDay, rain = false) => {
      const [day, low, dawn] = [time !== "night", lowSun(time), time === "sunrise"];
      const u = skyMat.uniforms;
      u.topColor.value.setHex(day ? 0x2f6db8 : 0x02020c);
      u.midColor.value.setHex(day ? 0x79aede : 0x0a0820);
      u.horizonColor.value.setHex(day ? 0xc6d9e6 : 0x24103a);
      u.glowColor.value.setHex(day ? 0xf4ead2 : 0xd1408c);
      if (low) {
        u.topColor.value.setHex(dawn ? 0x778bb9 : 0x302b55);
        u.midColor.value.setHex(dawn ? 0xc3abb2 : 0x74578e);
        u.horizonColor.value.setHex(dawn ? 0xe5cab8 : 0xb78891);
        u.glowColor.value.setHex(dawn ? 0xf3b884 : 0xe69b91);
      }
      if (day && rain) {
        const grey = new T.Color();
        for (const [to, hex] of [[u.topColor, 0x59646f], [u.midColor, 0x7d8892], [u.horizonColor, 0xa3acb3], [u.glowColor, 0xa9b1b7]] as const) to.value.lerp(grey.setHex(hex), low ? 0.35 : 1);
      }
      u.sunAmount.value = day && !rain ? 1 : 0;
      const night = !day;
      for (const l of cityLights) l.visible = night;
      for (const t of tones) t.mat.color.copy(day ? t.day : t.night);
      /* A few windows are lit early and late in the day. */
      windowLook.night.value = day ? (dawn ? 0.2 : low ? 0.5 : 0) : 1;
      if (day) windowLook.sun.value.set(...sunAt("city", time)).normalize();
      windowLook.flash.value = day && !rain ? 1 : 0;
      windowLook.high.value.copy(u.topColor.value);
      windowLook.low.value.copy(u.horizonColor.value).lerp(u.glowColor.value, day ? 0 : 0.18);
      carKit.setNight(!day);
      for (const n of nightOnly) n.visible = !day;
      stars.visible = !day && !rain;
      moon.visible = !day && !rain;
      fillLight.intensity = day ? 0.35 : 0.07;
      bounceLight.intensity = day ? 0.2 : 0.08;
      const f = day ? fogDay : fogNight;
      skyline.set(day, rain, u.horizonColor.value);
      const near = dawn ? 0.4 : rain ? 0.6 : low ? 0.8 : 1;
      const far = Math.min(rain ? (high ? 0.68 : 0.6) : 1, dawn ? 0.65 : low ? 0.88 : 1);
      scene.fog = new T.Fog(low ? u.horizonColor.value.getHex() : day && rain ? 0x98a2aa : f.color, f.near * near, f.far * far);
    };
  }

  /* ---------------------------------------------------------------- terrain (gentle hills) */
  {
    const size = 2160;
    const segs = 108;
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
    /* The ground sheet is one plane, so it has to be opened over every tunnel cut or it roofs
       the whole thing. Drop the squares that touch a cut and fill in around its edges. */
    const cell = size / segs;
    const down = (v: number) => Math.floor((v + size / 2) / cell) * cell - size / 2;
    const cuts = [
      { x0: TRENCH.x - TRENCH.halfW, x1: TRENCH.x + TRENCH.halfW, z0: TRENCH.z0, z1: TRENCH.z1 },
      ...UNDERPASSES.flatMap((u) =>
        [...(u.rampA ? [[u.a, u.a + u.ramp]] : []), ...(u.rampB ? [[u.b - u.ramp, u.b]] : [])].map(([s0, s1]) =>
          u.axis === "x" ? { x0: s0, x1: s1, z0: u.at - u.halfW, z1: u.at + u.halfW } : { x0: u.at - u.halfW, x1: u.at + u.halfW, z0: s0, z1: s1 },
        ),
      ),
    ].map((c) => ({ ...c, hole: { x0: down(c.x0), x1: down(c.x1 - 1e-3) + cell, z0: down(c.z0), z1: down(c.z1 - 1e-3) + cell } }));
    const idx = tg.index ? Array.from(tg.index.array) : [];
    const kept: number[] = [];
    /* The hills have a finer sheet of their own. */
    for (let i = 0; i < idx.length; i += 3) {
      const mx = (pos.getX(idx[i]) + pos.getX(idx[i + 1]) + pos.getX(idx[i + 2])) / 3;
      const mz = (pos.getZ(idx[i]) + pos.getZ(idx[i + 1]) + pos.getZ(idx[i + 2])) / 3;
      if (Math.max(Math.abs(mx), Math.abs(mz)) > HILLS_FROM) continue;
      if (cuts.some(({ hole }) => mx > hole.x0 && mx < hole.x1 && mz > hole.z0 && mz < hole.z1)) continue;
      kept.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    tg.setIndex(kept);
    for (const { hole, ...cut } of cuts)
      for (const [x0, x1, z0, z1] of [
        [hole.x0, cut.x0, hole.z0, hole.z1],
        [cut.x1, hole.x1, hole.z0, hole.z1],
        [cut.x0, cut.x1, hole.z0, cut.z0],
        [cut.x0, cut.x1, cut.z1, hole.z1],
      ]) {
        const g = trackGeo(new T.PlaneGeometry(x1 - x0, z1 - z0));
        g.rotateX(-Math.PI / 2);
        g.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: 12 }, (_, i) => [base.r, base.g, base.b][i % 3]), 3));
        addMesh(staticRoot, g, groundMat, (x0 + x1) / 2, terrainHeight((cut.x0 + cut.x1) / 2, (cut.z0 + cut.z1) / 2) - 0.06, (z0 + z1) / 2);
      }
    metreUv(tg);
    tg.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
    tg.computeVertexNormals();
    addMesh(staticRoot, tg, groundMat);
  }

  /* Every tree in the city ends up in one list per kind, drawn as instances. */
  const treeMarks = Object.fromEntries(TREE_KINDS.map((k) => [k, [] as Matrix4[]])) as Record<TreeKind, Matrix4[]>;
  const shadeMarks: Matrix4[] = [];
  const pickKind = (r: number, upTo: [number, TreeKind][], rest: TreeKind): TreeKind => upTo.find(([v]) => r < v)?.[1] ?? rest;
  const plantTree = (kind: TreeKind, x: number, z: number, scale: number): void => {
    const y = terrainHeight(x, z);
    pushMark(treeMarks[kind], x, y, z, scale, scale * (0.92 + hash(seed, Math.round(x), Math.round(z), 58) * 0.2), scale, hash(seed, Math.round(z), Math.round(x), 59) * 6.28);
    const r = (kind === "oak" ? 6.6 : kind === "palm" ? 4.6 : 4.8) * scale;
    pushMark(shadeMarks, x, y + 0.06, z, r, 1, r);
  };

  /* ---------------------------------------------------------------- the hills and cliffs round the city */
  {
    const green = new T.Color(0x74904a);
    const dry = new T.Color(0xa59a5c);
    const rock = new T.Color(0x8b8071);
    const pale = new T.Color(0xb3a58e);
    const c = new T.Color();
    const n = HILLS_TO / CELL;
    const f = HILLS_FROM / CELL;
    /* One sheet a side, so the three behind you are not drawn. */
    for (const [i0, i1, j0, j1] of [[-n, n, -n, -f], [-n, n, f, n], [-n, -f, -f, f], [f, n, -f, f]]) {
      const [wide, deep] = [i1 - i0 + 1, j1 - j0 + 1];
      const at = new Float32Array(wide * deep * 3);
      const ink = new Float32Array(wide * deep * 3);
      for (let j = 0, k = 0; j < deep; j++)
        for (let i = 0; i < wide; i++, k += 3) {
          const [x, z] = [(i0 + i) * CELL, (j0 + j) * CELL];
          const [y, steep] = [corner(i0 + i, j0 + j), cliffAt(x, z)];
          at.set([x, y - 0.06, z], k);
          const grain = hash(seed, i0 + i, j0 + j, 77);
          c.copy(green).lerp(dry, clamp(y / 16, 0, 1) * 0.7 + grain * 0.2);
          /* Bands of stone up the cliffs, with grass hanging on at the foot. */
          if (steep > 0.03) c.lerp(y > 14 && Math.sin(y / 5 + grain * 2) > 0.2 ? pale : rock, clamp(steep * 9, 0, 1));
          ink.set([c.r, c.g, c.b], k);
        }
      const idx: number[] = [];
      const stone: number[] = [];
      for (let j = 0; j < deep - 1; j++)
        for (let i = 0; i < wide - 1; i++) {
          const a = j * wide + i;
          (cliffAt((i0 + i + 0.5) * CELL, (j0 + j + 0.5) * CELL) > 0.1 ? stone : idx).push(a, a + wide, a + 1, a + wide, a + wide + 1, a + 1);
        }
      const g = trackGeo(new T.BufferGeometry());
      g.setAttribute("position", new T.BufferAttribute(at, 3));
      g.setAttribute("color", new T.BufferAttribute(ink, 3));
      g.setAttribute("uv", new T.BufferAttribute(new Float32Array(wide * deep * 2), 2));
      g.setIndex(idx);
      metreUv(g);
      g.computeVertexNormals();
      addMesh(staticRoot, g, groundMat);
      /* The cliffs are bare rock with hard faces, and wear no grass. */
      g.setIndex(stone);
      const cliffs = trackGeo(g.toNonIndexed());
      g.setIndex(idx);
      cliffs.computeVertexNormals();
      addMesh(staticRoot, cliffs, clutterMat);
    }
    /* The paths, a hand above the grass so its triangles never poke through. */
    const at: number[] = [];
    const ink: number[] = [];
    const idx: number[] = [];
    for (const line of paths())
      line.forEach(([x, z], i) => {
        const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const [px, pz] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
        const k = at.length / 3;
        for (const s of [-1.4, 0, 1.4]) {
          const [qx, qz] = [x + px * s, z + pz * s];
          at.push(qx, terrainHeight(qx, qz) + (s ? 0.01 : 0.05), qz);
          const v = 0.9 + hash(seed, i, s * 10, 78) * 0.16;
          ink.push(0.46 * v, 0.33 * v, 0.2 * v);
        }
        if (i) for (const s of [0, 1]) idx.push(k + s - 3, k + s - 2, k + s, k + s - 2, k + s + 1, k + s);
      });
    const g = trackGeo(new T.BufferGeometry());
    g.setAttribute("position", new T.Float32BufferAttribute(at, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(ink, 3));
    g.setAttribute("uv", new T.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    g.setIndex(idx);
    metreUv(g);
    g.computeVertexNormals();
    addMesh(staticRoot, g, groundMat);
    const kinds: TreeKind[] = ["oak", "liveoak", "oak", "pine", "redwood", "fir", "madrone", "cypress"];
    for (const t of hillTrees()) plantTree(kinds[Math.floor(t.pick * kinds.length)], t.x, t.z, t.scale);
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

  const marks = createStreetMarks(T);
  ownedWorld.push(marks);
  const wordMat = tone(basic(0xffffff, { map: marks.paint, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0xe9e7e0, 0xa6acb4);
  const signMat = tone(basic(0xffffff, { map: marks.signs, alphaTest: 0.5 }), 0xf2f2f0, 0xb4b9c0);
  const stopAt = new Set(STOP_JUNCTIONS.map((j) => `${j.ix},${j.iz}`));
  for (let ix = 0; ix < GRID_N; ix++)
    for (let iz = 0; iz < GRID_N; iz++) {
      if (!junctionOpen(ix, iz)) continue;
      const [w, e, n, so] = [ix > 0 && hEdgeOpen(ix - 1, iz), hEdgeOpen(ix, iz), iz > 0 && vEdgeOpen(ix, iz - 1), vEdgeOpen(ix, iz)];
      const x0 = CITY_LINES[ix] - (w || n || so ? ROAD_HALF : 0);
      const x1 = CITY_LINES[ix] + (e || n || so ? ROAD_HALF : 0);
      const z = CITY_LINES[iz];
      ribbon([0, 0.5, 1].map((t): P3 => ({ x: x0 + (x1 - x0) * t, z, y: terrainHeight(x0 + (x1 - x0) * t, z) + ROAD_TOP })), ROAD_HALF, roadMat);
    }

  for (const run of STREET_RUNS) {
    const horiz = run.axis === "h";
    const styleOf = (k: number) => Math.floor(hash(seed, run.line * 3 + (horiz ? 1 : 0), Math.floor(k / 3), 777) * 6);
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
    /* The surface stops at every junction, and one tile paves the middle. Two streets crossing at
       the same height would flicker through each other. */
    const surface = roadMats[Math.floor(hash(seed, run.line, horiz ? 1 : 0, 778) * 3)];
    let from = a0;
    const lay = (to: number) => {
      if (to - from < 0.1) return;
      const n = Math.max(1, Math.ceil((to - from) / 8));
      const part = Array.from({ length: n + 1 }, (_, i): P3 => {
        const t = from + ((to - from) * i) / n;
        const x = horiz ? t : fixed;
        const z = horiz ? fixed : t;
        return { x, z, y: terrainHeight(x, z) + ROAD_TOP };
      });
      ribbon(part, ROAD_HALF, surface);
    };
    CITY_LINES.forEach((l, k) => {
      if (l < a0 - 0.1 || l > a1 + 0.1 || !(horiz ? junctionOpen(k, run.line) : junctionOpen(run.line, k))) return;
      lay(Math.min(a1, l - ROAD_HALF));
      from = Math.max(from, l + ROAD_HALF);
    });
    lay(a1);
    /* Each three-block stretch has its own character: a green bike lane everywhere, then bus
       lanes, a brick median, lit kerbs, lanterns overhead or light gates. */
    for (let k = run.from; k <= run.to; k++) {
      const kind = styleOf(k);
      const own = run.line;
      const cut = (at: number) => ((horiz ? junctionOpen(at, own) : junctionOpen(own, at)) ? ROAD_HALF + 3.6 : 0);
      const s0 = CITY_LINES[k] + cut(k);
      const s1 = CITY_LINES[k + 1] - cut(k + 1);
      const at = (s: number, lat: number, y: number): P3 => {
        const x = horiz ? s : fixed + lat;
        const z = horiz ? fixed + lat : s;
        return { x, z, y: terrainHeight(x, z) + y };
      };
      /* Lane words, and a sign at the curb, for each direction of travel. */
      const long = s1 - s0;
      for (const side of [-1, 1]) {
        const go = horiz ? side : -side;
        const [dx, dz] = horiz ? [go, 0] : [0, go];
        const spot = (t: number, lat: number, y: number) => at(go > 0 ? s0 + t : s1 - t, lat, y);
        const write = (what: Word, t: number, lat: number, w: number, l: number) => {
          const p = spot(t, lat * side, ROAD_TOP + 0.02);
          queue(wordMat, marks.word(what, p.x, p.y, p.z, dx, dz, w, l));
        };
        write("rider", 6, 6.7, 1.5, 3.4);
        write("bike", long * 0.56, 6.7, 1.7, 3.4);
        const end = go > 0 ? k + 1 : k;
        const meets = cut(end) > 0;
        const stops = meets && stopAt.has(horiz ? `${end},${own}` : `${own},${end}`);
        if (kind === 1) for (const t of [7, long * 0.6]) write("bus", t, 3.2, 2.5, 5.4);
        else if (kind !== 2) write("speed", 8, 3.2, 1.5, 3);
        if (stops) write("stop", long - 4, 3.2, 2.5, 3.4);
        else if (meets) write((["ahead", "aheadLeft", "aheadRight"] as const)[Math.floor(hash(seed, k, own, side + 781) * 3)], long - 5, 3.2, 1.7, 4.2);
        const sign = spot(11, side * (ROAD_HALF + 0.55), WALK_TOP);
        const plates: Plate[] = kind === 1 ? ["bus"] : ["speed", "bike", "parking", "walk"];
        batchBox(poleMat, 0.06, 2.5, 0.06, sign.x, sign.y + 1.25, sign.z);
        for (const g of marks.plate(plates[Math.floor(hash(seed, k, own, side + 783) * plates.length)], sign.x, sign.y + 2.35, sign.z, -dx, -dz)) queue(signMat, g);
      }
      const strip = Array.from({ length: 9 }, (_, i) => at(s0 + ((s1 - s0) * i) / 8, 0, ROAD_TOP));
      for (const lat of [-6.7, 6.7]) ribbon(strip, 1.22, bikeLaneMat, 0.007, false, lat);
      const c1 = NEON[(run.line + (horiz ? 0 : 3) + Math.floor(k / 3)) % NEON.length];
      const c2 = NEON[(run.line + Math.floor(k / 3) + 2) % NEON.length];
      const mid = (s0 + s1) / 2;
      const under = ((horiz && (fixed === RAIL.z0 || fixed === RAIL.z1)) || (!horiz && (fixed === RAIL.x0 || fixed === RAIL.x1))) && Math.abs(mid) < 300;
      const across = (s: number, y: number, w: number, h: number, d: number, color: number) => {
        const p = at(s, 0, y);
        glow(color, horiz ? w : d, h, horiz ? d : w, p.x, p.y, p.z);
      };
      if (kind === 1) for (const lat of [-3.2, 3.2]) ribbon(strip, 1.75, busLaneMat, 0.005, false, lat);
      else if (kind === 2) {
        ribbon(strip, 0.85, brickLaneMat, 0.009);
        for (let s = s0 + 3; s < s1 - 2; s += 5) across(s, 0.012, 0.5, 0.02, 0.5, c1);
      } else if (kind === 3) {
        for (const lat of [-7.92, 7.92]) {
          const p = at(mid, lat, 0.12);
          glow(lat > 0 ? c1 : c2, horiz ? s1 - s0 : 0.07, 0.07, horiz ? 0.07 : s1 - s0, p.x, p.y, p.z);
        }
      } else if (kind === 4 && !under) {
        for (const s of [mid - 14, mid, mid + 14]) {
          for (let i = -4; i <= 4; i++) {
            const p = at(s, i * 2.2, 7.4 - (1 - (i / 5) ** 2) * 1.1);
            glow(NEON[(i + 4 + k) % NEON.length], 0.42, 0.5, 0.42, p.x, p.y, p.z);
          }
          for (const side of [-1, 1]) {
            const p = at(s, side * 10.4, 3.8);
            batchBox(poleMat, 0.14, 7.6, 0.14, p.x, p.y, p.z);
          }
          const p = at(s, 0, 7.5);
          batchBox(poleMat, horiz ? 0.03 : 20.8, 0.03, horiz ? 20.8 : 0.03, p.x, p.y, p.z);
        }
      } else if (kind === 5 && !under && hash(seed, k, run.line, 779) < 0.6) {
        for (const side of [-1, 1]) {
          const p = at(mid, side * 10.4, 3.6);
          batchBox(poleMat, 0.4, 7.2, 0.4, p.x, p.y, p.z);
          const q = at(mid, side * 10.1, 3.6);
          glow(c1, 0.14, 7, 0.14, q.x, q.y, q.z);
        }
        across(mid, 7.2, 0.16, 0.16, 20.6, c1);
        across(mid, 6.5, 0.12, 0.12, 20.2, c2);
        neonPool(c1, at(mid, 0, 0).x, at(mid, 0, 0.09).y, at(mid, 0, 0).z, 22);
      }
    }
    /* Worn wheel paths down both lanes, and repairs scattered along the street. */
    for (const lat of [-4, -2.4, 2.4, 4]) ribbon(road, 0.34, wearMat, 0.006, false, lat);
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
      const kind = styleOf(clamp(Math.floor((s - GRID_MIN) / 64), run.from, run.to));
      if (kind === 0 || kind === 4) pushMark(dashMarks, x, terrainHeight(x, z) + ROAD_TOP + 0.014, z, 2.6, 0.02, 0.13, horiz ? 0 : Math.PI / 2);
      else if (kind !== 2) for (const lat of [-0.15, 0.15]) pushMark(kind === 5 ? paintMarks : dashMarks, horiz ? s : fixed + lat, terrainHeight(x, z) + ROAD_TOP + 0.014, horiz ? fixed + lat : s, 8, 0.02, 0.1, horiz ? 0 : Math.PI / 2);
      /* The bike lane line on both sides. */
      for (const lat of [-5.4, 5.4]) pushMark(paintMarks, horiz ? s : fixed + lat, terrainHeight(x, z) + ROAD_TOP + 0.014, horiz ? fixed + lat : s, 8, 0.02, 0.12, horiz ? 0 : Math.PI / 2);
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
          for (let k = -6; k <= 6; k++) {
            pushMark(paintMarks, x + sx * (ROAD_HALF + 1.35), gy, z + k * 1.15, 2.0, 0.02, 0.5);
          }
          pushMark(paintMarks, x + sx * (ROAD_HALF + 3.1), gy, z - sx * ROAD_HALF * 0.5, 0.4, 0.02, ROAD_HALF - 0.5);
        }
        const vOpen = sx > 0 ? vEdgeOpen(ix, iz) : vEdgeOpen(ix, iz - 1);
        if (vOpen) {
          for (let k = -6; k <= 6; k++) {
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
  const resample = (pts: P3[], step: number): P3[] => {
    const out: P3[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
      for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    out.push(pts[pts.length - 1]);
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
    /** Sidewalks and curbs stop where another street crosses. */
    const broken = (line: P3[], halfW: number, mat: Mat) => {
      let run: P3[] = [];
      for (const p of resample(line, 1.5)) {
        if (surfaceAtPoint(p.x, p.z) === "road") {
          if (run.length > 1) ribbon(run, halfW, mat);
          run = [];
        } else run.push(p);
      }
      if (run.length > 1) ribbon(run, halfW, mat);
    };
    for (const side of [-1, 1]) {
      const lat = side * (sr.halfW + WALK_W / 2);
      broken(offsetPts(walkPts, lat, "terrain", WALK_TOP), WALK_W / 2, walkMat);
      broken(offsetPts(walkPts, side * (sr.halfW + 0.12), "terrain", ROAD_TOP + 0.07), 0.12, curbMat);
      if (sr.kind === "straight") {
        ribbon(offsetPts(walkPts, side * (sr.halfW - 0.35), "terrain", ROAD_TOP + 0.03), 0.07, paintMat);
      }
      if (sr.id === "maple-crescent") {
        ribbon(offsetPts(walkPts, side * 0.16, "terrain", ROAD_TOP + 0.03), 0.06, yellowMat);
      }
    }
  }

  /* ---------------------------------------------------------------- tunnels, plazas and place signs */
  const downtownKit: DowntownKit = {
    T, root: staticRoot, box: batchBox, glow, pool: neonPool, sign: makeSignMat,
    road: (pts, halfW, mat, yOff = 0, lateral = 0) => void ribbon(pts, halfW, mat, yOff, false, lateral),
    mats: { bike: bikeLaneMat, road: roadMat, paint: paintMat, yellow: yellowMat, wall: tunnelWallMat, slab: tunnelRoofMat, rim: barrierMat, walk: walkMat, pole: poleMat, hazard: hazardYellow, dark: hazardDark, glass: glassMat, window: winLitMat, accent: towerCrown },
  };
  buildUnderpasses(downtownKit);
  /* Holograms turning slowly over the middle of town, well above anything that drives. */
  const holos: THREE.Mesh[] = [];
  {
    const holoMat = basic(0xffffff, { map: ads.texture, toneMapped: false, transparent: true, opacity: 0.62, blending: T.AdditiveBlending, depthWrite: false, fog: true });
    ads.screen(holoMat);
    const spots = SIGNAL_JUNCTIONS.filter((j) => !skywayOver(j.x, j.z, 1.5) && !RAIL_PILLARS.some((p) => Math.hypot(p.x - j.x, p.z - j.z) < 26))
      .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
      .filter((_, i) => i % 3 === 0)
      .slice(0, high ? 6 : 4);
    spots.forEach((j, i) => {
      const geo = ads.card(true, i, 6.5, 13, 0.05);
      const mesh = new T.Mesh(geo, holoMat);
      mesh.position.set(j.x, terrainHeight(j.x, j.z) + 19, j.z);
      mesh.rotation.y = i * 1.1;
      ownedWorld.push(geo);
      holos.push(mesh);
    });
  }
  buildTransit(downtownKit);
  buildSkyway(downtownKit);
  const wrecks = buildJunkyard(downtownKit, sandSmoothMat);
  {
    const board = (x: number, z: number, w: number, h: number, lines: { text: string; size?: number }[], ry: number, bg: string, fg = "#f4f7fa") =>
      addSignPost(x, z, w, h, makeSignMat(lines, { bg, fg, border: fg }), ry, 4.0, terrainHeight(x, z));
    /* Place entrances, landmarks and district boards. */
    addArch(JUMP_YARD.entrance.x, JUMP_YARD.entrance.z + 8, 8.6, makeSignMat([{ text: "JUMP YARD", size: 70 }, { text: "SAND RAMPS · BIG AIR · OPEN ENTRY", size: 32 }], { bg: SIGN_ACCENT, fg: SIGN_DARK, border: SIGN_DARK }));
    board(TRENCH.x + 8, TRENCH.z0 + 4, 4.6, 1.5, [{ text: "TUNNEL HILL", size: 62 }, { text: "UNDER IT OR OVER IT", size: 38 }], 0, SIGN_DARK, "#ffd54a");
    addArch(-320, -139.5, 6.8, makeSignMat([{ text: "FOOTHILLS RACEWAY", size: 62 }, { text: "OPEN OVAL · RIDE IN", size: 32 }], { bg: SIGN_ACCENT, fg: SIGN_DARK, border: SIGN_DARK }));
    board(-12, -141, 4.6, 1.6, [{ text: "AMP TOWER", size: 64 }, { text: "OBSERVATION PLAZA", size: 40 }], -0.4, SIGN_DARK, "#ffd54a");
    board(-146, -44, 4.6, 1.6, [{ text: "CLOCK TOWER PARK", size: 56 }, { text: "HERITAGE LANDMARK", size: 38 }], 0.3, SIGN_GREEN);
    board(-270, -274, 4.6, 1.6, [{ text: "CAMPUS HALL", size: 62 }, { text: "FOOTHILLS COLLEGE", size: 40 }], 0.4, SIGN_GREEN);
    board(-334, 334, 4.6, 1.6, [{ text: "AMP STADIUM", size: 62 }, { text: "EVENTS · GATE A", size: 40 }], 0.3, SIGN_GREEN);
    board(334, 270, 4.6, 1.6, [{ text: "BRICK WORKS", size: 62 }, { text: "WORKS DISTRICT", size: 40 }], 0.4, SIGN_GREEN);
    board(78, 82, 4.6, 1.6, [{ text: "MARKET HALL", size: 62 }, { text: "FOOD · CRAFTS · OPEN DAILY", size: 36 }], 0.4, SIGN_GREEN);
    board(270, 84, 4.8, 1.7, [{ text: "ST. AMP HOSPITAL", size: 56 }, { text: "EMERGENCY →", size: 44 }], 0.5, "#a51f1f");
    board(-114, 22, 4.6, 1.6, [{ text: "CIVIC PARK", size: 64 }, { text: "GREEN SPACE", size: 40 }], 0.2, SIGN_GREEN);
    board(46, -300, 4.6, 1.5, [{ text: "MAPLE HEIGHTS", size: 62 }, { text: "RESIDENTIAL", size: 40 }], -0.2, SIGN_GREEN);
    board(-46, 300, 4.6, 1.5, [{ text: "SOUTHBANK", size: 62 }, { text: "HILLS & SUPERBLOCKS", size: 38 }], 0.2, SIGN_GREEN);
    board(-300, -44, 4.6, 1.5, [{ text: "WESTGATE", size: 62 }, { text: "DOWNTOWN WEST", size: 40 }], Math.PI / 2, SIGN_GREEN);
    board(300, 44, 4.6, 1.5, [{ text: "EASTGATE", size: 62 }, { text: "DOWNTOWN EAST", size: 40 }], -Math.PI / 2, SIGN_GREEN);
    board(270, -270, 4.8, 1.6, [{ text: "NEON HEIGHTS", size: 62 }, { text: "TOWERS & NIGHTLIFE", size: 38 }], -0.6, "#160d2c", "#ff5cab");
    board(-270, 462, 4.8, 1.6, [{ text: "LITTLE SAIGON", size: 62 }, { text: "FOOD STREET", size: 40 }], 0.5, "#160d2c", "#23e6ff");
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
        const hx = px - Math.sign(ox) * 4.6;
        batchBox(poleMat, 4.6, 0.1, 0.1, px - Math.sign(ox) * 2.3, base + 5.75, pz);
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
    /* Street names on two corners of every junction, above the signal pole or stop sign. */
    const names = (j: { ix: number; iz: number }, x: number, y: number, z: number): void => {
      for (const g of [...marks.blade(j.iz, x, y, z, "x"), ...marks.blade(GRID_N + j.ix, x, y + 0.36, z, "z")]) queue(signMat, g);
    };
    for (const j of SIGNAL_JUNCTIONS) for (const s of [-1, 1]) names(j, j.x + s * off, terrainHeight(j.x + s * off, j.z + s * off) + 3.5, j.z + s * off);
    for (const j of STOP_JUNCTIONS) {
      /* One for each street that arrives, on its right, facing whoever has to stop. */
      const arms: [boolean, number, number, number, number][] = [
        [vEdgeOpen(j.ix, j.iz), 1, 1, 0, 1],
        [j.iz > 0 && vEdgeOpen(j.ix, j.iz - 1), -1, -1, 0, -1],
        [j.ix > 0 && hEdgeOpen(j.ix - 1, j.iz), -1, 1, -1, 0],
        [hEdgeOpen(j.ix, j.iz), 1, -1, 1, 0],
      ];
      for (const [open, ox, oz, nx, nz] of arms) {
        const px = j.x + ox * off;
        const pz = j.z + oz * off;
        const base = terrainHeight(px, pz);
        const named = ox === oz;
        if (!open && !named) continue;
        batchBox(poleMat, 0.09, named ? 4.3 : 3.2, 0.09, px, base + (named ? 2.15 : 1.6), pz);
        if (open) for (const g of marks.plate("stop", px, base + 2.75, pz, nx, nz)) queue(signMat, g);
        if (named) names(j, px, base + 3.5, pz);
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
          glows.push({ x: px - s * 1.35, y: base + 5.16, z: pz, color: 0xffd9a0, size: 1 });
          pushMark(poolMarks, px - s * 2.2, base + ROAD_TOP + 0.09, pz, 19, 1, 19);
        }
      }
    }
  }
  const sigLampGeo = trackGeo(new T.BoxGeometry(0.17, 0.24, 0.17));
  const sigLampMat = basic(0xffffff);
  const sigLampMesh = new T.InstancedMesh(sigLampGeo, sigLampMat, Math.max(1, sigLamps.length));
  sigLampMesh.frustumCulled = false;
  sigLampMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  sigLampMesh.setColorAt(0, new T.Color(0x201010));
  sigLampMesh.count = 0;
  staticRoot.add(sigLampMesh);
  ownedWorld.push(sigLampMesh);
  const SIG_ON = [new T.Color(0xff3b30), new T.Color(0xffb020), new T.Color(0x2ee65a)];
  const SIG_OFF = [new T.Color(0x3a1512), new T.Color(0x3a2c10), new T.Color(0x103a1c)];
  let lastSignalAt = -1;
  let signalsSay = "";
  /** Only the signals near enough to read are lit and drawn. */
  const SIG_SEEN = high ? 230 : 150;
  const updateSignals = (now: number, px: number, pz: number): void => {
    if (Math.abs(now - lastSignalAt) < 0.05) return;
    lastSignalAt = now;
    /* Sent again only when a light changes or the bike has moved on. */
    let says = `${Math.round(px / 12)},${Math.round(pz / 12)}`;
    for (const j of SIGNAL_JUNCTIONS) says += signalColors(j.ix, j.iz, now).ns[0] + signalColors(j.ix, j.iz, now).ew[0];
    if (says === signalsSay) return;
    signalsSay = says;
    let n = 0;
    for (const L of sigLamps) {
      if (Math.abs(L.x - px) > SIG_SEEN || Math.abs(L.z - pz) > SIG_SEEN) continue;
      const c = signalColors(L.jx, L.jz, now);
      const col = L.head === 0 ? c.ns : c.ew;
      const lit = (col === "red" && L.slot === 0) || (col === "yellow" && L.slot === 1) || (col === "green" && L.slot === 2);
      sigLampMesh.setColorAt(n, lit ? SIG_ON[L.slot] : SIG_OFF[L.slot]);
      sigLampMesh.setMatrixAt(n++, tmpM.makeTranslation(L.x, L.y, L.z));
    }
    sigLampMesh.count = n;
    sendDrawn(sigLampMesh);
  };

  /* ---------------------------------------------------------------- city content (buildings, landmarks, parks, lots) */
  const winLitMarks: Matrix4[] = [];
  const lotRoots: THREE.Group[] = [];
  let PARK_KINDS: readonly string[] = [];
  const parkedList: { x: number; z: number; yaw: number; color: number; variant: number }[] = [];
  const shopSignMats = [
    ["CAFE", "#7a2f28"], ["MARKET", "#1f5a45"], ["BOOKS", "#2c4c74"], ["CYCLES", "#3b3f47"],
    ["HARDWARE", "#6b4a1e"], ["PHARMACY", "#1f5e5e"], ["DINER", "#8a3a2a"], ["LAUNDRY", "#2f5f7a"],
    ["STUDIO", "#4a3a66"], ["GARAGE", "#43372c"], ["BAKERY", "#7a5a1e"], ["OPTICS", "#2a4a5a"],
  ].map(([text, bg]) => makeSignMat([{ text, size: 78 }], { bg, border: "#f4f7fa" }));

  /** A side of a building that looks onto a road, starting from any of the four. */
  const streetFace = (x: number, z: number, w: number, d: number, from: number): { nx: number; nz: number; ry: number } | null => {
    for (let k = 0; k < 4; k++) {
      const f = (from + k) % 4;
      const [nx, nz] = f === 0 ? [1, 0] : f === 1 ? [-1, 0] : f === 2 ? [0, 1] : [0, -1];
      const out = (nx ? w : d) / 2;
      if ([6, 9, 12, 16].some((q) => surfaceAtPoint(x + nx * (out + q), z + nz * (out + q)) === "road")) return { nx, nz, ry: nx ? (nx * Math.PI) / 2 : nz > 0 ? 0 : Math.PI };
    }
    return null;
  };

  const addBuilding = (
    px: number,
    pz: number,
    w: number,
    d: number,
    h: number,
    matIdx: number,
    baseY: number,
    kind: string,
    facing?: 1 | -1,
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
    const wallMat = facadeMats[style][Math.abs(Math.round(paint)) % facadeMats[style].length];
    /* Towers rise from a square podium in one of a few shapes. */
    const form = hash(seed, Math.round(pz), Math.round(px), 757);
    const shape = h > 30 && kind !== "industrial" ? (form < 0.3 ? "cut" : form < 0.5 ? "round" : null) : null;
    const PODIUM = 7.9;
    const plan = shape ? planOf(shape, w * 0.97, d * 0.97) : null;
    const taper = form > 0.2 && form < 0.4 ? 0.84 : 1;
    if (plan) {
      batchFacade(style, paint, w, PODIUM, d, px, y0, pz, layout);
      batchBox(corniceMats[mi % corniceMats.length], w + 0.4, 0.4, d + 0.4, px, y0 + PODIUM + 0.2, pz);
      batchPlan(wallMat, plan, px, y0 + PODIUM, pz, h - PODIUM, { taper });
    } else batchFacade(style, paint, w, h, d, px, y0, pz, layout);
    if (!plan && !homes && kind !== "industrial" && h > 12) {
      /* Relief on the plain ones: stone piers up concrete, a ledge every few floors on brick, slab edges on glass. */
      const ledge = corniceMats[(mi + 1) % corniceMats.length];
      if (style === "concrete") {
        for (const [span, dep, ox] of [[w, d, true], [d, w, false]] as const) {
          const bays = Math.max(1, Math.round(span / 3.3));
          for (let i = 0; i <= bays; i += h > 40 ? 2 : 1)
            for (const s of [-1, 1]) {
              const u = (i / bays - 0.5) * (span - 0.4);
              batchBox(reliefMat, ox ? 0.42 : 0.5, h - 4.4, ox ? 0.5 : 0.42, px + (ox ? u : s * (dep / 2 + 0.1)), y0 + 4.4 + (h - 4.4) / 2, pz + (ox ? s * (dep / 2 + 0.1) : u));
            }
        }
      } else {
        const step = style === "glass" ? 14 : 7;
        for (let y = 4.4 + step; y < h - 4; y += step) batchBox(style === "glass" ? poleMat : ledge, w + 0.44, style === "glass" ? 0.3 : 0.36, d + 0.44, px, y0 + y, pz);
      }
    }
    const lip = homes ? 0.08 : 0.3;
    if (band > 4) batchFacade("shop", paint, w + lip, band, d + lip, px, y0, pz, { floor: band, bay: 4.4 });
    else batchBox(groundBandMats[mi % groundBandMats.length], w + lip, band, d + lip, px, y0 + band / 2, pz);
    if (homes) batchGable(style, paint, roof, w, d, px, y0 + h, pz);
    else if (plan) batchPlan(corniceMats[mi % corniceMats.length], planOf(shape as "cut", w * 1.0, d * 1.0), px, y0 + h, pz, 0.5, { taper: 1 });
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
        if (shape) batchPlan(wallMat, planOf(shape, tw * taper, td * taper), px, ty, pz, th, { taper: t === tiers - 1 ? 0.7 : 1 });
        else batchFacade(style, paint, tw, th, td, px, ty, pz);
        if (!shape) batchBox(corniceMats[(mi + 1) % corniceMats.length], tw + 0.4, 0.34, td + 0.4, px, ty + th + 0.12, pz);
        ty += th;
      }
      batchBox(poleMat, 0.3, 9, 0.3, px, ty + 4.5, pz);
      if (kind !== "industrial") {
        /* Neon: lit corners or rings on the tower, a hanging sign, and a screen on the big ones. */
        const c1 = NEON[Math.floor(pick * 997) % NEON.length];
        const c2 = NEON[(Math.floor(pick * 997) + 2) % NEON.length];
        if (pick < 0.62 && !plan) {
          for (const ex of [-1, 1]) for (const ez of [-1, 1]) if ((ex > 0) === (ez > 0) || h > 50) glow(c1, 0.34, h - 7, 0.34, px + ex * (w / 2 + 0.05), y0 + 4 + h / 2, pz + ez * (d / 2 + 0.05));
        }
        for (let y = h > 60 ? h * 0.35 : h; y <= h; y += h * 0.325) {
          const k = 1 - (1 - taper) * Math.max(0, (y - PODIUM) / (h - PODIUM));
          if (shape) batchPlan(neonMat, planOf(shape, (w * 0.97 + 0.5) * k, (d * 0.97 + 0.5) * k), px, y0 + y - 0.86, pz, 0.32, { color: c2 });
          else glow(c2, w + 0.7, 0.32, d + 0.7, px, y0 + y - 0.7, pz);
        }
        const f = Math.floor(pick * 41) % 4;
        const nx = f === 0 ? 1 : f === 1 ? -1 : 0;
        const nz = f === 2 ? 1 : f === 3 ? -1 : 0;
        const hw = nx ? w / 2 : d / 2;
        const bladeH = Math.min(15, h * 0.42);
        neonCard("blade", Math.floor(pick * 883), 2.3, bladeH * 0.95, 0.35, px + nx * (hw + 1.4) + (nx ? 0 : w * 0.34), y0 + 6.4 + bladeH / 2, pz + nz * (hw + 1.4) + (nx ? d * 0.34 : 0), nx ? 0 : Math.PI / 2);
        neonPool(c1, px + nx * (hw + 3), y0 + 0.2, pz + nz * (hw + 3), 17);
        if (h > 44 && !plan) {
          const sw = Math.min(nx ? d : w, 13) * 0.86;
          neonCard("board", Math.floor(pick * 727), sw, sw / 3.4, 0.3, px + nx * (hw + 0.25), y0 + Math.min(h * 0.55, 32), pz + nz * (hw + 0.25), nx ? (nx * Math.PI) / 2 : nz > 0 ? 0 : Math.PI);
        }
      }
      batchBox(towerCrown, 0.5, 0.5, 0.5, px, ty + 9.2, pz);
      if (kind !== "industrial" && kind !== "campus") {
        const first = streetFace(px, pz, w, d, Math.floor(pick * 577));
        /* The big ones advertise on two sides when both can be seen from a road. */
        const second = first && h > 38 ? streetFace(px, pz, w, d, Math.floor(pick * 577) + 2) : null;
        const sides = first ? (second && second.ry !== first.ry ? [first, second] : [first]) : [];
        for (const [n, f] of sides.entries()) {
          const face = f.nx ? d : w;
          const out = (f.nx ? w : d) / 2 + 0.75;
          const tall = h > 38 && (pick > 0.3) !== (n === 1);
          const aw = tall ? Math.min(face * 0.62, h * 0.24, 13) : Math.min(face * (plan ? 0.6 : 0.92), 21);
          const ay = tall ? Math.max(8 + aw, Math.min(h * 0.4, 30)) : (plan ? 9.4 : 7.4) + aw / 4;
          /* A tower leans in as it goes up, so its screen hangs on arms. */
          if (plan) for (const s of [-0.3, 0.3]) batchBox(poleMat, f.nx ? 3 : 0.24, 0.24, f.nx ? 0.24 : 3, px + f.nx * (out - 1.6) + (f.nx ? 0 : s * aw), y0 + ay, pz + f.nz * (out - 1.6) + (f.nx ? s * aw : 0));
          adScreen(tall, Math.floor(pick * 311) + n, aw, px + f.nx * out, y0 + ay, pz + f.nz * out, f.ry);
          neonPool(NEON[Math.floor(pick * 311) % NEON.length], px + f.nx * (out + 5), y0 + 0.2, pz + f.nz * (out + 5), 20);
        }
      }
    } else if (h > 9) {
      const n = 1 + Math.floor(hash(seed, Math.round(px), Math.round(pz), 61) * 3);
      for (let k = 0; k < n; k++) {
        const ax = px + (hash(seed, k + Math.round(px), Math.round(pz), 62) - 0.5) * w * 0.55;
        const az = pz + (hash(seed, k, Math.round(px + pz), 63) - 0.5) * d * 0.55;
        batchBox(corniceMats[(mi + k) % corniceMats.length], 1.8, 1.0 + hash(seed, k, Math.round(px), 69) * 0.8, 1.5, ax, y0 + h + 0.9, az);
      }
      /* A billboard on legs up on the roof, facing the street. */
      const f = !homes && kind !== "industrial" && pick > 0.45 ? streetFace(px, pz, w, d, Math.floor(pick * 577)) : null;
      if (f) {
        const aw = Math.min((f.nx ? d : w) * 0.9, 12);
        const [ox, oz] = [f.nx * (w / 2 - 0.9), f.nz * (d / 2 - 0.9)];
        adScreen(false, Math.floor(pick * 311), aw, px + ox, y0 + h + 1.7 + aw / 4, pz + oz, f.ry);
        for (const s of [-0.36, 0.36]) batchBox(poleMat, 0.22, 2, 0.22, px + ox + (f.nx ? 0 : s * aw), y0 + h + 0.9, pz + oz + (f.nx ? s * aw : 0));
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
    const front = facing ? (facing > 0 ? 0 : 1) : Math.floor(hash(seed, Math.round(px) * 7, Math.round(pz) * 3, 64) * 4) % 4;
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
        addBuilding(par.x, par.z, par.w, par.d, par.h, par.mat, terrainHeight(par.x, par.z), kind, par.front);
        const g = par.garage;
        if (!g || !par.front) continue;
        /* The garage: its own low roof, a paneled door and a light over it. */
        const gy = terrainHeight(g.x, g.z);
        const face = g.z + par.front * (g.d / 2);
        const paint = par.mat % bldMats.length;
        batchFacade("siding", paint, g.w, 2.9, g.d, g.x, gy, g.z, { base: 0, floor: 9, bay: 30 });
        batchBox(roofMats[paint % roofMats.length], g.w + 0.5, 0.22, g.d + 0.5, g.x, gy + 3, g.z);
        for (let k = 0; k < 4; k++) batchBox(k % 2 ? corniceMats[0] : stoneMat, 2.9, 0.54, 0.08, g.x, gy + 0.32 + k * 0.56, face + par.front * 0.04);
        batchBox(lampMat, 0.3, 0.18, 0.14, g.x, gy + 2.62, face + par.front * 0.1);
        neonPool(0xffd9a0, g.x, gy + 0.2, face + par.front * 2.4, 7);
      }
      for (const q of plan.drives ?? []) batchBox(walkMat, q.w, 0.06, q.d, q.x, terrainHeight(q.x, q.z) + 0.05, q.z);
      if (kind === "homes") for (const c of plan.parkedCars) parkedList.push({ x: c.x, z: c.z, yaw: c.yaw, color: c.color, variant: c.variant });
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
      for (const [fx, fz] of [[-114.5, 77.5], [50.5, 77.5], [-114.5, 242.5], [50.5, 242.5]] as [number, number][]) {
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
          : wide ? pickKind(r, [[0.24, "liveoak"], [0.4, "oak"], [0.54, "madrone"], [0.68, "redwood"], [0.8, "fir"], [0.9, "cypress"]], "elm")
          : plan.kind === "homes" ? pickKind(r, [[0.32, "oak"], [0.52, "elm"], [0.66, "madrone"], [0.78, "liveoak"], [0.9, "cypress"]], "pine")
          : pickKind(r, [[0.48, "elm"], [0.72, "oak"], [0.86, "liveoak"]], "cypress");
        plantTree(kind, t.x, t.z, t.scale * 1.12);
      }
    }
  }

  for (const p of [...PLAZA_PALMS, ...streetPalms()]) plantTree("palm", p.x, p.z, 0.85 + hash(seed, Math.round(p.x), Math.round(p.z), 60) * 0.35);

  /* ---------------------------------------------------------------- flush merged structure, build instanced layers */
  const instanced = (list: Matrix4[], mat: Mat, geo: THREE.BufferGeometry = unitBox, order = 0, colors?: number[]): THREE.InstancedMesh[] => {
    const bySector = new Map<number, number[]>();
    const small = list.length * ((geo.index ?? geo.attributes.position).count / 3) < 20_000;
    list.forEach((m, i) => {
      const key = small ? 0 : sectorOf(m.elements[12], m.elements[14]);
      const at = bySector.get(key);
      if (at) at.push(i);
      else bySector.set(key, [i]);
    });
    return [...bySector.values()].map((at) => {
      const im = new T.InstancedMesh(geo, mat, at.length);
      at.forEach((from, i) => {
        im.setMatrixAt(i, list[from]);
        if (colors) im.setColorAt(i, neonColor.setHex(colors[from]));
      });
      im.computeBoundingSphere();
      im.renderOrder = order;
      inSector(im, im.boundingSphere);
      staticRoot.add(im);
      ownedWorld.push(im);
      return im;
    });
  };

  let leader: { x: number; y: number; z: number } | null = null;
  /* Parked cars in the surface lots use the same bodies as traffic. */
  {
    const KINDS: CarVariant[] = ["sedan", "suv", "van", "ambulance", "sports", "pickup", "truck"];
    const rust = [0x6e3b22, 0x4d5a5e, 0x7a6a3a, 0x3d4a3a, 0x8a4a2a, 0x55433c].map((c) => new T.Color(c));
    /* One batch per block, so the parked cars behind the rider or far off cost nothing. */
    const BLOCK = 128;
    const lots = new Map<string, { x: number; z: number; put: ((lot: ReturnType<typeof carKit.fleet>) => void)[] }>();
    const at = (x: number, z: number) => {
      const [i, j] = [Math.floor(x / BLOCK), Math.floor(z / BLOCK)];
      const key = `${i},${j}`;
      const found = lots.get(key) ?? { x: (i + 0.5) * BLOCK, z: (j + 0.5) * BLOCK, put: [] };
      lots.set(key, found);
      return found.put;
    };
    PARK_KINDS = KINDS;
    parkedList.forEach((c, i) =>
      at(c.x, c.z).push((lot) => lot.add(
        { variant: KINDS[c.variant % 7] === "ambulance" ? "van" : KINDS[c.variant % 7], x: c.x, y: terrainHeight(c.x, c.z) + 0.075, z: c.z, yaw: c.yaw, pitch: 0, paint: PARK_COLORS[(c.color + i * 5) % PARK_COLORS.length], spin: i },
        null,
        true,
      )),
    );
    wrecks.forEach((w, i) => at(w.x, w.z).push((lot) => lot.add({ variant: w.variant, x: w.x, y: w.y, z: w.z, yaw: w.yaw, pitch: 0, paint: rust[i % rust.length], spin: i }, null, i % 3 === 0)));
    for (const q of lots.values()) {
      const group = new T.Group();
      staticRoot.add(group);
      lotRoots.push(group);
      const lot = carKit.fleet(group, q.put.length, false, true);
      lot.begin();
      for (const put of q.put) put(lot);
      lot.end();
      sectors.push({ mesh: group, x: q.x, z: q.z, r: BLOCK * 0.71, near: high ? 240 * further() : 160, box: [q.x - 20, q.x + 20, q.z - 20, q.z + 20] });
    }
  }

  /* Merge every queued static box, then bake instanced windows, trees and road marks. */
  flush(bins, staticRoot);
  flush(ribbonBins, staticRoot);
  instanced(winLitMarks, winLitMat, unitBox);
  const forest: { kind: TreeKind; bark: THREE.InstancedMesh[]; leaves: THREE.InstancedMesh[] }[] = [];
  for (const k of TREE_KINDS) {
    if (!treeMarks[k].length) continue;
    forest.push({
      kind: k,
      bark: instanced(treeMarks[k], treeKit.bark, treeKit.parts[k].bark),
      leaves: instanced(treeMarks[k], treeKit.leaves, treeKit.parts[k].leaves),
    });
  }
  /* Past that distance each block's trees turn into their own pictures. Both share one list of places, so a felled tree is gone from both. */
  {
    const far = treeKit.pictures(Object.fromEntries(forest.map((f) => [f.kind, { bark: treeKit.parts[f.kind].bark, leaves: [treeKit.parts[f.kind].leaves] }])) as Record<TreeKind, { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry[] }>);
    tone(far.mat, 0xffffff, null, 0.3);
    for (const f of forest)
      for (const near of f.leaves) {
        const im = new T.InstancedMesh(far.cards[f.kind], far.mat, near.count);
        im.instanceMatrix = near.instanceMatrix;
        im.boundingSphere = near.boundingSphere!.clone();
        inSector(im, im.boundingSphere);
        sectors[sectors.length - 1].past = nearOf(treeKit.leaves);
        staticRoot.add(im);
        ownedWorld.push(im);
      }
  }
  const flat = trackGeo(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const softMat = basic(0x000000, { map: surfaces.soft, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  instanced(shadeMarks, softMat, flat, 1);
  const poolMat = basic(0x6b5836, { map: surfaces.soft, transparent: true, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const night = new T.Group();
  for (const m of holos) night.add(m);
  staticRoot.add(night);
  nightOnly.push(night);
  for (const im of instanced(poolMarks, poolMat, flat, 2)) night.add(im);
  const neonPoolMat = basic(0x8a8a8a, { map: surfaces.soft, transparent: true, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  for (const im of instanced(neonPools.map((q) => q.at), neonPoolMat, flat, 2, neonPools.map((q) => q.color))) night.add(im);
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
  const traffic: TrafficHandle = createTraffic({ T, unitBox, lambert, basic, trackGeo, cars: carKit.fleet(worldRoot, 72, true), wreck: carKit.wreck, wreckRoot: worldRoot }, opts.trafficSeed ?? seed);
  const minimapCache: MinimapData = minimapData();

  /* ---------------------------------------------------------------- streamed local detail with fast-ride look-ahead */
  interface DetailChunk {
    root: THREE.Group;
    meshes: THREE.InstancedMesh[];
    /** Its street props: which one, and its place in the shared batch. */
    props: { id: string; at: number }[];
  }
  const detailChunks = new Map<number, DetailChunk>();
  const chunksRoot = new T.Group();
  worldRoot.add(chunksRoot);
  const tuftGeo = trackGeo(buildTuft(T));
  const furniture = buildFurniture(T).map(trackGeo);
  /* Everything on the sidewalk that can be knocked over, in one batch: a single draw however many
     kinds and blocks there are, and it skips whatever is out of view. */
  const street = new T.BatchedMesh(4096, furniture.reduce((n, g) => n + g.attributes.position.count, 0), furniture.reduce((n, g) => n + (g.index?.count ?? 0), 0), clutterMat);
  street.sortObjects = false;
  street.frustumCulled = false;
  chunksRoot.add(street);
  ownedWorld.push(street);
  const propGeo = furniture.map((g) => street.addGeometry(g));
  /** Where each standing prop is drawn, so one can be taken away when it is hit. */
  const standing = new Map<string, number>();
  mendProps();
  const breakProp = (p: StreetProp) => {
    p.broken = true;
    const at = standing.get(p.id);
    if (at !== undefined) {
      street.deleteInstance(at);
      standing.delete(p.id);
    }
    return { geo: furniture[PROP_KINDS.indexOf(p.kind)], mat: clutterMat };
  };
  const buildDetail = (bx: number, bz: number): DetailChunk => {
    const root = new T.Group();
    chunksRoot.add(root);
    const wx0 = CITY_LINES[bx];
    const wz0 = CITY_LINES[bz];
    const meshes: THREE.InstancedMesh[] = [];
    const tuftMarks: Matrix4[] = [];
    const blockKind = blockPlan(bx, bz).kind;
    const pavedBlock = blockKind === "core" || blockKind === "mid";
    for (let i = 0; i < (high ? 64 : 24); i++) {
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
    tufts.computeBoundingSphere();
    root.add(tufts);
    meshes.push(tufts);
    const col = new T.Color();
    const props = propsOf(bx, bz)
      .filter((q) => !q.broken)
      .map((q) => {
        const at = street.addInstance(propGeo[PROP_KINDS.indexOf(q.kind)]);
        dummy.position.set(q.x, q.y, q.z);
        dummy.rotation.set(0, q.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        street.setMatrixAt(at, dummy.matrix);
        street.setColorAt(at, col.setHex(q.color));
        standing.set(q.id, at);
        return { id: q.id, at };
      });
    return { root, meshes, props };
  };
  let streamCx = 9999;
  let streamCz = 9999;
  /** Blocks waiting to be furnished, one a frame. Crossing a street needs up to seven at once,
      and building them together was a visible stall in the middle of every junction. */
  const waiting: { key: number; bx: number; bz: number; d: number }[] = [];
  const furnish = (all = false): void => {
    do {
      const next = waiting.shift();
      if (!next) return;
      if (!detailChunks.has(next.key)) detailChunks.set(next.key, buildDetail(next.bx, next.bz));
    } while (all);
  };
  const detailR = high ? DETAIL_RADIUS : 2;
  const ensureDetail = (cx: number, cz: number): void => {
    if (cx === streamCx && cz === streamCz) return;
    streamCx = cx;
    streamCz = cz;
    const want = new Set<number>();
    waiting.length = 0;
    for (let dbx = -detailR; dbx <= detailR; dbx++) {
      for (let dbz = -detailR; dbz <= detailR; dbz++) {
        const bx = cx + dbx;
        const bz = cz + dbz;
        if (bx < 0 || bx >= BLOCKS || bz < 0 || bz >= BLOCKS) continue;
        const key = bx * 100 + bz;
        want.add(key);
        if (!detailChunks.has(key)) waiting.push({ key, bx, bz, d: Math.hypot(dbx, dbz) });
      }
    }
    waiting.sort((a, b) => a.d - b.d);
    for (const [key, c] of detailChunks) {
      if (want.has(key)) continue;
      chunksRoot.remove(c.root);
      for (const m of c.meshes) m.dispose();
      for (const q of c.props)
        if (standing.get(q.id) === q.at) {
          street.deleteInstance(q.at);
          standing.delete(q.id);
        }
      c.root.clear();
      detailChunks.delete(key);
    }
  };
  ensureDetail(clamp(blockIndex(SPAWN.x), 0, BLOCKS - 1), clamp(blockIndex(SPAWN.z), 0, BLOCKS - 1));
  furnish(true);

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

  const trains = createTrains(T, worldRoot, trackGeo, {
    shell: tone(standard(0x8a8f98, 0.6, 0.06), 0xb8b6b0, null, AFTER_DARK * 0.4),
    dark: tone(standard(0x343a43, 0.42, 0.5), 0x343a43, null, AFTER_DARK),
    window: winLitMat,
    neon: neonMat,
  });
  const aircraft = createAircraft(T, worldRoot, trackGeo);
  let airGap = { plane: Infinity, heli: Infinity };
  let lightClock = 1;
  const update = (px: number, pz: number, now: number, py = 0, eye?: Eye): void => {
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
    stepSkyline(now);
    const pbx = clamp(blockIndex(px), 0, BLOCKS - 1);
    const pbz = clamp(blockIndex(pz), 0, BLOCKS - 1);
    const sp = Math.hypot(vxS, vzS);
    const look = Math.min(175, sp * 1.5);
    const lx = sp > 0.5 ? px + (vxS / sp) * look : px;
    const lz = sp > 0.5 ? pz + (vzS / sp) * look : pz;
    const tbx = clamp(blockIndex(lx), 0, BLOCKS - 1);
    const tbz = clamp(blockIndex(lz), 0, BLOCKS - 1);
    ensureDetail(clamp(tbx, pbx - 2, pbx + 2), clamp(tbz, pbz - 2, pbz + 2));
    furnish();
    const reach = (scene.fog as THREE.Fog | null)?.far ?? 430;
    /* Only what is near enough, and not behind other buildings. */
    sight.step(dt, eye ?? { x: px, y: py + 2.5, z: pz }, reach);
    for (const q of sectors) q.mesh.visible = Math.hypot(q.x - px, q.z - pz) - q.r < Math.min(reach, q.near) && (q.past === undefined || Math.hypot(q.x - px, q.z - pz) - q.r >= q.past) && sight.any(...q.box);
    traffic.step(now, px, pz, py);
    cityTime.value = now;
    trains.step(dt);
    airGap = aircraft.step(dt, now, leader?.x ?? px, leader?.y ?? py, leader?.z ?? pz, { x: px, y: py, z: pz });
    lightClock += dt;
    if (lightClock > 0.25) {
      lightClock = 0;
      const best = neonPools
        .map((q, i) => ({ i, y: q.at.elements[13], d: Math.hypot(q.at.elements[12] - px, q.at.elements[14] - pz) }))
        .filter((q) => q.d < 46 && Math.abs(q.y - py) < 3)
        .sort((a, b) => a.d - b.d)
        .slice(0, cityLights.length)
        .map((q) => q.i);
      for (const l of cityLights) if (!best.includes(l.at) && l.light.intensity < 0.5) l.at = best.find((i) => !cityLights.some((o) => o.at === i)) ?? -1;
      for (const l of cityLights) l.light.userData.want = best.includes(l.at) ? 15 : 0;
    }
    for (const l of cityLights) {
      l.light.intensity += ((l.light.userData.want ?? 0) - l.light.intensity) * Math.min(1, dt * 5);
      if (l.at < 0) continue;
      const q = neonPools[l.at];
      l.light.position.set(q.at.elements[12], q.at.elements[13] + 3.4, q.at.elements[14]);
      l.light.color.copy(lightAim.setHex(q.color));
    }
    for (const m of holos) m.rotation.y += dt * 0.35;
    updateSignals(now, px, pz);
  };

  /** Gold rush reaches the parked cars too: hit one and it is gone, body and all, until the map loads again. */
  const crushed: { box: { hx: number }; hx: number }[] = [];
  const smashParked = (x: number, z: number): { x: number; y: number; z: number } | null => {
    const car = parkedList.find((c) => Math.abs(c.x - x) < 1.6 && Math.abs(c.z - z) < 2.8);
    if (!car) return null;
    parkedList.splice(parkedList.indexOf(car), 1);
    const m = new T.Matrix4();
    for (const group of lotRoots)
      for (const im of group.children as THREE.InstancedMesh[])
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m);
          if (Math.abs(m.elements[12] - car.x) > 1.25 || Math.abs(m.elements[14] - car.z) > 2.6) continue;
          im.setMatrixAt(i, m.scale(new T.Vector3(0, 0, 0)));
          im.instanceMatrix.needsUpdate = true;
        }
    const [bx, bz] = [blockIndex(car.x), blockIndex(car.z)];
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        for (const box of blockPlan(bx + i, bz + j).colliders)
          if (Math.abs(box.x - car.x) < 0.01 && Math.abs(box.z - car.z) < 0.01 && box.hx > 0) {
            crushed.push({ box, hx: box.hx });
            box.hx = -99;
          }
    return { x: car.x, y: terrainHeight(car.x, car.z), z: car.z };
  };

  const sampleMinimap = (_px: number, _pz: number, _radius: number): MinimapData => minimapCache;

  applyDaylight("day");

  const stumps: { o: Obstacle; h: number | undefined }[] = [];
  const fellTree = (o: Obstacle): FelledTree | null => {
    if (stumps.some((q) => q.o === o)) return null;
    const m = new T.Matrix4();
    for (const f of forest) {
      let found: Matrix4 | null = null;
      for (const im of [...f.bark, ...f.leaves].flatMap((q) => [q, ...(q.children as THREE.InstancedMesh[])]))
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m);
          if (Math.hypot(m.elements[12] - o.x, m.elements[14] - o.z) > 0.12) continue;
          if (m.elements[0] === 0 && m.elements[2] === 0) continue;
          found ??= m.clone();
          im.setMatrixAt(i, m.scale(new T.Vector3(0, 0, 0)));
          im.instanceMatrix.needsUpdate = true;
        }
      if (!found) continue;
      /* Only the stump is left to hit. */
      stumps.push({ o, h: o.h });
      o.h = 0.4;
      return { matrix: found, bark: treeKit.parts[f.kind].bark, leaves: treeKit.parts[f.kind].leaves, barkMat: treeKit.bark, leafMat: treeKit.leaves };
    }
    return null;
  };

  const dispose = (): void => {
    for (const q of stumps) q.o.h = q.h;
    for (const q of crushed) q.box.hx = q.hx;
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
    bounds: { minX: -HILLS_TO, maxX: HILLS_TO, minZ: -HILLS_TO, maxZ: HILLS_TO },
    ramps: RAMPS,
    get obstacles(): Obstacle[] {
      return allObstacles();
    },
    update,
    collides: collidesFn,
    inWater: inWaterFn,
    outOfBounds: outOfBoundsFn,
    roofAt,
    roadNear,
    knock: (id) => traffic.knock(id),
    ram: (...hit) => traffic.ram(...hit),
    fellTree,
    propAt: propHit,
    seatsNear: benchesNear,
    breakProp,
    setGold: (on) => {
      carKit.setGold(on);
    },
    smash: (id, px, pz) => traffic.smash(id, px, pz),
    smashParked,
    parkedNear: (x, z) =>
      parkedList
        .filter((c) => Math.abs(c.x - x) < 6 && Math.abs(c.z - z) < 6)
        .map((c) => ({ key: `p${c.x},${c.z}`, variant: PARK_KINDS[c.variant % 7], x: c.x, y: terrainHeight(c.x, c.z) + 0.075, z: c.z, ax: Math.cos(c.yaw), az: -Math.sin(c.yaw) })),
    beam: (id) => traffic.beam(id),
    glows,
    inTunnel,
    trainGap: (x, z) => trains.gap(x, z),
    aircraft: () => airGap,
    holdTraffic: (on) => traffic.hold(on),
    crowd: (list, lead) => {
      traffic.crowd(list);
      leader = lead;
    },
    share: () => [...trains.share(), ...traffic.share()],
    follow: (words, age) => {
      const n = trains.share().length;
      if (words) trains.follow(words.slice(0, n), age);
      traffic.follow(words && words.slice(n), age);
    },
    heightAt: heightAtFn,
    surfaceAt: surfaceAtFn,
    sampleMinimap,
    obstaclesNear,
    trafficNear: (x, z, r) => traffic.near(x, z, r),
    setTrafficDensity: (scale) => traffic.setDensity(scale),
    bringTraffic: (x, z, n) => traffic.bring(x, z, n),
    setDaylight: (time: TimeOfDay, rain?: boolean) => {
      applyDaylight(time, rain);
    },
    districtAt,
    dispose,
  };
}

/** Street furniture: litter bin, planter with a shrub, bench. Vertex colors tint the instance. */
function buildFurniture(T: typeof import("three")): THREE.BufferGeometry[] {
  /** Shape, place and color of each part; a last number above 1 makes that part glow. */
  const piece = (parts: [THREE.BufferGeometry, number, number, number, number, number?][]): THREE.BufferGeometry => {
    const col = new T.Color();
    const list = parts.map(([src, x, y, z, hex, glow = 1]) => {
      const g = src.index ? src.toNonIndexed() : src;
      if (g !== src) src.dispose();
      g.translate(x, y, z);
      col.setHex(hex).multiplyScalar(glow);
      const n = g.attributes.position.count;
      g.setAttribute("color", new T.Float32BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [col.r, col.g, col.b][i % 3]), 3));
      return g;
    });
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    return merged ?? new T.BoxGeometry(0.5, 0.5, 0.5);
  };
  const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);
  const can = (top: number, foot: number, h: number, seg: number) => new T.CylinderGeometry(top, foot, h, seg);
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
    piece([
      [can(0.13, 0.15, 0.5, 10), 0, 0.29, 0, 0xd2362a],
      [can(0.19, 0.19, 0.06, 10), 0, 0.03, 0, 0xb52c22],
      [can(0.16, 0.16, 0.05, 10), 0, 0.55, 0, 0xe8e2d2],
      [new T.SphereGeometry(0.135, 10, 6), 0, 0.58, 0, 0xd2362a],
      [can(0.05, 0.05, 0.12, 6), 0, 0.74, 0, 0xe8e2d2],
      [can(0.075, 0.075, 0.44, 8).rotateZ(Math.PI / 2), 0, 0.42, 0, 0xe8e2d2],
      [can(0.085, 0.085, 0.2, 8).rotateX(Math.PI / 2), 0, 0.38, -0.12, 0xe8e2d2],
    ]),
    piece([
      [can(0.035, 0.035, 1.05, 8), 0, 0.52, 0, 0x8d969e],
      [box(0.2, 0.3, 0.14), 0, 1.18, 0, 0xffffff],
      [can(0.1, 0.1, 0.14, 10).rotateX(Math.PI / 2), 0, 1.33, 0, 0xffffff],
      [box(0.13, 0.08, 0.16), 0, 1.3, 0, 0x9ff0ff],
    ]),
    piece([
      [box(0.52, 0.86, 0.44), 0, 0.55, 0, 0xffffff],
      [box(0.42, 0.42, 0.46), 0, 0.72, 0, 0xcfe6f2],
      [box(0.56, 0.05, 0.48), 0, 1, 0, 0x2a2d31],
      ...[-0.2, 0.2].map((x): [THREE.BufferGeometry, number, number, number, number] => [box(0.06, 0.14, 0.4), x, 0.07, 0, 0x2a2d31]),
    ]),
    piece([
      [box(0.09, 1.02, 0.09), 0, 0.51, 0, 0x8a6238],
      [box(0.22, 0.18, 0.46), 0, 1.06, 0, 0xe8e2d2],
      [can(0.11, 0.11, 0.46, 12).rotateX(Math.PI / 2), 0, 1.15, 0, 0xe8e2d2],
      [box(0.02, 0.16, 0.05), 0.12, 1.24, 0.08, 0xd2362a],
    ]),
    piece([
      ...Array.from({ length: 11 }, (_, i): [THREE.BufferGeometry, number, number, number, number] => [box(0.13, 0.94, 0.025), -1.1 + i * 0.22, 0.53, 0.03, 0xffffff]),
      ...[0.3, 0.82].map((y): [THREE.BufferGeometry, number, number, number, number] => [box(2.42, 0.08, 0.05), 0, y, 0, 0xd8d8d8]),
      [box(0.1, 1.1, 0.1), -1.2, 0.55, 0, 0xf2f2f2],
    ]),
    piece([
      [can(0.05, 0.075, 3.1, 8), 0, 1.55, 0, 0x2a3038],
      [can(0.13, 0.16, 0.3, 10), 0, 0.15, 0, 0x2a3038],
      [can(0.17, 0.11, 0.38, 8), 0, 3.28, 0, 0xffe2a0, 3.2],
      [new T.ConeGeometry(0.23, 0.2, 8), 0, 3.56, 0, 0x2a3038],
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
