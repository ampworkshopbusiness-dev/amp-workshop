/**
 * Modular Ultra Bee assembly from Macai140's supplied model.
 *
 * Model credit: "Electric off-road dirt bike" (https://skfb.ly/pNRnI) by Macai140,
 * licensed under Creative Commons Attribution 4.0
 * (http://creativecommons.org/licenses/by/4.0/).
 *
 * The supplied USDZ was one fused 600k-triangle mesh with no textures. `scripts/model/
 * build_ultra_bee.py` splits it into labelled parts, `repair_ultra_bee.py` rebuilds the
 * wheels and controller, and `refine_ultra_bee.py` cleans the material regions and adds
 * the clean cockpit, lights and battery cover. They export public/models/ultra-bee.glb
 * (high) and ultra-bee-lite.glb (low). This module is the single shared part-to-mesh
 * mapping: every lab and the ride attach the same GLB through `startUltraBeeUpgrade`,
 * which swaps the procedural dirt-frame bike for the real modular assembly once it loads.
 *
 * Material rules on the real bike (the same in every preview and in the ride):
 *  - frame paint (P.frame): frame + side bodywork (shrouds, side guards, rear fender).
 *  - fixed dark hardware: swingarm, chain guide, cable clips. Brand "trim" colours are
 *    never used on the frame or swingarm, so pale trims cannot bleed white onto metal.
 *  - seat: its own dark vinyl material; no bodywork colour reaches it.
 *  - fork, fork guards, front fender (original mud cover), handlebar, throttle: always black.
 *  - grips: matte rubber. Brake levers: silver, with pivots that move with brake input.
 *  - display: black housing + distinct screen.
 *  - headlight: black housing, clear lens, warm bulb (kept); no added front plate.
 *  - no kickstand: the folded stand mesh is removed from the source GLB.
 *  - battery: pack colour on the pack body only; `battery_cover` (lid, straps, handle,
 *    latch) is a separate dark enclosure cover.
 *  - motor: brand accent on the motor housing only.
 *  - each colour-bearing component is one coherent mesh from the clean side-view split
 *    (see scripts/model/refine_ultra_bee.py `resegment_body`): frame / fair_medium /
 *    fair_heavy paint, battery pack, motor disc, swingarm, trim, seat. The runtime
 *    targets those meshes by name with their own material, so a battery or motor colour
 *    change cannot reach the frame or swingarm.
 *  - controller: dark housing with metal edge rails/connectors; brand colour only on
 *    the cover plates; shunt plates sit on those plates for the Mods lab glow.
 *  - wiring: power (battery -> controller), three phase cables (controller -> motor)
 *    and the control harness (controller -> steering head -> bars/display). Steering
 *    cables are children of the steering group so they turn with the bars.
 *  - aero wheel discs and brake levers: built in EMoto3D on the shared wheels/steering
 *    group; the chain, crank set and hub motor stay here.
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

/** Brake lever control returned once the real assembly is attached. */
export interface UltraBeeControls {
  /** Brake input 0..1: squeezes the silver brake levers (front lever leads). */
  setBrake(v: number): void;
}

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
  /** Called once when the real bike is attached so the caller can drive the levers. */
  registerControls?: (controls: UltraBeeControls) => void;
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
  fair_light: "suspension",
  fork: "suspension",
  front_fender: "frame",
  headlight: "frame",
  headlight_lens: "frame",
  headlight_bulb: "frame",
  bar: "frame",
  grip: "frame",
  throttle: "frame",
  display: "frame",
  display_screen: "frame",
  battery: "battery",
  battery_cover: "battery",
  motor: "motor",
  controller: "controller",
  controller_accent: "controller",
  controller_connectors: "controller",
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
const CONTROLLER_C = [-0.16, 0.692] as const;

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

