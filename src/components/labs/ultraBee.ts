/**
 * Modular Ultra Bee assembly from Macai140's supplied model.
 *
 * Model credit: "Electric off-road dirt bike" (https://skfb.ly/pNRnI) by Macai140,
 * licensed under Creative Commons Attribution 4.0
 * (http://creativecommons.org/licenses/by/4.0/).
 *
 * The supplied USDZ was one fused 600k-triangle mesh with no textures. `scripts/model/
 * build_ultra_bee.py` decimates it and splits it by region into labeled parts (frame,
 * trim, fork, swingarm, seat, fair_heavy / fair_medium / fair_light, battery, motor,
 * controller, rims and tyres), exported as public/models/ultra-bee.glb (high) and
 * ultra-bee-lite.glb (low). This module is the single shared part-to-mesh mapping:
 * every lab and the ride attach the same GLB through `startUltraBeeUpgrade`, which
 * swaps the procedural dirt-frame bike for the real modular assembly once it loads.
 *
 * Swapping parts: the real battery enclosure, motor housing and controller case are
 * separate meshes that change size and finish with the saved build (pack series and
 * amp-hours, motor type and brand, controller current class and brand). Tyres swap to
 * a procedural tyre for non-knobby treads. Fender, tank shrouds and small guards live
 * in the fairing groups so the weight mod in Mods and Safety reveals the frame.
 *
 * Sizes are illustrative of the visible differences between part classes; they are
 * not manufacturer dimensions.
 */
import type * as THREE from "three";
import type { BikeMatFactory, BikePalette, BikePart } from "./emotoBuild";
import type { BuildChoices, BuildPlan } from "../../lib/buildModel";

/** Canonical bike space used by the shared builder. */
export const UB_FRONT_X = 0.635;
export const UB_REAR_X = -0.635;
export const UB_WHEEL_Y = 0.3175;

export interface UltraBeeTarget {
  root: THREE.Group;
  frontSteer: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  fairLight: THREE.Group;
  fairMedium: THREE.Group;
  fairHeavy: THREE.Group;
  shuntMat: THREE.Material;
  /** Procedural root children that must survive the swap (pivot and fair groups). */
  keep: Set<THREE.Object3D>;
  palette: BikePalette;
  choices: BuildChoices;
  plan: BuildPlan;
  quality: "high" | "low";
  isDisposed: () => boolean;
  trackGeometry: (g: { dispose: () => void }) => void;
  mats: BikeMatFactory;
}

type Three = typeof import("three");
type GltfScene = { traverse: (cb: (o: unknown) => void) => void };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
};

const URL_HIGH = "/models/ultra-bee.glb";
const URL_LOW = "/models/ultra-bee-lite.glb";
const sceneCache = new Map<string, Promise<GltfScene | null>>();

/** Load the shared GLB once per quality. Returns null on any failure (procedural stays). */
export function loadUltraBeeScene(quality: "high" | "low"): Promise<GltfScene | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const url = quality === "low" ? URL_LOW : URL_HIGH;
  let p = sceneCache.get(url);
  if (!p) {
    p = (async () => {
      try {
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(url);
        return gltf.scene as unknown as GltfScene;
      } catch {
        return null;
      }
    })();
    sceneCache.set(url, p);
  }
  return p;
}

/** Region material keys inside the GLB and the part each one belongs to. */
const REGION_PART: Record<string, BikePart> = {
  frame: "frame",
  trim: "frame",
  swingarm: "frame",
  seat: "frame",
  fair_heavy: "frame",
  fair_medium: "frame",
  fair_light: "frame",
  fork: "suspension",
  battery: "battery",
  motor: "motor",
  controller: "controller",
  controller_accent: "controller",
  rim_f: "wheels",
  rim_r: "wheels",
  tire_f: "wheels",
  tire_r: "wheels",
};
const REQUIRED = Object.keys(REGION_PART);

/* Approximate centres of the real mountings in canonical space (metres). Scaling a
   swapped part keeps its centre on the mount so it stays seated in the frame. */
const BATTERY_C = [0.15, 0.56] as const;
const MOTOR_C = [-0.092, 0.4] as const;
const CONTROLLER_C = [-0.128, 0.692] as const;

/**
 * Build one procedural tyre around the wheel origin (axle along Z) for the treads the
 * real knobby mesh does not cover. Radius matches the real tyre (outer 0.3175 m).
 */
