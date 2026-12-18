/**
 * Ride Your Setup - optional rideable prototype, lazily loaded from Build a Bike
 * and the Simulations overview.
 *
 * Contract with callers:
 *   default export RideYourSetup({ choices, onExit })
 *   - choices: the current BuildChoices from the build lab
 *   - onExit(): close the ride and return to the same build
 *
 * The ride is a fictional simulation prototype. It turns the build lab's own
 * estimates (top speed, launch torque, peak power, weight) into a speed and an
 * acceleration so two builds feel different. It is not real riding guidance.
 *
 * The world is a compact closed loop (~509 m): straights, four right-hand
 * corners, four junctions (two four-way, two three-way) with stop signs,
 * traffic lights, crossings and lane paint, and gentle hills. The first
 * junction sits ~40 m from the start so a short ride reaches one early.
 * Coins, objectives, pedestrians, other bikers, traffic, wheelies and crash
 * ragdoll + respawn all live in this chunk; nothing here loads until launch.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Group, InstancedMesh, Material, Mesh, Object3D, Quaternion, Scene, Vector3, WebGLRenderer } from "three";
import type { BuildChoices } from "../lib/buildModel";
import {
  createRideState,
  mphOf,
  rideSpec,
  stepRide,
  type RideSpec,
  type RideState,
} from "./rideModel";
import "../styles/ride.css";

type Three = typeof import("three");

const PATH_STEP = 0.5;
const ROAD_HALF = 4.8;
const WALK_OUT = 7.0;
const BUILDING_HIT = 8.2;
const WHEEL_R = 0.33;
const REAR_OFFSET = 0.72;
const WHEELIE_MAX = 0.42;

/* ------------------------------------------------------------------ path */

type Piece = { t: "s"; len: number } | { t: "a"; r: number };

/** Clockwise rounded rectangle; every corner is a 90 degree right turn. */
const PIECES: Piece[] = [
  { t: "s", len: 80 },
  { t: "a", r: 14 },
  { t: "s", len: 106 },
  { t: "a", r: 20 },
  { t: "s", len: 94 },
  { t: "a", r: 16 },
  { t: "s", len: 102 },
  { t: "a", r: 22 },
  { t: "s", len: 14 },
];

interface PathPt {
  s: number;
  x: number;
  y: number;
  z: number;
  /** Heading angle: forward = (sin h, 0, -cos h); right = (cos h, 0, sin h). */
  h: number;
}

interface Junction {
  s: number;
  kind: 3 | 4;
  /** For a T junction: which side (lateral sign) the side street leaves on. */
  out: number;
}

interface Loop {
  pts: PathPt[];
  len: number;
  junctions: Junction[];
}

interface Frame {
  x: number;
  y: number;
  z: number;
  h: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  /** Slope along the path at this point (rise / run). */
  slope: number;
}

const mod = (v: number, m: number) => ((v % m) + m) % m;
/** Signed shortest distance from a to b on a loop of length len. */
const wrapDiff = (a: number, len: number) => a - Math.round(a / len) * len;

/** Smooth hills kept clear of the junctions; returns metres above the base. */
function elevAt(s: number, len: number): number {
  const spec: [number, number, number][] = [
    [0.04, 0.022, 1.5],
    [0.35, 0.05, 4.0],
    [0.52, 0.03, 3.0],
    [0.75, 0.04, 4.2],
  ];
  let y = 0;
  for (const [frac, halfFrac, amp] of spec) {
    const c = frac * len;
    const hw = halfFrac * len;
    const d = Math.abs(s - c);
    if (d < hw) y += amp * 0.5 * (1 + Math.cos((Math.PI * d) / hw));
  }
  return y;
}

function buildLoop(): Loop {
  const pts: PathPt[] = [{ s: 0, x: 0, y: 0, z: 0, h: 0 }];
  let x = 0;
  let z = 0;
  let h = 0;
  let s = 0;
  const starts: number[] = [];
  for (const piece of PIECES) {
    starts.push(s);
    const len = piece.t === "s" ? piece.len : (Math.PI / 2) * piece.r;
    const n = Math.max(1, Math.round(len / PATH_STEP));
    const ds = len / n;
    for (let i = 0; i < n; i++) {
      if (piece.t === "s") {
        x += Math.sin(h) * ds;
        z -= Math.cos(h) * ds;
      } else {
        const dh = ds / piece.r;
        x += Math.sin(h + dh / 2) * ds;
        z -= Math.cos(h + dh / 2) * ds;
        h += dh;
      }
      s += ds;
      pts.push({ s, x, y: 0, z, h });
    }
  }
  const len = s;
  /* Close the seam exactly so the last sample meets the first. */
  pts[pts.length - 1].x = pts[0].x;
  pts[pts.length - 1].z = pts[0].z;
  pts[pts.length - 1].h = pts[0].h + Math.PI * 2;
  for (const p of pts) p.y = elevAt(Math.min(p.s, len), len);
  pts[pts.length - 1].y = pts[0].y;
  const junctions: Junction[] = [
    { s: starts[0] + 40, kind: 4, out: 0 },
    { s: starts[2] + 40, kind: 3, out: -1 },
    { s: starts[4] + 50, kind: 4, out: 0 },
    { s: starts[6] + 55, kind: 3, out: 1 },
  ];
  return { pts, len, junctions };
}

function sampleAt(loop: Loop, sRaw: number): Frame {
  const len = loop.len;
  const s = mod(sRaw, len);
  const pts = loop.pts;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[Math.min(lo + 1, pts.length - 1)];
  const span = b.s - a.s || 1;
  const t = Math.min(1, Math.max(0, (s - a.s) / span));
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  const y = a.y + (b.y - a.y) * t;
  const h = a.h + (b.h - a.h) * t;
  const ahead = elevAt(mod(s + 0.75, len), len);
  const behind = elevAt(mod(s - 0.75 + len, len), len);
  return {
    x,
    y,
    z,
    h,
    fx: Math.sin(h),
    fz: -Math.cos(h),
    rx: Math.cos(h),
    rz: Math.sin(h),
    slope: (ahead - behind) / 1.5,
  };
}

/** Deterministic pseudo-random so the street is the same every visit. */
const rand = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/* ------------------------------------------------------------------ input */

interface Keys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  wheelie: boolean;
}
interface Touch {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
}

interface Car {
  group: Group;
  s: number;
  lane: number;
  dir: 1 | -1;
  speed: number;
}
interface Biker {
  group: Group;
  s: number;
  lane: number;
  dir: 1 | -1;
  speed: number;
  wheelA: Mesh;
  wheelB: Mesh;
  spin: number;
}
interface Ped {
  group: Group;
  legL: Group;
  legR: Group;
  s: number;
  lat: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
}
interface Coin {
  s: number;
  lat: number;
  collected: boolean;
}

interface World {
  loop: Loop;
  bikeRoot: Group;
  pitchNode: Group;
  tilt: Group;
  rider: Group;
  riderHome: [number, number, number];
  frontWheel: Group;
  rearWheel: Group;
  cars: Car[];
  bikers: Biker[];
  peds: Ped[];
  coins: Coin[];
  coinMesh: InstancedMesh;
  dummy: Object3D;
  setSignals: (green: boolean) => void;
  dispose: () => void;
}

const COIN_ROWS: [number, number, number][] = [
  /* [start s, lateral, count] - first row is 15 m in. */
  [15, -1.6, 5],
  [24, 1.8, 5],
  [56, 0, 5],
  [86, 0, 5],
  [112, 1.7, 5],
  [123, -1.7, 5],
  [156, 0.5, 5],
  [168, -1.8, 5],
  [193, 1.7, 5],
  [248, 1.8, 5],
  [260, -1.6, 5],
  [272, 1.8, 5],
  [300, -1.7, 5],
  [315, 1.6, 5],
  [348, 0, 5],
  [370, -1.8, 5],
  [384, 1.8, 5],
  [396, 0, 5],
  [426, 1.7, 5],
  [440, -1.6, 5],
  [470, 0, 5],
  [492, 0, 4],
];

