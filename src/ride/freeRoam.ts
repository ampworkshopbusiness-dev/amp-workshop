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
import { createTraffic, signalColors, type TrafficHandle } from "./city/traffic";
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
  const fogDay = { color: 0x8fb2d2, near: 160, far: 415 };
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

  const groundMat = lambert(0xffffff, { vertexColors: true });
  const roadMat = standard(0x262c35, 0.86, 0.0, { side: T.DoubleSide });
  const fwyMat = standard(0x2b3340, 0.8, 0.02, { side: T.DoubleSide });
  const fwyDark = standard(0x1b212a, 0.9, 0.0, { side: T.DoubleSide });
  const walkMat = standard(0x3d444f, 0.8, 0.0, { side: T.DoubleSide });
  const curbMat = standard(0x535c69, 0.72, 0.02);
  const barrierMat = standard(0x8a8f98, 0.6, 0.06);
  /* 3D guard rails: grey posts, light steel beams and a bright top tube. */
  const railPostMat = standard(0x39414c, 0.48, 0.45);
  const railBeamMat = standard(0x9ba4af, 0.3, 0.6);
  const railCapMat = standard(0xc9d1db, 0.22, 0.65);
  const poleMat = standard(0x343a43, 0.42, 0.5);
  const paintMat = basic(0xd5dbe4);
  const yellowMat = basic(0xe8c14a);
  const headSignMat = lambert(0x1d2a22);
  const lampMat = basic(0xfff0cc);
  const towerCrown = basic(opts.accent);
  const trackRedMat = basic(0xc23a30);
  const trackWhiteMat = basic(0xe9e7df);

  /* Facades, trims and storefront finishes. */
  const bldMats = [
    0x2a303a, 0x333a46, 0x232932, 0x3a414d, 0x2e3642, 0x3d3540,
    0x5a3a32, 0x6b4a3a, 0x4a5a6e, 0x384a5e, 0x7a6a52, 0x545c66,
  ].map((c) => standard(c, 0.66, 0.1));
  const groundBandMats = [0x1d222a, 0x2a2f37, 0x3a3530, 0x26303a].map((c) => standard(c, 0.5, 0.18));
  const corniceMats = [0x4a525c, 0x5c5348, 0x3a434e].map((c) => standard(c, 0.7, 0.06));
  const awningMats = [0x9a3b34, 0x2f6b58, 0xb08a2e, 0x35557f, 0x7a3a5e].map((c) => standard(c, 0.5, 0.02));
  const doorMat = standard(0x141a22, 0.36, 0.35);
  const winMat = standard(0x445a72, 0.09, 0.4, { emissive: 0x1b2837, emissiveIntensity: 0.6 });
  const winLitMat = basic(opts.accent);
  const brickMat = lambert(0x7a3d30);
  const stoneMat = lambert(0x9a927f);
  const copperMat = lambert(0x3f7a66);
  const hospitalMat = lambert(0xc9ced6);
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
  const fieldMat = lambert(0x1f4a35);
  const sandMat = lambert(0xb59a6b, { side: T.DoubleSide, flatShading: true });
  const sandSmoothMat = lambert(0xbca274);
  const rampMat = lambert(0xcaa672, { side: T.DoubleSide, flatShading: true });
  const lipMat = lambert(0x6b4a2a);
  const rockMat = lambert(0x7d7568, { flatShading: true });
  const tuftMat = lambert(0x2f5a3a, { flatShading: true });
  const trunkMat = lambert(0x3c2f24);
  const leafMats = [0x214534, 0x2a5238, 0x1c3b2c, 0x31553a, 0x3a5a2c, 0x274a3e].map((c) =>
    lambert(c, { side: T.DoubleSide, flatShading: true }),
  );
  const asphaltMat = lambert(0x1e232a);
  const fencePanelMat = lambert(0x707c8a, { transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false });
  const backdropMat = lambert(0xffffff);
  const skylineMat = lambert(0x1a2533, { fog: false });
  const cloudMat = basic(0xffffff, { transparent: true, opacity: 0.2, depthWrite: false, fog: false });
  const parkBodyMat = standard(0xffffff, 0.25, 0.5);
  const parkGlassMat = standard(0x0c1622, 0.06, 0.32, { emissive: 0x0b1522, emissiveIntensity: 0.5 });
  const parkTireMat = lambert(0x12161c);
  const clutterMat = lambert(0xffffff);
  const PARK_COLORS = [0xa8352b, 0x2c5d8a, 0xc3c8cf, 0xb9962f, 0x2f7365, 0x454a52, 0x66508a, 0xd9d6cf, 0x8a3a2a, 0x3b4a5c].map(
    (c) => new T.Color(c),
  );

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
    const list = bins.get(mat);
    if (list) list.push(g);
    else bins.set(mat, [g]);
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
  const skyRoot = new T.Group();
  worldRoot.add(skyRoot);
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
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 topColor; uniform vec3 midColor; uniform vec3 horizonColor; uniform vec3 glowColor;
        void main(){
          float h = clamp(vDir.y, -0.15, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.16, h));
          col = mix(col, midColor * 1.06, smoothstep(0.10, 0.34, h));
          col = mix(col, topColor, smoothstep(0.26, 0.86, h));
          float side = max(0.0, vDir.x * 0.75 + vDir.z * 0.35);
          float glow = pow(max(0.0, 1.0 - abs(h) * 5.5), 2.2) * (0.22 + 0.78 * side);
          col = mix(col, glowColor, clamp(glow * 0.6, 0.0, 0.6));
          col *= 1.0 - 0.12 * smoothstep(0.55, 1.0, h);
          gl_FragColor = vec4(col, 1.0);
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
    const far = addMesh(skyRoot, farGeo, lambert(0x101713, { fog: false }), 0, -0.34, 0);
    far.renderOrder = -7;

    /* Distant hills ring, visible through the light fog. */
    const hillGeos = [
      trackGeo(new T.ConeGeometry(48, 34, 5, 1)),
      trackGeo(new T.ConeGeometry(66, 48, 6, 1)),
      trackGeo(new T.ConeGeometry(38, 26, 5, 1)),
    ];
    const hillMats = [0x1b2a33, 0x20313a, 0x16242d, 0x243640].map((c) => lambert(c, { fog: false }));
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + hash(seed, i, 1, 91) * 0.22;
      const r = 285 + hash(seed, i, 2, 92) * 90;
      const h = hillGeos[Math.floor(hash(seed, i, 4, 93) * hillGeos.length) % hillGeos.length];
      const hill = addMesh(skyRoot, h, hillMats[i % hillMats.length]);
      const sc = 1.0 + hash(seed, i, 5, 94) * 0.85;
      hill.scale.set(sc * 1.15, sc * (0.75 + hash(seed, i, 6, 95) * 0.7), sc);
      hill.position.set(Math.cos(a) * r, 3, Math.sin(a) * r);
      hill.rotation.y = hash(seed, i, 7, 96) * Math.PI;
    }
    /* Far skyline ring: a taller cluster toward the east and south so the city reads from afar. */
    {
      const n = 130;
      const skyline = new T.InstancedMesh(unitBox, skylineMat, n);
      skyline.frustumCulled = false;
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
    /* Soft cloud banks for the day look. */
    const cloudGeo = trackGeo(new T.SphereGeometry(11, 12, 7));
    const clouds = new T.Group();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + hash(seed, i, 20, 121) * 0.4;
      const r = 235 + hash(seed, i, 21, 122) * 60;
      const cloud = addMesh(clouds, cloudGeo, cloudMat);
      cloud.position.set(Math.cos(a) * r, 145 + hash(seed, i, 22, 123) * 55, Math.sin(a) * r);
      cloud.scale.set(1.1 + hash(seed, i, 23, 124) * 0.9, 0.3 + hash(seed, i, 24, 125) * 0.15, 0.7 + hash(seed, i, 25, 126) * 0.4);
      cloud.rotation.y = hash(seed, i, 26, 127) * Math.PI;
    }
    clouds.visible = false;
    skyRoot.add(clouds);

    applyDaylight = (day: boolean) => {
      skyMat.uniforms.topColor.value.setHex(day ? 0x1f5cae : 0x060d1c);
      skyMat.uniforms.midColor.value.setHex(day ? 0x6aa3de : 0x142238);
      skyMat.uniforms.horizonColor.value.setHex(day ? 0xd8e6f0 : 0x4a5568);
      skyMat.uniforms.glowColor.value.setHex(day ? 0xfff6d8 : 0xd9a066);
      stars.visible = !day;
      moon.visible = !day;
      clouds.visible = day;
      skylineMat.color.setHex(day ? 0x486583 : 0x18222f);
      fillLight.intensity = day ? 0.5 : 0.38;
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
    const base = new T.Color(0x1b2820);
    const hill = new T.Color(0x34472f);
    const cc = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h - 0.06);
      cc.copy(base).lerp(hill, clamp(h / 4.5, 0, 1) * 0.85);
      const n = (hash(seed, Math.round(x * 0.05), Math.round(z * 0.05), 77) - 0.5) * 0.03;
      cols[i * 3] = clamp(cc.r + n, 0, 1);
      cols[i * 3 + 1] = clamp(cc.g + n, 0, 1);
      cols[i * 3 + 2] = clamp(cc.b + n, 0, 1);
    }
    tg.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
    tg.computeVertexNormals();
    addMesh(staticRoot, tg, groundMat);
  }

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
    const FACADE = [0x2b3344, 0x394356, 0x4b4640, 0x5a4238, 0x33424f, 0x6a6258, 0x28324a, 0x7a6d5e];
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
          bd.push({ x: gx0 + (hash(seed, gx, gz, 707) - 0.5) * 6, z: gz0 + (hash(seed, gx, gz, 708) - 0.5) * 6, w, d, h: hh, c: FACADE[Math.floor(r1 * 17) % FACADE.length] });
        } else if (r1 < 0.93) {
          bdTrees.push({ x: gx0 + (hash(seed, gx, gz, 709) - 0.5) * 10, z: gz0 + (hash(seed, gx, gz, 710) - 0.5) * 10, s: 0.8 + hash(seed, gx, gz, 711) * 0.9 });
        }
      }
    }
    const bdMesh = new T.InstancedMesh(unitBox, backdropMat, Math.max(1, bd.length));
    bdMesh.frustumCulled = false;
    const col = new T.Color();
    for (let i = 0; i < bd.length; i++) {
      const b = bd[i];
      dummy.position.set(b.x, terrainHeight(b.x, b.z) + b.h / 2 - 0.3, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      bdMesh.setMatrixAt(i, dummy.matrix);
      bdMesh.setColorAt(i, col.setHex(b.c));
    }
    bdMesh.count = bd.length;
    bdMesh.instanceMatrix.needsUpdate = true;
    if (bdMesh.instanceColor) bdMesh.instanceColor.needsUpdate = true;
    staticRoot.add(bdMesh);
    ownedWorld.push(bdMesh);
    /* Backdrop tree line + roofs. */
    const bdCone = trackGeo(new T.ConeGeometry(2.4, 6.0, 6));
    const bdTreeMesh = new T.InstancedMesh(bdCone, leafMats[2], Math.max(1, bdTrees.length));
    bdTreeMesh.frustumCulled = false;
    for (let i = 0; i < bdTrees.length; i++) {
      const t = bdTrees[i];
      dummy.position.set(t.x, terrainHeight(t.x, t.z) + 3.0 * t.s, t.z);
      dummy.rotation.set(0, t.x * 0.1, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      bdTreeMesh.setMatrixAt(i, dummy.matrix);
    }
    bdTreeMesh.count = bdTrees.length;
    bdTreeMesh.instanceMatrix.needsUpdate = true;
    staticRoot.add(bdTreeMesh);
    ownedWorld.push(bdTreeMesh);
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
    for (let s = a0 + 4; s < a1 - 2; s += 8) {
      const x = horiz ? s : fixed;
      const z = horiz ? fixed : s;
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
            pushMark(paintMarks, x + sx * (ROAD_HALF + 1.35), gy, z + k * 1.15, 0.55, 0.02, 0.58);
          }
        }
        const vOpen = sx > 0 ? vEdgeOpen(ix, iz) : vEdgeOpen(ix, iz - 1);
        if (vOpen) {
          for (let k = -3; k <= 3; k++) {
            pushMark(paintMarks, x + k * 1.15, gy, z + sx * (ROAD_HALF + 1.35), 0.58, 0.02, 0.55);
          }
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

  const onMainDeck = (x: number, z: number, pad: number) =>
    beltCenterDist(x, z) <= BELT.halfW + pad || (Math.abs(z) <= CROSSTOWN.halfW + pad && Math.abs(x) <= CROSSTOWN.x1 + 1);
  for (const r of FWY_RAMPS) {
    const pts: P3[] = r.pts.map((p) => ({ x: p.x, z: p.z, y: p.y }));
    ribbon(pts, r.halfW, fwyMat);
    ribbon(pts, r.halfW - 0.25, fwyDark, -0.45);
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
    board(TRENCH.x, TRENCH.z0 - 2.5, 4.6, 1.5, [{ text: "UNDERPASS LINE", size: 58 }, { text: "ENTER SOUTH · EXIT NORTH", size: 34 }], 0, SIGN_DARK, "#ffd54a");
    addArch(-320, -135, 6.8, makeSignMat([{ text: "FOOTHILLS RACEWAY", size: 62 }, { text: "3 x 2 TILE OVAL · RACE ENTRY", size: 32 }], { bg: SIGN_ACCENT, fg: SIGN_DARK, border: SIGN_DARK }));
    board(10, -116, 4.6, 1.6, [{ text: "AMP TOWER", size: 64 }, { text: "OBSERVATION PLAZA", size: 40 }], -0.4, SIGN_DARK, "#ffd54a");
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
  const winDarkMarks: Matrix4[] = [];
  const treeTrunkMarks: Matrix4[] = [];
  const treeLeafMarks: Matrix4[][] = leafMats.map(() => []);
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
    maxRows: number,
    baseY: number,
    kind: string,
  ): void => {
    const mi = Math.abs(Math.round(matIdx)) % bldMats.length;
    const mat = bldMats[mi];
    const y0 = baseY;
    batchBox(mat, w, h, d, px, y0 + h / 2, pz);
    batchBox(groundBandMats[mi % groundBandMats.length], w + 0.3, 3.1, d + 0.3, px, y0 + 1.55, pz);
    batchBox(corniceMats[mi % corniceMats.length], w + 0.55, 0.46, d + 0.55, px, y0 + h + 0.22, pz);
    const rSeed = hash(seed, bx0, bz0, 68);
    void rSeed;
    /* Setback tiers and roof plant give each block a different silhouette. */
    let topH = h;
    if (h > 17) {
      const tiers = h > 34 ? 2 : 1;
      let tw = w;
      let td = d;
      let ty = y0 + h;
      for (let t = 0; t < tiers; t++) {
        tw *= 0.68;
        td *= 0.68;
        const th = t === 0 ? h * 0.2 : h * 0.13;
        batchBox(bldMats[(mi + 3 + t) % bldMats.length], tw, th, td, px, ty + th / 2, pz);
        batchBox(corniceMats[(mi + 1) % corniceMats.length], tw + 0.4, 0.34, td + 0.4, px, ty + th + 0.12, pz);
        ty += th;
        topH = ty - y0;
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
    if (kind === "homes") {
      if (hash(seed, Math.round(px), Math.round(pz), 71) < 0.55) {
        batchBox(brickMat, 0.9, 2.0, 0.9, px + w * 0.18, y0 + h + 1.0, pz - d * 0.15);
      }
      /* Low porch roof over the door side. */
      batchBox(corniceMats[1], w * 0.5, 0.22, d * 0.5, px - w * 0.2, y0 + 3.4, pz + d * 0.2);
    }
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
      putKit(front, "awning", awningMats[Math.abs(Math.round(px + pz * 3)) % awningMats.length], Math.min(3.0, Math.max(2.0, span * 0.32)), 0.9, 0.72, doorU, 2.42);
    } else {
      putKit(front, "door", undefined, 1.0, 1.0, 1.0, doorU, 0.02);
      putKit(front, "awning", awningMats[Math.abs(Math.round(px + pz * 3)) % awningMats.length], Math.min(5.4, Math.max(3.6, span * 0.55)), 1.0, 1.0, doorU, 2.88);
    }
    putOn(front, shopSignMats[Math.abs(Math.round(px * 3 + pz * 5 + mi)) % shopSignMats.length], Math.min(4.4, span * 0.55), 0.75, 0.14, doorU, 4.0, 0.13);
    for (const off of [-1, 1]) {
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
    if (h <= 17) {
      putKit(front, "roofcap", undefined, span * 0.98, 1.0, 1.0, 0, h + 0.45, 0.04);
    } else if (!simple && span >= 7) {
      for (const bu of [-span * 0.24, span * 0.24]) {
        if (Math.abs(bu) + 1.0 < span / 2) putKit(front, "bay", undefined, 1.0, 1.0, 1.0, bu, 5.35, 0.02);
      }
    }

    const rows = Math.min(maxRows, Math.min(high ? 8 : 4, Math.max(1, Math.floor((h - 4.6) / 4.2))));
    if (kind !== "homes") {
      const colsX = Math.max(1, Math.min(6, Math.floor(w / 3.8)));
      const colsZ = Math.max(1, Math.min(6, Math.floor(d / 3.8)));
      for (let r = 0; r < rows; r++) {
        const wy = y0 + 5.6 + r * 4.2;
        if (wy > y0 + topH - 1) break;
        for (let c = 0; c < colsX; c++) {
          const wxm = px + (c - (colsX - 1) / 2) * (w / colsX);
          for (const side of [-1, 1]) {
            const lit = hash(seed, Math.round(wxm) + r * 5 + c + side, Math.round(pz), 42) > 0.5;
            pushMark(lit ? winLitMarks : winDarkMarks, wxm, wy, pz + side * (d / 2 + 0.04), 1.45, 0.95, 0.06);
          }
        }
        for (let c = 0; c < colsZ; c++) {
          const wzm = pz + (c - (colsZ - 1) / 2) * (d / colsZ);
          for (const side of [-1, 1]) {
            const lit = hash(seed, Math.round(wzm) + r * 7 + c + side, Math.round(px), 43) > 0.5;
            pushMark(lit ? winLitMarks : winDarkMarks, px + side * (w / 2 + 0.04), wy, wzm, 0.06, 0.95, 1.45);
          }
        }
      }
    } else {
      for (let c = 0; c < 2; c++) {
        pushMark(winDarkMarks, px + (c - 0.5) * w * 0.42, y0 + 5.2, pz + d / 2 + 0.04, 1.5, 1.0, 0.06);
      }
    }
  };
  /* Block coordinates used by addBuilding for deterministic variation. */
  let bx0 = 0;
  let bz0 = 0;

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
    const maxRows = kind === "core" ? 8 : kind === "mid" ? 5 : kind === "campus" ? 3 : kind === "industrial" ? 2 : kind === "hospital" ? 3 : kind === "superblock" ? 5 : 2;

    const addParcels = (): void => {
      for (const par of plan.parcels) {
        addBuilding(par.x, par.z, par.w, par.d, par.h, par.mat, maxRows, terrainHeight(par.x, par.z), kind);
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
        /* Low edge boards along both sides of the ramp, pitched with the slope. */
        const pitch = Math.atan2(r.height, r.length);
        const sl = Math.hypot(r.length, r.height) + 0.06;
        for (const side of [-1, 1]) {
          const ox = -sn * side * (r.width / 2 + 0.07);
          const oz = cs * side * (r.width / 2 + 0.07);
          batchBox(lipMat, sl, 0.16, 0.14, r.x + ox, gy + r.height / 2 + 0.01, r.z + oz, 0, -r.yaw, pitch);
        }
      });
      /* Underpass line: sunken floor and entry/exit ramps (heightfield cut-out), rock side
         walls, rim timbers and the rock bridge over the middle section. */
      const tr = TRENCH;
      const tGround = terrainHeight(tr.x, (tr.z0 + tr.z1) / 2) + LOT_TOP;
      addMesh(staticRoot, trackGeo(buildTrenchGeometry(T)), sandMat);
      for (const sx of [-1, 1]) {
        batchBox(rockMat, 0.32, tr.depth + 0.25, tr.z1 - tr.z0, tr.x + sx * (tr.halfW + 0.16), tGround - tr.depth / 2 + 0.02, (tr.z0 + tr.z1) / 2);
        for (const [za, zb] of [[tr.z0, tr.bridgeZ0], [tr.bridgeZ1, tr.z1]] as [number, number][]) {
          batchBox(lipMat, 0.34, 0.28, zb - za, tr.x + sx * (tr.halfW + 0.17), tGround + 0.14, (za + zb) / 2);
        }
      }
      batchBox(stoneMat, 2 * (tr.halfW + 0.3), 0.28, tr.bridgeZ1 - tr.bridgeZ0, tr.x, tGround + 0.04 - 0.14, (tr.bridgeZ0 + tr.bridgeZ1) / 2);
      for (const sz of [tr.bridgeZ0 + 0.14, tr.bridgeZ1 - 0.14]) {
        batchBox(stoneMat, 2 * (tr.halfW + 0.3), 0.9, 0.28, tr.x, tGround + 0.04 + 0.45, sz);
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
      const infield = addMesh(staticRoot, trackGeo(new T.CircleGeometry(1, 40)), fieldMat, RACETRACK.x, 0.06, RACETRACK.z, -Math.PI / 2, 0, 0);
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
      batchBox(bldMats[0], 16, 16, 16, tx, 10.4, tz);
      batchBox(bldMats[1], 12, 26, 12, tx, 31.4, tz);
      batchBox(bldMats[2], 8.5, 14, 8.5, tx, 51.4, tz);
      batchBox(towerCrown, 9.5, 0.5, 9.5, tx, 58.6, tz);
      batchBox(barrierMat, 1.2, 12, 1.2, tx, 64.8, tz);
      batchBox(lampMat, 0.6, 2.2, 0.6, tx, 71.4, tz);
      for (const side of [-1, 1]) {
        batchBox(towerCrown, 0.35, 24, 0.5, tx + side * 6.15, 31.4, tz);
        batchBox(towerCrown, 0.5, 24, 0.35, tx, 31.4, tz + side * 6.15);
      }
      for (let r = 0; r < 6; r++) {
        for (const z of [-1, 1]) {
          pushMark(winLitMarks, tx + (r % 3 - 1) * 3.4, 8 + r * 6.5, tz + z * 8.06, 1.7, 1.5, 0.07);
          pushMark(winLitMarks, tx + z * 8.06, 8 + r * 6.5, tz + (r % 3 - 1) * 3.4, 0.07, 1.5, 1.7);
        }
      }
    } else if (kind === "stadium") {
      const sx = STADIUM_SPOT.x;
      const sz = STADIUM_SPOT.z;
      addMesh(staticRoot, trackGeo(new T.CylinderGeometry(24, 26.5, 12, 28, 1, true)), stadiumMat, sx, 6, sz);
      addMesh(staticRoot, trackGeo(new T.TorusGeometry(24.5, 1.5, 6, 28)), bldMats[1], sx, 12.4, sz, Math.PI / 2, 0, 0);
      addMesh(staticRoot, trackGeo(new T.CircleGeometry(21.5, 28)), fieldMat, sx, 0.09, sz, -Math.PI / 2, 0, 0);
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
      batchBox(hospitalMat, 34, 15, 22, hx, 7.5, hz);
      batchBox(hospitalMat, 12, 21, 14, hx + 5, 10.5, hz);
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
      for (const t of plan.trees) {
        const ty = terrainHeight(t.x, t.z);
        /* Trunk is 4.4 m tall and reaches to 4.4 * scale; the canopy blooms from -0.94 to
           +1.9 around its origin at 4.15 * scale, so the trunk passes 1.2 m into the foliage
           and no canopy floats on an open trunk. */
        pushMark(treeTrunkMarks, t.x, ty + 2.2 * t.scale, t.z, t.scale, t.scale, t.scale);
        const li = Math.floor(hash(seed, Math.round(t.x) + bx, Math.round(t.z) + bz, 57) * leafMats.length) % leafMats.length;
        pushMark(treeLeafMarks[li], t.x, ty + 4.15 * t.scale, t.z, t.scale, t.scale, t.scale);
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
  const parkWheelGeo = trackGeo(new T.CylinderGeometry(0.32, 0.32, 0.22, 10));
  parkWheelGeo.rotateX(Math.PI / 2);

  /* Parked cars in the surface lots (separate from moving traffic). */
  if (parkedList.length) {
    const cars = parkedList;
    const bodies = new T.InstancedMesh(unitBox, parkBodyMat, cars.length);
    const cabins = new T.InstancedMesh(unitBox, parkBodyMat, cars.length);
    const glasses = new T.InstancedMesh(unitBox, parkGlassMat, cars.length);
    const wheels = new T.InstancedMesh(parkWheelGeo, parkTireMat, cars.length * 4);
    bodies.frustumCulled = false;
    cabins.frustumCulled = false;
    glasses.frustumCulled = false;
    wheels.frustumCulled = false;
    let wi = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const variant = c.variant % 7;
      const len = variant === 3 ? 5.4 : variant === 2 ? 5.2 : variant === 1 ? 4.45 : variant === 4 ? 4.15 : variant === 5 ? 5.1 : variant === 6 ? 6.8 : 4.25;
      const wid = variant === 3 ? 2.08 : variant === 2 ? 2.0 : variant === 1 ? 1.86 : variant === 4 ? 1.88 : variant === 5 ? 1.95 : variant === 6 ? 2.3 : 1.76;
      const bodyH = variant === 2 || variant === 3 ? 1.1 : variant === 1 ? 0.8 : variant === 4 ? 0.48 : 0.64;
      const bodyY = 0.34 + bodyH / 2;
      const cabLen = variant === 2 || variant === 3 ? len - 1.2 : variant === 1 ? 2.9 : variant === 4 ? 1.75 : 2.0;
      const cabH = variant === 2 || variant === 3 ? 0.95 : variant === 1 ? 0.7 : variant === 4 ? 0.42 : 0.56;
      const cabY = bodyY + bodyH / 2 + cabH / 2 - 0.02;
      const az = c.yaw > 0 ? -1 : 1;
      const ty = terrainHeight(c.x, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.position.set(c.x, ty + bodyY, c.z);
      dummy.scale.set(len, bodyH, wid);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);
      dummy.position.set(c.x, ty + cabY, c.z - 0.25 * az);
      dummy.scale.set(cabLen, cabH, wid - 0.12);
      dummy.updateMatrix();
      cabins.setMatrixAt(i, dummy.matrix);
      dummy.position.set(c.x, ty + cabY + 0.02, c.z - 0.25 * az);
      dummy.scale.set(cabLen * 0.82, cabH * 0.6, wid + 0.02);
      dummy.updateMatrix();
      glasses.setMatrixAt(i, dummy.matrix);
      const col = PARK_COLORS[c.color % PARK_COLORS.length];
      bodies.setColorAt(i, col);
      cabins.setColorAt(i, col);
      const wx = len * 0.31;
      const wz = wid / 2 - 0.04;
      for (const sx of [-wx, wx]) {
        for (const sz of [-wz, wz]) {
          dummy.position.set(c.x + sz, ty + 0.32, c.z + az * sx);
          dummy.rotation.set(0, c.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          wheels.setMatrixAt(wi++, dummy.matrix);
        }
      }
    }
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (cabins.instanceColor) cabins.instanceColor.needsUpdate = true;
    bodies.instanceMatrix.needsUpdate = true;
    cabins.instanceMatrix.needsUpdate = true;
    glasses.instanceMatrix.needsUpdate = true;
    wheels.instanceMatrix.needsUpdate = true;
    staticRoot.add(bodies);
    staticRoot.add(cabins);
    staticRoot.add(glasses);
    staticRoot.add(wheels);
    ownedWorld.push(bodies, cabins, glasses, wheels);
  }

  /* Merge every queued static box, then bake instanced windows, trees and road marks. */
  flushBins(staticRoot);
  flushRibbons(staticRoot);
  instanced(winLitMarks, winLitMat, unitBox);
  instanced(winDarkMarks, winMat, unitBox);
  const trunkGeo = trackGeo(new T.CylinderGeometry(0.2, 0.34, 4.4, 6));
  const leafHighGeo = trackGeo(buildLeafyCanopy(T));
  instanced(treeTrunkMarks, trunkMat, trunkGeo);
  for (let i = 0; i < leafMats.length; i++) {
    if (treeLeafMarks[i].length) instanced(treeLeafMarks[i], leafMats[i], leafHighGeo);
  }
  instanced(paintMarks, paintMat);
  instanced(dashMarks, yellowMat);

  /* ---------------------------------------------------------------- traffic */
  const traffic: TrafficHandle = createTraffic({ T, worldRoot, unitBox, lambert, basic, trackGeo }, seed);
  const minimapCache: MinimapData = minimapData();

  /* ---------------------------------------------------------------- streamed local detail with fast-ride look-ahead */
  interface DetailChunk {
    root: THREE.Group;
    meshes: THREE.InstancedMesh[];
  }
  const detailChunks = new Map<number, DetailChunk>();
  const chunksRoot = new T.Group();
  worldRoot.add(chunksRoot);
  const tuftGeo = trackGeo(new T.ConeGeometry(0.17, 0.5, 4));
  const buildDetail = (bx: number, bz: number): DetailChunk => {
    const root = new T.Group();
    chunksRoot.add(root);
    const wx0 = CITY_LINES[bx];
    const wz0 = CITY_LINES[bz];
    const meshes: THREE.InstancedMesh[] = [];
    const tuftMarks: Matrix4[] = [];
    for (let i = 0; i < 16; i++) {
      const tx = wx0 + 1.0 + hash(seed, bx * 17 + i, bz, 53) * (CHUNK_SIZE - 2.0);
      const tz = wz0 + 1.0 + hash(seed, 7 + i, bz * 19, 54) * (CHUNK_SIZE - 2.0);
      if (surfaceAtPoint(tx, tz) !== "grass") continue;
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
    const clutter: { x: number; y: number; z: number; w: number; h: number; d: number; ry: number; c: number }[] = [];
    const cols = [0x3a414d, 0x4f6a4a, 0x7a5a3a, 0x8a3a2a, 0x2f5f7a, 0xb08a2e];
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
      if (type === 0) clutter.push({ x, y: gy + 0.48, z, w: 0.55, h: 0.95, d: 0.55, ry, c });
      else if (type === 1) clutter.push({ x, y: gy + 0.3, z, w: 1.25, h: 0.6, d: 0.6, ry, c });
      else clutter.push({ x, y: gy + 0.28, z, w: 1.7, h: 0.14, d: 0.55, ry, c });
    }
    if (clutter.length) {
      const cm = new T.InstancedMesh(unitBox, clutterMat, clutter.length);
      const col = new T.Color();
      for (let i = 0; i < clutter.length; i++) {
        const q = clutter[i];
        dummy.position.set(q.x, q.y, q.z);
        dummy.rotation.set(0, q.ry, 0);
        dummy.scale.set(q.w, q.h, q.d);
        dummy.updateMatrix();
        cm.setMatrixAt(i, dummy.matrix);
        cm.setColorAt(i, col.setHex(q.c));
      }
      cm.instanceMatrix.needsUpdate = true;
      if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
      cm.frustumCulled = false;
      root.add(cm);
      meshes.push(cm);
    }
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

/** Leafy tree canopy: low-poly leaf blobs plus leaf cards to break the silhouette. */
function buildLeafyCanopy(T: typeof import("three")): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blob = new T.IcosahedronGeometry(0.74, 0);
  const blobs: [number, number, number, number][] = [
    [0, 0.15, 0, 1.05], [0.85, 0.35, 0.25, 0.82], [-0.8, 0.3, -0.2, 0.86],
    [0.15, 0.72, -0.5, 0.8], [-0.35, 0.58, 0.6, 0.78], [0.3, -0.42, 0.35, 0.7],
  ];
  for (const [x, y, z, sc] of blobs) {
    const g = blob.clone();
    g.scale(sc, sc * 0.86, sc);
    g.translate(x, y, z);
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  blob.dispose();
  for (let i = 0; i < 22; i++) {
    const g = new T.PlaneGeometry(0.7, 0.38).toNonIndexed();
    const a = (i / 22) * Math.PI * 2 * 3.0 + 0.4;
    const yy = -0.5 + ((i * 0.37) % 1) * 1.7;
    const rr = 1.2 + ((i * 0.53) % 1) * 0.6;
    g.rotateX(-0.5 + ((i * 0.29) % 1) * 1.0);
    g.rotateY(a);
    g.rotateZ(((i * 0.41) % 1 - 0.5) * 1.6);
    g.translate(Math.cos(a) * rr, yy, Math.sin(a) * rr);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? new T.IcosahedronGeometry(1.4, 1);
}

/** Sand ramp wedge: rises along yaw to the lip, with a sloped shoulder on each side and a
 * vertical back face under the lip. Matches rampLift / rampSideRun in layout.ts. */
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
  const steps = Math.max(6, Math.ceil(r.length / 4));
  for (let i = 0; i < steps; i++) {
    const u0 = -hl + (r.length * i) / steps;
    const u1 = -hl + (r.length * (i + 1)) / steps;
    const y0 = (h * i) / steps;
    const y1 = (h * (i + 1)) / steps;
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
  geo.computeVertexNormals();
  return geo;
}

/** Jump Yard sand heightfield: mounds, ramps, tabletops, rollers and the banked turn come
 * from jumpParkLift / jumpYardSandAt in layout.ts (same source as the ride surface). The
 * grid is cut open over the underpass trench and trimmed clear of the freeway exit
 * corridor, with a 1.1 m skirt that tucks the sand edge under the surrounding ground. */
function buildSandGeometry(T: typeof import("three"), lot: DirtLot, high: boolean): THREE.BufferGeometry {
  const skirt = 1.1;
  const cell = high ? 1.6 : 2.6;
  const x0 = lot.x1 - skirt;
  const x1 = lot.x2 + skirt;
  const z0 = lot.z1 - skirt;
  const z1 = lot.z2 + skirt;
  const nx = Math.max(2, Math.ceil((x1 - x0) / cell));
  const nz = Math.max(2, Math.ceil((z1 - z0) / cell));
  const positions: number[] = [];
  const tr = TRENCH;
  const inTrench = (x: number, z: number): boolean =>
    Math.abs(x - tr.x) <= tr.halfW + 0.02 && z >= tr.z0 - 0.02 && z <= tr.z1 + 0.02;
  const heightAt = (x: number, z: number): number => {
    const t = terrainHeight(x, z);
    if (inTrench(x, z)) return t + LOT_TOP;
    if (!jumpYardSandAt(x, z)) return t - 0.07;
    return t + LOT_TOP + jumpParkLift(x, z);
  };
  const grid: number[][] = [];
  for (let iz = 0; iz <= nz; iz++) {
    const row: number[] = [];
    const z = z0 + ((z1 - z0) * iz) / nz;
    for (let ix = 0; ix <= nx; ix++) {
      const x = x0 + ((x1 - x0) * ix) / nx;
      row.push(heightAt(x, z));
    }
    grid.push(row);
  }
  const vx = (ix: number): number => x0 + ((x1 - x0) * ix) / nx;
  const vz = (iz: number): number => z0 + ((z1 - z0) * iz) / nz;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const xa = vx(ix);
      const xb = vx(ix + 1);
      const za = vz(iz);
      const zb = vz(iz + 1);
      const mx = (xa + xb) / 2;
      const mz = (za + zb) / 2;
      if (inTrench(mx, mz) || !jumpYardSandAt(mx, mz)) continue;
      const ya = grid[iz][ix];
      const yb = grid[iz][ix + 1];
      const yc = grid[iz + 1][ix];
      const yd = grid[iz + 1][ix + 1];
      positions.push(xa, ya, za, xa, yc, zb, xb, yd, zb);
      positions.push(xa, ya, za, xb, yd, zb, xb, yb, za);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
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
