/**
 * The shared electric dirt-bike model used by Build a Bike (the 3D preview) and by
 * Ride Your Setup (the game). One geometry builder, one asset mapping: the frame, tire,
 * battery, motor, controller and colour a reader picks in the builder are the exact
 * parts that appear on the bike in the ride.
 *
 * Geometry is original, built from primitives at mount (no downloads, no imported mesh).
 * Proportions follow published Sur-Ron Light Bee X / Talaria Sting figures: wheelbase
 * about 1.25 m, seat height about 0.83 m, 19/18 inch wheels, ~25 degree head angle,
 * 200 mm inverted fork, twin-spar forged aluminium frame around a central battery, and
 * the motor low at the swingarm pivot. It is illustrative, not a CAD replica.
 *
 * Canonical orientation: +X forward, +Y up, Z sideways. Wheels roll about Z (rotation.z),
 * the front end steers about Y through `frontSteer`.
 */
import type * as THREE from "three";
import { BUILD_DEFAULTS, planBuild, type BuildChoices, type BuildPlan } from "../../lib/buildModel";
import {
  bikeColors,
  DEFAULT_BIKE_COLOR_ID,
  DEFAULT_TREAD_ID,
  frames,
  tireTreads,
  type BikeColorChoice,
  type FrameChoice,
  type TireTreadChoice,
} from "../../data/builds";

export type BikePart = "battery" | "motor" | "controller" | "frame" | "suspension" | "wheels";

export interface BikeMatFactory {
  solid(part: BikePart, hex: number, opts?: Record<string, unknown>): THREE.Material;
  accent(kind: "accent" | "hi" | "soft", part: BikePart, opts?: Record<string, unknown>): THREE.Material;
}

export interface BuiltBike {
  root: THREE.Group;
  frontSteer: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  fairLight: THREE.Group;
  fairMedium: THREE.Group;
  fairHeavy: THREE.Group;
  shuntMat: THREE.Material;
  /** Rear axle x in canonical units (negative). Ride uses this for its pivot offset. */
  rearAxleX: number;
  frontAxleX: number;
  /** Rolling radius of the tires in metres. */
  wheelRadius: number;
  choices: BuildChoices;
  frame: FrameChoice;
  tread: TireTreadChoice;
  color: BikeColorChoice;
  dispose(): void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
};

/** Resolve a choices record to every part that has a visual design. */
export function resolveBikeParts(choicesIn?: BuildChoices): {
  choices: BuildChoices;
  plan: BuildPlan;
  frame: FrameChoice;
  tread: TireTreadChoice;
  color: BikeColorChoice;
} {
  const choices: BuildChoices = { ...BUILD_DEFAULTS, frameId: "dirt", ...(choicesIn ?? {}) };
  if (!frames.some((f) => f.id === choices.frameId)) choices.frameId = "dirt";
  if (!tireTreads.some((t) => t.id === choices.treadId)) choices.treadId = DEFAULT_TREAD_ID;
  if (!bikeColors.some((c) => c.id === choices.colorId)) choices.colorId = DEFAULT_BIKE_COLOR_ID;
  const plan = planBuild(choices);
  const frame = frames.find((f) => f.id === choices.frameId) ?? frames[frames.length - 1];
  const tread = tireTreads.find((t) => t.id === choices.treadId) ?? tireTreads[0];
  const color = bikeColors.find((c) => c.id === choices.colorId) ?? bikeColors[0];
  return { choices, plan, frame, tread, color };
}

/* ---------------------------------------------------------------- design tables */

const BATTERY_BRAND_COLORS: [RegExp, number][] = [
  [/chi/i, 0x24503f],
  [/amorge/i, 0x8f2c26],
  [/ewatt/i, 0x2a5590],
  [/nbpower/i, 0xb2601c],
  [/sur-?ron/i, 0x2f353d],
  [/electron/i, 0x1f5f66],
  [/e&co/i, 0x4a3d6b],
  [/ventus|yozma|stomp|dhs|asi/i, 0x3d4654],
];

const batteryColor = (plan: BuildPlan): number => {
  const named = plan.pack.name ?? "";
  for (const [re, hex] of BATTERY_BRAND_COLORS) if (re.test(named)) return hex;
  if (plan.pack.volts >= 80) return 0x46335f;
  if (plan.pack.volts >= 68) return 0x5a3a1f;
  if (plan.pack.volts >= 56) return 0x1f4f4a;
  return 0x2a3f5a;
};