function buildWorld(T: Three, scene: Scene, accent: number): World {
  const geometries = new Set<{ dispose: () => void }>();
  const materials = new Set<{ dispose: () => void }>();
  const geo = <G extends { dispose: () => void }>(g: G): G => {
    geometries.add(g);
    return g;
  };
  const mat = <M extends { dispose: () => void }>(m: M): M => {
    materials.add(m);
    return m;
  };

  const loop = buildLoop();
  const L = loop.len;
  const pts = loop.pts;

  /* ------------------------------------------------------------ materials */
  const asphaltMat = mat(new T.MeshLambertMaterial({ color: 0x20252e }));
  const crossMat = mat(new T.MeshLambertMaterial({ color: 0x1f242c }));
  const walkMat = mat(new T.MeshLambertMaterial({ color: 0x3a404a }));
  const terrainMat = mat(new T.MeshLambertMaterial({ color: 0x14181e }));
  const groundMat = mat(new T.MeshLambertMaterial({ color: 0x0d1014 }));
  const paintMat = mat(new T.MeshLambertMaterial({ color: 0xd5dbe4, emissive: 0x23272d }));
  const yellowMat = mat(new T.MeshLambertMaterial({ color: 0xe8c14a, emissive: 0x3a2f0c }));
  const poleMat = mat(new T.MeshLambertMaterial({ color: 0x3b414a }));
  const lampMat = mat(new T.MeshBasicMaterial({ color: 0xfff0cc }));
  const stopRedMat = mat(new T.MeshLambertMaterial({ color: 0xc8281e, emissive: 0x3a0705 }));
  const stopWhiteMat = mat(new T.MeshLambertMaterial({ color: 0xf2f2f2 }));
  const amberDim = mat(new T.MeshBasicMaterial({ color: 0x4a3a1e }));
  const lampRed = mat(new T.MeshBasicMaterial({ color: 0xff453a }));
  const lampGreen = mat(new T.MeshBasicMaterial({ color: 0x1c3a2a }));
  const bldMats = [0x232830, 0x2a303a, 0x1f242c, 0x2e3540, 0x2b2f3a].map((c) =>
    mat(new T.MeshLambertMaterial({ color: c })),
  );
  const winMat = mat(new T.MeshBasicMaterial({ color: 0x7d90a5 }));
  const winLitMat = mat(new T.MeshBasicMaterial({ color: accent }));
  const coinMat = mat(new T.MeshLambertMaterial({ color: 0xffc63d, emissive: 0x8a5c00, emissiveIntensity: 0.8 }));

  /* ------------------------------------------------------------ ribbon builder */
  const addRibbon = (
    latA: number,
    latB: number,
    lift: number,
    material: Material,
  ) => {
    const n = pts.length;
    const pos = new Float32Array(n * 2 * 3);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const rx = Math.cos(p.h);
      const rz = Math.sin(p.h);
      const o = i * 6;
      pos[o] = p.x + rx * latA;
      pos[o + 1] = p.y + lift;
      pos[o + 2] = p.z + rz * latA;
      pos[o + 3] = p.x + rx * latB;
      pos[o + 4] = p.y + lift;
      pos[o + 5] = p.z + rz * latB;
    }
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    const g = geo(new T.BufferGeometry());
    g.setAttribute("position", new T.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new T.Mesh(g, material);
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };

  /* ------------------------------------------------------------ road surfaces */
  addRibbon(-ROAD_HALF, ROAD_HALF, 0.0, asphaltMat);
  addRibbon(-WALK_OUT, -ROAD_HALF, 0.14, walkMat);
  addRibbon(ROAD_HALF, WALK_OUT, 0.14, walkMat);
  /* Verge / terrain strips follow the hills on both sides. */
  addRibbon(-15, -WALK_OUT, -0.06, terrainMat);
  addRibbon(WALK_OUT, 15, -0.06, terrainMat);
  /* A dark base plane far below fills what sits beyond the terrain ribbon. */
  const base = new T.Mesh(geo(new T.PlaneGeometry(700, 700)), groundMat);
  base.rotation.x = -Math.PI / 2;
  base.position.set(70, -1.4, -30);
  scene.add(base);

  /* ------------------------------------------------------------ paint quads */
  const whitePos: number[] = [];
  const yellowPos: number[] = [];
  const quad = (arr: number[], s0: number, s1: number, lat0: number, lat1: number, lift: number) => {
    const a = sampleAt(loop, s0);
    const b = sampleAt(loop, s1);
    const p = (f: Frame, lat: number, yLift: number): [number, number, number] => [
      f.x + f.rx * lat,
      f.y + yLift,
      f.z + f.rz * lat,
    ];
    const A = p(a, lat0, lift);
    const B = p(a, lat1, lift);
    const C = p(b, lat1, lift);
    const D = p(b, lat0, lift);
    arr.push(...A, ...B, ...C, ...A, ...C, ...D);
  };
  /* Flat rectangles placed in a single frame (markings aligned to one point). */
  const plate = (
    arr: number[],
    f: Frame,
    along0: number,
    along1: number,
    lat0: number,
    lat1: number,
    lift: number,
  ) => {
    const p = (along: number, lat: number): [number, number, number] => [
      f.x + f.fx * along + f.rx * lat,
      f.y + lift,
      f.z + f.fz * along + f.rz * lat,
    ];
    const A = p(along0, lat0);
    const B = p(along0, lat1);
    const C = p(along1, lat1);
    const D = p(along1, lat0);
    arr.push(...A, ...B, ...C, ...A, ...C, ...D);
  };

  const nearJunction = (s: number, pad: number) =>
    loop.junctions.some((j) => Math.abs(wrapDiff(s - j.s, L)) < pad);

  /* Edge lines. */
  addRibbon(ROAD_HALF - 0.42, ROAD_HALF - 0.32, 0.022, paintMat);
  addRibbon(-ROAD_HALF + 0.32, -ROAD_HALF + 0.42, 0.022, paintMat);

  /* Centre dashes (yellow), skipping junctions. */
  for (let s = 0; s < L - 2; s += 7) {
    if (nearJunction(s, 9) || nearJunction(s + 3.2, 9)) continue;
    quad(yellowPos, s, s + 3.2, -0.09, 0.09, 0.024);
  }

  const addWhiteGeo = (arr: number[]) => {
    if (!arr.length) return;
    const g = geo(new T.BufferGeometry());
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(arr), 3));
    g.computeVertexNormals();
    const m = new T.Mesh(g, paintMat);
    m.frustumCulled = false;
    scene.add(m);
  };
  {
    const g = geo(new T.BufferGeometry());
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(yellowPos), 3));
    g.computeVertexNormals();
    const m = new T.Mesh(g, yellowMat);
    m.frustumCulled = false;
    scene.add(m);
  }

  /* ------------------------------------------------------------ junctions */
  const makeStopSign = (): Group => {
    const g = new T.Group();
    const pole = new T.Mesh(geo(new T.CylinderGeometry(0.045, 0.05, 2.2, 8)), poleMat);
    pole.position.y = 1.1;
    g.add(pole);
    const back = new T.Mesh(geo(new T.CylinderGeometry(0.5, 0.5, 0.04, 8)), stopWhiteMat);
    back.rotation.x = Math.PI / 2;
    back.position.set(0, 2.25, 0.04);
    g.add(back);
    const face = new T.Mesh(geo(new T.CylinderGeometry(0.42, 0.42, 0.04, 8)), stopRedMat);
    face.rotation.x = Math.PI / 2;
    face.position.set(0, 2.25, 0.075);
    g.add(face);
    return g;
  };

  const makeTrafficLight = (): Group => {
    const g = new T.Group();
    const pole = new T.Mesh(geo(new T.CylinderGeometry(0.07, 0.09, 4.6, 8)), poleMat);
    pole.position.y = 2.3;
    g.add(pole);
    const arm = new T.Mesh(geo(new T.BoxGeometry(3.2, 0.08, 0.08)), poleMat);
    arm.position.set(-1.55, 4.45, 0);
    g.add(arm);
    const head = new T.Mesh(geo(new T.BoxGeometry(0.38, 1.05, 0.26)), new T.MeshLambertMaterial({ color: 0x12151a }));
    materials.add(head.material as Material);
    head.position.set(-3.05, 3.86, 0.06);
    g.add(head);
    const lampGeo = geo(new T.SphereGeometry(0.095, 10, 8));
    const r = new T.Mesh(lampGeo, lampRed);
    r.position.set(-3.05, 4.18, 0.2);
    g.add(r);
    const a = new T.Mesh(lampGeo, amberDim);
    a.position.set(-3.05, 3.86, 0.2);
    g.add(a);
    const gr = new T.Mesh(lampGeo, lampGreen);
    gr.position.set(-3.05, 3.54, 0.2);
    g.add(gr);
    return g;
  };

  const placeFrame = (s: number, lat: number): Frame => {
    const f = sampleAt(loop, s);
    return { ...f, x: f.x + f.rx * lat, z: f.z + f.rz * lat };
  };

  for (const j of loop.junctions) {
    /* Side street: a flat slab of asphalt meeting the main road. */
    const f = sampleAt(loop, j.s);
    const sideGroup = new T.Group();
    sideGroup.position.set(f.x, f.y, f.z);
    sideGroup.rotation.y = -f.h;
    if (j.kind === 4) {
      const slab = new T.Mesh(geo(new T.BoxGeometry(48, 0.12, 9.6)), crossMat);
      slab.position.set(0, -0.05, 0);
      sideGroup.add(slab);
      for (const sx of [-1, 1]) {
        const walk = new T.Mesh(geo(new T.BoxGeometry(16, 0.16, 2.2)), walkMat);
        walk.position.set(sx * (ROAD_HALF + 2.2 + 8), 0.08, 0);
        sideGroup.add(walk);
      }
    } else {
      const start = j.out * 4.4;
      const end = j.out * 27;
      const slab = new T.Mesh(geo(new T.BoxGeometry(Math.abs(end - start), 0.12, 9.6)), crossMat);
      slab.position.set((start + end) / 2, -0.05, 0);
      sideGroup.add(slab);
      for (const sz of [-1, 1]) {
        const walk = new T.Mesh(geo(new T.BoxGeometry(Math.abs(end - start), 0.16, 2.2)), walkMat);
        walk.position.set((start + end) / 2, 0.08, sz * (ROAD_HALF + 1.1));
        sideGroup.add(walk);
      }
    }
    scene.add(sideGroup);

    /* Crosswalks on both approaches. */
    for (const dir of [-1, 1]) {
      const sc = j.s + dir * 8.2;
      const fs = sampleAt(loop, sc);
      for (let lat = -4.2; lat < 4.1; lat += 1.05) {
        plate(whitePos, fs, -1.0, 1.0, lat, lat + 0.55, 0.026);
      }
      /* Stop bar across the approaching lane. */
      const sb = sampleAt(loop, j.s + dir * 6.3);
      plate(whitePos, sb, -0.22, 0.22, dir > 0 ? 0.2 : -4.4, dir > 0 ? 4.4 : -0.2, 0.026);
      /* Straight-ahead arrow 16 m before the junction. */
      const ar = sampleAt(loop, j.s + dir * 18);
      const al = dir > 0 ? 2.35 : -2.35;
      plate(whitePos, ar, 0, 2.0, al - 0.1, al + 0.1, 0.026);
      plate(whitePos, ar, 2.0, 2.9, al - 0.36, al + 0.36, 0.026);
      plate(whitePos, ar, 2.9, 3.7, al - 0.12, al + 0.12, 0.026);

    }
  }

  /* Stop signs + lights facing each approach (forward = +lat side, oncoming = -lat). */
  for (const j of loop.junctions) {
    for (const dir of [1, -1] as const) {
      /* dir +1: forward traffic (approaches from s < j.s); sign sits on the right
         shoulder (lat +5.8), faces toward +Z local. dir -1: mirrored. */
      const lat = dir > 0 ? 5.8 : -5.8;
      const fSign = placeFrame(j.s - dir * 8.6, lat);
      const sign = makeStopSign();
      sign.position.set(fSign.x, fSign.y + 0.14, fSign.z);
      sign.rotation.y = -fSign.h + (dir > 0 ? 0 : Math.PI);
      scene.add(sign);

      const fLight = placeFrame(j.s - dir * 7.2, dir > 0 ? 6.2 : -6.2);
      const light = makeTrafficLight();
      light.position.set(fLight.x, fLight.y + 0.14, fLight.z);
      light.rotation.y = -fLight.h + (dir > 0 ? 0 : Math.PI);
      if (dir < 0) {
        /* Mirror the arm so the head still hangs over the oncoming lane. */
        light.scale.x = -1;
      }
      scene.add(light);

    }
  }

  addWhiteGeo(whitePos);

  /* ------------------------------------------------------------ street lamps */
  for (let s = 12; s < L - 8; s += 31) {
    const side = Math.round(s / 31) % 2 === 0 ? 1 : -1;
    const f = placeFrame(s, side * 7.45);
    const g = new T.Group();
    g.position.set(f.x, f.y + 0.1, f.z);
    g.rotation.y = -f.h;
    const pole = new T.Mesh(geo(new T.CylinderGeometry(0.055, 0.08, 4.7, 6)), poleMat);
    pole.position.y = 2.35;
    g.add(pole);
    const arm = new T.Mesh(geo(new T.BoxGeometry(1.4, 0.07, 0.07)), poleMat);
    arm.position.set(-side * 0.7, 4.66, 0);
    g.add(arm);
    const head = new T.Mesh(geo(new T.BoxGeometry(0.6, 0.12, 0.3)), lampMat);
    head.position.set(-side * 1.35, 4.6, 0);
    g.add(head);
    scene.add(g);
  }

  /* ------------------------------------------------------------ buildings */
  const addBuilding = (s: number, side: number, salt: number) => {
    const w = 8 + rand(salt) * 5; // along the road
    const d = 7.5 + rand(salt + 1) * 5; // depth away from the road
    const h = 7 + rand(salt + 2) * 14;
    const f = sampleAt(loop, s);
    const g = new T.Group();
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = -f.h;
    const x = side * (WALK_OUT + 1.5 + d / 2);
    const body = new T.Mesh(geo(new T.BoxGeometry(d, h, w)), bldMats[Math.floor(rand(salt + 3) * bldMats.length)]);
    body.position.set(x, h / 2 - 0.2, 0);
    g.add(body);
    const rows = h > 15 ? 3 : 2;
    const faceX = side * (WALK_OUT + 1.5) - side * 0.03;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 2; c++) {
        if (rand(salt + 5 + r * 3 + c) < 0.25) continue;
        const win = new T.Mesh(
          geo(new T.BoxGeometry(0.08, 0.55 + rand(salt + 9 + r) * 0.6, 1.2 + rand(salt + 11 + c) * 0.9)),
          rand(salt + 13 + r * 2 + c) > 0.55 ? winLitMat : winMat,
        );
        win.position.set(faceX, h * (0.24 + r * 0.24), (c - 0.5) * w * 0.48);
        g.add(win);
      }
    }
    scene.add(g);
  };

  const BUILD_RANGES: [number, number][] = [
    [50, 76],
    [107, 133],
    [151, 201],
    [245, 280],
    [299, 326],
    [362, 401],
    [425, 454],
  ];
  BUILD_RANGES.forEach(([a, b], ri) => {
    let s = a;
    let k = 0;
    while (s < b) {
      const w = 9.5;
      if (s + w > b) break;
      for (const side of [-1, 1]) {
        addBuilding(s + w / 2, side, ri * 37 + k * 5 + (side > 0 ? 0 : 2.5));
      }
      s += w + 1.4;
      k++;
    }
  });

  /* ------------------------------------------------------------ coins */
  const coins: Coin[] = [];
  for (const [start, lat, count] of COIN_ROWS) {
    for (let i = 0; i < count; i++) {
      coins.push({ s: start + i * 2.2, lat, collected: false });
    }
  }
  const coinGeo = geo(new T.CylinderGeometry(0.2, 0.2, 0.055, 14));
  coinGeo.rotateX(Math.PI / 2);
  const coinMesh = new T.InstancedMesh(coinGeo, coinMat, coins.length);
  coinMesh.frustumCulled = false;
  scene.add(coinMesh);
  const dummy = new T.Object3D();

  /* ------------------------------------------------------------ traffic */
  const carBodyGeo = geo(new T.BoxGeometry(1.8, 0.62, 4.1));
  const carCabGeo = geo(new T.BoxGeometry(1.55, 0.5, 1.9));
  const carWheelGeo = geo(new T.BoxGeometry(0.22, 0.56, 0.56));
  const carLightGeo = geo(new T.BoxGeometry(0.34, 0.12, 0.05));
  const carMats = [0x3d4654, 0x4b3d3d, 0x2f4a44, 0x4a4a3a, 0x394a63, 0x44404f].map((c) =>
    mat(new T.MeshLambertMaterial({ color: c })),
  );
  const carDark = mat(new T.MeshLambertMaterial({ color: 0x0d0f12 }));
  const tailMat = mat(new T.MeshBasicMaterial({ color: 0xff5a4d }));
  const headLightMat = mat(new T.MeshBasicMaterial({ color: 0xfff3d6 }));

  const makeCar = (i: number): Group => {
    const g = new T.Group();
    /* Yaw first, then pitch about the car's own axle; default XYZ would roll it sideways
       on hills whenever it heads east or west. */
    g.rotation.order = "YXZ";
    const body = new T.Mesh(carBodyGeo, carMats[i % carMats.length]);
    body.position.y = 0.62;
    g.add(body);
    const cab = new T.Mesh(carCabGeo, carDark);
    cab.position.set(0, 1.12, -0.15);
    g.add(cab);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const w = new T.Mesh(carWheelGeo, carDark);
        w.position.set(sx * 0.82, 0.3, sz * 1.3);
        g.add(w);
      }
    }
    for (const sx of [-1, 1]) {
      const tail = new T.Mesh(carLightGeo, tailMat);
      tail.position.set(sx * 0.58, 0.68, 2.06);
      g.add(tail);
      const head = new T.Mesh(carLightGeo, headLightMat);
      head.position.set(sx * 0.58, 0.68, -2.06);
      g.add(head);
    }
    return g;
  };

  const cars: Car[] = [];
  for (let i = 0; i < 6; i++) {
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const g = makeCar(i);
    scene.add(g);
    cars.push({
      group: g,
      s: 46 + i * 78 + rand(i + 41) * 14,
      lane: dir === 1 ? 2.35 : -2.35,
      dir,
      speed: dir === 1 ? 5.5 + rand(i + 21) * 2.5 : 6.2 + rand(i + 31) * 3,
    });
  }

  /* ------------------------------------------------------------ other bikers */
  const bikeTireGeo = geo(new T.TorusGeometry(0.24, 0.05, 7, 16));
  bikeTireGeo.rotateY(Math.PI / 2);
  const bikeFrameGeo = geo(new T.BoxGeometry(0.08, 0.08, 0.86));
  const bikeBodyMat = mat(new T.MeshLambertMaterial({ color: 0x3a4a5e }));
  const bikeTireMat = mat(new T.MeshLambertMaterial({ color: 0x101318 }));
  const bikerShirtMats = [0x4f6b8a, 0x8a5a4f, 0x4f8a6b].map((c) => mat(new T.MeshLambertMaterial({ color: c })));

  const makeBiker = (i: number): { group: Group; wheelA: Mesh; wheelB: Mesh } => {
    const g = new T.Group();
    g.rotation.order = "YXZ";
    const wheel = () => new T.Mesh(bikeTireGeo, bikeTireMat);
    const wA = wheel();
    wA.position.set(0, 0.29, 0.55);
    const wB = wheel();
    wB.position.set(0, 0.29, -0.55);
    g.add(wA, wB);
    const frame = new T.Mesh(bikeFrameGeo, bikeBodyMat);
    frame.position.set(0, 0.58, 0);
    frame.rotation.x = 0.12;
    g.add(frame);
    const body = new T.Mesh(geo(new T.BoxGeometry(0.32, 0.54, 0.24)), bikerShirtMats[i % bikerShirtMats.length]);
    body.position.set(0, 0.98, 0.06);
    body.rotation.x = -0.3;
    g.add(body);
    const head = new T.Mesh(geo(new T.SphereGeometry(0.125, 10, 8)), bikeBodyMat);
    head.position.set(0, 1.34, -0.14);
    g.add(head);
    return { group: g, wheelA: wA, wheelB: wB };
  };

  const bikers: Biker[] = [
    { s: 70, lane: 1.6, dir: 1, speed: 4.2, i: 0 },
    { s: 236, lane: 3.2, dir: 1, speed: 3.6, i: 1 },
    { s: 150, lane: -1.7, dir: -1, speed: 4.8, i: 2 },
  ].map((b) => {
    const made = makeBiker(b.i);
    scene.add(made.group);
    return { group: made.group, s: b.s, lane: b.lane, dir: b.dir as 1 | -1, speed: b.speed, wheelA: made.wheelA, wheelB: made.wheelB, spin: b.i };
  });

  /* ------------------------------------------------------------ pedestrians */
  const pedLegGeo = geo(new T.BoxGeometry(0.13, 0.5, 0.15));
  const pedBodyGeo = geo(new T.BoxGeometry(0.36, 0.55, 0.24));
  const pedHeadGeo = geo(new T.SphereGeometry(0.13, 10, 8));
  const pedMats = [0x55657a, 0x7a6a55, 0x4f7a6b, 0x6b5a7a].map((c) => mat(new T.MeshLambertMaterial({ color: c })));
  const pedSkin = mat(new T.MeshLambertMaterial({ color: 0xc9a184 }));
  const peds: Ped[] = [];
  for (let i = 0; i < 12; i++) {
    const g = new T.Group();
    const legL = new T.Group();
    const l = new T.Mesh(pedLegGeo, pedMats[i % pedMats.length]);
    l.position.y = -0.25;
    legL.add(l);
    legL.position.set(-0.1, 0.5, 0);
    const legR = new T.Group();
    const r = new T.Mesh(pedLegGeo, pedMats[i % pedMats.length]);
    r.position.y = -0.25;
    legR.add(r);
    legR.position.set(0.1, 0.5, 0);
    const body = new T.Mesh(pedBodyGeo, pedMats[(i + 1) % pedMats.length]);
    body.position.y = 0.92;
    const head = new T.Mesh(pedHeadGeo, pedSkin);
    head.position.y = 1.33;
    g.add(legL, legR, body, head);
    scene.add(g);
    const side = i % 2 === 0 ? 1 : -1;
    peds.push({
      group: g,
      legL,
      legR,
      s: 12 + i * 41 + rand(i + 60) * 18,
      lat: side * (5.9 + rand(i + 70) * 0.7),
      dir: i % 3 === 0 ? -1 : 1,
      speed: 0.8 + rand(i + 80) * 0.5,
      phase: rand(i + 90) * 6.28,
    });
  }

  /* ------------------------------------------------------------ the bike */
  const bikeRoot = new T.Group();
  scene.add(bikeRoot);
  const pitchNode = new T.Group();
  bikeRoot.add(pitchNode);
  const tilt = new T.Group();
  tilt.position.set(0, 0, -REAR_OFFSET);
  pitchNode.add(tilt);

  const tireMat = mat(new T.MeshLambertMaterial({ color: 0x0d0f12 }));
  const frameMat = mat(new T.MeshLambertMaterial({ color: 0x4b5563 }));
  const metalMat = mat(new T.MeshLambertMaterial({ color: 0x8d97a5 }));
  const accentMat = mat(new T.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.4 }));
  const seatMat = mat(new T.MeshLambertMaterial({ color: 0x15171b }));
  const lightMat = mat(new T.MeshBasicMaterial({ color: 0xfff3d6 }));
  const riderMat = mat(new T.MeshLambertMaterial({ color: 0x2c3d59 }));
  const helmetMat = mat(new T.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.25 }));

  const hubGeo = geo(new T.CylinderGeometry(0.055, 0.055, 0.14, 10));
  hubGeo.rotateZ(Math.PI / 2);

  const makeWheel = () => {
    const g = new T.Group();
    g.add(new T.Mesh(bikeTireGeo, tireMat));
    g.add(new T.Mesh(hubGeo, metalMat));
    return g;
  };
  const rearWheel = makeWheel();
  rearWheel.position.set(0, WHEEL_R, 0.72);
  tilt.add(rearWheel);
  const frontWheel = makeWheel();
  frontWheel.position.set(0, WHEEL_R, -0.72);
  frontWheel.rotation.order = "YXZ";
  tilt.add(frontWheel);

  const box = (w: number, h: number, d: number, material: Material, x: number, y: number, z: number, rx = 0) => {
    const m = new T.Mesh(geo(new T.BoxGeometry(w, h, d)), material);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    tilt.add(m);
    return m;
  };

  /* Frame, swingarm, fork, bars, seat, fenders, headlight (front = -Z). */
  box(0.14, 0.16, 1.05, frameMat, 0, 0.82, 0.02);
  box(0.1, 0.1, 0.95, frameMat, 0, 0.62, -0.24, -0.55);
  for (const sx of [-1, 1]) {
    box(0.06, 0.08, 0.74, frameMat, sx * 0.14, 0.42, 0.4);
    const fork = new T.Mesh(geo(new T.CylinderGeometry(0.035, 0.035, 0.74, 8)), metalMat);
    fork.position.set(sx * 0.13, 0.68, -0.62);
    fork.rotation.x = 0.3;
    tilt.add(fork);
  }
  box(0.64, 0.045, 0.045, metalMat, 0, 1.14, -0.5);
  box(0.26, 0.1, 0.62, seatMat, 0, 0.98, 0.32);
  box(0.18, 0.04, 0.5, frameMat, 0, 0.74, 0.62);
  box(0.16, 0.04, 0.42, frameMat, 0, 0.68, -0.72);
  box(0.3, 0.26, 0.04, frameMat, 0, 0.92, -0.84);
  box(0.16, 0.1, 0.05, lightMat, 0, 0.92, -0.87);

  /* Battery pack (accent) and motor (metal cylinder). */
  box(0.26, 0.36, 0.52, accentMat, 0, 0.72, -0.02);
  const motor = new T.Mesh(geo(new T.CylinderGeometry(0.17, 0.17, 0.24, 14)), metalMat);
  motor.rotation.z = Math.PI / 2;
  motor.position.set(0, 0.44, 0.06);
  tilt.add(motor);

  /* Rider figure: torso, helmet, arms, legs. Hidden in first person. */
  const rider = new T.Group();
  rider.position.set(0, 0.98, 0.34);
  tilt.add(rider);
  const rTorso = new T.Mesh(geo(new T.BoxGeometry(0.4, 0.56, 0.26)), riderMat);
  rTorso.position.set(0, 0.4, -0.06);
  rTorso.rotation.x = -0.32;
  rider.add(rTorso);
  const rHead = new T.Mesh(geo(new T.SphereGeometry(0.13, 12, 10)), riderMat);
  rHead.position.set(0, 0.78, -0.17);
  rider.add(rHead);
  const rHelmet = new T.Mesh(geo(new T.SphereGeometry(0.145, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)), helmetMat);
  rHelmet.position.set(0, 0.79, -0.18);
  rider.add(rHelmet);
  for (const sx of [-1, 1]) {
    const arm = new T.Mesh(geo(new T.BoxGeometry(0.09, 0.09, 0.66)), riderMat);
    arm.position.set(sx * 0.2, 0.44, -0.36);
    arm.rotation.x = 0.34;
    rider.add(arm);
    const thigh = new T.Mesh(geo(new T.BoxGeometry(0.13, 0.46, 0.16)), riderMat);
    thigh.position.set(sx * 0.16, -0.14, 0.04);
    thigh.rotation.x = 0.4;
    rider.add(thigh);
    const shin = new T.Mesh(geo(new T.BoxGeometry(0.11, 0.42, 0.14)), riderMat);
    shin.position.set(sx * 0.17, -0.44, -0.02);
    shin.rotation.x = -0.12;
    rider.add(shin);
  }
  const riderHome: [number, number, number] = [rider.position.x, rider.position.y, rider.position.z];

  const setSignals = (green: boolean) => {
    lampRed.color.setHex(green ? 0x3a1818 : 0xff453a);
    lampGreen.color.setHex(green ? 0x30d158 : 0x1c3a2a);
  };

  return {
    loop,
    bikeRoot,
    pitchNode,
    tilt,
    rider,
    riderHome,
    frontWheel,
    rearWheel,
    cars,
    bikers,
    peds,
    coins,
    coinMesh,
    dummy,
    setSignals,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/* ------------------------------------------------------------------ webgl */

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function prefersStill(): boolean {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const m = document.documentElement.dataset.motion;
    return m === "off" || m === "calm";
  } catch {
    return false;
  }
}