function makeTread(
  T: Three,
  tireMat: THREE.Material,
  treadMat: THREE.Material,
  treadId: string,
  outer: number,
  track: (g: { dispose: () => void }) => void,
): THREE.Group {
  const g = new T.Group();
  g.userData.part = "wheels";
  const tube = 0.05;
  const major = outer - tube;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    track(geo);
    const mesh = new T.Mesh(geo, m);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  add(new T.TorusGeometry(major, tube, 10, 30), tireMat); // carcass
  if (treadId === "moto") {
    const n = 24;
    const knob = new T.BoxGeometry(0.04, 0.046, tube * 1.75);
    track(knob);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const mesh = new T.Mesh(knob, treadMat);
      mesh.position.set(Math.cos(a) * (outer - 0.012), Math.sin(a) * (outer - 0.012), (i % 2 ? 1 : -1) * tube * 0.22);
      mesh.rotation.z = a + Math.PI / 2;
      mesh.rotation.y = (i % 2 ? 1 : -1) * 0.18;
      g.add(mesh);
    }
  } else if (treadId === "dual") {
    add(new T.TorusGeometry(outer - 0.004, 0.011, 6, 30), treadMat); // centre rib
    const n = 18;
    const knob = new T.BoxGeometry(0.03, 0.022, tube * 1.8);
    track(knob);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const mesh = new T.Mesh(knob, treadMat);
      mesh.position.set(Math.cos(a) * (outer - 0.008), Math.sin(a) * (outer - 0.008), 0);
      mesh.rotation.z = a + Math.PI / 2;
      g.add(mesh);
    }
  } else if (treadId === "supermoto") {
    for (const z of [-tube * 0.42, 0, tube * 0.42]) {
      add(new T.TorusGeometry(outer - 0.005, 0.007, 5, 30), treadMat, 0, 0, z);
    }
  } else if (treadId === "slick") {
    add(new T.TorusGeometry(outer - 0.008, 0.005, 5, 30), treadMat, 0, 0, tube * 0.58);
    add(new T.TorusGeometry(outer - 0.008, 0.005, 5, 30), treadMat, 0, 0, -tube * 0.58);
  }
  return g;
}

/**
 * Swap the procedural dirt-frame visual for the real modular assembly. Safe to call on
 * any build: exits without changes when the GLB is unavailable, a part is missing, or
 * the bike was disposed before loading finished.
 */
