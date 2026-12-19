/**
 * Free-roam city world for Ride Your Setup.
 *
 * A finite city of 30 x 30 tiles (64 m blocks; 1960 m x 1960 m inside the limit barrier),
 * laid out by ./city/layout.ts: a downtown core with a landmark tower, a canal district
 * with bridges on every north-south street (arched on the central street), a sunken
 * tunnel, an elevated freeway with graded ramps and a playable street beneath it, sand
 * ramps, parks, campus, stadium and outer neighbourhoods.
 *
 * Streaming: lights, sky and ground are static; the road network is a handful of shared
 * instanced meshes (a few draw calls for the whole city); the heavy block content
 * (buildings, windows, trees, lamps, tufts, landmarks) is built per 64 m chunk around the
 * player (5 x 5 = 25 chunks at most) and disposed when the player leaves. The traffic
 * module (./city/traffic.ts) keeps its fixed population alive across the whole city and
 * recycles actors only when they are far outside the view.
 */
import type * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BLOCKS,
  CHUNK_SIZE,
  CITY_BOUND,
  CITY_LINES,
  COIN_R,
  DIRT_LOTS,
  FREEWAY,
  GRID_N,
  LOT_TOP,
  RAMPS,
  ROAD_HALF,
  ROAD_TOP,
  STADIUM_SPOT,
  TOWER_SPOT,
  TUNNEL_FLAT1,
  TUNNEL_FLAT2,
  TUNNEL_X,
  TUNNEL_Z1,
  TUNNEL_Z2,
  WALK_TOP,
  WALK_W,
  CANAL_Z1,
  CANAL_Z2,
  WATER_Y,
  allObstacles,
  blockIndex,
  blockPlan,
  bridgeHeight,
  collidesAt,
  coreJunctionLamps,
  districtAt,
  FWY_RAMPS,
  freewayColumnZs,
  freewayRampColumns,
  freewayRampT,
  freewayRampX,
  freewayRampY,
  freewayY,
  heightAtPoint,
  minimapData,
  obstaclesNear,
  outOfBounds,
  inWaterAt,
  surfaceAtPoint,
  type DirtMound,
  type MinimapData,
  type SandRamp,
  type SurfaceKind,
  type TrafficCounts,
  type Obstacle,
  type FreeWorld,
} from "./city/layout";
import { createTraffic } from "./city/traffic";