function accentColor(): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
    if (/^#[0-9a-f]{6}$/i.test(raw)) return parseInt(raw.slice(1), 16);
    if (/^#[0-9a-f]{3}$/i.test(raw)) {
      const r = raw[1];
      const g = raw[2];
      const b = raw[3];
      return parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
    }
  } catch {
    /* fall through */
  }
  return 0x60a5fa;
}

/* ------------------------------------------------------------------ hud */

interface Hud {
  dist: number;
  wheelieBest: number;
  close: number | null;
  coins: number;
  done: Record<string, boolean>;
}

const OBJECTIVES: { id: string; title: string }[] = [
  { id: "dist", title: "Ride 250 m" },
  { id: "wheelie", title: "Wheelie for 2 s" },
  { id: "close", title: "Pass a car within 1 m" },
  { id: "coins", title: "Collect 15 coins" },
];

const DIST_GOAL = 250;
const WHEELIE_GOAL = 2;
const CLOSE_GOAL = 1;
const COIN_GOAL = 15;

/* ------------------------------------------------------------------ component */

export default function RideYourSetup({
  choices,
  onExit,
}: {
  choices: BuildChoices;
  onExit: () => void;
}) {
  const spec = useMemo(() => rideSpec(choices), [choices]);
  const specRef = useRef<RideSpec>(spec);
  specRef.current = spec;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const [webgl, setWebgl] = useState<"checking" | "ok" | "off">("checking");
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [cameraMode, setCameraMode] = useState<"third" | "first">("third");
  const cameraRef = useRef<"third" | "first">("third");
  cameraRef.current = cameraMode;
  const [crash, setCrash] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);
  const [hud, setHud] = useState<Hud>({ dist: 0, wheelieBest: 0, close: null, coins: 0, done: {} });

  const keysRef = useRef<Keys>({ up: false, down: false, left: false, right: false, wheelie: false });
  const touchRef = useRef<Touch>({ throttle: false, brake: false, left: false, right: false });

  const setPause = useCallback((v: boolean) => {
    pausedRef.current = v;
    setPaused(v);
    if (v) {
      keysRef.current = { up: false, down: false, left: false, right: false, wheelie: false };
      touchRef.current = { throttle: false, brake: false, left: false, right: false };
    }
  }, []);
  const togglePause = useCallback(() => setPause(!pausedRef.current), [setPause]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  /* Focus, scroll lock and restore on exit. */
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  /* Keyboard controls. */
  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      const tag = el?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!el?.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === "Escape" || k === "p" || k === "P") {
        e.preventDefault();
        if (!e.repeat) togglePause();
        return;
      }
      if (k === "c" || k === "C") {
        e.preventDefault();
        if (!e.repeat) setCameraMode((m) => (m === "third" ? "first" : "third"));
        return;
      }
      /* Let a focused button handle its own Space/Enter activation. */
      if ((k === " " || k === "Enter") && (e.target as HTMLElement | null)?.tagName === "BUTTON") return;
      const keys = keysRef.current;
      if (k === "w" || k === "W" || k === "ArrowUp") {
        e.preventDefault();
        keys.up = true;
      } else if (k === "s" || k === "S" || k === "ArrowDown" || k === " ") {
        e.preventDefault();
        keys.down = true;
      } else if (k === "a" || k === "A" || k === "ArrowLeft") {
        e.preventDefault();
        keys.left = true;
      } else if (k === "d" || k === "D" || k === "ArrowRight") {
        e.preventDefault();
        keys.right = true;
      } else if (k === "r" || k === "R") {
        e.preventDefault();
        keys.wheelie = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key;
      const keys = keysRef.current;
      if (k === "w" || k === "W" || k === "ArrowUp") keys.up = false;
      else if (k === "s" || k === "S" || k === "ArrowDown" || k === " ") keys.down = false;
      else if (k === "a" || k === "A" || k === "ArrowLeft") keys.left = false;
      else if (k === "d" || k === "D" || k === "ArrowRight") keys.right = false;
      else if (k === "r" || k === "R") keys.wheelie = false;
    };
    const onBlur = () => {
      keysRef.current = { up: false, down: false, left: false, right: false, wheelie: false };
      touchRef.current = { throttle: false, brake: false, left: false, right: false };
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [togglePause]);

  /* Three.js scene: created only when WebGL exists, torn down completely on exit. */
  useEffect(() => {
    if (!webglAvailable()) {
      setWebgl("off");
      return;
    }
    setWebgl("ok");
    let disposed = false;
    let cleanup: (() => void) | null = null;

    void (async () => {
      let T: Three;
      try {
        T = await import("three");
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      if (disposed) return;
      const host = hostRef.current;
      if (!host) return;

      let renderer: WebGLRenderer;
      try {
        renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      const width = host.clientWidth || window.innerWidth;
      const height = host.clientHeight || window.innerHeight;
      renderer.setSize(width, height);
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.style.touchAction = "none";
      host.appendChild(renderer.domElement);

      const scene = new T.Scene();
      scene.background = new T.Color(0x070a0f);
      scene.fog = new T.Fog(0x070a0f, 62, 185);

      const camera = new T.PerspectiveCamera(62, width / height, 0.1, 380);
      camera.position.set(0, 2.6, 6.4);
      camera.lookAt(0, 1.0, -10);

      scene.add(new T.HemisphereLight(0xcfe0f2, 0x20242b, 1.65));
      const sun = new T.DirectionalLight(0xffffff, 1.9);
      sun.position.set(-8, 16, 6);
      scene.add(sun);

      const world = buildWorld(T, scene, accentColor());
      const L = world.loop.len;
      const state: RideState = createRideState();
      let wheelSpin = 0;
      let elapsed = 0;
      let last = performance.now();
      let raf = 0;
      let wheelie = 0;
      let wheelieCur = 0;
      let wheelieBest = 0;
      let traveled = 0;
      let coins = 0;
      let bestClose = Infinity;
      let prevS = 0;
      let green = false;
      let invuln = 0;
      let hudClock = 0;
      const doneObj: Record<string, boolean> = {};

      /* Crash state: two rigid bodies tumbling to the ground, then respawn. */
      let crashing = false;
      let crashT = 0;
      let respawnS = 0;
      let crashGroundY = 0;
      let crashFw = new T.Vector3(0, 0, -1);
      let crashRight = new T.Vector3(1, 0, 0);
      const crashCamBase = new T.Vector3();
      const crashLook = new T.Vector3();
      const bikeBody = {
        pos: new T.Vector3(),
        vel: new T.Vector3(),
        quat: new T.Quaternion(),
        ang: new T.Vector3(),
      };
      const riderBody = {
        pos: new T.Vector3(),
        vel: new T.Vector3(),
        quat: new T.Quaternion(),
        ang: new T.Vector3(),
      };

      const camPos = new T.Vector3();
      const camLook = new T.Vector3();
      const camDesired = new T.Vector3();
      const camTarget = new T.Vector3();
      const tmpV = new T.Vector3();
      const tmpQ = new T.Quaternion();
      let camInit = false;

      const still = prefersStill();

      const onResize = () => {
        const w = host.clientWidth || window.innerWidth;
        const h = host.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener("resize", onResize);

      const complete = (id: string) => {
        if (doneObj[id]) return;
        doneObj[id] = true;
        const obj = OBJECTIVES.find((o) => o.id === id);
        if (obj) showToast(`Objective complete: ${obj.title}`);
      };

      const resetCoins = () => {
        for (const c of world.coins) c.collected = false;
      };

      const startCrash = (kind: "car" | "building" | "biker", s: number, speed: number, push: number) => {
        crashing = true;
        crashT = 0;
        const crashText = kind === "car" ? "Crashed into a car" : kind === "biker" ? "Crashed into another rider" : "Crashed into a building";
        respawnS = mod(s - 11, L);
        const f = sampleAt(world.loop, s);
        crashGroundY = f.y;
        const heading = f.h + state.headingRad;
        crashFw = new T.Vector3(Math.sin(heading), 0, -Math.cos(heading));
        crashRight = new T.Vector3(Math.cos(heading), 0, Math.sin(heading));
        /* Crash camera sits on the road 8 m back along the path, never following the bike
           into a building or next to a sign. It stays put and watches both bodies. */
        const camF = sampleAt(world.loop, s - 8);
        const camLat = Math.max(-2.5, Math.min(2.5, state.lateralM * 0.25));
        crashCamBase.set(
          camF.x + camF.rx * camLat,
          camF.y + 3.1,
          camF.z + camF.rz * camLat,
        );
        /* A crash during a wheelie used to leave the front wheel stuck up through the
           whole tumble; level the bike to the slope before it flies. */
        world.pitchNode.rotation.x = Math.atan(f.slope);
        const chance = rand(elapsed * 13.7 + 3);
        const flip = chance > 0.5 ? 1 : -1;
        world.bikeRoot.updateMatrixWorld(true);
        bikeBody.pos.copy(world.bikeRoot.position);
        bikeBody.quat.copy(world.bikeRoot.quaternion);
        bikeBody.vel
          .copy(crashFw)
          .multiplyScalar(speed * 0.75 + 1.6)
          .addScaledVector(crashRight, push * 2.6)
          .add(new T.Vector3(0, 3.4 + Math.min(3, speed * 0.28), 0));
        bikeBody.ang.set(flip * (4 + chance * 6), (chance - 0.4) * 5, flip * (6 + chance * 5));

        /* Detach the rider so both bodies fly independently. */
        scene.attach(world.rider);
        riderBody.pos.copy(world.rider.position);
        riderBody.quat.copy(world.rider.quaternion);
        riderBody.vel
          .copy(crashFw)
          .multiplyScalar(speed * 0.65 + 1.2)
          .addScaledVector(crashRight, push * 1.6)
          .add(new T.Vector3(0, 5.4 + Math.min(2, speed * 0.15), 0));
        riderBody.ang.set(flip * (5 + chance * 5), chance * 4, flip * 4);

        /* In first person the bike and rider are hidden; the crash cam shows both. */
        world.bikeRoot.visible = true;
        world.rider.visible = true;
        wheelie = 0;
        wheelieCur = 0;
        invuln = 0;
        setCrash(crashText);
      };

      const stepBody = (
        b: { pos: Vector3; vel: Vector3; quat: Quaternion; ang: Vector3 },
        floor: number,
        dt: number,
      ) => {
        b.vel.y -= 21 * dt;
        b.pos.addScaledVector(b.vel, dt);
        const speed = b.ang.length();
        if (speed > 0.001) {
          tmpQ.setFromAxisAngle(tmpV.copy(b.ang).multiplyScalar(1 / speed), speed * dt);
          b.quat.premultiply(tmpQ);
        }
        if (b.pos.y < crashGroundY + floor) {
          b.pos.y = crashGroundY + floor;
          if (b.vel.y < 0) b.vel.y = -b.vel.y * 0.34;
          b.vel.x *= 0.7;
          b.vel.z *= 0.7;
          b.ang.multiplyScalar(0.62);
        }
      };

      const respawn = () => {
        crashing = false;
        setCrash(null);
        invuln = 1.3;
        state.speedMps = 0;
        state.lateralM = 0;
        state.headingRad = 0;
        state.leanRad = 0;
        state.distanceM = respawnS;
        prevS = mod(respawnS, L);
        /* Put the rider back on the bike. */
        world.tilt.add(world.rider);
        world.rider.position.set(world.riderHome[0], world.riderHome[1], world.riderHome[2]);
        world.rider.quaternion.identity();
        world.rider.scale.set(1, 1, 1);
        camInit = false;
        if (speedRef.current) speedRef.current.textContent = "0";
      };

      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (pausedRef.current || document.hidden) return;
        elapsed += dt;
        invuln = Math.max(0, invuln - dt);

        const greenNow = Math.floor(elapsed / 7) % 2 === 1;
        if (greenNow !== green) {
          green = greenNow;
          world.setSignals(green);
        }

        /* ---------------- crash branch: ragdoll tumble, then respawn */
        if (crashing) {
          crashT += dt;
          stepBody(bikeBody, 0.24, dt);
          stepBody(riderBody, 0.22, dt);
          world.bikeRoot.position.copy(bikeBody.pos);
          world.bikeRoot.quaternion.copy(bikeBody.quat);
          world.rider.position.copy(riderBody.pos);
          world.rider.quaternion.copy(riderBody.quat);
          /* Keep spinning wheels a little while airborne (negative = rolling forward). */
          wheelSpin -= dt * 6;
          world.rearWheel.rotation.x = wheelSpin;
          world.frontWheel.rotation.x = wheelSpin;

          /* Camera stays put on the road behind the crash and watches the middle of
             both tumbling bodies, so it never follows the bike into a building. */
          crashLook.copy(bikeBody.pos).add(riderBody.pos).multiplyScalar(0.5);
          crashLook.y = Math.max(crashLook.y + 0.7, crashGroundY + 0.8);
          if (!camInit) {
            camPos.copy(crashCamBase);
            camLook.copy(crashLook);
            camInit = true;
          } else {
            camPos.lerp(crashCamBase, 1 - Math.exp(-dt * 4.5));
            camLook.lerp(crashLook, 1 - Math.exp(-dt * 8));
          }
          camera.position.copy(camPos);
          camera.up.set(0, 1, 0);
          camera.lookAt(camLook);

          /* Coin visuals keep spinning in the background. */
          updateCoins(elapsed);
          renderer.render(scene, camera);
          if (crashT > 1.85) respawn();
          return;
        }

        /* ---------------- normal ride */
        const keys = keysRef.current;
        const touch = touchRef.current;
        const input = {
          throttle: keys.up || touch.throttle ? 1 : 0,
          brake: keys.down || touch.brake ? 1 : 0,
          steer: (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0),
        };
        const next = stepRide(state, input, specRef.current, dt);

        const s = mod(next.distanceM, L);
        const lat = next.lateralM;
        if (prevS > L * 0.6 && s < L * 0.4) resetCoins();
        prevS = s;
        traveled += next.speedMps * dt;

        /* Wheelie: smooth lift while R is held, smooth return on release. */
        const wantWheelie = keys.wheelie && next.speedMps > 0.8 ? 1 : 0;
        wheelie += (wantWheelie - wheelie) * Math.min(1, dt * (wantWheelie ? 4.2 : 5.5));
        const wheelieAngle = wheelie * WHEELIE_MAX * Math.min(1, Math.max(0.35, next.speedMps / 4));
        if (wheelie > 0.06 && next.speedMps > 0.8) {
          wheelieCur += dt;
          if (wheelieCur > wheelieBest) wheelieBest = wheelieCur;
        } else if (wantWheelie === 0 && wheelie < 0.06) {
          wheelieCur = 0;
        }

        let crashNow: { kind: "car" | "building" | "biker"; push: number } | null = null;

        /* Traffic along the loop. */
        for (const car of world.cars) {
          car.s = mod(car.s + car.dir * car.speed * dt, L);
          const f = sampleAt(world.loop, car.s);
          car.group.position.set(f.x + f.rx * car.lane, f.y + 0.04, f.z + f.rz * car.lane);
          car.group.rotation.set(Math.atan(f.slope) * car.dir, -(f.h + (car.dir < 0 ? Math.PI : 0)), 0);
          const ds = wrapDiff(s - car.s, L);
          const dLat = Math.abs(lat - car.lane);
          if (!crashNow && invuln <= 0 && Math.abs(ds) < 3.0 && dLat < 1.45) {
            crashNow = { kind: "car", push: lat >= car.lane ? 1 : -1 };
          } else if (Math.abs(ds) < 2.8 && dLat > 1.45) {
            const gap = Math.max(0, dLat - 1.3);
            if (gap < bestClose) bestClose = gap;
          }
        }

        /* Other riders. */
        for (const b of world.bikers) {
          b.s = mod(b.s + b.dir * b.speed * dt, L);
          const f = sampleAt(world.loop, b.s);
          b.group.position.set(f.x + f.rx * b.lane, f.y + 0.02, f.z + f.rz * b.lane);
          b.group.rotation.set(Math.atan(f.slope) * b.dir, -(f.h + (b.dir < 0 ? Math.PI : 0)), 0);
          b.spin += dt * b.speed * 3.2;
          b.wheelA.rotation.x = -b.spin;
          b.wheelB.rotation.x = -b.spin;
          const ds = wrapDiff(s - b.s, L);
          const dLat = Math.abs(lat - b.lane);
          if (!crashNow && invuln <= 0 && Math.abs(ds) < 1.9 && dLat < 0.95) {
            crashNow = { kind: "biker", push: lat >= b.lane ? 1 : -1 };
          }
        }

        /* Pedestrians walk the sidewalks. */
        for (const p of world.peds) {
          p.s = mod(p.s + p.dir * p.speed * dt, L);
          const f = sampleAt(world.loop, p.s);
          p.group.position.set(f.x + f.rx * p.lat, f.y + 0.16, f.z + f.rz * p.lat);
          p.group.rotation.y = -(f.h + (p.dir < 0 ? Math.PI : 0));
          const swing = Math.sin(elapsed * 5.2 + p.phase) * 0.5;
          p.legL.rotation.x = swing;
          p.legR.rotation.x = -swing;
        }

        /* Buildings line the verge beyond 8.2 m. */
        if (!crashNow && invuln <= 0 && Math.abs(lat) > BUILDING_HIT) {
          crashNow = { kind: "building", push: lat > 0 ? 1 : -1 };
        }

        /* Coins: pickups + spin. */
        if (!crashNow) {
          for (const c of world.coins) {
            if (c.collected) continue;
            const ds = wrapDiff(s - c.s, L);
            if (Math.abs(ds) < 1.35 && Math.abs(lat - c.lat) < 1.05) {
              c.collected = true;
              coins += 1;
            }
          }
        }

        if (crashNow) {
          startCrash(crashNow.kind, s, next.speedMps, crashNow.push);
          updateCoins(elapsed);
          renderer.render(scene, camera);
          return;
        }

        Object.assign(state, next);

        /* Bike transform on the path. */
        const fNow = sampleAt(world.loop, s);
        const cx = fNow.x + fNow.rx * lat;
        const cz = fNow.z + fNow.rz * lat;
        world.bikeRoot.position.set(cx - fNow.fx * REAR_OFFSET, fNow.y + 0.015, cz - fNow.fz * REAR_OFFSET);
        world.bikeRoot.rotation.set(0, -fNow.h, 0);
        world.pitchNode.rotation.x = Math.atan(fNow.slope) + wheelieAngle;
        world.tilt.rotation.z = next.leanRad;
        world.tilt.rotation.y = -next.headingRad;
        world.rider.visible = cameraRef.current === "third";
        /* Local -Z is forward, so rolling forward turns the wheel about -X. */
        wheelSpin -= (next.speedMps * dt) / WHEEL_R;
        world.rearWheel.rotation.x = wheelSpin;
        world.frontWheel.rotation.x = wheelSpin;
        world.frontWheel.rotation.y = input.steer * 0.32;

        /* Camera: third person by default, optional first person. */
        const speedFactor = Math.min(1, next.speedMps / 10);
        const bob = still ? 0 : Math.sin(elapsed * 8.5) * 0.016 * speedFactor;
        const desired = camDesired;
        const look = camTarget;
        if (cameraRef.current === "first") {
          desired.set(cx + fNow.fx * 0.1, fNow.y + 1.44 + bob + wheelieAngle * 0.3, cz + fNow.fz * 0.1);
          look.set(cx + fNow.fx * 10, fNow.y + 1.18 + Math.atan(fNow.slope) * 6 + wheelieAngle * 2.0 + bob, cz + fNow.fz * 10);
          camera.position.copy(desired);
          camera.up.set(0, 1, 0);
          camera.lookAt(look);
          /* Roll around the view axis, never through Euler z: at a due-east or
             due-west heading the XYZ decomposition can flip and roll the world. */
          if (!still) camera.rotateZ(-next.leanRad * 0.1);
          camInit = false;
        } else {
          desired.set(cx - fNow.fx * 6.3 + fNow.rx * lat * 0.25, fNow.y + 2.75, cz - fNow.fz * 6.3 + fNow.rz * lat * 0.25);
          look.set(cx + fNow.fx * 7, fNow.y + 1.05, cz + fNow.fz * 7);
          if (!camInit) {
            camPos.copy(desired);
            camLook.copy(look);
            camInit = true;
          } else {
            camPos.lerp(desired, 1 - Math.exp(-dt * 6));
            camLook.lerp(look, 1 - Math.exp(-dt * 9));
          }
          camera.position.copy(camPos);
          camera.up.set(0, 1, 0);
          camera.lookAt(camLook);
          if (!still) camera.rotateZ(-next.leanRad * 0.08);
        }

        if (speedRef.current) speedRef.current.textContent = String(Math.round(mphOf(next.speedMps)));

        /* Objective checks. */
        if (traveled >= DIST_GOAL) complete("dist");
        if (wheelieBest >= WHEELIE_GOAL) complete("wheelie");
        if (bestClose <= CLOSE_GOAL) complete("close");
        if (coins >= COIN_GOAL) complete("coins");

        /* HUD updates, throttled so the 3D loop never re-renders React every frame. */
        hudClock += dt;
        if (hudClock > 0.15) {
          hudClock = 0;
          const doneCopy: Record<string, boolean> = {};
          for (const k of Object.keys(doneObj)) doneCopy[k] = doneObj[k];
          setHud({
            dist: traveled,
            wheelieBest,
            close: Number.isFinite(bestClose) ? bestClose : null,
            coins,
            done: doneCopy,
          });
        }

        updateCoins(elapsed);
        renderer.render(scene, camera);
      };

      const updateCoins = (t: number) => {
        const { coins: list, coinMesh, dummy, loop } = world;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (c.collected) {
            dummy.position.set(0, -50, 0);
            dummy.scale.set(0.0001, 0.0001, 0.0001);
            dummy.rotation.set(0, 0, 0);
          } else {
            const f = sampleAt(loop, c.s);
            dummy.position.set(f.x + f.rx * c.lat, f.y + 0.86 + Math.sin(t * 2 + i * 0.4) * 0.05, f.z + f.rz * c.lat);
            dummy.rotation.set(0, t * 2.8 + i * 0.5, 0);
            dummy.scale.set(1, 1, 1);
          }
          dummy.updateMatrix();
          coinMesh.setMatrixAt(i, dummy.matrix);
        }
        coinMesh.instanceMatrix.needsUpdate = true;
      };

      /* Place riders, cars, peds at their starting spots before the first frame. */
      for (const car of world.cars) {
        const f = sampleAt(world.loop, car.s);
        car.group.position.set(f.x + f.rx * car.lane, f.y + 0.04, f.z + f.rz * car.lane);
        car.group.rotation.set(Math.atan(f.slope) * car.dir, -(f.h + (car.dir < 0 ? Math.PI : 0)), 0);
      }
      for (const b of world.bikers) {
        const f = sampleAt(world.loop, b.s);
        b.group.position.set(f.x + f.rx * b.lane, f.y + 0.02, f.z + f.rz * b.lane);
        b.group.rotation.set(Math.atan(f.slope) * b.dir, -(f.h + (b.dir < 0 ? Math.PI : 0)), 0);
      }
      for (const p of world.peds) {
        const f = sampleAt(world.loop, p.s);
        p.group.position.set(f.x + f.rx * p.lat, f.y + 0.16, f.z + f.rz * p.lat);
        p.group.rotation.y = -(f.h + (p.dir < 0 ? Math.PI : 0));
      }
      updateCoins(0);
      /* Put the bike on the start line. */
      {
        const f = sampleAt(world.loop, 0);
        world.bikeRoot.position.set(f.x - f.fx * REAR_OFFSET, f.y + 0.015, f.z - f.fz * REAR_OFFSET);
        world.bikeRoot.rotation.set(0, -f.h, 0);
      }

      raf = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        world.dispose();
        scene.traverse((obj) => {
          const mesh = obj as Mesh;
          if (mesh.geometry) mesh.geometry.dispose?.();
        });
        renderer.dispose();
        try {
          renderer.forceContextLoss();
        } catch {
          /* context already gone */
        }
        if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      };
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [showToast]);

  const hold = (key: keyof Touch) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* not fatal */
      }
      touchRef.current[key] = true;
    },
    onPointerUp: () => {
      touchRef.current[key] = false;
    },
    onPointerCancel: () => {
      touchRef.current[key] = false;
    },
    onLostPointerCapture: () => {
      touchRef.current[key] = false;
    },
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  });

  const objRows = OBJECTIVES.map((o) => {
    const done = !!hud.done[o.id];
    let value = "";
    let progress = 0;
    if (o.id === "dist") {
      value = `${Math.floor(hud.dist)} / ${DIST_GOAL} m`;
      progress = hud.dist / DIST_GOAL;
    } else if (o.id === "wheelie") {
      value = `${hud.wheelieBest.toFixed(1)} / ${WHEELIE_GOAL.toFixed(1)} s`;
      progress = hud.wheelieBest / WHEELIE_GOAL;
    } else if (o.id === "close") {
      value = hud.close === null ? "— / under 1.0 m" : `${hud.close.toFixed(1)} m / under ${CLOSE_GOAL.toFixed(1)} m`;
      progress = hud.close === null ? 0 : (3 - hud.close) / (3 - CLOSE_GOAL);
    } else {
      value = `${hud.coins} / ${COIN_GOAL}`;
      progress = hud.coins / COIN_GOAL;
    }
    return { ...o, done, value, pct: Math.max(0, Math.min(1, progress)) };
  });

  return (
    <div
      className="ride-root"
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Ride your setup: ${spec.motorLabel}`}
    >
      <div className="ride-stage" ref={hostRef} />

      {webgl === "off" ? (
        <div className="ride-fallback" role="alert">
          <h2>Ride Your Setup needs WebGL</h2>
          <p>
            This browser or device has WebGL turned off, so the 3D ride cannot start. Your build is
            unchanged.
          </p>
          <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
            Back to the build
          </button>
        </div>
      ) : (
        <>
          <div className="ride-hud ride-hud-top">
            <div className="ride-hud-left">
              <div className="ride-card ride-build">
                <span className="ride-kicker">Ride your setup · simulation prototype</span>
                <strong>{spec.motorLabel}</strong>
                <span>{spec.controllerLabel}</span>
                <span>{spec.packLabel}</span>
                <span className="ride-lab-top">
                  Lab top speed {spec.topSpeedMph.toFixed(1)} mph · {spec.weightLb} lb rider
                </span>
              </div>
              <div className="ride-objectives" aria-label="Objectives">
                <span className="ride-obj-head">Objectives</span>
                <ul className="ride-obj-list">
                  {objRows.map((o) => (
                    <li key={o.id} className={`ride-obj${o.done ? " is-done" : ""}`}>
                      <span className="ride-obj-check" aria-hidden="true">
                        {o.done ? "✓" : "○"}
                      </span>
                      <span className="ride-obj-title">{o.title}</span>
                      <span className="ride-obj-value">{o.value}</span>
                      <span className="ride-obj-bar" aria-hidden="true">
                        <i style={{ transform: `scaleX(${o.done ? 1 : o.pct})` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="ride-actions">
              <button
                type="button"
                className="ride-btn"
                onClick={togglePause}
                aria-pressed={paused}
                aria-label={paused ? "Resume ride" : "Pause ride"}
              >
                {paused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                className="ride-btn"
                onClick={() => setCameraMode((m) => (m === "third" ? "first" : "third"))}
                aria-pressed={cameraMode === "first"}
              >
                {cameraMode === "third" ? "First person" : "Third person"}
              </button>
              <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                Exit ride
              </button>
            </div>
          </div>

          <div className="ride-speed" aria-label="Current speed">
            <span className="ride-speed-num" ref={speedRef}>
              0
            </span>
            <span className="ride-speed-unit">mph</span>
            <span className="ride-speed-top">of {spec.topSpeedMph.toFixed(0)} mph lab top speed</span>
          </div>

          {crash && (
            <div className="ride-crash" role="status">
              <strong>{crash}</strong>
              <span>Respawning on the road…</span>
            </div>
          )}
          {toast && (
            <div className="ride-toast" role="status">
              {toast}
            </div>
          )}

          <p className="ride-disclaimer">Simulation prototype - not real riding guidance.</p>

          <div className="ride-legend" aria-hidden="true">
            <span><kbd>W</kbd>/<kbd>↑</kbd> throttle</span>
            <span><kbd>S</kbd>/<kbd>↓</kbd>/<kbd>Space</kbd> brake</span>
            <span><kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> steer</span>
            <span><kbd>R</kbd> wheelie</span>
            <span><kbd>P</kbd>/<kbd>Esc</kbd> pause</span>
            <span><kbd>C</kbd> camera</span>
          </div>

          <div className="ride-touch" aria-label="Touch controls">
            <div className="ride-touch-group ride-touch-steer">
              <button type="button" className="ride-touch-btn" aria-label="Steer left" {...hold("left")}>
                ◀
              </button>
              <button type="button" className="ride-touch-btn" aria-label="Steer right" {...hold("right")}>
                ▶
              </button>
            </div>
            <div className="ride-touch-group ride-touch-drive">
              <button type="button" className="ride-touch-btn ride-touch-brake" aria-label="Brake" {...hold("brake")}>
                Brake
              </button>
              <button
                type="button"
                className="ride-touch-btn ride-touch-throttle"
                aria-label="Throttle"
                {...hold("throttle")}
              >
                Throttle
              </button>
            </div>
          </div>

          {paused && (
            <div className="ride-pause" role="group" aria-label="Ride paused">
              <div className="ride-pause-card">
                <h2>Paused</h2>
                <p>Your build is waiting. Resume the ride or go back to the build lab.</p>
                <div className="ride-pause-actions">
                  <button type="button" className="ride-btn ride-btn-go" onClick={() => setPause(false)}>
                    Resume ride
                  </button>
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                    Exit to build
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