export async function startUltraBeeUpgrade(target: UltraBeeTarget): Promise<void> {
  const scene = await loadUltraBeeScene(target.quality);
  if (!scene || target.isDisposed()) return;

  const geos: Record<string, THREE.BufferGeometry> = {};
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh && (mesh as unknown as { isMesh?: boolean }).isMesh && o && (o as { name?: string }).name) {
      geos[(o as { name: string }).name] = mesh.geometry;
    }
  });
  if (!REQUIRED.every((k) => !!geos[k])) return;
  if (target.isDisposed()) return;

  const T = (await import("three")) as unknown as Three;
  if (target.isDisposed()) return;

  const { root, frontSteer, frontWheel, rearWheel, fairLight, fairMedium, fairHeavy, palette: P } = target;
  const { choices, plan, mats } = target;

  /* Materials: created through the caller's factory so highlight, accent and colour
     systems keep tracking every part (partMats in EMoto3D, gameMats in the ride). */
  /* Finish rules: frame paint (P.frame) on the frame, bodywork and fork guards; P.trim on
     swingarm, bar, controls and dark hardware; intentional metal on fork tubes, rims and
     rotors. The controller is a dark housing with a brand-finished cover plate; the
     battery enclosure follows the pack finish. */
  const mFrame = mats.solid("frame", P.frame, { metalness: 0.45, roughness: 0.45 });
  const mTrim = mats.solid("frame", P.trim, { metalness: 0.5, roughness: 0.45 });
  const mFork = mats.solid("suspension", P.fork, { metalness: 0.65, roughness: 0.32 });
  const mSeat = mats.solid("frame", 0x1c222c, { roughness: 0.88, metalness: 0.08 });
  const mFair = mats.solid("frame", P.frame, { metalness: 0.35, roughness: 0.5 });
  const mFairTrim = mFair;
  const mBattery = mats.solid("battery", P.battery, { metalness: 0.3, roughness: 0.5 });
  const mMotor = mats.solid("motor", P.motor, { metalness: 0.5, roughness: 0.4 });
  const mCtrl = mats.solid("controller", 0x242a33, { metalness: 0.45, roughness: 0.5 });
  const mCtrlBrand = mats.solid("controller", P.controller, { metalness: 0.4, roughness: 0.42 });
  const mRim = mats.solid("wheels", 0xb4bfce, { metalness: 0.6, roughness: 0.34 });
  const mTire = mats.solid("wheels", 0x151a22, { roughness: 0.92, metalness: 0.06 });
  const mTread = mats.solid("wheels", 0x222932, { roughness: 0.95, metalness: 0.04 });
  const mChain = mats.solid("wheels", 0x2a3038, { metalness: 0.6, roughness: 0.42 });

  const meshOf = (key: string, material: THREE.Material, parent: THREE.Object3D, name = key) => {
    const mesh = new T.Mesh(geos[key], material);
    mesh.name = "ub_" + name;
    mesh.userData.part = REGION_PART[key] ?? "frame";
    parent.add(mesh);
    return mesh;
  };

  /* 1. Remove the procedural dirt build, keeping the shared pivot and fair groups. */
  for (const child of [...root.children]) {
    if (!target.keep.has(child)) root.remove(child);
  }
  frontWheel.clear();
  rearWheel.clear();
  fairLight.clear();
  fairMedium.clear();
  fairHeavy.clear();

  /* 2. Put the wheel pivots on the real axle height so wheels spin about their centres. */
  frontSteer.position.set(UB_FRONT_X, UB_WHEEL_Y, 0);
  frontWheel.position.set(0, 0, 0);
  rearWheel.position.set(UB_REAR_X, UB_WHEEL_Y, 0);

  /* 3. Frame, steering and bodywork. */
  meshOf("frame", mFrame, root);
  meshOf("trim", mTrim, root);
  meshOf("swingarm", mTrim, root);
  meshOf("fork", mFork, root);
  meshOf("seat", mSeat, root);
  meshOf("fair_light", mFairTrim, fairLight);
  meshOf("fair_medium", mFair, fairMedium);
  meshOf("fair_heavy", mFair, fairHeavy);

  /* 4. Battery: amp-hours stretch the enclosure, series makes it taller. */
  const battery = meshOf("battery", mBattery, root);
  const bx = clamp(0.86 + ((choices.ampHours - 10) / 60) * 0.3, 0.84, 1.16);
  const by = clamp(0.92 + ((choices.series - 12) / 14) * 0.2, 0.9, 1.12);
  battery.scale.set(bx, by, 1);
  battery.position.set(BATTERY_C[0] * (1 - bx), BATTERY_C[1] * (1 - by), 0);

  /* 5. Motor: the housing stays in the frame on both drivetrains (it is the mount and
     gear case, so hub mode never leaves a hole in the centre). A hub build adds the hub
     motor in the rear wheel and a crank set (step 9) so it reads as a deliberate build. */
  const kit = plan.kit;
  const isHub = kit.kind !== "mid";
  const motorScale = 0.94 + hash(kit.id) * 0.12;
  const motor = meshOf("motor", mMotor, root);
  motor.scale.setScalar(motorScale);
  motor.position.set(MOTOR_C[0] * (1 - motorScale), MOTOR_C[1] * (1 - motorScale), 0);
  if (isHub) {
    const hubGeo = new T.CylinderGeometry(0.116, 0.116, 0.17, 24);
    target.trackGeometry(hubGeo);
    const hub = new T.Mesh(hubGeo, mMotor);
    hub.rotation.x = Math.PI / 2;
    hub.userData.part = "motor";
    hub.name = "ub_hub_motor";
    rearWheel.add(hub);
  }

  /* 6. Controller: current rating changes its length and depth; shunt plates reuse the
     shared shunt material so the Mods lab glow lands on the real controller. */
  const ctrl = plan.ctrl;
  const cx = clamp(0.85 + ((ctrl.batteryAmps - 30) / 450) * 0.35, 0.85, 1.2);
  const cyz = clamp(0.94 + ((ctrl.phaseAmps - 60) / 500) * 0.14, 0.92, 1.08);
  const controller = meshOf("controller", mCtrl, root);
  controller.scale.set(cx, cyz, cyz);
  controller.position.set(CONTROLLER_C[0] * (1 - cx), CONTROLLER_C[1] * (1 - cyz), 0);
  /* Brand finish goes on the cover plate of the housing, not on the frame. */
  const ctrlAccent = meshOf("controller_accent", mCtrlBrand, root);
  ctrlAccent.scale.set(cx, cyz, cyz);
  ctrlAccent.position.copy(controller.position);
  {
    const plateGeo = new T.BoxGeometry(0.12 * cx, 0.042 * cyz, 0.014);
    target.trackGeometry(plateGeo);
    for (const side of [-1, 1]) {
      const plate = new T.Mesh(plateGeo, target.shuntMat);
      plate.name = "ub_shunt_plate";
      plate.userData.part = "controller";
      plate.position.set(CONTROLLER_C[0], CONTROLLER_C[1], side * 0.085 * cyz);
      root.add(plate);
    }
  }

  /* 7. Wheels: real rims, spokes and discs; the real knobby tyre stays for knobby and a
     procedural tyre of the selected profile replaces it for every other tread. */
  const rimF = meshOf("rim_f", mRim, frontWheel, "rim_f");
  rimF.position.set(-UB_FRONT_X, -UB_WHEEL_Y, 0);
  const rimR = meshOf("rim_r", mRim, rearWheel, "rim_r");
  rimR.position.set(-UB_REAR_X, -UB_WHEEL_Y, 0);
  const treadId = choices.treadId || "moto";
  if (treadId === "knobby") {
    const tf = meshOf("tire_f", mTire, frontWheel, "tire_f");
    tf.position.set(-UB_FRONT_X, -UB_WHEEL_Y, 0);
    const tr = meshOf("tire_r", mTire, rearWheel, "tire_r");
    tr.position.set(-UB_REAR_X, -UB_WHEEL_Y, 0);
  } else {
    frontWheel.add(makeTread(T, mTire, mTread, treadId, 0.3175, target.trackGeometry));
    rearWheel.add(makeTread(T, mTire, mTread, treadId, 0.3175, target.trackGeometry));
  }

  /* 8. Chain: runs from the drive sprocket to the rear sprocket on the right side.
     It is part of the frame group, not the wheel, so it never turns with the wheel. */
  const bb = { x: -0.10, y: 0.40 };
  const drive = isHub ? { x: bb.x, y: bb.y, r: 0.084 } : { x: -0.235, y: 0.42, r: 0.046 };
  buildChain(T, target, drive, { x: UB_REAR_X, y: UB_WHEEL_Y, r: 0.110 }, 0.074, mChain, root);

  /* 9. Hub builds get a crank set and chainring so the centre looks finished. */
  if (isHub) buildCrank(T, target, bb, 0.074, mRim, mChain, mTrim, root);
}
/** A small box mesh helper for runtime-built parts. */
function rbox(
  T: Three,
  target: UltraBeeTarget,
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const geo = new T.BoxGeometry(w, h, d);
  target.trackGeometry(geo);
  const mesh = new T.Mesh(geo, m as unknown as THREE.Material);
  mesh.position.set(x, y, z);
  mesh.userData.part = "wheels";
  parent.add(mesh);
  return mesh;
}