/** Fixed hardware colours shared across every frame colour and brand. */
const C_HARDWARE = 0x1b2027; // swingarm, chain guide, clamps
const C_BLACK = 0x101317; // fork, guards, front plate, front fender, bars, throttle
const C_SEAT = 0x15181d;
const C_COVER = 0x20252d; // battery lid, straps, handle, latch
const C_CTRL = 0x20262e; // controller housing
const C_CTRL_EDGE = 0x9aa4af; // edge rails, cable glands
const C_STEEL = 0xc8d0da; // brake levers, bolts
const C_RUBBER = 0x0e1115; // grips, cables
const C_SCREEN = 0x0a2230;
const C_EMIT = 0x1e88b8;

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
  const { choices, plan, mats, quality } = target;
  const high = quality === "high";

  /* Materials are created through the caller's factory so highlight, accent and colour
     systems keep tracking every part (partMats in EMoto3D, gameMats in the ride). */
  const mFrame = mats.solid("frame", P.frame, { metalness: 0.45, roughness: 0.45 });
  const mHardware = mats.solid("frame", C_HARDWARE, { metalness: 0.55, roughness: 0.45 });
  const mSeat = mats.solid("frame", C_SEAT, { roughness: 0.9, metalness: 0.05 });
  /* The seat never takes a highlight or accent colour - its sides stay dark vinyl. */
  mSeat.userData.fixedColor = true;
  const mFair = mats.solid("frame", P.frame, { metalness: 0.35, roughness: 0.5 });
  const mBlack = mats.solid("suspension", C_BLACK, { metalness: 0.38, roughness: 0.48 });
  const mBlackPlastic = mats.solid("frame", C_BLACK, { metalness: 0.25, roughness: 0.55 });
  const mBar = mats.solid("frame", 0x14171c, { metalness: 0.6, roughness: 0.38 });
  const mRubber = mats.solid("frame", C_RUBBER, { roughness: 0.95, metalness: 0.02 });
  const mSteel = mats.solid("frame", C_STEEL, { metalness: 0.85, roughness: 0.3 });
  const mScreen = mats.solid("frame", C_SCREEN, {
    metalness: 0.25,
    roughness: 0.12,
    emissive: C_EMIT,
    emissiveIntensity: 0.55,
  });
  const mLens = mats.solid("frame", 0xcfeaff, {
    metalness: 0.1,
    roughness: 0.05,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const mBulb = mats.solid("frame", 0xfff3cc, {
    metalness: 0.2,
    roughness: 0.3,
    emissive: 0xfff0c0,
    emissiveIntensity: 1.5,
  });
  const mBattery = mats.solid("battery", P.battery, { metalness: 0.35, roughness: 0.48 });
  const mCover = mats.solid("battery", C_COVER, { metalness: 0.5, roughness: 0.45 });
  const mMotor = mats.solid("motor", P.motor, { metalness: 0.5, roughness: 0.4 });
  const mCtrl = mats.solid("controller", C_CTRL, { metalness: 0.45, roughness: 0.5 });
  const mCtrlBrand = mats.solid("controller", P.controller, { metalness: 0.4, roughness: 0.42 });
  const mCtrlEdge = mats.solid("controller", C_CTRL_EDGE, { metalness: 0.8, roughness: 0.32 });
  const mWire = mats.solid("controller", 0x101216, { metalness: 0.2, roughness: 0.7 });
  /* Wiring keeps its own colours; it belongs to the controller group so battery or frame
     highlights and the pack finish never reach it. */
  const mWireRed = mats.solid("controller", 0xb8322a, { metalness: 0.25, roughness: 0.6 });
  const mPhaseA = mats.solid("controller", 0xd9a01f, { metalness: 0.25, roughness: 0.6 });
  const mPhaseB = mats.solid("controller", 0x3d9a58, { metalness: 0.25, roughness: 0.6 });
  const mPhaseC = mats.solid("controller", 0x2f6fc0, { metalness: 0.25, roughness: 0.6 });
  const mRim = mats.solid("wheels", 0xb4bfce, { metalness: 0.6, roughness: 0.34 });
  const mTire = mats.solid("wheels", 0x151a22, { roughness: 0.92, metalness: 0.06 });
  const mTread = mats.solid("wheels", 0x222932, { roughness: 0.95, metalness: 0.04 });
  const mChain = mats.solid("wheels", 0x2a3038, { metalness: 0.6, roughness: 0.42 });

  /* Explicit part per mesh (some material keys share a material but sit in a different
     highlight group, e.g. fork guards are suspension while the front plate is bodywork). */
  const PART_OF: Record<string, BikePart> = {
    frame: "frame",
    trim: "frame",
    swingarm: "frame",
    seat: "frame",
    fair_medium: "frame",
    fair_heavy: "frame",
    fair_light: "suspension",
    fork: "suspension",
    front_fender: "frame",
    headlight: "frame",
    headlight_lens: "frame",
    headlight_bulb: "frame",
    bar: "frame",
    grip: "frame",
    throttle: "frame",
    display: "frame",
    display_screen: "frame",
    battery: "battery",
    battery_cover: "battery",
    motor: "motor",
    controller: "controller",
    controller_accent: "controller",
    controller_connectors: "controller",
    rim_f: "wheels",
    rim_r: "wheels",
    tire_f: "wheels",
    tire_r: "wheels",
  };

  const meshOf = (key: string, material: THREE.Material, parent: THREE.Object3D, name = key) => {
    const mesh = new T.Mesh(geos[key], material);
    mesh.name = "ub_" + name;
    mesh.userData.part = PART_OF[key] ?? REGION_PART[key] ?? "frame";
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
  for (const child of [...frontSteer.children]) {
    if (child !== frontWheel) frontSteer.remove(child);
  }

  /* 2. Put the wheel pivots on the real axle height; add a steering root that lets the
     canonical-coordinate steering parts (fork, bars, plate, fender, harness, levers)
     rotate with the bars. */
  frontSteer.position.set(UB_FRONT_X, UB_WHEEL_Y, 0);
  frontWheel.position.set(0, 0, 0);
  rearWheel.position.set(UB_REAR_X, UB_WHEEL_Y, 0);
  const steerRoot = new T.Group();
  steerRoot.name = "ub_steer_root";
  steerRoot.position.set(-UB_FRONT_X, -UB_WHEEL_Y, 0);
  frontSteer.add(steerRoot);

  /* 3. Frame, steering and bodywork. */
  meshOf("frame", mFrame, root);
  meshOf("trim", mHardware, root);
  meshOf("swingarm", mHardware, root);
  meshOf("seat", mSeat, root);
  meshOf("fair_medium", mFair, fairMedium);
  meshOf("fair_heavy", mFair, fairHeavy);
  meshOf("fair_light", mBlackPlastic, fairLight); // fork guards: always black, removable
  meshOf("fork", mBlack, steerRoot);
  meshOf("front_fender", mBlackPlastic, steerRoot);
  meshOf("headlight", mBlackPlastic, steerRoot);
  meshOf("headlight_lens", mLens, steerRoot);
  meshOf("headlight_bulb", mBulb, steerRoot);
  meshOf("bar", mBar, steerRoot);
  meshOf("grip", mRubber, steerRoot);
  meshOf("throttle", mBlackPlastic, steerRoot);
  meshOf("display", mBlackPlastic, steerRoot);
  meshOf("display_screen", mScreen, steerRoot);

  /* 4. Battery: amp-hours stretch the pack, series makes it taller. The pack body and the
     cover (lid, straps, handle, latch) are separate objects with separate materials. */
  const battery = meshOf("battery", mBattery, root);
  const batteryCover = meshOf("battery_cover", mCover, root);
  const bx = clamp(0.86 + ((choices.ampHours - 10) / 60) * 0.3, 0.84, 1.16);
  const by = clamp(0.92 + ((choices.series - 12) / 14) * 0.2, 0.9, 1.12);
  for (const part of [battery, batteryCover]) {
    part.scale.set(bx, by, 1);
    part.position.set(BATTERY_C[0] * (1 - bx), BATTERY_C[1] * (1 - by), 0);
  }

  /* 5. Motor: brand accent stays on the housing only. A hub build adds the hub motor in
     the rear wheel and a crank set (step 9) so it reads as a deliberate build. */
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

  /* 6. Controller: current rating changes its length and depth. The housing, brand cover
     plates, metal edge rails/connectors and shunt inserts are separate meshes; the shunt
     inserts reuse the shared shunt material so the Mods lab glow lands on the real case. */
  const ctrl = plan.ctrl;
  const cx = clamp(0.85 + ((ctrl.batteryAmps - 30) / 450) * 0.35, 0.85, 1.2);
  const cyz = clamp(0.94 + ((ctrl.phaseAmps - 60) / 500) * 0.14, 0.92, 1.08);
  const placeCtrl = (mesh: THREE.Mesh) => {
    mesh.scale.set(cx, cyz, cyz);
    mesh.position.set(CONTROLLER_C[0] * (1 - cx), CONTROLLER_C[1] * (1 - cyz), 0);
    return mesh;
  };
  placeCtrl(meshOf("controller", mCtrl, root));
  placeCtrl(meshOf("controller_accent", mCtrlBrand, root));
  placeCtrl(meshOf("controller_connectors", mCtrlEdge, root));
  {
    const plateGeo = new T.BoxGeometry(0.10 * cx, 0.024 * cyz, 0.010);
    target.trackGeometry(plateGeo);
    for (const side of [-1, 1]) {
      const plate = new T.Mesh(plateGeo, target.shuntMat);
      plate.name = "ub_shunt_plate";
      plate.userData.part = "controller";
      plate.position.set(CONTROLLER_C[0], CONTROLLER_C[1], side * (0.060 * cyz + 0.006));
      root.add(plate);
    }
  }
  /* Controller connector positions in canonical space after scaling (three.js axes). */
  const ctrlPoint = (mx: number, my: number, mz: number): [number, number, number] => [
    CONTROLLER_C[0] + (mx - CONTROLLER_C[0]) * cx,
    CONTROLLER_C[1] + (my - CONTROLLER_C[1]) * cyz,
    mz * cyz,
  ];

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
  if (isHub) buildCrank(T, target, bb, 0.074, mRim, mChain, mHardware, root);

  /* 10. Wiring harness: power, phase and control cables routed on the frame, plus the
      steering-side control leads. Tube points are canonical three.js coordinates
      (x forward, y up, z = rider's right, which is the default lab camera side). */
  const addCable = (
    pts: [number, number, number][],
    r: number,
    material: THREE.Material,
    parent: THREE.Object3D,
    part: BikePart,
    name: string,
  ) => {
    const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(p[0], p[1], p[2])));
    const tubular = high ? 28 : 12;
    const geo = new T.TubeGeometry(curve, tubular, r, high ? 7 : 5, false);
    target.trackGeometry(geo);
    const mesh = new T.Mesh(geo, material);
    mesh.name = name;
    mesh.userData.part = part;
    parent.add(mesh);
    return mesh;
  };
  const addClip = (x: number, y: number, z: number) => {
    const g = new T.BoxGeometry(0.022, 0.022, 0.03);
    target.trackGeometry(g);
    const mesh = new T.Mesh(g, mHardware);
    mesh.position.set(x, y, z);
    mesh.name = "ub_cable_clip";
    mesh.userData.part = "frame";
    root.add(mesh);
    return mesh;
  };

  /* Battery -> controller power leads. */
  const bxMin = BATTERY_C[0] + (-0.091 - BATTERY_C[0]) * bx;
  const pwrPlus = ctrlPoint(-0.318, 0.722, 0.02);
  const pwrMinus = ctrlPoint(-0.318, 0.722, 0.04);
  addCable(
    [
      [bxMin + 0.02, 0.62, 0.055],
      [bxMin - 0.05, 0.60, 0.086],
      [-0.25, 0.64, 0.092],
      [pwrPlus[0] + 0.005, pwrPlus[1] - 0.006, pwrPlus[2] + 0.012],
      pwrPlus,
    ],
    0.0105,
    mWireRed,
    root,
    "battery",
    "ub_cable_power_plus",
  );
  addCable(
    [
      [bxMin + 0.02, 0.585, 0.05],
      [bxMin - 0.05, 0.565, 0.08],
      [-0.25, 0.605, 0.086],
      [pwrMinus[0] + 0.005, pwrMinus[1] - 0.006, pwrMinus[2] + 0.012],
      pwrMinus,
    ],
    0.0105,
    mWire,
    root,
    "battery",
    "ub_cable_power_minus",
  );

  /* Controller -> motor three phase cables down the right side of the frame. */
  const phaseMats = [mPhaseA, mPhaseB, mPhaseC];
  for (let i = 0; i < 3; i++) {
    const p = ctrlPoint(-0.318, 0.66, 0.036 - i * 0.024);
    addCable(
      [
        p,
        [p[0] - 0.012, 0.612, 0.074],
        [-0.262, 0.575, 0.082 - i * 0.008],
        [-0.185, 0.542, 0.086 - i * 0.007],
        [-0.118, 0.516 + i * 0.004, 0.104 - i * 0.014],
      ],
      0.0085,
      phaseMats[i],
      root,
      "controller",
      `ub_cable_phase_${i + 1}`,
    );
  }

  /* Controller -> steering head control harness, clipped to the frame rails. */
  const sig = ctrlPoint(-0.316, 0.70, 0.052);
  addCable(
    [
      sig,
      [sig[0] - 0.01, 0.758, 0.072],
      [-0.18, 0.798, 0.09],
      [-0.02, 0.812, 0.094],
      [0.12, 0.815, 0.092],
      [0.26, 0.86, 0.084],
      [0.345, 0.935, 0.07],
      [0.375, 0.995, 0.05],
    ],
    0.0095,
    mWire,
    root,
    "controller",
    "ub_cable_harness",
  );
  addCable(
    [
      [sig[0] - 0.008, 0.752, 0.06],
      [-0.18, 0.79, 0.08],
      [-0.02, 0.804, 0.084],
      [0.12, 0.807, 0.082],
      [0.26, 0.852, 0.076],
      [0.34, 0.93, 0.062],
      [0.372, 0.995, 0.036],
    ],
    0.0055,
    mWireRed,
    root,
    "controller",
    "ub_cable_harness_2",
  );
  addClip(0.02, 0.812, 0.09);
  addClip(0.24, 0.855, 0.082);

  /* Steering side: harness from the head tube up to each perch and the display. These
     are children of steerRoot, so they turn with the bars. */
  addCable(
    [
      [0.375, 0.995, 0.05],
      [0.352, 1.03, 0.065],
      [0.335, 1.055, 0.125],
      [0.314, 1.068, 0.185],
      [0.3, 1.072, 0.205],
    ],
    0.0085,
    mWire,
    steerRoot,
    "frame",
    "ub_cable_bar_right",
  );
  addCable(
    [
      [0.372, 0.995, 0.022],
      [0.352, 1.03, -0.035],
      [0.335, 1.055, -0.12],
      [0.313, 1.068, -0.183],
      [0.3, 1.072, -0.205],
    ],
    0.0085,
    mWire,
    steerRoot,
    "frame",
    "ub_cable_bar_left",
  );
  addCable(
    [
      [0.375, 1.002, 0.025],
      [0.358, 1.045, 0.012],
      [0.345, 1.075, 0.006],
      [0.352, 1.092, 0.0],
    ],
    0.0065,
    mWireRed,
    steerRoot,
    "frame",
    "ub_cable_display",
  );

  /* 11. Silver brake levers on the bars: front on the throttle side (rider's right,
      +Z), rear on the left. Pivots live in steerRoot so they steer with the bars. */
  const buildLever = (side: 1 | -1, name: string) => {
    const pivot = new T.Group();
    pivot.name = name;
    pivot.position.set(0.303, 1.070, side * 0.205);
    pivot.userData.part = "frame";
    const clampGeo = new T.CylinderGeometry(0.016, 0.016, 0.024, 12);
    clampGeo.rotateX(Math.PI / 2);
    target.trackGeometry(clampGeo);
    const clampMesh = new T.Mesh(clampGeo, mHardware);
    clampMesh.userData.part = "frame";
    pivot.add(clampMesh);
    const pts: [number, number, number][] = [
      [0.0, 0.0, 0.0],
      [0.045, -0.002, side * 0.010],
      [0.078, -0.007, side * 0.040],
      [0.094, -0.012, side * 0.072],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = new T.Vector3(...pts[i]);
      const b = new T.Vector3(...pts[i + 1]);
      const dir = new T.Vector3().subVectors(b, a);
      const len = dir.length();
      const geo = new T.CylinderGeometry(0.0068, 0.0058, len, high ? 8 : 6);
      target.trackGeometry(geo);
      const blade = new T.Mesh(geo, mSteel);
      blade.position.copy(a).addScaledVector(dir, 0.5);
      blade.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
      blade.userData.part = "frame";
      pivot.add(blade);
    }
    const ballGeo = new T.SphereGeometry(0.0095, high ? 10 : 7, high ? 8 : 6);
    target.trackGeometry(ballGeo);
    const ball = new T.Mesh(ballGeo, mSteel);
    ball.position.set(0.094, -0.012, side * 0.072);
    ball.userData.part = "frame";
    pivot.add(ball);
    steerRoot.add(pivot);
    return pivot;
  };
  const leverR = buildLever(1, "ub_lever_front");
  const leverL = buildLever(-1, "ub_lever_rear");
  target.registerControls?.({
    setBrake: (v: number) => {
      const b = clamp(v, 0, 1);
      /* Rotation about local Y (up) at the perch pivot: the lever tip swings back
         toward the bar and its grip when squeezed, and returns to rest at 0. */
      leverR.rotation.y = -b * 0.30;
      leverL.rotation.y = b * 0.24;
    },
  });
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
  for (let i = 1; i < n; i++) {
    const ang = t1[1] - ((t1[1] - (t1[0] - 2 * Math.PI)) * i) / n;
    pts.push([a.x + Math.cos(ang) * a.r, a.y + Math.sin(ang) * a.r]);
  }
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