const MOTOR_BRAND_COLORS: [RegExp, number][] = [
  [/ebmx/i, 0xb45f2a],
  [/torp/i, 0x1f6f78],
  [/sotion/i, 0x4c5b6b],
  [/ko moto/i, 0xa8322a],
  [/qs motor/i, 0x9aa3ad],
  [/bafang/i, 0x2b3038],
  [/tongsheng/i, 0x3a4654],
  [/sur-?ron/i, 0x30363d],
  [/mxus/i, 0x3f4a58],
  [/golden|lucid/i, 0x6a7480],
];

const motorColor = (brand: string, kind: string): number => {
  for (const [re, hex] of MOTOR_BRAND_COLORS) if (re.test(brand)) return hex;
  return kind === "mid" ? 0x66748a : 0x4a5360;
};

const CTRL_BRAND_COLORS: [RegExp, number][] = [
  [/fardriver/i, 0x8f2d26],
  [/kelly/i, 0x2a5b9a],
  [/votol/i, 0x2f5d45],
  [/sabvoton/i, 0xb5651d],
  [/nucular/i, 0x5a3f7a],
  [/asi/i, 0x25406b],
  [/ebmx/i, 0xb45f2a],
  [/torp/i, 0x1f6f78],
  [/ventus/i, 0x3d4654],
  [/ko moto/i, 0xa8322a],
  [/bafang|tongsheng/i, 0x2b3038],
];

const ctrlColor = (brand: string): number => {
  for (const [re, hex] of CTRL_BRAND_COLORS) if (re.test(brand)) return hex;
  return 0x3c4a60;
};

interface FrameStyle {
  key: string;
  rearX: number;
  frontX: number;
  wheelY: number;
  wheelR: number;
  tireTube: number;
  seatY: number;
  batteryCenter: [number, number];
  batteryScale: number;
  controllerCenter: [number, number];
  motorCenter: [number, number];
}

const FRAME_STYLE: Record<string, FrameStyle> = {
  dirt: {
    key: "dirt",
    rearX: -0.63,
    frontX: 0.63,
    wheelY: 0.34,
    wheelR: 0.275,
    tireTube: 0.064,
    seatY: 0.93,
    batteryCenter: [0.02, 0.68],
    batteryScale: 1,
    controllerCenter: [0.06, 0.9],
    motorCenter: [-0.09, 0.45],
  },
  minibike: {
    key: "minibike",
    rearX: -0.54,
    frontX: 0.54,
    wheelY: 0.3,
    wheelR: 0.238,
    tireTube: 0.062,
    seatY: 0.82,
    batteryCenter: [0.03, 0.61],
    batteryScale: 0.82,
    controllerCenter: [-0.02, 0.77],
    motorCenter: [-0.06, 0.4],
  },
  "fat-tire": {
    key: "fat-tire",
    rearX: -0.62,
    frontX: 0.62,
    wheelY: 0.37,
    wheelR: 0.305,
    tireTube: 0.088,
    seatY: 0.96,
    batteryCenter: [0.1, 0.67],
    batteryScale: 0.86,
    controllerCenter: [0.02, 0.86],
    motorCenter: [0.0, 0.37],
  },
};

/* ---------------------------------------------------------------- builder */