/**
 * Chain loop around the drive sprocket and the rear sprocket: two straight runs and two
 * wrap arcs, resampled into link boxes. Canonical plane: x forward, y up, sprockets on
 * the +z side.
 */
function buildChain(
  T: Three,
  target: UltraBeeTarget,
  a: { x: number; y: number; r: number },
  b: { x: number; y: number; r: number },
  z: number,
  m: THREE.Material,
  root: THREE.Object3D,
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const phi = Math.atan2(dy, dx);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (a.r - b.r) / d)));
  const pts: [number, number][] = [];
  const n = 14;
  const t1 = [phi + alpha, phi - alpha];
  const on = (ang: number, c: { x: number; y: number; r: number }): [number, number] => [
    c.x + Math.cos(ang) * c.r,
    c.y + Math.sin(ang) * c.r,
  ];
  /* Upper run: from the a tangent to the b tangent. */
  pts.push(on(t1[0], a), on(t1[0], b));
  /* Wrap around b the far way (through phi + PI). */
  const bEnd = phi + 2 * Math.PI - t1[1] + t1[0];
  for (let i = 1; i < n; i++) {
    const ang = t1[0] + ((bEnd - t1[0]) * i) / n;
    pts.push([b.x + Math.cos(ang) * b.r, b.y + Math.sin(ang) * b.r]);
  }
  pts.push(on(t1[1], b), on(t1[1], a));
  /* Wrap around a the far way (through phi - PI). */
  const aEnd = t1[1] - t1[0] - (phi - Math.PI) * 0;
  for (let i = 1; i < n; i++) {
    const ang = t1[1] - ((t1[1] - (t1[0] - 2 * Math.PI)) * i) / n;
    pts.push([a.x + Math.cos(ang) * a.r, a.y + Math.sin(ang) * a.r]);
  }
  void aEnd;
  /* Segment lengths and total. */
  const seg: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    seg.push(l);
    total += l;
  }
  const pitch = 0.024;
  const count = Math.max(8, Math.round(total / pitch));
  const geo = new T.BoxGeometry(0.019, 0.013, 0.018);
  target.trackGeometry(geo);
  const mesh = new T.InstancedMesh(geo, m as unknown as THREE.Material, count);
  mesh.userData.part = "wheels";
  mesh.name = "ub_chain";
  const mat4 = new T.Matrix4();
  const quat = new T.Quaternion();
  const euler = new T.Euler();
  const pos = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);
  let si = 0;
  let acc = 0;
  for (let i = 0; i < count; i++) {
    const s = (i / count) * total;
    while (si < seg.length - 1 && s > acc + seg[si]) {
      acc += seg[si];
      si++;
    }
    const p = pts[si];
    const q = pts[(si + 1) % pts.length];
    const f = seg[si] > 0 ? (s - acc) / seg[si] : 0;
    pos.set(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, z);
    euler.set(0, 0, Math.atan2(q[1] - p[1], q[0] - p[0]));
    quat.setFromEuler(euler);
    mat4.compose(pos, quat, one);
    mesh.setMatrixAt(i, mat4);
  }
  mesh.instanceMatrix.needsUpdate = true;
  root.add(mesh);
}