export {
  CHUNK_SIZE,
  CITY_LINES,
  CITY_BOUND,
  DIRT_LOTS,
  FREEWAY,
  RAMPS,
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

/** Render radius in chunks around the player: 5 x 5 = 25 loaded chunks at most. */
const CHUNK_RADIUS = 2;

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
  const fwyMat = lambert(0x2b3340, { side: T.DoubleSide });
  const fwyDark = lambert(0x1d232c);
  const walkMat = lambert(0x3d444f, { side: T.DoubleSide });
  const curbMat = lambert(0x535c69);
  const barrierMat = lambert(0x8a8f98);
  const waterMat = lambert(0x123545, { emissive: 0x05202c, emissiveIntensity: 0.4 });
  const quayMat = lambert(0x4c535e);
  const paintMat = basic(0xd5dbe4);
  const yellowMat = basic(0xe8c14a);
  /* Facades: dark slate and modern mid-rises, plus brick, sandstone and glass towers. */
  const bldMats = [
    0x2a303a, 0x333a46, 0x232932, 0x3a414d, 0x2e3642, 0x3d3540,
    0x5a3a32, 0x6b4a3a, 0x4a5a6e, 0x384a5e, 0x7a6a52, 0x545c66,
  ].map((c) => lambert(c));
  const groundBandMats = [0x1d222a, 0x2a2f37, 0x3a3530, 0x26303a].map((c) => lambert(c));
  const corniceMats = [0x4a525c, 0x5c5348, 0x3a434e].map((c) => lambert(c));
  const awningMats = [0x9a3b34, 0x2f6b58, 0xb08a2e, 0x35557f, 0x7a3a5e].map((c) => lambert(c));
  const doorMat = lambert(0x141a22);
  const winMat = basic(0x7d90a5);
  const winLitMat = basic(opts.accent);
  const trunkMat = lambert(0x3c2f24);
  const leafMats = [0x214534, 0x2a5238, 0x1c3b2c, 0x31553a, 0x3a5a2c, 0x274a3e].map((c) =>
    lambert(c, { side: T.DoubleSide, flatShading: true }),
  );
  const poleMat = lambert(0x3b414a);
  const lampMat = basic(0xfff0cc);
  const coinMat = lambert(0xffc63d, { emissive: 0x8a5c00, emissiveIntensity: 0.8 });
  const sandMat = lambert(0xb59a6b, { side: T.DoubleSide, flatShading: true });
  const rockMat = lambert(0x7d7568, { flatShading: true });
  const tuftMat = lambert(0x2f5a3a, { flatShading: true });
  const stadiumMat = lambert(0x8a94a2, { side: T.DoubleSide });
  const fieldMat = lambert(0x1f4a35);
  const towerCrown = basic(opts.accent);
  /* Parking: asphalt, bay lines and parked car finishes. */
  const asphaltMat = lambert(0x1e232a);
  const parkBodyMat = lambert(0xffffff);
  const parkGlassMat = lambert(0x101a24);
  const parkTireMat = lambert(0x12161c);
  const PARK_COLORS = [0xa8352b, 0x2c5d8a, 0xc3c8cf, 0xb9962f, 0x2f7365, 0x454a52, 0x66508a, 0xd9d6cf, 0x8a3a2a, 0x3b4a5c].map((c) =>
    new T.Color(c),
  );
  /* Landmark finishes. */
  const brickMat = lambert(0x7a3d30);
  const stoneMat = lambert(0x9a927f);
  const copperMat = lambert(0x3f7a66, { metalness: 0.2 });
  const clockFaceMat = basic(0xf1ead8);
  const clockHandMat = basic(0x1a1f26);
  const skylineMat = lambert(0x1a2533);
  const cloudMat = basic(0xffffff, { transparent: true, opacity: 0.32, depthWrite: false, fog: false });
  const trunkGeo = trackGeo(new T.CylinderGeometry(0.22, 0.32, 3.2, 6));
  const leafGeo = trackGeo(new T.ConeGeometry(1.7, 3.6, 7));
  const leafHighGeo = trackGeo(buildLeafyCanopy(T));
  const clockFaceGeo = trackGeo(new T.CircleGeometry(1, 26));
  const parkWheelGeo = trackGeo(new T.CylinderGeometry(0.32, 0.32, 0.22, 10));
  parkWheelGeo.rotateX(Math.PI / 2);
  const poleGeo = trackGeo(new T.CylinderGeometry(0.08, 0.11, 5.2, 6));
  const coinGeo = trackGeo(new T.CylinderGeometry(0.26, 0.26, 0.06, 12));
  coinGeo.rotateX(Math.PI / 2);
  const tuftGeo = trackGeo(new T.ConeGeometry(0.14, 0.42, 4));
  const rockGeo = trackGeo(new T.IcosahedronGeometry(0.34, 0));
  const dummy = new T.Object3D();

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

  const pushMark = (
    list: Matrix4[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    ry = 0,
  ) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    list.push(dummy.matrix.clone());
  };
  const bakeMarks = (
    parent: THREE.Object3D,
    list: Matrix4[],
    mat: THREE.Material,
    geo: THREE.BufferGeometry = unitBox,
    disposeList?: { dispose(): void }[],
  ) => {
    if (!list.length) return;
    const inst = new T.InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) inst.setMatrixAt(i, list[i]);
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    parent.add(inst);
    if (disposeList) disposeList.push(inst);
    else ownedWorld.push(inst);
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
          /* Three-stop gradient with a hazy horizon band. */
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.16, h));
          col = mix(col, midColor * 1.06, smoothstep(0.10, 0.34, h));
          col = mix(col, topColor, smoothstep(0.26, 0.86, h));
          /* Warm glow low on the horizon toward +x, fading out with height. */
          float side = max(0.0, vDir.x * 0.75 + vDir.z * 0.35);
          float glow = pow(max(0.0, 1.0 - abs(h) * 5.5), 2.2) * (0.22 + 0.78 * side);
          col = mix(col, glowColor, clamp(glow * 0.6, 0.0, 0.6));
          /* Soft zenith falloff so the top is never a flat colour. */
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
    skyRoot.add(stars);

    const moonGeo = trackGeo(new T.CircleGeometry(11, 24));
    const moonMat = basic(0xf3ead6, { fog: false, depthWrite: false });
    const moon = new T.Mesh(moonGeo, moonMat);
    moon.position.set(-120, 150, -250);
    moon.lookAt(0, 1, 0);
    moon.renderOrder = -8;
    skyRoot.add(moon);

    const farGeo = trackGeo(new T.CircleGeometry(390, 32));
    farGeo.rotateX(-Math.PI / 2);
    const farMat = lambert(0x101713);
    const far = new T.Mesh(farGeo, farMat);
    far.position.y = -0.28;
    skyRoot.add(far);

    const hillGeos = [
      trackGeo(new T.ConeGeometry(46, 34, 5, 1)),
      trackGeo(new T.ConeGeometry(62, 46, 6, 1)),
      trackGeo(new T.ConeGeometry(36, 24, 5, 1)),
    ];
    const hillMats = [lambert(0x1b2a33), lambert(0x20313a), lambert(0x16242d), lambert(0x243640)];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + hash(seed, i, 1, 91) * 0.24;
      const r = 250 + hash(seed, i, 2, 92) * 95;
      const h = hillGeos[Math.floor(hash(seed, i, 4, 93) * hillGeos.length) % hillGeos.length];
      const hill = new T.Mesh(h, hillMats[i % hillMats.length]);
      const scale = 1.15 + hash(seed, i, 5, 94) * 0.95;
      hill.scale.set(scale * 1.15, scale * (0.8 + hash(seed, i, 6, 95) * 0.75), scale);
      hill.position.set(Math.cos(a) * r, 4, Math.sin(a) * r);
      hill.rotation.y = hash(seed, i, 7, 96) * Math.PI;
      skyRoot.add(hill);
    }
    /* Distant skyline silhouettes ringing the city: a far-off downtown cluster. */
    {
      const n = 72;
      const skyline = new T.InstancedMesh(unitBox, skylineMat, n);
      skyline.frustumCulled = false;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hash(seed, i, 8, 111) * 0.06;
        const cluster = 0.55 + 0.45 * Math.sin(a * 2.0 + 0.8);
        const r = 300 + hash(seed, i, 9, 112) * 42;
        const w = 9 + hash(seed, i, 10, 113) * 13;
        const h = 14 + hash(seed, i, 11, 114) * (26 + 46 * cluster);
        const d = 9 + hash(seed, i, 12, 115) * 12;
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
    const clouds = new T.Group();
    {
      const cloudGeo = trackGeo(new T.SphereGeometry(16, 10, 6));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + hash(seed, i, 20, 121) * 0.4;
        const r = 230 + hash(seed, i, 21, 122) * 90;
        const cloud = new T.Mesh(cloudGeo, cloudMat);
        cloud.position.set(Math.cos(a) * r, 80 + hash(seed, i, 22, 123) * 60, Math.sin(a) * r);
        cloud.scale.set(1.6 + hash(seed, i, 23, 124) * 1.4, 0.32 + hash(seed, i, 24, 125) * 0.2, 0.9 + hash(seed, i, 25, 126) * 0.7);
        cloud.rotation.y = hash(seed, i, 26, 127) * Math.PI;
        clouds.add(cloud);
      }
      clouds.visible = false;
      skyRoot.add(clouds);
    }
    applyDaylight = (day: boolean) => {
      skyMat.uniforms.topColor.value.setHex(day ? 0x1f5cae : 0x060d1c);
      skyMat.uniforms.midColor.value.setHex(day ? 0x6aa3de : 0x142238);
      skyMat.uniforms.horizonColor.value.setHex(day ? 0xd8e6f0 : 0x4a5568);
      skyMat.uniforms.glowColor.value.setHex(day ? 0xfff6d8 : 0xd9a066);
      stars.visible = !day;
      moon.visible = !day;
      clouds.visible = day;
      (skylineMat as THREE.MeshLambertMaterial).color.setHex(day ? 0x4d6a8a : 0x1a2533);
      waterMat.emissiveIntensity = day ? 0.12 : 0.4;
    };
  }

  /* ---------------------------------------------------------------- ground, water, barrier */
  addBox(worldRoot, (CITY_BOUND + 60) * 2, 0.2, (CITY_BOUND + 60) * 2, groundMat, 0, -0.2, 0);
  /* Canal water + quay walls across the whole city. */
  addBox(worldRoot, CITY_BOUND * 2, 0.1, CANAL_Z2 - CANAL_Z1, waterMat, 0, WATER_Y, (CANAL_Z1 + CANAL_Z2) / 2);
  for (const zEdge of [CANAL_Z1, CANAL_Z2]) {
    for (let s = 0; s < GRID_N + 1; s++) {
      const from = s === 0 ? -CITY_BOUND : CITY_LINES[s - 1] + ROAD_HALF + WALK_W + 0.2;
      const to = s === GRID_N ? CITY_BOUND : CITY_LINES[s] - ROAD_HALF - WALK_W - 0.2;
      if (to - from > 1) {
        addBox(worldRoot, to - from, 1.9, 0.5, quayMat, (from + to) / 2, 0.35, zEdge + (zEdge === CANAL_Z1 ? -0.25 : 0.25));
      }
    }
  }
  /* City limit barrier: low concrete barrier with a yellow top stripe on all four sides. */
  for (const side of [-1, 1]) {
    addBox(worldRoot, CITY_BOUND * 2 + 2, 0.85, 0.5, barrierMat, 0, 0.425, side * (CITY_BOUND + 0.25));
    addBox(worldRoot, 0.5, 0.85, CITY_BOUND * 2 + 2, barrierMat, side * (CITY_BOUND + 0.25), 0.425, 0);
    addBox(worldRoot, CITY_BOUND * 2 + 2, 0.06, 0.06, yellowMat, 0, 0.92, side * (CITY_BOUND + 0.25));
    addBox(worldRoot, 0.06, 0.06, CITY_BOUND * 2 + 2, yellowMat, side * (CITY_BOUND + 0.25), 0.92, 0);
  }

  const surfaceStrip = (
    points: { x: number; z: number; y: number }[],
    halfW: number,
    mat: THREE.Material,
    axis: "x" | "z",
    parent: THREE.Object3D = worldRoot,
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
        quad(a.x - halfW, a.y, a.z, a.x + halfW, a.y, a.z, b.x + halfW, b.y, b.z, b.x - halfW, b.y, b.z);
      } else {
        quad(a.x, a.y, a.z - halfW, a.x, a.y, a.z + halfW, b.x, b.y, b.z + halfW, b.x, b.y, b.z - halfW);
      }
    }
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    ownedWorld.push(geo);
    const mesh = new T.Mesh(geo, mat);
    parent.add(mesh);
    return mesh;
  };

  /** Like surfaceStrip, but each point carries its own centre x and half width (ramp ribbons). */
  const ribbon = (
    points: { x: number; z: number; y: number; hw: number }[],
    mat: THREE.Material,
    parent: THREE.Object3D = worldRoot,
  ) => {
    if (points.length < 2) return null;
    const pos: number[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      pos.push(
        a.x - a.hw, a.y, a.z, a.x + a.hw, a.y, a.z, b.x + b.hw, b.y, b.z,
        a.x - a.hw, a.y, a.z, b.x + b.hw, b.y, b.z, b.x - b.hw, b.y, b.z,
      );
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    ownedWorld.push(geo);
    const mesh = new T.Mesh(geo, mat);
    parent.add(mesh);
    return mesh;
  };

  /* Painted road sign faces (retroreflective look: unlit basic material). */
  const makeSignMat = (
    lines: { text: string; size?: number }[],
    opts: { bg: string; fg?: string; border?: string },
  ): THREE.Material => {
    const cvs = document.createElement("canvas");
    cvs.width = 512;
    cvs.height = 192;
    const ctx = cvs.getContext("2d");
    if (!ctx) return lambert(0x1f6b45);
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, 512, 192);
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, 492, 172);
    }
    ctx.fillStyle = opts.fg ?? "#f4f7fa";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const n = lines.length;
    lines.forEach((ln, i) => {
      const size = ln.size ?? (n === 1 ? 92 : n === 2 ? 66 : 50);
      ctx.font = `700 ${size}px Arial, Helvetica, sans-serif`;
      ctx.fillText(ln.text, 256, (192 / (n + 1)) * (i + 1));
    });
    const tex = new T.CanvasTexture(cvs);
    tex.colorSpace = T.SRGBColorSpace;
    const mat = new T.MeshBasicMaterial({ map: tex, toneMapped: false });
    ownedWorld.push(tex, mat);
    return mat;
  };
  const GREEN = "#1d6a45";
  const signMat = {
    fwyEast: makeSignMat([{ text: "FREEWAY EAST" }, { text: "EXIT 12 - 1 MILE", size: 52 }], { bg: GREEN, border: "#f4f7fa" }),
    fwyEastSb: makeSignMat([{ text: "FREEWAY EAST" }, { text: "EXIT 11 - 1 MILE", size: 52 }], { bg: GREEN, border: "#f4f7fa" }),
    onRampNb: makeSignMat([{ text: "ON RAMP" }, { text: "FREEWAY EAST", size: 56 }], { bg: GREEN }),
    onRampSb: makeSignMat([{ text: "ON RAMP" }, { text: "FREEWAY EAST", size: 56 }], { bg: GREEN }),
    exitNb: makeSignMat([{ text: "EXIT 12 >" }, { text: "RIVERSIDE", size: 54 }], { bg: GREEN, border: "#f4f7fa" }),
    exitSb: makeSignMat([{ text: "EXIT 11 >" }, { text: "CANAL ST", size: 54 }], { bg: GREEN, border: "#f4f7fa" }),
    rampNb: makeSignMat([{ text: "EXIT 25" }], { bg: "#e8c14a", fg: "#15191f", border: "#15191f" }),
    rampSb: makeSignMat([{ text: "EXIT 20" }], { bg: "#e8c14a", fg: "#15191f", border: "#15191f" }),
    chevron: makeSignMat([{ text: "> > >", size: 96 }], { bg: "#e8c14a", fg: "#15191f" }),
  };
  const signGeo = trackGeo(new T.PlaneGeometry(1, 1));
  const addSignFace = (
    parent: THREE.Object3D,
    mat: THREE.Material,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    facing: 1 | -1,
  ) => {
    const m = new T.Mesh(signGeo, mat);
    m.scale.set(w, h, 1);
    m.position.set(x, y, z);
    if (facing < 0) m.rotation.y = Math.PI;
    parent.add(m);
    return m;
  };
  /** Overhead gantry: two posts, a beam and one green sign plate facing oncoming traffic. */
  const addGantry = (
    xc: number,
    z: number,
    topY: number,
    halfSpan: number,
    facing: 1 | -1,
    mat: THREE.Material,
    plateW = 4.8,
    plateH = 1.85,
    plateDx = 0,
  ) => {
    const postH = topY + 5.6;
    for (const s of [-1, 1]) addBox(worldRoot, 0.2, postH, 0.2, poleMat, xc + s * halfSpan, postH / 2, z);
    addBox(worldRoot, halfSpan * 2 + 0.3, 0.16, 0.16, poleMat, xc, topY + 5.55, z);
    addSignFace(worldRoot, mat, plateW, plateH, xc + plateDx, topY + 4.5, z + facing * 0.1, facing);
  };

  /* ---------------------------------------------------------------- road network (instanced) */
  const roadMarks: Matrix4[] = [];
  const walkMarks: Matrix4[] = [];
  const curbMarks: Matrix4[] = [];
  const dashMarks: Matrix4[] = [];
  const paintMarks: Matrix4[] = [];

  /* Horizontal streets: plain grade segments on all 31 east-west lines. */
  for (const z of CITY_LINES) {
    for (let i = 0; i < BLOCKS; i++) {
      const x0 = CITY_LINES[i] + ROAD_HALF;
      const x1 = CITY_LINES[i + 1] - ROAD_HALF;
      const len = x1 - x0;
      const mid = (x0 + x1) / 2;
      pushMark(roadMarks, mid, 0, z, len, 0.06, ROAD_HALF * 2);
      for (const side of [-1, 1]) {
        pushMark(walkMarks, mid, WALK_TOP / 2, z + side * (ROAD_HALF + WALK_W / 2), len, WALK_TOP, WALK_W);
        pushMark(curbMarks, mid, WALK_TOP + 0.005, z + side * (ROAD_HALF + 0.11), len, 0.05, 0.22);
      }
      const dashCount = Math.floor(len / 8);
      for (let k = 0; k < dashCount; k++) pushMark(dashMarks, x0 + 5 + k * 8, 0.036, z, 2.6, 0.02, 0.12);
    }
  }

  /* Junctions: paved box + crosswalk stripes on every approach. */
  for (const x of CITY_LINES) {
    for (const z of CITY_LINES) {
      pushMark(roadMarks, x, 0, z, ROAD_HALF * 2, 0.06, ROAD_HALF * 2);
      for (const sx of [-1, 1]) {
        for (let k = -3; k <= 3; k++) {
          pushMark(paintMarks, x + sx * (ROAD_HALF + 1.3), 0.038, z + k * 1.15, 0.55, 0.02, 0.58);
          pushMark(paintMarks, x + k * 1.15, 0.038, z + sx * (ROAD_HALF + 1.3), 0.58, 0.02, 0.55);
        }
      }
    }
  }

  /* Vertical streets: plain grade segments, except the tunnel block, the canal row (bridges)
     and the freeway line under its viaduct (still plain grade below the deck). */
  for (let li = 0; li < GRID_N; li++) {
    const x = CITY_LINES[li];
    for (let bz = 0; bz < BLOCKS; bz++) {
      if (bz === 17) continue; /* canal row: bridges drawn below */
      if (x === TUNNEL_X && bz === 16) continue; /* tunnel block */
      const z0 = CITY_LINES[bz] + ROAD_HALF;
      const z1 = CITY_LINES[bz + 1] - ROAD_HALF;
      const len = z1 - z0;
      const mid = (z0 + z1) / 2;
      pushMark(roadMarks, x, 0, mid, ROAD_HALF * 2, 0.06, len);
      for (const side of [-1, 1]) {
        pushMark(walkMarks, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, mid, WALK_W, WALK_TOP, len);
        pushMark(curbMarks, x + side * (ROAD_HALF + 0.11), WALK_TOP + 0.005, mid, 0.22, 0.05, len);
      }
      const dashCount = Math.floor(len / 8);
      for (let k = 0; k < dashCount; k++) pushMark(dashMarks, x, 0.036, z0 + 5 + k * 8, 0.12, 0.02, 2.6);
    }
  }

  /* ---------------------------------------------------------------- tunnel under the plaza */
  {
    const x = TUNNEL_X;
    const z0 = CITY_LINES[16] + ROAD_HALF;
    const z1 = CITY_LINES[17] - ROAD_HALF;
    addBox(worldRoot, ROAD_HALF * 2, 0.06, TUNNEL_Z1 - z0, roadMat, x, 0.0, (z0 + TUNNEL_Z1) / 2);
    for (const side of [-1, 1]) {
      addBox(worldRoot, WALK_W, WALK_TOP, TUNNEL_Z1 - z0, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, (z0 + TUNNEL_Z1) / 2);
    }
    const pts: { x: number; z: number; y: number }[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const z = TUNNEL_Z1 + ((TUNNEL_Z2 - TUNNEL_Z1) * i) / steps;
      const depth =
        z <= TUNNEL_FLAT1
          ? 3.2 * smooth((z - TUNNEL_Z1) / 8)
          : z >= TUNNEL_FLAT2
            ? 3.2 * smooth((TUNNEL_Z2 - z) / 8)
            : 3.2;
      pts.push({ x, z, y: ROAD_TOP - depth });
    }
    surfaceStrip(pts, ROAD_HALF, tunnelMat, "z");
    const wallLen = TUNNEL_Z2 - TUNNEL_Z1;
    const wallMat = lambert(0x232a33);
    for (const side of [-1, 1]) {
      addBox(worldRoot, 0.55, 4.0, wallLen, wallMat, x + side * (ROAD_HALF + 0.28), -1.5, (TUNNEL_Z1 + TUNNEL_Z2) / 2);
      addBox(worldRoot, 0.08, 0.32, wallLen, yellowMat, x + side * (ROAD_HALF - 0.02), ROAD_TOP - 0.35, (TUNNEL_Z1 + TUNNEL_Z2) / 2 - 6);
    }
    addBox(worldRoot, ROAD_HALF * 2 + 1.1, 0.5, TUNNEL_FLAT2 - TUNNEL_FLAT1 + 2, walkMat, x, 0.25, (TUNNEL_FLAT1 + TUNNEL_FLAT2) / 2);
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
      const g = new T.Group();
      g.position.set(tx, 0.6, tz);
      g.scale.setScalar(sc);
      const trunk = new T.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.6;
      g.add(trunk);
      const leaf = new T.Mesh(leafGeo, leafMats[Math.min(leafMats.length - 1, Math.floor(tz) % leafMats.length)]);
      leaf.position.y = 4.4;
      g.add(leaf);
      worldRoot.add(g);
    }
    addBox(worldRoot, ROAD_HALF * 2, 0.06, z1 - TUNNEL_Z2, roadMat, x, 0.0, (TUNNEL_Z2 + z1) / 2);
    for (const side of [-1, 1]) {
      addBox(worldRoot, WALK_W, WALK_TOP, z1 - TUNNEL_Z2, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, (TUNNEL_Z2 + z1) / 2);
    }
    for (let d = 0; d < 2; d++) {
      pushMark(dashMarks, x, 0.036, z0 + 4 + d * 6, 0.12, 0.02, 2.6);
      pushMark(dashMarks, x, 0.036, z1 - 4 - d * 6, 0.12, 0.02, 2.6);
    }
  }

  /* ---------------------------------------------------------------- canal bridges (all 31 streets) */
  const drawBridge = (x: number) => {
    const z0 = CITY_LINES[17] + ROAD_HALF;
    const z1 = CITY_LINES[18] - ROAD_HALF;
    /* Approach pieces between the junctions and the canal edges. */
    if (CANAL_Z1 > z0) {
      addBox(worldRoot, ROAD_HALF * 2, 0.06, CANAL_Z1 - z0, roadMat, x, 0.0, (z0 + CANAL_Z1) / 2);
      for (const side of [-1, 1]) {
        addBox(worldRoot, WALK_W, WALK_TOP, CANAL_Z1 - z0, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, (z0 + CANAL_Z1) / 2);
      }
    }
    if (z1 > CANAL_Z2) {
      addBox(worldRoot, ROAD_HALF * 2, 0.06, z1 - CANAL_Z2, roadMat, x, 0.0, (CANAL_Z2 + z1) / 2);
      for (const side of [-1, 1]) {
        addBox(worldRoot, WALK_W, WALK_TOP, z1 - CANAL_Z2, walkMat, x + side * (ROAD_HALF + WALK_W / 2), WALK_TOP / 2, (CANAL_Z2 + z1) / 2);
      }
    }
    /* Deck and raised sidewalks follow the same bridgeHeight profile as heightAt. */
    const steps = high ? 16 : 10;
    const pts: { x: number; z: number; y: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const z = CANAL_Z1 + ((CANAL_Z2 - CANAL_Z1) * i) / steps;
      pts.push({ x, z, y: bridgeHeight(x, z) });
    }
    surfaceStrip(pts, ROAD_HALF, roadMat, "z");
    for (const side of [-1, 1]) {
      const walkPts = pts.map((p) => ({ x: p.x + side * (ROAD_HALF + WALK_W / 2), z: p.z, y: p.y + WALK_TOP }));
      surfaceStrip(walkPts, WALK_W / 2, walkMat, "z");
      /* Rail strip along the outer edge plus five posts. */
      const railPts = pts.map((p) => ({ x: p.x + side * (ROAD_HALF + WALK_W + 0.06), z: p.z, y: p.y + WALK_TOP + 0.85 }));
      surfaceStrip(railPts, 0.07, poleMat, "z");
      for (let k = 0; k <= 4; k++) {
        const zp = CANAL_Z1 + 1 + (k * (CANAL_Z2 - CANAL_Z1 - 2)) / 4;
        addBox(worldRoot, 0.14, 1.0, 0.14, poleMat, x + side * (ROAD_HALF + WALK_W + 0.08), bridgeHeight(x, zp) + WALK_TOP + 0.5, zp);
      }
    }
    for (let i = 0; i < 4; i++) {
      pushMark(dashMarks, x, bridgeHeight(x, CANAL_Z1 + 3 + i * 7.5) + 0.035, CANAL_Z1 + 3 + i * 7.5, 0.12, 0.02, 2.6);
    }
  };
  for (let li = 0; li < GRID_N; li++) drawBridge(CITY_LINES[li]);

  /* Arch-bridge landmark: lamp pylons on the central street's bridge (x = 0). */
  for (const zp of [CANAL_Z1 + 3, CANAL_Z2 - 3]) {
    for (const side of [-1, 1]) {
      const y = bridgeHeight(0, zp) + WALK_TOP;
      const pylon = new T.Group();
      pylon.position.set(side * (ROAD_HALF + WALK_W + 0.3), y, zp);
      const post = new T.Mesh(poleGeo, poleMat);
      post.position.y = 3.2;
      post.scale.set(1.4, 1.25, 1.4);
      pylon.add(post);
      addBox(pylon, 0.55, 0.16, 0.34, lampMat, 0, 6.2, 0);
      worldRoot.add(pylon);
    }
  }

  /* ---------------------------------------------------------------- freeway viaduct + ramps */
  /** True while a ramp on `side` overlaps the deck at deck height (no deck rail there). */
  const rampMergesAt = (side: number, z: number): boolean => {
    for (const r of FWY_RAMPS) {
      if (r.side !== side) continue;
      const t = freewayRampT(r, z);
      if (t === null) continue;
      const deckEdge = Math.abs(freewayRampX(r, t) - FREEWAY.x) - r.halfW;
      if (deckEdge <= FREEWAY.halfW - 0.05) return true;
    }
    return false;
  };
  {
    const F = FREEWAY;
    const pts: { x: number; z: number; y: number }[] = [];
    for (let z = F.z0; z <= F.z1 + 0.01; z += 4) {
      const zc = Math.min(F.z1, z);
      pts.push({ x: F.x, z: zc, y: freewayY(zc)! });
    }
    surfaceStrip(pts, F.halfW, fwyMat, "z");
    /* Deck edge fascia (girder) and guard rails; rails leave a gap where a ramp merges. */
    for (const side of [-1, 1]) {
      const fascia = pts.map((p) => ({ x: p.x + side * (F.halfW + 0.2), z: p.z, y: p.y - 0.28 }));
      surfaceStrip(fascia, 0.32, barrierMat, "z");
      const rail = pts.map((p) => ({ x: p.x + side * (F.halfW - 0.12), z: p.z, y: p.y + 0.62 }));
      let run: typeof rail = [];
      const flush = () => {
        if (run.length > 1) surfaceStrip(run, 0.13, barrierMat, "z");
        run = [];
      };
      for (const p of rail) {
        if (rampMergesAt(side, p.z)) flush();
        else run.push(p);
      }
      flush();
    }
    /* Underside girder so the deck reads as a solid structure from below. */
    const under = pts.map((p) => ({ x: p.x, z: p.z, y: p.y - 0.42 }));
    surfaceStrip(under, F.halfW - 0.2, fwyDark, "z");
    /* Yellow centre lines + white lane dashes. */
    for (let z = F.z0 + 4; z < F.z1 - 4; z += 8) {
      const y = freewayY(z + 1)!;
      if (F.z0 + 6 < z && z < F.z1 - 6) {
        pushMark(dashMarks, F.x - 0.16, y + 0.036, z, 0.12, 0.02, 2.6);
        pushMark(dashMarks, F.x + 0.16, y + 0.036, z, 0.12, 0.02, 2.6);
        pushMark(paintMarks, F.x - 3.8, y + 0.036, z, 0.13, 0.02, 2.4);
        pushMark(paintMarks, F.x + 3.8, y + 0.036, z, 0.13, 0.02, 2.4);
      }
    }
    /* Support columns under the elevated part, with crossheads carrying the deck. */
    for (const z of freewayColumnZs()) {
      const h = (freewayY(z) ?? F.height) - 0.5;
      for (const side of [-1, 1]) {
        addBox(worldRoot, 0.9, h, 0.9, barrierMat, F.x + side * (F.halfW - 1.2), h / 2, z);
      }
      addBox(worldRoot, F.halfW * 2 - 1.2, 0.45, 0.8, barrierMat, F.x, h + 0.12, z);
    }
  }
  /* Dedicated on-ramps and off-ramps: a one-lane ribbon that climbs beside the deck. */
  for (const r of FWY_RAMPS) {
    const rampPts: { x: number; z: number; y: number; hw: number }[] = [];
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = r.gradeZ + t * (r.deckZ - r.gradeZ);
      rampPts.push({ x: freewayRampX(r, t), z, y: freewayRampY(r, t), hw: r.halfW });
    }
    ribbon(rampPts, fwyMat);
    ribbon(rampPts.map((p) => ({ ...p, y: p.y - 0.4, hw: p.hw - 0.15 })), fwyDark);
    for (const s of [-1, 1]) {
      ribbon(rampPts.map((p) => ({ x: p.x + s * (p.hw + 0.16), z: p.z, y: p.y - 0.26, hw: 0.28 })), barrierMat);
      ribbon(rampPts.map((p) => ({ x: p.x + s * (p.hw - 0.34), z: p.z, y: p.y + 0.03, hw: 0.08 })), paintMat);
      /* The inner rail stops where the ramp joins the deck. */
      const railPts = rampPts
        .filter((p) => !(s === -r.side && rampMergesAt(r.side, p.z)))
        .map((p) => ({ x: p.x + s * (p.hw - 0.1), z: p.z, y: p.y + 0.62, hw: 0.12 }));
      ribbon(railPts, barrierMat);
    }
  }
  /* Support columns under the ramps. */
  for (const c of freewayRampColumns()) {
    const h = c.y - 0.45;
    addBox(worldRoot, 0.8, h, 0.8, barrierMat, c.x, h / 2, c.z);
  }
  /* Freeway signs: on-ramp gantries, advance signs on the deck and exit boards. */
  {
    const F = FREEWAY;
    const rampAt = (id: string, t: number) => {
      const r = FWY_RAMPS.find((x) => x.id === id)!;
      return { x: freewayRampX(r, t), z: r.gradeZ + t * (r.deckZ - r.gradeZ), y: freewayRampY(r, t), r };
    };
    /* Northbound (traffic heads +z, signs face -z). */
    const nbOn = rampAt("nb-on", 0.16);
    addGantry(nbOn.x, nbOn.z, nbOn.y, nbOn.r.halfW + 0.45, -1, signMat.onRampNb, 4.2, 1.7);
    addGantry(F.x, F.flat0 - 10, freewayY(F.flat0 - 10)!, F.halfW + 0.35, -1, signMat.fwyEast, 5.0, 1.9);
    addGantry(F.x, 172, freewayY(172)!, F.halfW + 0.35, -1, signMat.exitNb, 5.0, 1.9, -3.6);
    const nbOff = rampAt("nb-off", 0.36);
    addGantry(nbOff.x, nbOff.z, nbOff.y, nbOff.r.halfW + 0.45, -1, signMat.rampNb, 3.4, 1.4);
    /* Southbound (traffic heads -z, signs face +z). */
    const sbOn = rampAt("sb-on", 0.16);
    addGantry(sbOn.x, sbOn.z, sbOn.y, sbOn.r.halfW + 0.45, 1, signMat.onRampSb, 4.2, 1.7);
    addGantry(F.x, F.flat1 - 20, freewayY(F.flat1 - 20)!, F.halfW + 0.35, 1, signMat.fwyEastSb, 5.0, 1.9);
    addGantry(F.x, 16, freewayY(16)!, F.halfW + 0.35, 1, signMat.exitSb, 5.0, 1.9, 3.6);
    const sbOff = rampAt("sb-off", 0.36);
    addGantry(sbOff.x, sbOff.z, sbOff.y, sbOff.r.halfW + 0.45, 1, signMat.rampSb, 3.4, 1.4);
    /* Yellow chevron boards at each ramp mouth. */
    for (const r of FWY_RAMPS) {
      const t = 0.04;
      const z = r.gradeZ + t * (r.deckZ - r.gradeZ);
      const xc = freewayRampX(r, t);
      const y = freewayRampY(r, t);
      const facing: 1 | -1 = r.deckZ > r.gradeZ ? -1 : 1;
      const cx = xc - r.side * (r.halfW + 1.1);
      addBox(worldRoot, 0.12, 2.2, 0.12, poleMat, cx, y + 1.1, z);
      addSignFace(worldRoot, signMat.chevron, 2.1, 0.9, cx, y + 1.75, z + facing * 0.08, facing);
    }
  }

  /* Bake the static instanced layers. */
  bakeMarks(worldRoot, roadMarks, roadMat);
  bakeMarks(worldRoot, walkMarks, walkMat);
  bakeMarks(worldRoot, curbMarks, curbMat);
  bakeMarks(worldRoot, dashMarks, yellowMat);
  bakeMarks(worldRoot, paintMarks, paintMat);
  roadMarks.length = 0;
  walkMarks.length = 0;
  curbMarks.length = 0;
  dashMarks.length = 0;
  paintMarks.length = 0;

  /* ---------------------------------------------------------------- sand ramp meshes */
  const rampGeos = RAMPS.map((r) => trackGeo(buildRampGeometry(T, r)));
  const rampBase = (r: SandRamp) =>
    DIRT_LOTS.some((l) => r.x >= l.x1 && r.x <= l.x2 && r.z >= l.z1 && r.z <= l.z2) ? LOT_TOP : 0;

  /* ---------------------------------------------------------------- chunk streamer */
  interface Chunk {
    root: THREE.Group;
    key: number;
    bx: number;
    bz: number;
    inst: { dispose(): void }[];
    geos: { dispose(): void }[];
    /* Canopy level of detail: leafy near the rider, cheap cone canopy further out. */
    leafHi: THREE.InstancedMesh;
    leafLo: THREE.InstancedMesh;
  }
  const chunks = new Map<number, Chunk>();
  const chunksRoot = new T.Group();
  worldRoot.add(chunksRoot);

  const pushTreeMark = (list: Matrix4[], x: number, y: number, z: number, sc: number) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    list.push(dummy.matrix.clone());
  };

  /* Generic shop sign faces, drawn once and reused on ground floors across the city. */
  const shopSignMats = [
    ["CAFE", "#7a2f28"], ["MARKET", "#1f5a45"], ["BOOKS", "#2c4c74"], ["CYCLES", "#3b3f47"],
    ["HARDWARE", "#6b4a1e"], ["PHARMACY", "#1f5e5e"], ["DINER", "#8a3a2a"], ["LAUNDRY", "#2f5f7a"],
    ["STUDIO", "#4a3a66"], ["GARAGE", "#43372c"], ["BAKERY", "#7a5a1e"], ["OPTICS", "#2a4a5a"],
  ].map(([text, bg]) => makeSignMat([{ text, size: 78 }], { bg, border: "#f4f7fa" }));

  const buildChunk = (bx: number, bz: number): Chunk => {
    const key = bx * 100 + bz;
    const root = new T.Group();
    chunksRoot.add(root);
    const inst: { dispose(): void }[] = [];
    const geos: { dispose(): void }[] = [];
    const plan = blockPlan(bx, bz);
    const cx = CITY_LINES[bx] + CHUNK_SIZE / 2;
    const cz = CITY_LINES[bz] + CHUNK_SIZE / 2;
    const winLit: Matrix4[] = [];
    const winDark: Matrix4[] = [];
    const trunks: Matrix4[] = [];
    const leavesHigh: Matrix4[] = [];
    const leavesLow: Matrix4[] = [];
    const tufts: Matrix4[] = [];

    const addBuilding = (px: number, pz: number, w: number, d: number, h: number, matIdx: number, maxRows: number) => {
      const mi = Math.abs(matIdx) % bldMats.length;
      const mat = bldMats[mi];
      addBox(root, w, h, d, mat, px, h / 2, pz);
      addBox(root, w + 0.5, 0.45, d + 0.5, corniceMats[mi % corniceMats.length], px, h + 0.22, pz);
      /* Ground floor band in a contrasting finish. */
      addBox(root, w + 0.28, 3.1, d + 0.28, groundBandMats[mi % groundBandMats.length], px, 1.55, pz);
      if (h > 16) {
        addBox(root, w * 0.32, 1.6, d * 0.32, bldMats[(mi + 2) % bldMats.length], px + w * 0.12, h + 1.2, pz - d * 0.1);
      }
      /* Roof plant on taller blocks. */
      if (h > 10) {
        const acN = 1 + Math.floor(hash(seed, bx * 3 + Math.round(px), bz * 5 + Math.round(pz), 61) * 3);
        for (let k = 0; k < acN; k++) {
          const axm = px + (hash(seed, k + Math.round(px), Math.round(pz), 62) - 0.5) * w * 0.6;
          const azm = pz + (hash(seed, k, Math.round(px + pz), 63) - 0.5) * d * 0.6;
          addBox(root, 1.8, 1.1, 1.5, corniceMats[(mi + k) % corniceMats.length], axm, h + 0.95, azm);
        }
      }
      /* Entrance, awning, shop sign and shop windows on one street-facing ground floor side. */
      const front = Math.floor(hash(seed, bx * 7 + Math.round(px), bz * 3 + Math.round(pz), 64) * 4);
      const span = front < 2 ? w : d;
      const faceOut = front === 0 ? [0, 1] : front === 1 ? [0, -1] : front === 2 ? [1, 0] : [-1, 0];
      const faceRy = [0, Math.PI, Math.PI / 2, -Math.PI / 2][front];
      const put = (m: THREE.Material, bw: number, bh: number, bd: number, u: number, y: number, out: number) => {
        const qx = px + faceOut[0] * ((front >= 2 ? w : d) / 2 + out) + (front < 2 ? u : 0);
        const qz = pz + faceOut[1] * ((front < 2 ? d : w) / 2 + out) + (front >= 2 ? u : 0);
        return addBox(root, bw, bh, bd, m, qx, y, qz, 0, faceRy, 0);
      };
      const doorU = (hash(seed, Math.round(px), Math.round(pz), 65) - 0.5) * span * 0.36;
      put(doorMat, 1.9, 2.5, 0.24, doorU, 1.25, 0.12);
      put(awningMats[Math.abs(Math.round(px + pz * 3)) % awningMats.length], 3.3, 0.18, 1.15, doorU, 2.98, 0.52);
      put(
        shopSignMats[Math.abs(Math.round(px * 3 + pz * 5 + mi)) % shopSignMats.length],
        Math.min(4.6, span * 0.55),
        0.78,
        0.16,
        doorU,
        4.05,
        0.1,
      );
      for (const off of [-1, 1]) {
        const u = doorU + off * Math.min(4.8, span * 0.3);
        if (Math.abs(u) < span / 2 - 1.9) {
          const litW = hash(seed, Math.round(px) + off * 3, Math.round(pz) + front, 66) > 0.5;
          put(litW ? winLitMat : winMat, 2.5, 1.85, 0.14, u, 1.95, 0.11);
        }
      }
      const rows = Math.min(high ? maxRows : Math.max(1, Math.floor(maxRows / 2)), Math.max(1, Math.floor((h - 4.2) / 4.0)));
      const colsX = Math.max(1, Math.min(7, Math.floor(w / 3.6)));
      const colsZ = Math.max(1, Math.min(7, Math.floor(d / 3.6)));
      for (let r = 0; r < rows; r++) {
        const wy = 5.4 + r * 4.0;
        if (wy > h - 1) break;
        for (let c = 0; c < colsX; c++) {
          const pxw = px + (c - (colsX - 1) / 2) * (w / colsX);
          for (const side of [-1, 1]) {
            const lit = hash(seed, bx * 7 + Math.round(pxw), bz * 9 + r * 5 + c + side, 42) > 0.52;
            pushMark(lit ? winLit : winDark, pxw, wy, pz + side * (d / 2 + 0.035), 1.45, 0.95, 0.06);
          }
        }
        for (let c = 0; c < colsZ; c++) {
          const pzw = pz + (c - (colsZ - 1) / 2) * (d / colsZ);
          for (const side of [-1, 1]) {
            const lit = hash(seed, bx * 13 + Math.round(pzw), bz * 11 + r * 7 + c + side, 43) > 0.52;
            pushMark(lit ? winLit : winDark, px + side * (w / 2 + 0.035), wy, pzw, 0.06, 0.95, 1.45);
          }
        }
      }
    };

    /* Surface parking lots: asphalt, painted bays, parked cars and a lot sign. */
    if (plan.kind === "parking" && plan.parking) {
      const L = plan.parking;
      const lw = L.x2 - L.x1;
      const ld = L.z2 - L.z1;
      addBox(root, lw + 1.0, 0.06, ld + 0.8, asphaltMat, (L.x1 + L.x2) / 2, 0.035, (L.z1 + L.z2) / 2);
      addBox(root, lw + 1.0, 0.22, 0.32, curbMat, (L.x1 + L.x2) / 2, 0.11, L.z2 + 0.5);
      const bayMarks: Matrix4[] = [];
      for (const b of plan.bays) {
        const s = b.yaw > 0 ? 1 : -1;
        pushMark(bayMarks, b.x - 1.45, 0.07, b.z, 0.1, 0.02, 5.2);
        pushMark(bayMarks, b.x + 1.45, 0.07, b.z, 0.1, 0.02, 5.2);
        pushMark(bayMarks, b.x, 0.07, b.z + s * 2.6, 2.9, 0.02, 0.1);
      }
      bakeMarks(root, bayMarks, paintMat, unitBox, inst);
      const cars = plan.parkedCars;
      if (cars.length) {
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
          const variant = c.variant % 4;
          const len = variant === 3 ? 5.0 : variant === 2 ? 4.45 : 4.25;
          const wid = variant === 3 ? 1.95 : variant === 2 ? 1.86 : 1.76;
          const bodyH = variant === 3 ? 1.15 : variant === 2 ? 0.8 : 0.62;
          const bodyY = 0.34 + bodyH / 2;
          const cabLen = variant === 3 ? len - 1.2 : variant === 2 ? 2.9 : 2.0;
          const cabH = variant === 3 ? 1.0 : variant === 2 ? 0.7 : 0.56;
          const cabY = bodyY + bodyH / 2 + cabH / 2 - 0.02;
          const az = c.yaw > 0 ? -1 : 1;
          dummy.rotation.set(0, c.yaw, 0);
          dummy.position.set(c.x, bodyY, c.z);
          dummy.scale.set(len, bodyH, wid);
          dummy.updateMatrix();
          bodies.setMatrixAt(i, dummy.matrix);
          dummy.position.set(c.x, cabY, c.z - 0.25 * az);
          dummy.scale.set(cabLen, cabH, wid - 0.12);
          dummy.updateMatrix();
          cabins.setMatrixAt(i, dummy.matrix);
          dummy.position.set(c.x, cabY + 0.02, c.z - 0.25 * az);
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
              dummy.position.set(c.x + sz, 0.32, c.z + az * sx);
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
        root.add(bodies);
        root.add(cabins);
        root.add(glasses);
        root.add(wheels);
        inst.push(bodies, cabins, glasses, wheels);
      }
      /* Lot sign post at the entrance. */
      addBox(root, 0.14, 3.0, 0.14, poleMat, L.x1 + 1.6, 1.5, L.z1 - 1.2);
      addBox(root, 0.9, 0.9, 0.08, towerCrown, L.x1 + 1.6, 3.3, L.z1 - 1.2);
    }

    if (plan.kind === "dirt") {
      const lot = DIRT_LOTS[0];
      const lw = lot.x2 - lot.x1;
      const ld = lot.z2 - lot.z1;
      addBox(root, lw, LOT_TOP * 2, ld, sandMat, (lot.x1 + lot.x2) / 2, 0, (lot.z1 + lot.z2) / 2);
      for (const m of lot.mounds) {
        const geo = buildMoundGeometry(T, m, high);
        geos.push(geo);
        root.add(new T.Mesh(geo, sandMat));
      }
      for (const rk of plan.rocks) {
        const rock = new T.Mesh(rockGeo, rockMat);
        rock.position.set(rk.x, 0.32, rk.z);
        rock.scale.setScalar(rk.scale);
        root.add(rock);
      }
      RAMPS.forEach((r, ri) => {
        if (blockIndex(r.x) !== bx || blockIndex(r.z) !== bz) return;
        const mesh = new T.Mesh(rampGeos[ri], sandMat);
        mesh.position.set(r.x, rampBase(r), r.z);
        mesh.rotation.y = -r.yaw;
        root.add(mesh);
      });
    } else if (plan.kind === "park" || plan.kind === "ramp-park") {
      addBox(root, 2.2, 0.05, 2.2, walkMat, cx, 0.03, cz);
      addBox(root, 0.9, 0.08, 0.4, poleMat, cx + 3, 0.3, cz + 2);
      if (plan.kind === "ramp-park") {
        RAMPS.forEach((r, ri) => {
          if (blockIndex(r.x) !== bx || blockIndex(r.z) !== bz) return;
          addBox(root, r.length + 6, 0.03, r.width + 5, sandMat, r.x, 0.015, r.z, 0, -r.yaw);
          const mesh = new T.Mesh(rampGeos[ri], sandMat);
          mesh.position.set(r.x, 0, r.z);
          mesh.rotation.y = -r.yaw;
          root.add(mesh);
        });
      }
    } else if (plan.kind === "tower") {
      const tx = TOWER_SPOT.x;
      const tz = TOWER_SPOT.z;
      addBox(root, 22, 2.4, 22, bldMats[3], tx, 1.2, tz);
      addBox(root, 16, 16, 16, bldMats[0], tx, 10.4, tz);
      addBox(root, 12, 26, 12, bldMats[1], tx, 31.4, tz);
      addBox(root, 8.5, 14, 8.5, bldMats[2], tx, 51.4, tz);
      addBox(root, 9.5, 0.5, 9.5, towerCrown, tx, 58.6, tz);
      addBox(root, 1.2, 12, 1.2, barrierMat, tx, 64.8, tz);
      addBox(root, 0.5, 2.2, 0.5, lampMat, tx, 71.4, tz);
      /* Vertical light fins down the shaft. */
      for (const side of [-1, 1]) {
        addBox(root, 0.35, 24, 0.5, towerCrown, tx + side * 6.15, 31.4, tz);
        addBox(root, 0.5, 24, 0.35, towerCrown, tx, 31.4, tz + side * 6.15);
      }
    } else if (plan.kind === "stadium") {
      const sx = STADIUM_SPOT.x;
      const sz = STADIUM_SPOT.z;
      const bowlGeo = new T.CylinderGeometry(24, 26.5, 12, 28, 1, true);
      geos.push(bowlGeo);
      const bowl = new T.Mesh(bowlGeo, stadiumMat);
      bowl.position.set(sx, 6, sz);
      root.add(bowl);
      const roofGeo = new T.TorusGeometry(24.5, 1.5, 6, 28);
      geos.push(roofGeo);
      const roof = new T.Mesh(roofGeo, bldMats[1]);
      roof.rotation.x = Math.PI / 2;
      roof.position.set(sx, 12.4, sz);
      root.add(roof);
      const fieldGeo = new T.CircleGeometry(21.5, 28);
      geos.push(fieldGeo);
      const field = new T.Mesh(fieldGeo, fieldMat);
      field.rotation.x = -Math.PI / 2;
      field.position.set(sx, 0.09, sz);
      root.add(field);
      for (const [ox, oz] of [[-27, -27], [27, -27], [-27, 27], [27, 27]] as [number, number][]) {
        addBox(root, 0.35, 20, 0.35, poleMat, sx + ox, 10, sz + oz);
        addBox(root, 3.2, 1.6, 0.5, lampMat, sx + ox, 20.2, sz + oz);
      }
    } else if (plan.kind === "clockpark") {
      /* Landmark: a brick clock tower with four faces, a copper roof and a lit finial. */
      const tx = cx;
      const tz = cz;
      addBox(root, 34, 0.05, 34, walkMat, tx, 0.03, tz);
      addBox(root, 7.4, 1.1, 7.4, stoneMat, tx, 0.55, tz);
      addBox(root, 4.6, 17.0, 4.6, brickMat, tx, 9.6, tz);
      addBox(root, 5.4, 0.5, 5.4, stoneMat, tx, 12.0, tz);
      addBox(root, 6.2, 1.3, 6.2, stoneMat, tx, 18.6, tz);
      addBox(root, 5.8, 5.2, 5.8, stoneMat, tx, 21.9, tz);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const face = new T.Mesh(clockFaceGeo, clockFaceMat);
        face.scale.setScalar(1.9);
        face.position.set(tx + Math.sin(a) * 2.96, 22.1, tz + Math.cos(a) * 2.96);
        face.rotation.y = a;
        root.add(face);
        const handH = addBox(root, 0.14, 0.95, 0.06, clockHandMat, tx + Math.sin(a) * 3.06, 22.35, tz + Math.cos(a) * 3.06, 0, a, 0);
        const handM = addBox(root, 0.68, 0.11, 0.06, clockHandMat, tx + Math.sin(a) * 3.06 + Math.cos(a) * 0.26, 22.05, tz + Math.cos(a) * 3.06 - Math.sin(a) * 0.26, 0, a, 0);
        void handH;
        void handM;
      }
      const clockRoofGeo = new T.ConeGeometry(4.7, 4.6, 4);
      geos.push(clockRoofGeo);
      const clockRoof = new T.Mesh(clockRoofGeo, copperMat);
      clockRoof.rotation.y = Math.PI / 4;
      clockRoof.position.set(tx, 26.8, tz);
      root.add(clockRoof);
      addBox(root, 0.3, 2.6, 0.3, towerCrown, tx, 30.4, tz);
    } else if (plan.kind === "hall") {
      /* Landmark: a domed campus hall with a six-column portico. */
      addBox(root, 40, 0.5, 33, stoneMat, cx, 0.25, cz);
      addBox(root, 34, 12, 22, stoneMat, cx, 6.5, cz);
      addBox(root, 35.4, 0.8, 23.4, corniceMats[1], cx, 12.9, cz);
      const colGeo = new T.CylinderGeometry(0.62, 0.74, 9.0, 10);
      geos.push(colGeo);
      for (let i = 0; i < 6; i++) {
        const col = new T.Mesh(colGeo, stoneMat);
        col.position.set(cx - 11 + i * 4.4, 5.7, cz - 13.2);
        root.add(col);
      }
      addBox(root, 25, 1.5, 3.6, stoneMat, cx, 10.9, cz - 13.2);
      addBox(root, 24.6, 2.4, 1.4, corniceMats[1], cx, 12.6, cz - 13.4);
      for (let s = 0; s < 3; s++) addBox(root, 27 - s * 1.4, 0.42, 1.1, stoneMat, cx, 0.24 + s * 0.4, cz - 16.6 + s * 1.0);
      /* Dark entrance doors. */
      addBox(root, 4.6, 4.2, 0.2, doorMat, cx, 3.4, cz - 11.15);
      addBox(root, 5.6, 0.5, 0.4, corniceMats[1], cx, 5.75, cz - 11.2);
      /* Drum, copper dome, lantern and accent finial. */
      const drumGeo = new T.CylinderGeometry(8.6, 8.8, 3.6, 18);
      geos.push(drumGeo);
      const drum = new T.Mesh(drumGeo, stoneMat);
      drum.position.set(cx, 15.0, cz);
      root.add(drum);
      const domeGeo = new T.SphereGeometry(8.4, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      geos.push(domeGeo);
      const dome = new T.Mesh(domeGeo, copperMat);
      dome.position.set(cx, 16.8, cz);
      root.add(dome);
      const lanternGeo = new T.CylinderGeometry(1.4, 1.6, 2.6, 10);
      geos.push(lanternGeo);
      const lantern = new T.Mesh(lanternGeo, stoneMat);
      lantern.position.set(cx, 26.6, cz);
      root.add(lantern);
      addBox(root, 0.32, 3.0, 0.32, towerCrown, cx, 29.4, cz);
    } else if (plan.kind === "works") {
      /* Landmark: a brick factory with sawtooth roofs and a tall banded chimney. */
      const fx = cx - 4;
      const fz = cz + 2;
      addBox(root, 32, 9.6, 22, brickMat, fx, 4.8, fz);
      addBox(root, 32.8, 0.5, 22.8, corniceMats[0], fx, 9.85, fz);
      for (let i = 0; i < 5; i++) {
        const px2 = fx - 11.2 + i * 5.6;
        addBox(root, 5.4, 0.24, 22.2, groundBandMats[0], px2, 11.0, fz, 0, 0, 0.66);
        addBox(root, 0.9, 2.3, 22.0, bldMats[2], px2 + 2.0, 11.1, fz);
      }
      /* Tall industrial windows along the south face. */
      for (let i = 0; i < 7; i++) {
        addBox(root, 2.2, 4.2, 0.14, winMat, fx - 12 + i * 4.0, 5.4, fz - 11.08);
      }
      addBox(root, 5.4, 4.6, 0.2, doorMat, fx, 2.8, fz - 11.1);
      const chX = cx + 15;
      const chZ = cz - 9;
      const chGeo = new T.CylinderGeometry(1.7, 2.2, 30, 14);
      geos.push(chGeo);
      const ch = new T.Mesh(chGeo, brickMat);
      ch.position.set(chX, 15, chZ);
      root.add(ch);
      addBox(root, 4.4, 0.8, 4.4, corniceMats[0], chX, 8.5, chZ);
      addBox(root, 4.2, 0.8, 4.2, corniceMats[0], chX, 18.5, chZ);
      addBox(root, 4.1, 0.8, 4.1, corniceMats[0], chX, 26.5, chZ);
      addBox(root, 4.6, 1.0, 4.6, groundBandMats[0], chX, 30.4, chZ);
    } else if (plan.kind !== "canal") {
      const maxRows = plan.kind === "core" ? 9 : plan.kind === "mid" ? 5 : plan.kind === "campus" ? 3 : plan.kind === "industrial" ? 2 : 1;
      for (const par of plan.parcels) {
        addBuilding(par.x, par.z, par.w, par.d, par.h, par.mat, maxRows);
      }
    }

    for (const t of plan.trees) {
      pushTreeMark(trunks, t.x, 1.6 * t.scale, t.z, t.scale);
      pushTreeMark(leavesHigh, t.x, 4.4 * t.scale, t.z, t.scale);
      pushTreeMark(leavesLow, t.x, 4.4 * t.scale, t.z, t.scale);
    }
    for (const l of coreJunctionLamps(bx, bz)) {
      addBox(root, 0.16, 5.2, 0.16, poleMat, l.x, 2.6, l.z);
      addBox(root, 1.2, 0.08, 0.08, poleMat, l.x - l.sx * 0.6, 5.1, l.z);
      addBox(root, 0.55, 0.14, 0.28, lampMat, l.x - l.sx * 1.15, 5.02, l.z);
    }
    /* Grass tufts in the block's grass strips. */
    const tuftN = high ? 10 : 5;
    for (let i = 0; i < tuftN; i++) {
      const tx = CITY_LINES[bx] + 1.2 + hash(seed, bx * 17 + i, bz, 53) * (CHUNK_SIZE - 2.4);
      const tz = CITY_LINES[bz] + 1.2 + hash(seed, 7 + i, bz * 19, 54) * (CHUNK_SIZE - 2.4);
      if (surfaceAtPoint(tx, tz) !== "grass") continue;
      const sc = 0.7 + hash(seed, i, 9, 56) * 0.8;
      pushTreeMark(tufts, tx, 0.21 * sc, tz, sc);
    }

    bakeMarks(root, winLit, winLitMat, unitBox, inst);
    bakeMarks(root, winDark, winMat, unitBox, inst);
    bakeMarks(root, trunks, trunkMat, trunkGeo, inst);
    bakeMarks(root, tufts, tuftMat, tuftGeo, inst);
    /* Near trees use the leafy canopy, far trees the cheap cone canopy. */
    const leafMat = leafMats[Math.abs(bx * 7 + bz + seed) % leafMats.length];
    const instOf = (list: Matrix4[], mat: THREE.Material, geo: THREE.BufferGeometry) => {
      const im = new T.InstancedMesh(geo, mat, Math.max(1, list.length));
      for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
      im.count = list.length;
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      root.add(im);
      inst.push(im);
      return im;
    };
    const leafHi = instOf(leavesHigh, leafMat, leafHighGeo);
    const leafLo = instOf(leavesLow, leafMat, leafGeo);
    return { root, key, bx, bz, inst, geos, leafHi, leafLo };
  };

  const unloadChunk = (c: Chunk) => {
    chunksRoot.remove(c.root);
    c.root.clear();
    for (const i of c.inst) i.dispose();
    for (const g of c.geos) g.dispose();
  };

  let streamBx = -1;
  let streamBz = -1;
  const streamChunks = (px: number, pz: number, force = false) => {
    const pbx = blockIndex(px);
    const pbz = blockIndex(pz);
    if (!force && pbx === streamBx && pbz === streamBz) return;
    streamBx = pbx;
    streamBz = pbz;
    const want = new Set<number>();
    for (let dbx = -CHUNK_RADIUS; dbx <= CHUNK_RADIUS; dbx++) {
      for (let dbz = -CHUNK_RADIUS; dbz <= CHUNK_RADIUS; dbz++) {
        const bx = pbx + dbx;
        const bz = pbz + dbz;
        if (bx < 0 || bx >= BLOCKS || bz < 0 || bz >= BLOCKS) continue;
        const key = bx * 100 + bz;
        want.add(key);
        if (!chunks.has(key)) chunks.set(key, buildChunk(bx, bz));
      }
    }
    for (const [key, c] of chunks) {
      if (!want.has(key)) {
        unloadChunk(c);
        chunks.delete(key);
        continue;
      }
      /* Level of detail: leafy canopies on the rider's chunk and its neighbours. */
      const near = Math.max(Math.abs(c.bx - pbx), Math.abs(c.bz - pbz)) <= 1;
      c.leafHi.visible = near;
      c.leafLo.visible = !near;
    }
  };
  streamChunks(spawn.x, spawn.z, true);

  /* ---------------------------------------------------------------- coins along the central streets */
  const coins: { x: number; z: number; collected: boolean }[] = [];
  {
    for (let x = -288; x <= 288; x += 16) coins.push({ x, z: 0, collected: false });
    for (let z = -288; z <= 288; z += 16) {
      if (z !== 0) coins.push({ x: 0, z, collected: false });
    }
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
  ownedWorld.push(coinInst);

  /* ---------------------------------------------------------------- traffic */
  const traffic = createTraffic(
    { T, worldRoot, unitBox, lambert, basic, trackGeo },
    seed,
  );

  /* ---------------------------------------------------------------- minimap cache */
  const minimapCache: MinimapData = minimapData();

  /* ---------------------------------------------------------------- runtime API */
  const outOfBoundsFn = (x: number, z: number) => outOfBounds(x, z);
  const inWaterFn = (x: number, z: number, hintY?: number) => inWaterAt(x, z, hintY);
  const collidesFn = (x: number, z: number, radius: number, hintY?: number) => collidesAt(x, z, radius, hintY);
  const heightAtFn = (x: number, z: number, hintY?: number) => heightAtPoint(x, z, hintY);
  const surfaceAtFn = (x: number, z: number, hintY?: number): SurfaceKind => surfaceAtPoint(x, z, hintY);

  let clock = 0;
  const update = (px: number, pz: number, now: number) => {
    skyRoot.position.set(px, 0, pz);
    streamChunks(px, pz);
    traffic.step(now, px, pz);
    clock = now;
    /* Coins spin and bob. */
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (c.collected) continue;
      dummy.position.set(c.x, 0.95 + Math.sin(now * 2 + i * 0.4) * 0.05, c.z);
      dummy.rotation.set(0, now * 2.8 + i * 0.5, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coinInst.setMatrixAt(i, dummy.matrix);
    }
    coinInst.instanceMatrix.needsUpdate = true;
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
    clock = t;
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

  const sampleMinimap = (_px: number, _pz: number, _radius: number): MinimapData => minimapCache;

  const dispose = () => {
    for (const c of chunks.values()) unloadChunk(c);
    chunks.clear();
    traffic.clear();
    scene.remove(worldRoot);
    chunksRoot.clear();
    worldRoot.clear();
    for (const o of ownedWorld) o.dispose();
    ownedWorld.length = 0;
    void clock;
  };

  return {
    spawn,
    get activeChunks() {
      return chunks.size;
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
    collectCoins,
    spinCoins: spin,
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

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
const hash = (seed: number, a: number, b: number, salt: number): number => {
  const x = Math.sin(seed * 0.001 + a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Leafy tree canopy for close range: low-poly leaf blobs with flat leaf cards breaking the
 * silhouette. The rider's chunk and its neighbours use this; further chunks use the cheap
 * cone canopy instead.
 */
function buildLeafyCanopy(T: typeof import("three")): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blob = new T.IcosahedronGeometry(0.72, 1);
  const blobs: [number, number, number, number][] = [
    [0, 0.15, 0, 1.05], [0.85, 0.35, 0.25, 0.82], [-0.8, 0.3, -0.2, 0.86], [0.15, 0.75, -0.5, 0.8],
    [-0.35, 0.6, 0.6, 0.78], [0.3, -0.45, 0.35, 0.72], [-0.25, -0.4, -0.55, 0.7], [0.95, -0.15, -0.35, 0.6],
  ];
  for (const [x, y, z, s] of blobs) {
    const g = blob.clone();
    g.scale(s, s * 0.86, s);
    g.translate(x, y, z);
    parts.push(g);
  }
  for (let i = 0; i < 28; i++) {
    const g = new T.PlaneGeometry(0.66, 0.36).toNonIndexed();
    const a = (i / 28) * Math.PI * 2 * 3.0 + 0.4;
    const yy = -0.55 + ((i * 0.37) % 1) * 1.75;
    const rr = 1.25 + ((i * 0.53) % 1) * 0.6;
    g.rotateX(-0.5 + ((i * 0.29) % 1) * 1.0);
    g.rotateY(a);
    g.rotateZ(((i * 0.41) % 1 - 0.5) * 1.6);
    g.translate(Math.cos(a) * rr, yy, Math.sin(a) * rr);
    parts.push(g);
  }
  blob.dispose();
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? new T.IcosahedronGeometry(1.5, 1);
}

/** Sand ramp wedge: top surface matches rampLift, with a vertical back face at the lip. */
function buildRampGeometry(T: typeof import("three"), r: SandRamp): THREE.BufferGeometry {
  const hw = r.width / 2;
  const hl = r.length / 2;
  const h = r.height;
  const pos: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const steps = 6;
  /* Top surface: local +x is up the ramp (u), local z is across (v). */
  for (let i = 0; i < steps; i++) {
    const u0 = -hl + (r.length * i) / steps;
    const u1 = -hl + (r.length * (i + 1)) / steps;
    const y0 = (h * i) / steps;
    const y1 = (h * (i + 1)) / steps;
    tri([u0, y0, -hw], [u1, y1, -hw], [u1, y1, hw]);
    tri([u0, y0, -hw], [u1, y1, hw], [u0, y0, hw]);
  }
  /* Vertical back face at the lip. */
  tri([hl, h, -hw], [hl, 0, -hw], [hl, 0, hw]);
  tri([hl, h, -hw], [hl, 0, hw], [hl, h, hw]);
  /* Side walls. */
  for (const s of [-1, 1]) {
    const z = s * hw;
    tri([-hl, 0, z], [hl, 0, z], [hl, h, z]);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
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