export function buildBikeModel(
  T: typeof import("three"),
  mats: BikeMatFactory,
  choicesIn?: BuildChoices,
  opts: { quality?: "high" | "low" } = {},
): BuiltBike {
  const high = opts.quality !== "low";
  const { choices, plan, frame, tread, color } = resolveBikeParts(choicesIn);
  const style = FRAME_STYLE[frame.id] ?? FRAME_STYLE.dirt;
  const kit = plan.kit;
  const ctrl = plan.ctrl;
  const isMid = kit.kind === "mid";
  const isHub = !isMid;

  const geometries: { dispose: () => void }[] = [];
  const materials = new Set<{ dispose: () => void }>();
  const geo = <G extends { dispose: () => void }>(g: G): G => {
    geometries.push(g);
    return g;
  };
  const track = (m: THREE.Material): THREE.Material => {
    materials.add(m as unknown as { dispose: () => void });
    return m;
  };

  const root = new T.Group();
  root.userData.part = "frame";

  /* ---------------------------------------------------------------- primitives */
  const up = new T.Vector3(0, 1, 0);
  const xAxis = new T.Vector3(1, 0, 0);
  const tube = (
    a: [number, number, number],
    b: [number, number, number],
    r: number,
    m: THREE.Material,
    parent: THREE.Object3D,
    seg = high ? 10 : 7,
  ) => {
    const va = new T.Vector3(...a);
    const vb = new T.Vector3(...b);
    const dir = new T.Vector3().subVectors(vb, va);
    const len = dir.length();
    const mesh = new T.Mesh(geo(new T.CylinderGeometry(r, r, len, seg)), m);
    mesh.position.copy(va).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(up, dir.normalize());
    parent.add(mesh);
    return mesh;
  };
  const box = (
    w: number,
    h: number,
    d: number,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D,
  ) => {
    const mesh = new T.Mesh(geo(new T.BoxGeometry(w, h, d)), m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const beam = (
    a: [number, number, number],
    b: [number, number, number],
    w: number,
    h: number,
    m: THREE.Material,
    parent: THREE.Object3D,
  ) => {
    const va = new T.Vector3(...a);
    const vb = new T.Vector3(...b);
    const dir = new T.Vector3().subVectors(vb, va);
    const len = dir.length();
    const mesh = new T.Mesh(geo(new T.BoxGeometry(len, h, w)), m);
    mesh.position.copy(va).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(xAxis, dir.normalize());
    parent.add(mesh);
    return mesh;
  };

  /* ---------------------------------------------------------------- materials */
  const frameMat = track(mats.solid("frame", color.frame, { metalness: 0.45, roughness: 0.45 }));
  const frameDark = track(mats.solid("frame", color.trim, { metalness: 0.4, roughness: 0.5 }));
  const seatMat = track(mats.solid("frame", 0x1c222c, { roughness: 0.88, metalness: 0.08 }));
  const headMat = track(mats.accent("hi", "frame", { emissiveIntensity: 0.45 }));
  const tireMat = track(mats.solid("wheels", 0x151a22, { roughness: 0.92, metalness: 0.06 }));
  const treadMat = track(mats.solid("wheels", 0x20262f, { roughness: 0.95, metalness: 0.04 }));
  const spokeMat = track(mats.solid("wheels", 0xaab6c8, { metalness: 0.6, roughness: 0.34 }));
  const rimMat = track(mats.accent("accent", "wheels", { metalness: 0.5, roughness: 0.32, emissiveIntensity: 0.2 }));
  const chainMat = track(mats.solid("wheels", 0x2b3038, { metalness: 0.55, roughness: 0.45 }));
  const batteryMat = track(mats.solid("battery", batteryColor(plan), { metalness: 0.4, roughness: 0.42 }));
  const batteryTrim = track(mats.accent("accent", "battery", { metalness: 0.3, roughness: 0.36, emissiveIntensity: 0.28 }));
  const motorMat = track(mats.solid("motor", motorColor(kit.brand, kit.kind), { metalness: 0.5, roughness: 0.38 }));
  const motorTrim = track(mats.accent("accent", "motor", { metalness: 0.4, roughness: 0.34, emissiveIntensity: 0.28 }));
  const ctrlMat = track(mats.solid("controller", ctrlColor(ctrl.brand), { metalness: 0.4, roughness: 0.46 }));
  const ctrlTrim = track(mats.accent("soft", "controller", { metalness: 0.35, roughness: 0.4, emissiveIntensity: 0.24 }));
  const shuntMat = track(mats.solid("controller", 0x3c4a60, { metalness: 0.4, roughness: 0.4 }));
  const forkMat = track(mats.solid("suspension", color.frame, { metalness: 0.55, roughness: 0.34 }));
  const forkLower = track(mats.solid("suspension", color.trim, { metalness: 0.4, roughness: 0.46 }));
  const shockMat = track(mats.solid("suspension", 0x8796ad, { metalness: 0.55, roughness: 0.36 }));
  const springMat = track(mats.accent("accent", "suspension", { metalness: 0.4, roughness: 0.36, emissiveIntensity: 0.26 }));

  /* ---------------------------------------------------------------- wheels */
  const { rearX, frontX, wheelY, wheelR, tireTube } = style;
  const rimGeo = geo(new T.TorusGeometry(wheelR * 0.8, 0.016, 8, high ? 28 : 18));
  const hubGeo = geo(new T.CylinderGeometry(0.05, 0.05, 0.17, 12));
  const spokeCount = high ? 12 : 8;
  const treadId = tread.id;

  const makeWheel = (front: boolean) => {
    const g = new T.Group();
    g.userData.part = "wheels";
    /* Tire profile: slick/supermoto are lower and narrower, knobby/dual keep a taller crown. */
    const tubeR = treadId === "slick" || treadId === "supermoto" ? tireTube * 0.94 : tireTube;
    const torus = new T.Mesh(geo(new T.TorusGeometry(wheelR, tubeR, high ? 12 : 8, high ? 30 : 20)), tireMat);
    g.add(torus);
    g.add(new T.Mesh(rimGeo, rimMat));
    const hub = new T.Mesh(hubGeo, spokeMat);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      tube([0, 0, 0], [Math.cos(a) * wheelR * 0.78, Math.sin(a) * wheelR * 0.78, 0], 0.006, spokeMat, g, 5);
    }

    /* Tread patterns. Each one carries into gameplay because this is the same mesh. */
    const outer = wheelR + tubeR;
    const knobW = tubeR * 2 * (frame.id === "fat-tire" ? 1 : 0.86);
    if (treadId === "knobby") {
      const n = high ? 20 : 14;
      const kGeo = geo(new T.BoxGeometry(0.05, 0.058, knobW));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = new T.Mesh(kGeo, treadMat);
        k.position.set(Math.cos(a) * (outer - 0.02), Math.sin(a) * (outer - 0.02), 0);
        k.rotation.z = a + Math.PI / 2;
        g.add(k);
      }
    } else if (treadId === "moto") {
      const n = high ? 24 : 16;
      const kGeo = geo(new T.BoxGeometry(0.04, 0.044, knobW));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = new T.Mesh(kGeo, treadMat);
        const side = i % 2 === 0 ? 1 : -1;
        k.position.set(Math.cos(a) * (outer - 0.018), Math.sin(a) * (outer - 0.018), side * tubeR * 0.34);
        k.rotation.z = a + Math.PI / 2;
        g.add(k);
      }
    } else if (treadId === "dual") {
      const n = high ? 22 : 14;
      const kGeo = geo(new T.BoxGeometry(0.034, 0.026, knobW * 0.9));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = new T.Mesh(kGeo, treadMat);
        k.position.set(Math.cos(a) * (outer - 0.012), Math.sin(a) * (outer - 0.012), 0);
        k.rotation.z = a + Math.PI / 2;
        g.add(k);
      }
      const ridge = new T.Mesh(geo(new T.TorusGeometry(outer - 0.004, 0.014, 6, high ? 30 : 20)), treadMat);
      g.add(ridge);
    } else if (treadId === "supermoto") {
      /* Low-profile street tire with three shallow circumferential grooves. */
      for (const z of [-tubeR * 0.42, 0, tubeR * 0.42]) {
        const groove = new T.Mesh(geo(new T.TorusGeometry(outer - 0.004, 0.007, 5, high ? 30 : 20)), treadMat);
        groove.position.z = z;
        g.add(groove);
      }
    } else {
      /* Super slick: completely smooth, with a thin sidewall stripe. */
      const stripe = new T.Mesh(geo(new T.TorusGeometry(outer - 0.008, 0.004, 5, high ? 30 : 20)), rimMat);
      stripe.position.z = tubeR * 0.55;
      g.add(stripe);
    }

    if (front) {
      const disc = new T.Mesh(geo(new T.CylinderGeometry(wheelR * 0.36, wheelR * 0.36, 0.012, 16)), spokeMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.z = 0.085;
      g.add(disc);
    } else {
      const sprocket = new T.Mesh(geo(new T.CylinderGeometry(wheelR * 0.32, wheelR * 0.32, 0.016, 18)), chainMat);
      sprocket.rotation.x = Math.PI / 2;
      sprocket.position.z = 0.115;
      g.add(sprocket);
      if (isHub) {
        /* Hub motor: the big cylinder in the rear wheel is the motor on a hub build. */
        const r = 0.115 + hash(kit.id + "hub") * 0.03;
        const hubMotor = new T.Mesh(geo(new T.CylinderGeometry(r, r, 0.16, high ? 22 : 14)), motorMat);
        hubMotor.rotation.x = Math.PI / 2;
        g.add(hubMotor);
        const ring = new T.Mesh(geo(new T.TorusGeometry(r + 0.004, 0.014, 8, 22)), motorTrim);
        ring.position.z = 0.08;
        g.add(ring);
        const ringB = ring.clone();
        ringB.position.z = -0.08;
        g.add(ringB);
      }
    }
    return g;
  };

  const rearWheel = makeWheel(false);
  rearWheel.position.set(rearX, wheelY, 0);
  root.add(rearWheel);

  const frontSteer = new T.Group();
  frontSteer.position.set(frontX, wheelY, 0);
  frontSteer.rotation.order = "YXZ";
  root.add(frontSteer);
  const frontWheel = makeWheel(true);
  frontSteer.add(frontWheel);

  /* ---------------------------------------------------------------- frame */
  const frameG = new T.Group();
  frameG.userData.part = "frame";
  root.add(frameG);
  const fairLight = new T.Group();
  fairLight.userData.part = "frame";
  root.add(fairLight);
  const fairMedium = new T.Group();
  fairMedium.userData.part = "frame";
  root.add(fairMedium);
  const fairHeavy = new T.Group();
  fairHeavy.userData.part = "frame";
  root.add(fairHeavy);

  let headTop: [number, number, number];
  let headBot: [number, number, number];
  let subframeTop: [number, number, number];
  let batteryAnchor: [number, number, number];

  if (style.key === "fat-tire") {
    /* Bicycle diamond frame: tall and slim, rigid rear triangle, no swingarm. */
    const BB: [number, number, number] = [-0.04, 0.37, 0];
    headBot = [0.4, 0.82, 0];
    headTop = [0.44, 1.02, 0];
    subframeTop = [-0.26, 0.94, 0];
    tube(BB, headBot, 0.03, frameMat, frameG, 12); // down tube
    tube(subframeTop, headTop, 0.026, frameMat, frameG, 12); // top tube
    tube(BB, subframeTop, 0.028, frameMat, frameG, 12); // seat tube
    tube(headBot, headTop, 0.034, frameMat, frameG, 12); // head tube
    for (const z of [-0.06, 0.06]) {
      tube([BB[0], BB[1], z], [rearX, wheelY, z], 0.016, frameMat, frameG); // chainstay
      tube([subframeTop[0], subframeTop[1], z], [rearX, wheelY, z], 0.014, frameMat, frameG); // seat stay
    }
    tube([BB[0], BB[1], -0.06], [BB[0], BB[1], 0.06], 0.028, frameDark, frameG); // bottom bracket
    /* Seat post and saddle. */
    tube(subframeTop, [-0.32, 1.08, 0], 0.02, frameDark, frameG);
    const saddle = box(0.3, 0.055, 0.14, seatMat, -0.34, 1.11, 0, frameG);
    saddle.rotation.z = -0.06;
    batteryAnchor = [0.1, 0.67, 0];
  } else if (style.key === "minibike") {
    /* Pit-bike / mini-bike: single thick backbone, low bench seat, twin shocks, no linkage. */
    headBot = [0.36, 0.76, 0];
    headTop = [0.39, 0.93, 0];
    subframeTop = [-0.34, 0.76, 0];
    tube(headBot, headTop, 0.038, frameMat, frameG, 12);
    /* Backbone curves down and back under the bench seat. */
    tube([0.37, 0.84, 0], [0.06, 0.76, 0], 0.048, frameMat, frameG, 12);
    tube([0.06, 0.76, 0], [-0.34, 0.74, 0], 0.046, frameMat, frameG, 12);
    for (const z of [-0.1, 0.1]) {
      tube([0.34, 0.76, z], [0.16, 0.46, z], 0.026, frameMat, frameG); // cradle down
      tube([0.16, 0.46, z], [-0.2, 0.46, z], 0.026, frameMat, frameG); // cradle floor
      tube([-0.2, 0.46, z], [-0.24, 0.52, z], 0.028, frameDark, frameG); // pivot plate
    }
    tube([0.16, 0.46, -0.1], [0.16, 0.46, 0.1], 0.022, frameDark, frameG);
    tube([-0.2, 0.46, -0.1], [-0.2, 0.46, 0.1], 0.022, frameDark, frameG);
    /* Bench seat and tail rack. */
    const bench = box(0.62, 0.08, 0.24, seatMat, -0.16, 0.82, 0, frameG);
    bench.rotation.z = -0.015;
    box(0.3, 0.03, 0.2, frameDark, -0.5, 0.83, 0, fairLight).rotation.z = -0.1;
    tube([-0.34, 0.74, 0], [-0.5, 0.82, 0], 0.022, frameMat, frameG);
    /* Twin short rear shocks: this frame has a rear triangle but no linkage. */
    for (const z of [-0.095, 0.095]) {
      tube([-0.34, 0.74, z], [rearX, wheelY + 0.03, z], 0.022, shockMat, frameG);
      tube([-0.42, 0.66, z], [rearX + 0.1, wheelY + 0.1, z], 0.02, forkLower, frameG);
    }
    batteryAnchor = [0.02, 0.6, 0];
  } else {
    /* Dirt / e-moto: forged twin-spar frame around a central battery, linkage shock. */
    headBot = [0.43, 0.84, 0];
    headTop = [0.47, 1.02, 0];
    subframeTop = [-0.42, 0.9, 0];
    tube(headBot, headTop, 0.036, frameMat, frameG, 12);
    for (const z of [-0.085, 0.085]) {
      tube([0.44, 0.86, z], [0.14, 0.45, z], 0.03, frameMat, frameG, 10); // main spar
      tube([0.44, 0.96, z], [0.05, 0.88, z], 0.026, frameMat, frameG, 10); // tank rail front
      tube([0.05, 0.88, z], [-0.42, 0.9, z], 0.024, frameMat, frameG, 10); // seat rail / subframe
      tube([0.14, 0.45, z], [-0.18, 0.46, z], 0.03, frameMat, frameG, 10); // cradle under pack
      tube([-0.18, 0.46, z], [-0.24, 0.53, z], 0.032, frameDark, frameG, 10); // pivot plate
      tube([-0.3, 0.88, z], [-0.24, 0.53, z], 0.022, frameMat, frameG, 8); // subframe strut
      tube([-0.42, 0.9, z], [-0.6, 0.94, z], 0.022, frameMat, frameG, 8); // tail rail
      /* Swingarm: tapered twin beams from pivot to rear axle. */
      beam([-0.22, 0.52, z], [rearX, wheelY, z], 0.042, 0.078, frameMat, frameG);
    }
    tube([0.14, 0.45, -0.13], [0.14, 0.45, 0.13], 0.022, frameDark, frameG);
    tube([-0.18, 0.46, -0.13], [-0.18, 0.46, 0.13], 0.022, frameDark, frameG);
    tube([-0.34, 0.49, -0.085], [-0.34, 0.49, 0.085], 0.022, frameDark, frameG); // swingarm brace
    /* Linkage shock from under-seat mount to the swingarm. */
    const shockA: [number, number, number] = [-0.04, 0.85, 0];
    const shockB: [number, number, number] = [-0.3, 0.48, 0];
    tube(shockA, shockB, 0.032, shockMat, frameG, 10);
    for (let i = 0; i < 6; i++) {
      const t = 0.16 + i * 0.11;
      const x = shockA[0] + (shockB[0] - shockA[0]) * t;
      const y = shockA[1] + (shockB[1] - shockA[1]) * t;
      const dir = new T.Vector3(shockB[0] - shockA[0], shockB[1] - shockA[1], 0).normalize();
      const collar = new T.Mesh(geo(new T.CylinderGeometry(0.056, 0.056, 0.026, 12)), springMat);
      collar.position.set(x, y, 0);
      collar.quaternion.setFromUnitVectors(up, dir);
      frameG.add(collar);
    }
    tube([-0.3, 0.48, 0.09], [-0.34, 0.49, 0.09], 0.018, shockMat, frameG);
    tube([-0.3, 0.48, -0.09], [-0.34, 0.49, -0.09], 0.018, shockMat, frameG);
    /* Footpegs. */
    for (const z of [-0.19, 0.19]) box(0.15, 0.026, 0.04, frameDark, -0.16, 0.44, z, frameG);
    /* Flat MX seat. */
    const seat = box(0.56, 0.075, 0.21, seatMat, -0.17, style.seatY, 0, frameG);
    seat.rotation.z = -0.025;
    box(0.3, 0.028, 0.24, frameDark, 0.04, 0.42, 0, frameG); // skid plate
    batteryAnchor = [0, 0, 0];
  }
  void batteryAnchor;

  /* Stem, bar, grips, display and headlight (common to every frame). */
  tube([headTop[0], headTop[1], 0], [headTop[0] - 0.02, headTop[1] + 0.09, 0], 0.02, frameDark, frameG);
  tube([headTop[0] - 0.02, headTop[1] + 0.09, -0.29], [headTop[0] - 0.02, headTop[1] + 0.09, 0.29], 0.016, frameDark, frameG);
  tube([headTop[0] - 0.02, headTop[1] + 0.09, -0.29], [headTop[0] - 0.02, headTop[1] + 0.09, -0.17], 0.028, seatMat, frameG);
  tube([headTop[0] - 0.02, headTop[1] + 0.09, 0.17], [headTop[0] - 0.02, headTop[1] + 0.09, 0.29], 0.028, seatMat, frameG);
  box(0.1, 0.062, 0.15, seatMat, headTop[0] + 0.03, headTop[1] + 0.13, 0, frameG); // display
  box(0.012, 0.036, 0.11, headMat, headTop[0] + 0.082, headTop[1] + 0.13, 0, frameG);

  /* Headlight / number plate and fork shrouds (stock removable parts for the mods lab). */
  box(0.05, 0.18, 0.2, frameMat, headBot[0] + 0.1, headBot[1] + 0.12, 0, fairMedium);
  box(0.02, 0.085, 0.12, headMat, headBot[0] + 0.128, headBot[1] + 0.12, 0, fairMedium);
  for (const z of [-0.17, 0.17]) {
    const shroud = box(0.2, 0.26, 0.028, frameMat, headBot[0] - 0.18, headBot[1] + 0.02, z, fairMedium);
    shroud.rotation.z = 0.42;
  }
  /* Front and rear fenders. */
  const frontFender = box(0.36, 0.026, style.key === "fat-tire" ? 0.19 : 0.17, frameMat, frontX - 0.02, wheelY + wheelR + tireTube + 0.07, 0, fairHeavy);
  frontFender.rotation.z = -0.22;
  const rearFender = box(0.34, 0.026, 0.16, frameMat, rearX + 0.1, wheelY + wheelR + tireTube + 0.05, 0, fairHeavy);
  rearFender.rotation.z = 0.24;

  /* Forks: inverted, two crowns on long travel; single straight tube on the rigid fork. */
  const susp = new T.Group();
  susp.userData.part = "suspension";
  root.add(susp);
  const rigid = choices.suspId === "rigid";
  const dualCrown = choices.suspId === "dual180" || choices.suspId === "emoto200";
  const clampA: [number, number, number] = [headTop[0] - 0.02, headTop[1] - 0.05, 0];
  const clampB: [number, number, number] = [headBot[0] + 0.01, headBot[1] - 0.1, 0];
  for (const z of [-0.078, 0.078]) {
    if (rigid) {
      tube([clampA[0], clampA[1], z], [frontX, wheelY, z], 0.026, forkLower, susp, 10);
    } else {
      const kneeX = (clampB[0] + frontX) * 0.5;
      const kneeY = (clampB[1] + wheelY) * 0.5;
      tube([clampA[0], clampA[1], z], [kneeX, kneeY, z], 0.032, forkMat, susp, 12);
      tube([kneeX, kneeY, z], [frontX, wheelY, z], 0.024, forkLower, susp, 10);
    }
  }
  box(0.11, 0.045, 0.25, forkMat, clampA[0], clampA[1], 0, susp); // top clamp
  box(0.07, 0.036, 0.24, forkMat, clampB[0], clampB[1], 0, susp); // lower clamp
  if (dualCrown) box(0.09, 0.04, 0.25, forkMat, (clampA[0] + clampB[0]) * 0.5, (clampA[1] + clampB[1]) * 0.5, 0, susp);

  /* ---------------------------------------------------------------- battery */
  const battery = new T.Group();
  battery.userData.part = "battery";
  root.add(battery);
  const [bCx, bCy] = style.batteryCenter;
  const bScale = style.batteryScale;
  /* Bigger packs get a longer and thicker enclosure; higher series gets taller. */
  const bLen = clamp((0.34 + (choices.ampHours / 60) * 0.18) * bScale, 0.26, 0.5);
  const bH = clamp((0.26 + ((choices.series - 10) / 26) * 0.14) * bScale, 0.22, 0.4);
  const bW = clamp((0.24 + (choices.ampHours / 60) * 0.1) * bScale + (frame.id === "fat-tire" ? 0.03 : 0), 0.2, 0.36);
  box(bLen, bH, bW, batteryMat, bCx, bCy, 0, battery);
  box(bLen + 0.02, 0.05 * bScale, bW + 0.02, frameDark, bCx, bCy + bH / 2, 0, battery); // tank top / latch
  box(0.07, 0.028, 0.16 * bScale, batteryTrim, bCx - 0.06, bCy + bH / 2 + 0.03, 0, battery);
  /* Side ribs: more rows on a bigger pack, so the enclosure reads as a different pack. */
  const ribRows = Math.min(5, 2 + Math.floor(choices.ampHours / 16));
  for (const z of [-bW / 2 - 0.005, bW / 2 + 0.005]) {
    for (let i = 0; i < ribRows; i++) {
      const y = bCy - bH / 2 + bH * ((i + 0.5) / ribRows);
      box(bLen * 0.82, 0.03 * bScale, 0.014, batteryTrim, bCx, y, z, battery);
    }
  }
  box(bLen * 0.4, 0.02, bW + 0.012, batteryTrim, bCx, bCy + bH / 2 + 0.005, 0, battery);

  /* ---------------------------------------------------------------- motor */
  const [mCx, mCy] = style.motorCenter;
  if (isMid) {
    const motor = new T.Group();
    motor.userData.part = "motor";
    motor.position.set(mCx, mCy, 0);
    root.add(motor);
    /* Housing size varies by model family (hash), not by wattage: a higher rating is not
       always a bigger can. */
    const r = 0.14 + hash(kit.id) * 0.025;
    const len = 0.24 + hash(kit.id + "len") * 0.04;
    const can = new T.Mesh(geo(new T.CylinderGeometry(r, r, len, high ? 22 : 14)), motorMat);
    can.rotation.x = Math.PI / 2;
    motor.add(can);
    for (const z of [-len * 0.3, 0, len * 0.3]) {
      const fin = new T.Mesh(geo(new T.CylinderGeometry(r + 0.018, r + 0.018, 0.016, high ? 22 : 14)), motorMat);
      fin.rotation.x = Math.PI / 2;
      fin.position.z = z;
      motor.add(fin);
    }
    const ring = new T.Mesh(geo(new T.TorusGeometry(r * 0.66, 0.014, 8, 22)), motorTrim);
    ring.position.z = len / 2 + 0.006;
    motor.add(ring);
    const sprocket = new T.Mesh(geo(new T.CylinderGeometry(0.06, 0.06, 0.02, 16)), motorTrim);
    sprocket.rotation.x = Math.PI / 2;
    sprocket.position.z = len / 2 + 0.02;
    motor.add(sprocket);
    box(0.1, 0.05, 0.3, frameDark, 0, mCy - 0.13, 0, motor); // lower motor guard
    /* Chain runs from the motor sprocket (or bottom bracket) to the rear sprocket. */
    const chainStartX = style.key === "fat-tire" ? -0.04 : mCx;
    const chainStartY = style.key === "fat-tire" ? 0.4 : mCy;
    beam([chainStartX, chainStartY + 0.06, 0.13], [rearX, wheelY + 0.1, 0.115], 0.014, 0.022, chainMat, root);
    beam([chainStartX, chainStartY - 0.06, 0.13], [rearX, wheelY - 0.09, 0.115], 0.014, 0.022, chainMat, root);
  } else {
    /* Hub builds have no motor in the frame: the motor is the driven rear hub. The
       controller and battery stay where the frame mounts them. */
    const hubCable = new T.Group();
    hubCable.userData.part = "motor";
    root.add(hubCable);
    tube([rearX + 0.02, wheelY + 0.03, 0.12], [mCx, mCy + 0.18, 0.06], 0.012, frameDark, hubCable, 6);
  }

  /* ---------------------------------------------------------------- controller */
  const controller = new T.Group();
  controller.userData.part = "controller";
  const [cCx, cCy] = style.controllerCenter;
  controller.position.set(cCx, cCy, 0);
  root.add(controller);
  const cH = choices.motorId.startsWith("generic") ? 0.08 : 0.085;
  /* A controller rated for more current is longer and carries more heat-sink fins. */
  const cLen = clamp(0.2 + (ctrl.batteryAmps / 420) * 0.16, 0.18, 0.34);
  const cDep = 0.21;
  box(cLen, cH, cDep, ctrlMat, 0, 0, 0, controller);
  /* Heat-sink fins along the top. */
  const fins = 3 + Math.floor(ctrl.phaseAmps / 120);
  for (let i = 0; i < fins; i++) {
    const fx = -cLen / 2 + (cLen * (i + 0.5)) / fins;
    box(cLen / fins * 0.5, 0.012, cDep * 0.86, ctrlTrim, fx, cH / 2 + 0.008, 0, controller);
  }
  for (const z of [-cDep / 2 - 0.004, cDep / 2 + 0.004]) {
    box(cLen * 0.78, 0.017, 0.008, ctrlTrim, 0, -0.02, z, controller);
    box(cLen * 0.78, 0.017, 0.008, ctrlTrim, 0, 0.018, z, controller);
  }
  /* Shunt plates: owned by the mods lab look; untouched until a shunt level is on. */
  for (const z of [-cDep / 2 - 0.014, cDep / 2 + 0.014]) {
    box(cLen * 0.72, 0.05, 0.016, shuntMat, 0, 0, z, controller);
  }
  box(0.03, cH * 0.8, cDep * 0.72, shuntMat, cLen / 2 + 0.02, 0, 0, controller);

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return {
    root,
    frontSteer,
    frontWheel,
    rearWheel,
    fairLight,
    fairMedium,
    fairHeavy,
    shuntMat,
    rearAxleX: rearX,
    frontAxleX: frontX,
    wheelRadius: wheelY,
    choices,
    frame,
    tread,
    color,
    dispose,
  };
}