/** Crank set for a hub-motor build: chainring, spindle, two arms and pedals. */
function buildCrank(
  T: Three,
  target: UltraBeeTarget,
  bb: { x: number; y: number },
  z: number,
  mRing: THREE.Material,
  mArm: THREE.Material,
  mPedal: THREE.Material,
  root: THREE.Object3D,
): void {
  const g = new T.Group();
  g.name = "ub_crank";
  g.userData.part = "wheels";
  /* Chainring: ring plus five spider arms. */
  const ringGeo = new T.TorusGeometry(0.084, 0.011, 8, 28);
  target.trackGeometry(ringGeo);
  const ring = new T.Mesh(ringGeo, mRing as unknown as THREE.Material);
  ring.position.set(bb.x, bb.y, z);
  ring.userData.part = "wheels";
  g.add(ring);
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const arm = rbox(T, target, g, 0.078, 0.016, 0.008, mRing, bb.x + Math.cos(ang) * 0.044, bb.y + Math.sin(ang) * 0.044, z);
    arm.rotation.z = ang;
  }
  const hubGeo = new T.CylinderGeometry(0.03, 0.03, 0.012, 14);
  target.trackGeometry(hubGeo);
  const hub = new T.Mesh(hubGeo, mRing as unknown as THREE.Material);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(bb.x, bb.y, z);
  hub.userData.part = "wheels";
  g.add(hub);
  /* Spindle across the frame. */
  const spGeo = new T.CylinderGeometry(0.014, 0.014, 0.27, 10);
  target.trackGeometry(spGeo);
  const spindle = new T.Mesh(spGeo, mArm as unknown as THREE.Material);
  spindle.rotation.x = Math.PI / 2;
  spindle.position.set(bb.x, bb.y, 0);
  spindle.userData.part = "wheels";
  g.add(spindle);
  /* Crank arms opposite each other, 165 mm, with pedals. */
  for (const side of [1, -1]) {
    const ang = side > 0 ? -0.75 : Math.PI - 0.75;
    const zc = side * 0.125;
    const arm = rbox(T, target, g, 0.165, 0.028, 0.016, mArm, bb.x + Math.cos(ang) * 0.0825, bb.y + Math.sin(ang) * 0.0825, zc);
    arm.rotation.z = ang;
    const pedX = bb.x + Math.cos(ang) * 0.165;
    const pedY = bb.y + Math.sin(ang) * 0.165;
    rbox(T, target, g, 0.095, 0.02, 0.075, mPedal, pedX, pedY, zc + side * 0.05);
  }
  root.add(g);
}
