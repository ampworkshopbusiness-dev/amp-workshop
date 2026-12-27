/**
 * The shared electric dirt-bike model used by Build a Bike (the 3D preview), the
 * Simulations banner, Mods and Safety, Speed, and Ride Your Setup (the game). One
 * geometry builder, one asset mapping: the frame, tire, battery, motor, controller
 * and colour a reader picks in the builder are the exact parts that appear everywhere.
 *
 * Geometry is original, built from primitives at mount (no downloads, no imported mesh
 * or photo texture). Proportions follow several real compact electric dirt bikes seen
 * from the side and three-quarter: Sur-Ron Light Bee X, Talaria Sting, and the
 * 76 / E Ride Pro class. Published figures used as the target: wheelbase about 1.25 m,
 * seat height about 0.83 m, 19/18 inch wheels, ~25 degree head angle, 200 mm inverted
 * fork, forged twin-spar aluminium frame around a central battery, and the motor low
 * at the swingarm pivot on a twin-beam swingarm. It is illustrative, not a CAD replica.
 *
 * Canonical orientation: +X forward, +Y up, Z sideways. Wheels roll about Z (rotation.z),
 * the front end turns on the steering stem through `setSteer`.
 */
import type * as THREE from "three";
import { FRAME_SCALE, onFrame, startUltraBeeUpgrade, UB_WHEEL_Y, chassisPoints, type UltraBeeControls } from "./ultraBee";
import { wheelFit, type WheelFit } from "./wheels";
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

/** Finish colours derived from a build, shared by the procedural and real assemblies. */
export interface BikePalette {
  frame: number;
  trim: number;
  battery: number;
  motor: number;
  controller: number;
  fork: number;
}

const paletteOf = (plan: BuildPlan, color: BikeColorChoice): BikePalette => ({
  frame: color.frame,
  trim: color.trim,
  battery: BATTERY_CASE,
  motor: motorColor(plan.kit.brand, plan.kit.kind),
  controller: ctrlColor(plan.ctrl.brand),
  fork: 0x8d97a6,
});

/** Brand finish for a motor kit (reused by the Tune for Speed motor drawing). */
export const motorFinish = (brand: string, kind: string): number => motorColor(brand, kind);
/** Brand finish for a controller (reused by the Tune for Speed motor drawing). */
export const controllerFinish = (brand: string): number => ctrlColor(brand);

/** Colours for a build's parts, including brands for motor and controller. */
export function bikePalette(choicesIn?: BuildChoices): BikePalette {
  const { plan, color } = resolveBikeParts(choicesIn);
  return paletteOf(plan, color);
}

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
  /** Brake input 0..1: pulls the levers in and closes the pads. One value works both brakes. */
  setBrake(front: number, rear?: number): void;
  /** Rotor heat 0..1 at each end. Hot steel glows. */
  setHeat(front: number, rear: number): void;
  /** Suspension used at each end, metres. False while the real bike is still loading. */
  setSuspension(front: number, rear: number): boolean;
  /** Settles once the real bike is on, or has failed to load. */
  ready: Promise<void>;
  /** Speed shown on the handlebar display. */
  setDisplay(mph: number): void;
  /** Turn the bars, in radians. Positive is to the left. */
  setSteer(angle: number): void;
  /** Bends the rear fender down, radians. */
  setTail(bend: number, reach: number): void;
  /** Chain slack, millimetres. */
  setSlack(mm: number): void;
  setBars(mm: number): void;
  setPeg(left: number): void;
  /** Whether the real model arrived. False means only the drawn stand-in is there. */
  isReal: () => boolean;
  /** Rear axle x in canonical units (negative). Ride uses this for its pivot offset. */
  rearAxleX: number;
  frontAxleX: number;
  /** A point on the steering stem and its direction, in the bike's own frame. */
  stem: { at: [number, number]; up: [number, number] };
  /** Rolling radius of the tires in metres. */
  wheelRadius: number;
  frontRadius: number;
  /** Rim and tire sizes of the real assembly, or null on the drawn frames. */
  fits: { front: WheelFit; rear: WheelFit } | null;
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
  /* Retired frames (Mini-bike, Fat tire) keep their compatible parts and show on the
     one selectable Light Bee-style dirt / e-moto frame. */
  if (choices.frameId !== "dirt") choices.frameId = "dirt";
  if (!tireTreads.some((t) => t.id === choices.treadId)) choices.treadId = DEFAULT_TREAD_ID;
  if (!bikeColors.some((c) => c.id === choices.colorId)) choices.colorId = DEFAULT_BIKE_COLOR_ID;
  const plan = planBuild(choices);
  const frame = frames.find((f) => f.id === choices.frameId) ?? frames[frames.length - 1];
  const tread = tireTreads.find((t) => t.id === choices.treadId) ?? tireTreads[0];
  const color = bikeColors.find((c) => c.id === choices.colorId) ?? bikeColors[0];
  return { choices, plan, frame, tread, color };
}

/* ---------------------------------------------------------------- design tables */

/** Every pack has a black case; the brand is lettered on it (see bikeTextures.ts). */
const BATTERY_CASE = 0x15181c;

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
    rearX: -0.635,
    frontX: 0.635,
    wheelY: 0.345,
    wheelR: 0.277,
    tireTube: 0.062,
    seatY: 0.935,
    batteryCenter: [0.015, 0.685],
    batteryScale: 1,
    controllerCenter: [0.055, 0.905],
    motorCenter: [-0.085, 0.45],
  },
  minibike: {
    key: "minibike",
    rearX: -0.54,
    frontX: 0.54,
    wheelY: 0.3,
    wheelR: 0.238,
    tireTube: 0.06,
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
    wheelR: 0.302,
    tireTube: 0.088,
    seatY: 0.96,
    batteryCenter: [0.1, 0.675],
    batteryScale: 0.86,
    controllerCenter: [0.02, 0.865],
    motorCenter: [0.0, 0.375],
  },
};

/* ---------------------------------------------------------------- builder */

export function buildBikeModel(
  T: typeof import("three"),
  mats: BikeMatFactory,
  choicesIn?: BuildChoices,
  opts: { quality?: "high" | "low"; /** Overrides the frame paint. */ paint?: number } = {},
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
  /* Dirt-frame builds swap to the real Ultra Bee assembly when the GLB loads; the labs
     read this flag synchronously to place add-on kits on the real dimensions. */
  root.userData.realDirt = frame.id === "dirt";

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
  /** A small cylinder along Z, used for axle ends, bolts, cable glands and pivots. */
  const zCyl = (
    r: number,
    len: number,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D,
    seg = 10,
    r2 = r,
  ) => {
    const mesh = new T.Mesh(geo(new T.CylinderGeometry(r, r2, len, seg)), m);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  /** A small cylinder along X, used for cable runs and frame pivots. */
  const xCyl = (
    r: number,
    len: number,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D,
    seg = 8,
  ) => {
    const mesh = new T.Mesh(geo(new T.CylinderGeometry(r, r, len, seg)), m);
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  /* ---------------------------------------------------------------- materials */
  const frameMat = track(mats.solid("frame", color.frame, { metalness: 0.45, roughness: 0.45 }));
  const frameDark = track(mats.solid("frame", color.trim, { metalness: 0.4, roughness: 0.5 }));
  const seatMat = track(mats.solid("frame", 0x1c222c, { roughness: 0.88, metalness: 0.08 }));
  const headMat = track(mats.accent("hi", "frame", { emissiveIntensity: 0.45 }));
  const tireMat = track(mats.solid("wheels", 0x151a22, { roughness: 0.92, metalness: 0.06 }));
  const treadMat = track(mats.solid("wheels", 0x222932, { roughness: 0.95, metalness: 0.04 }));
  const spokeMat = track(mats.solid("wheels", 0xaab6c8, { metalness: 0.6, roughness: 0.34 }));
  const rimMat = track(mats.accent("accent", "wheels", { metalness: 0.5, roughness: 0.32, emissiveIntensity: 0.2 }));
  const chainMat = track(mats.solid("wheels", 0x2b3038, { metalness: 0.55, roughness: 0.45 }));
  const discMat = track(mats.solid("wheels", 0xc3ccd8, { metalness: 0.85, roughness: 0.28 }));
  const batteryMat = track(mats.solid("battery", BATTERY_CASE, { metalness: 0.4, roughness: 0.42 }));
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
  const rimGeo = geo(new T.TorusGeometry(wheelR * 0.79, 0.013, 8, high ? 30 : 18));
  const innerRimGeo = geo(new T.TorusGeometry(wheelR * 0.74, 0.006, 6, high ? 26 : 16));
  const spokeCount = high ? 20 : 10;
  const treadId = tread.id;

  const makeWheel = (front: boolean) => {
    const g = new T.Group();
    g.userData.part = "wheels";
    /* Tire profile: slick/supermoto are lower and narrower, knobby/dual keep a taller crown. */
    const tubeR = treadId === "slick" || treadId === "supermoto" ? tireTube * 0.93 : tireTube;
    const outer = wheelR + tubeR;
    const torus = new T.Mesh(
      geo(new T.TorusGeometry(wheelR, tubeR, high ? 14 : 8, high ? 32 : 20)),
      tireMat,
    );
    g.add(torus);
    g.add(new T.Mesh(rimGeo, rimMat));
    g.add(new T.Mesh(innerRimGeo, spokeMat));

    /* Hub with end caps. */
    const hubLen = isHub && !front ? 0.19 : 0.15;
    zCyl(0.044, hubLen, spokeMat, 0, 0, 0, g, 14);
    zCyl(0.058, 0.022, rimMat, 0, 0, hubLen / 2, g, 14);
    zCyl(0.058, 0.022, rimMat, 0, 0, -hubLen / 2, g, 14);

    /* Laced spokes: alternate sides so the wheel reads as a real spoked wheel. */
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      const z0 = i % 2 === 0 ? 0.022 : -0.022;
      tube(
        [Math.cos(a + 0.12) * 0.04, Math.sin(a + 0.12) * 0.04, z0],
        [Math.cos(a) * wheelR * 0.755, Math.sin(a) * wheelR * 0.755, 0],
        0.0045,
        spokeMat,
        g,
        5,
      );
    }

    /* Tread patterns. Each one carries into gameplay because this is the same mesh. */
    const knobW = tubeR * 2 * (frame.id === "fat-tire" ? 1 : 0.84);
    if (treadId === "knobby") {
      /* Tall staggered off-road blocks, two rows across the crown. */
      const n = high ? 24 : 14;
      const kGeo = geo(new T.BoxGeometry(0.044, 0.06, knobW * 0.46));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        for (const s of [-1, 1]) {
          const k = new T.Mesh(kGeo, treadMat);
          k.position.set(
            Math.cos(a) * (outer - 0.022),
            Math.sin(a) * (outer - 0.022),
            s * knobW * 0.25,
          );
          k.rotation.z = a + Math.PI / 2;
          k.rotation.y = s * 0.18;
          g.add(k);
        }
      }
    } else if (treadId === "dual") {
      /* Dual-sport: shallow blocks plus a continuous centre rib. */
      const n = high ? 22 : 14;
      const kGeo = geo(new T.BoxGeometry(0.032, 0.026, knobW * 0.9));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = new T.Mesh(kGeo, treadMat);
        k.position.set(Math.cos(a) * (outer - 0.01), Math.sin(a) * (outer - 0.01), 0);
        k.rotation.z = a + Math.PI / 2;
        g.add(k);
      }
      g.add(new T.Mesh(geo(new T.TorusGeometry(outer - 0.003, 0.013, 6, high ? 30 : 20)), treadMat));
    } else if (treadId === "supermoto") {
      /* Low-profile street tire with three shallow circumferential grooves. */
      for (const z of [-tubeR * 0.42, 0, tubeR * 0.42]) {
        const groove = new T.Mesh(
          geo(new T.TorusGeometry(outer - 0.003, 0.007, 5, high ? 30 : 20)),
          treadMat,
        );
        groove.position.z = z;
        g.add(groove);
      }
    } else {
      /* Super slick: completely smooth, with a thin sidewall stripe. */
      const stripe = new T.Mesh(geo(new T.TorusGeometry(outer - 0.008, 0.004, 5, high ? 30 : 20)), rimMat);
      stripe.position.z = tubeR * 0.55;
      g.add(stripe);
    }

    /* Brake disc on the left, sprocket (or hub motor) on the right. */
    const discR = wheelR * (front ? 0.46 : 0.4);
    const discZ = frame.id === "fat-tire" ? -0.075 : -0.09;
    zCyl(discR, 0.008, discMat, 0, 0, discZ, g, high ? 20 : 12);
    zCyl(discR * 0.46, 0.012, chainMat, 0, 0, discZ - 0.004, g, high ? 12 : 8);
    /* Drilled look: a ring of small dark holes on the disc face. */
    if (high) {
      const holes = 8;
      for (let i = 0; i < holes; i++) {
        const a = (i / holes) * Math.PI * 2;
        zCyl(0.011, 0.012, chainMat, Math.cos(a) * discR * 0.74, Math.sin(a) * discR * 0.74, discZ, g, 6);
      }
    }

    if (front) {
      /* Fork axle end caps. */
      zCyl(0.026, 0.2, frameDark, 0, 0, 0, g, 10);
    } else {
      const sprocketR = wheelR * 0.44;
      const sprocketZ = 0.115;
      zCyl(sprocketR, 0.012, chainMat, 0, 0, sprocketZ, g, high ? 22 : 14);
      zCyl(sprocketR * 0.52, 0.02, spokeMat, 0, 0, sprocketZ + 0.002, g, 10);
      /* Sprocket teeth: small blocks around the rim. */
      const teeth = high ? 20 : 10;
      const toothGeo = geo(new T.BoxGeometry(0.018, 0.022, 0.012));
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const t = new T.Mesh(toothGeo, chainMat);
        t.position.set(Math.cos(a) * (sprocketR + 0.012), Math.sin(a) * (sprocketR + 0.012), sprocketZ);
        t.rotation.z = a + Math.PI / 2;
        g.add(t);
      }
      zCyl(0.024, 0.22, frameDark, 0, 0, 0, g, 10);
      if (isHub) {
        /* Hub motor: the big finned cylinder in the rear wheel is the motor on a hub build. */
        const r = 0.112 + hash(kit.id + "hub") * 0.03;
        zCyl(r, 0.17, motorMat, 0, 0, 0, g, high ? 24 : 14);
        zCyl(r + 0.012, 0.03, motorTrim, 0, 0, 0.075, g, high ? 24 : 14);
        zCyl(r + 0.012, 0.03, motorTrim, 0, 0, -0.075, g, high ? 24 : 14);
        /* Cooling fins around the hub shell. */
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          for (const z of [-0.05, 0, 0.05]) {
            const fin = new T.Mesh(geo(new T.BoxGeometry(0.016, 0.022, 0.11)), motorMat);
            fin.position.set(Math.cos(a) * (r + 0.006), Math.sin(a) * (r + 0.006), z);
            fin.rotation.z = a + Math.PI / 2;
            g.add(fin);
          }
        }
        /* Axle torque arm. */
        box(0.04, 0.11, 0.022, frameDark, rearX * 0 + 0.02, wheelY + 0.02, 0.13, g);
      }
    }
    return g;
  };

  const rearWheel = makeWheel(false);
  rearWheel.position.set(rearX, wheelY, 0);
  root.add(rearWheel);

  const frontSteer = new T.Group();
  frontSteer.position.set(frontX, wheelY, 0);
  root.add(frontSteer);
  const frontWheel = makeWheel(true);
  frontSteer.add(frontWheel);

  /* ---------------------------------------------------------------- groups */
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

  if (style.key === "fat-tire") {
    /* Bicycle diamond frame: tall and slim, rigid rear triangle, no swingarm. */
    const BB: [number, number, number] = [-0.04, 0.37, 0];
    headBot = [0.4, 0.82, 0];
    headTop = [0.445, 1.03, 0];
    subframeTop = [-0.26, 0.94, 0];
    tube(BB, headBot, 0.026, frameMat, frameG, 12); // down tube
    tube(subframeTop, headTop, 0.022, frameMat, frameG, 12); // top tube
    tube(BB, subframeTop, 0.024, frameMat, frameG, 12); // seat tube
    tube(headBot, headTop, 0.03, frameMat, frameG, 12); // head tube
    for (const z of [-0.06, 0.06]) {
      tube([BB[0], BB[1], z], [rearX, wheelY, z], 0.014, frameMat, frameG); // chainstay
      tube([subframeTop[0], subframeTop[1], z], [rearX, wheelY, z], 0.012, frameMat, frameG); // seat stay
    }
    tube([BB[0], BB[1], -0.06], [BB[0], BB[1], 0.06], 0.026, frameDark, frameG); // bottom bracket
    xCyl(0.036, 0.1, frameDark, BB[0], BB[1], 0, frameG, 14); // crank spindle
    /* Seat post and saddle. */
    tube(subframeTop, [-0.32, 1.08, 0], 0.018, frameDark, frameG);
    const saddle = box(0.3, 0.05, 0.135, seatMat, -0.34, 1.11, 0, frameG);
    saddle.rotation.z = -0.06;
    const saddleNose = box(0.16, 0.036, 0.07, seatMat, -0.19, 1.13, 0, frameG);
    saddleNose.rotation.z = -0.06;
  } else if (style.key === "minibike") {
    /* Pit-bike / mini-bike: single backbone, low bench seat, twin shocks, no linkage. */
    headBot = [0.36, 0.76, 0];
    headTop = [0.39, 0.93, 0];
    subframeTop = [-0.34, 0.76, 0];
    tube(headBot, headTop, 0.032, frameMat, frameG, 12);
    /* Backbone curves down and back under the bench seat. */
    tube([0.37, 0.84, 0], [0.06, 0.76, 0], 0.04, frameMat, frameG, 12);
    tube([0.06, 0.76, 0], [-0.34, 0.74, 0], 0.038, frameMat, frameG, 12);
    for (const z of [-0.1, 0.1]) {
      tube([0.34, 0.76, z], [0.16, 0.46, z], 0.02, frameMat, frameG); // cradle down
      tube([0.16, 0.46, z], [-0.2, 0.46, z], 0.02, frameMat, frameG); // cradle floor
      tube([-0.2, 0.46, z], [-0.24, 0.52, z], 0.022, frameDark, frameG); // pivot plate
    }
    tube([0.16, 0.46, -0.1], [0.16, 0.46, 0.1], 0.018, frameDark, frameG);
    tube([-0.2, 0.46, -0.1], [-0.2, 0.46, 0.1], 0.018, frameDark, frameG);
    /* Bench seat and tail rack (rack is removable: fairLight). */
    const bench = box(0.62, 0.075, 0.225, seatMat, -0.16, 0.82, 0, frameG);
    bench.rotation.z = -0.015;
    box(0.3, 0.028, 0.19, frameDark, -0.5, 0.83, 0, fairLight).rotation.z = -0.1;
    tube([-0.34, 0.74, 0], [-0.5, 0.82, 0], 0.018, frameMat, frameG);
    /* Twin short rear shocks: this frame has a rear triangle but no linkage. */
    for (const z of [-0.095, 0.095]) {
      tube([-0.34, 0.74, z], [rearX, wheelY + 0.03, z], 0.018, shockMat, frameG);
      tube([-0.42, 0.66, z], [rearX + 0.1, wheelY + 0.1, z], 0.016, forkLower, frameG);
      zCyl(0.022, 0.018, springMat, -0.39, 0.69, z, frameG, 10);
      zCyl(0.022, 0.018, springMat, -0.45, 0.62, z, frameG, 10);
    }
  } else {
    /* Dirt / e-moto: forged twin-spar frame around a central battery, linkage shock. */
    headBot = [0.42, 0.86, 0];
    headTop = [0.475, 1.04, 0];
    subframeTop = [-0.43, 0.92, 0];
    tube(headBot, headTop, 0.032, frameMat, frameG, 12);
    for (const z of [-0.082, 0.082]) {
      /* Main forged spar: a slim rectangular beam angled down to the cradle. */
      beam([0.435, 0.88, z], [0.13, 0.47, z], 0.024, 0.062, frameMat, frameG);
      /* Upper tank rail running back under the seat. */
      beam([0.445, 0.995, z], [0.05, 0.9, z], 0.022, 0.038, frameMat, frameG);
      tube([0.05, 0.9, z], [-0.43, 0.92, z], 0.017, frameMat, frameG, 10); // subframe rail
      tube([0.13, 0.47, z], [-0.18, 0.465, z], 0.022, frameMat, frameG, 10); // cradle under pack
      beam([-0.17, 0.47, z], [-0.25, 0.54, z], 0.03, 0.05, frameDark, frameG); // pivot plate
      tube([-0.3, 0.89, z], [-0.24, 0.54, z], 0.016, frameMat, frameG, 8); // subframe strut
      tube([-0.43, 0.92, z], [-0.62, 0.965, z], 0.016, frameMat, frameG, 8); // tail rail
      /* Swingarm: tapered twin box beams from pivot to rear axle. */
      beam([-0.22, 0.535, z], [rearX, wheelY, z], 0.034, 0.06, frameMat, frameG);
      beam([-0.3, 0.52, z], [rearX, wheelY - 0.008, z], 0.026, 0.024, frameDark, frameG);
      /* Chain adjuster block at the axle. */
      box(0.075, 0.058, 0.032, frameDark, rearX + 0.005, wheelY, z, frameG);
      zCyl(0.02, 0.026, spokeMat, rearX, wheelY, z * 1.35, frameG, 10);
    }
    tube([0.13, 0.47, -0.1], [0.13, 0.47, 0.1], 0.018, frameDark, frameG);
    tube([-0.18, 0.465, -0.1], [-0.18, 0.465, 0.1], 0.018, frameDark, frameG);
    beam([-0.29, 0.51, -0.09], [-0.29, 0.51, 0.09], 0.036, 0.028, frameDark, frameG); // swingarm brace
    /* Pivot axle bolt. */
    zCyl(0.026, 0.23, spokeMat, -0.235, 0.53, 0, frameG, 12);
    /* Linkage shock from under-seat mount to the swingarm. */
    const shockA: [number, number, number] = [-0.04, 0.85, 0];
    const shockB: [number, number, number] = [-0.3, 0.49, 0];
    tube(shockA, shockB, 0.028, shockMat, frameG, 10);
    for (let i = 0; i < 7; i++) {
      const t = 0.12 + i * 0.115;
      const x = shockA[0] + (shockB[0] - shockA[0]) * t;
      const y = shockA[1] + (shockB[1] - shockA[1]) * t;
      const dir = new T.Vector3(shockB[0] - shockA[0], shockB[1] - shockA[1], 0).normalize();
      const collar = new T.Mesh(geo(new T.CylinderGeometry(0.052, 0.052, 0.022, 12)), springMat);
      collar.position.set(x, y, 0);
      collar.quaternion.setFromUnitVectors(up, dir);
      frameG.add(collar);
    }
    /* Piggyback reservoir on the shock, and the linkage arm. */
    xCyl(0.022, 0.085, shockMat, -0.05, 0.88, 0.0, frameG, 10);
    beam([-0.05, 0.85, 0.07], [-0.32, 0.5, 0.07], 0.014, 0.026, frameDark, frameG);
    beam([-0.05, 0.85, -0.07], [-0.32, 0.5, -0.07], 0.014, 0.026, frameDark, frameG);
    /* Footpegs with mounts. */
    for (const z of [-0.185, 0.185]) {
      box(0.14, 0.02, 0.04, frameDark, -0.16, 0.44, z, frameG);
      box(0.05, 0.03, 0.035, spokeMat, -0.16, 0.445, z * 0.82, frameG);
    }
    /* Flat MX seat, two-piece with a narrower rear taper. */
    const seat = box(0.52, 0.062, 0.2, seatMat, -0.18, style.seatY, 0, frameG);
    seat.rotation.z = -0.025;
    const seatTop = box(0.4, 0.032, 0.17, seatMat, -0.17, style.seatY + 0.04, 0, frameG);
    seatTop.rotation.z = -0.03;
    box(0.3, 0.024, 0.21, frameDark, 0.04, 0.425, 0, frameG); // skid plate
    box(0.05, 0.1, 0.16, frameMat, 0.135, 0.5, 0, frameG); // downtube guard
  }
  void subframeTop;

  /* Stem, bar, grips, levers and display (common to every frame). */
  tube([headTop[0], headTop[1], 0], [headTop[0] - 0.018, headTop[1] + 0.085, 0], 0.018, frameDark, frameG);
  tube(
    [headTop[0] - 0.018, headTop[1] + 0.085, -0.3],
    [headTop[0] - 0.018, headTop[1] + 0.085, 0.3],
    0.013,
    frameDark,
    frameG,
    8,
  );
  for (const z of [-1, 1]) {
    tube(
      [headTop[0] - 0.018, headTop[1] + 0.085, z * 0.2],
      [headTop[0] - 0.018, headTop[1] + 0.085, z * 0.3],
      0.024,
      seatMat,
      frameG,
      10,
    );
    /* Brake lever: thin blade angled forward from the perch. */
    tube(
      [headTop[0] - 0.005, headTop[1] + 0.085, z * 0.25],
      [headTop[0] + 0.075, headTop[1] + 0.068, z * 0.29],
      0.007,
      spokeMat,
      frameG,
      6,
    );
  }
  /* Flat display (black housing, distinct screen). No headlight. */
  box(0.085, 0.05, 0.13, seatMat, headTop[0] + 0.025, headTop[1] + 0.122, 0, frameG);
  box(0.01, 0.03, 0.095, headMat, headTop[0] + 0.07, headTop[1] + 0.122, 0, frameG);
  /* Control cables from the bars down the steering head. */
  tube([headTop[0] + 0.05, headTop[1] + 0.075, 0.12], [headTop[0] - 0.02, headTop[1] - 0.06, 0.11], 0.006, frameDark, frameG, 5);
  tube([headTop[0] + 0.05, headTop[1] + 0.075, -0.12], [headTop[0] - 0.02, headTop[1] - 0.06, -0.11], 0.006, frameDark, frameG, 5);

  /* Fork shrouds (stock removable parts for the mods lab). */
  {
    for (const z of [-0.115, 0.115]) {
      /* Slim side shrouds hugging the frame instead of a flat square plate. */
      const shroud = box(0.16, 0.2, 0.02, frameMat, headBot[0] - 0.2, headBot[1] + 0.02, z, fairMedium);
      shroud.rotation.z = 0.4;
      const inset = box(0.1, 0.035, 0.022, headMat, headBot[0] - 0.2, headBot[1] + 0.05, z, fairMedium);
      inset.rotation.z = 0.4;
    }
  }
  /* Front and rear fenders, curved from two slim segments each (fairHeavy). */
  {
    const fw = style.key === "fat-tire" ? 0.17 : 0.16;
    const fTop = wheelY + wheelR + tireTube + 0.05;
    const frontFender = box(0.3, 0.022, fw, frameMat, frontX - 0.04, fTop + 0.015, 0, fairHeavy);
    frontFender.rotation.z = -0.2;
    const frontTip = box(0.16, 0.02, fw * 0.92, frameMat, frontX + 0.17, fTop - 0.055, 0, fairHeavy);
    frontTip.rotation.z = -0.55;
    const rearFender = box(0.28, 0.022, fw * 0.94, frameMat, rearX + 0.07, fTop + 0.005, 0, fairHeavy);
    rearFender.rotation.z = 0.26;
    const rearTip = box(0.16, 0.02, fw * 0.9, frameMat, rearX - 0.13, fTop - 0.06, 0, fairHeavy);
    rearTip.rotation.z = 0.66;
  }

  /* Forks: inverted, two crowns on long travel; single straight tube on the rigid fork. */
  const susp = new T.Group();
  susp.userData.part = "suspension";
  root.add(susp);
  const rigid = choices.suspId === "rigid";
  const dualCrown = choices.suspId === "dual180" || choices.suspId === "emoto200";
  const clampA: [number, number, number] = [headTop[0] - 0.018, headTop[1] - 0.05, 0];
  const clampB: [number, number, number] = [headBot[0] + 0.005, headBot[1] - 0.095, 0];
  for (const z of [-0.078, 0.078]) {
    if (rigid) {
      tube([clampA[0], clampA[1], z], [frontX, wheelY, z], 0.022, forkLower, susp, 10);
    } else {
      const kneeX = (clampB[0] + frontX) * 0.5;
      const kneeY = (clampB[1] + wheelY) * 0.5;
      /* Upper stanchion (thick), lower slider (slimmer) with a dust seal at the joint. */
      tube([clampA[0], clampA[1], z], [kneeX, kneeY, z], 0.034, forkMat, susp, 12);
      tube([kneeX, kneeY, z], [frontX, wheelY, z], 0.024, forkLower, susp, 10);
      const seal = new T.Mesh(geo(new T.CylinderGeometry(0.031, 0.031, 0.025, 12)), frameDark);
      seal.position.set(kneeX, kneeY, z);
      seal.quaternion.setFromUnitVectors(
        up,
        new T.Vector3(frontX - kneeX, wheelY - kneeY, 0).normalize(),
      );
      susp.add(seal);
    }
  }
  box(0.095, 0.038, 0.255, forkMat, clampA[0], clampA[1], 0, susp); // top clamp
  box(0.065, 0.03, 0.235, forkMat, clampB[0], clampB[1], 0, susp); // lower clamp
  if (dualCrown) {
    box(0.075, 0.032, 0.24, forkMat, (clampA[0] + clampB[0]) * 0.5, (clampA[1] + clampB[1]) * 0.5, 0, susp);
  }
  /* Handlebar riser caps. */
  for (const z of [-0.078, 0.078]) {
    zCyl(0.017, 0.018, spokeMat, clampA[0], clampA[1] + 0.028, z, susp, 8);
  }
  /* Front brake caliper hugging the disc. */
  const caliper = box(0.075, 0.11, 0.035, frameDark, frontX + 0.03, wheelY + 0.1, -0.092, susp);
  caliper.rotation.z = -0.5;
  xCyl(0.014, 0.2, spokeMat, frontX, wheelY, 0, susp, 10);
  /* Rear caliper on the swingarm side. */
  const rearCaliper = box(0.07, 0.095, 0.03, frameDark, rearX + 0.11, wheelY + 0.13, -0.092, susp);
  rearCaliper.rotation.z = 0.45;

  /* Fork guards on the lower legs (fairLight: removed with weight reduction). */
  for (const z of [-0.078, 0.078]) {
    const guard = box(0.035, 0.2, 0.02, frameMat, frontX - 0.025, wheelY + 0.17, z + Math.sign(z) * 0.022, fairLight);
    guard.rotation.z = 0.36;
  }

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
  /* Main enclosure and lid. */
  box(bLen, bH, bW, batteryMat, bCx, bCy, 0, battery);
  box(bLen + 0.014, 0.04 * bScale, bW + 0.014, frameDark, bCx, bCy + bH / 2, 0, battery); // tank top / latch
  /* Top carry handle and latch. */
  box(0.14 * bScale, 0.02, 0.05 * bScale, batteryTrim, bCx + bLen * 0.12, bCy + bH / 2 + 0.032, 0, battery);
  box(0.06 * bScale, 0.034, 0.09 * bScale, frameDark, bCx - bLen * 0.25, bCy + bH / 2 + 0.026, 0, battery);
  box(0.022, 0.05, 0.14 * bScale, batteryTrim, bCx + bLen / 2 + 0.008, bCy - 0.04, 0, battery);
  /* Mounting brackets at the four corners. */
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(0.045, 0.035, 0.03, frameDark, bCx + sx * (bLen / 2 - 0.03), bCy - bH / 2 - 0.008, sz * (bW / 2 + 0.004), battery);
    }
  }
  /* Side ribs: more rows on a bigger pack, so the enclosure reads as a different pack. */
  const ribRows = Math.min(5, 2 + Math.floor(choices.ampHours / 16));
  for (const z of [-bW / 2 - 0.005, bW / 2 + 0.005]) {
    box(bLen * 0.84, 0.018 * bScale, 0.014, batteryTrim, bCx, bCy + bH / 2 - 0.045 * bScale, z, battery);
    for (let i = 0; i < ribRows; i++) {
      const y = bCy - bH / 2 + bH * ((i + 0.5) / ribRows);
      box(bLen * 0.8, 0.022 * bScale, 0.012, batteryTrim, bCx, y, z, battery);
    }
  }
  /* Front power cable gland and rear balance lead. */
  xCyl(0.024, 0.035, frameDark, bCx + bLen / 2 + 0.014, bCy + 0.03, 0, battery, 10);
  xCyl(0.018, 0.03, batteryTrim, bCx - bLen / 2 - 0.012, bCy - 0.02, 0, battery, 8);
  /* Power cable from pack to controller. */
  const [cCx, cCy] = style.controllerCenter;
  tube(
    [bCx + bLen / 2 + 0.025, bCy + 0.04, 0.03],
    [cCx - 0.02, cCy - 0.02, 0.05],
    0.01,
    frameDark,
    battery,
    6,
  );

  /* ---------------------------------------------------------------- motor */
  const [mCx, mCy] = style.motorCenter;
  if (isMid) {
    const motor = new T.Group();
    motor.userData.part = "motor";
    motor.position.set(mCx, mCy, 0);
    root.add(motor);
    /* Housing size varies by model family (hash), not by wattage: a higher rating is not
       always a bigger can. */
    const r = 0.132 + hash(kit.id) * 0.024;
    const len = 0.23 + hash(kit.id + "len") * 0.035;
    const can = new T.Mesh(geo(new T.CylinderGeometry(r, r, len, high ? 24 : 14)), motorMat);
    can.rotation.x = Math.PI / 2;
    motor.add(can);
    /* End covers. */
    zCyl(r * 0.92, 0.022, frameDark, 0, 0, len / 2 + 0.01, motor, high ? 22 : 14);
    zCyl(r * 0.92, 0.022, frameDark, 0, 0, -len / 2 - 0.01, motor, high ? 22 : 14);
    /* Cooling fins around the can. */
    for (const z of [-len * 0.32, -len * 0.1, len * 0.1, len * 0.32]) {
      const fin = new T.Mesh(
        geo(new T.CylinderGeometry(r + 0.016, r + 0.016, 0.012, high ? 24 : 14)),
        motorMat,
      );
      fin.rotation.x = Math.PI / 2;
      fin.position.z = z;
      motor.add(fin);
    }
    const ring = new T.Mesh(geo(new T.TorusGeometry(r * 0.62, 0.012, 8, 22)), motorTrim);
    ring.position.z = len / 2 + 0.024;
    motor.add(ring);
    const sprocket = new T.Mesh(geo(new T.CylinderGeometry(0.055, 0.055, 0.018, 16)), motorTrim);
    sprocket.rotation.x = Math.PI / 2;
    sprocket.position.z = len / 2 + 0.036;
    motor.add(sprocket);
    /* Motor mounts to the frame cradle. */
    for (const z of [-0.07, 0.07]) {
      box(0.12, 0.032, 0.04, frameDark, -0.02, -r - 0.01, z, motor);
    }
    /* Lower motor guard (skid style). */
    box(0.26, 0.035, 0.24, frameDark, 0, -r - 0.055, 0, motor);
    xCyl(0.02, 0.24, spokeMat, -r * 0.4, 0, 0, motor, 8);
    /* Three phase wires from the motor up to the controller. */
    for (let i = 0; i < 3; i++) {
      const z = (i - 1) * 0.045;
      const wireMat = i === 1 ? motorTrim : frameDark;
      tube(
        [0, r + 0.015, z],
        [cCx - mCx - 0.02, cCy - 0.065 - mCy, z * 0.6],
        0.0085,
        wireMat,
        motor,
        6,
      );
    }
    /* Chain runs from the motor sprocket (or bottom bracket) to the rear sprocket. */
    const chainStartX = style.key === "fat-tire" ? -0.04 : mCx;
    const chainStartY = style.key === "fat-tire" ? 0.4 : mCy;
    beam([chainStartX, chainStartY + 0.06, 0.13], [rearX, wheelY + 0.1, 0.115], 0.012, 0.02, chainMat, root);
    beam([chainStartX, chainStartY - 0.06, 0.13], [rearX, wheelY - 0.09, 0.115], 0.012, 0.02, chainMat, root);
  } else {
    /* Hub builds have no motor in the frame: the motor is the driven rear hub. The
       controller and battery stay where the frame mounts them. */
    const hubCable = new T.Group();
    hubCable.userData.part = "motor";
    root.add(hubCable);
    tube([rearX + 0.02, wheelY + 0.03, 0.12], [mCx, mCy + 0.18, 0.06], 0.011, frameDark, hubCable, 6);
    tube([rearX + 0.02, wheelY - 0.03, 0.13], [mCx + 0.04, mCy + 0.14, 0.07], 0.008, motorTrim, hubCable, 6);
  }

  /* ---------------------------------------------------------------- controller */
  const controller = new T.Group();
  controller.userData.part = "controller";
  controller.position.set(cCx, cCy, 0);
  root.add(controller);
  const cH = choices.motorId.startsWith("generic") ? 0.075 : 0.085;
  /* A controller rated for more current is longer and carries more heat-sink fins. */
  const cLen = clamp(0.2 + (ctrl.batteryAmps / 420) * 0.16, 0.18, 0.34);
  const cDep = 0.2;
  /* Mounting tray underneath. */
  box(cLen + 0.025, 0.018, cDep + 0.02, frameDark, 0, -cH / 2 - 0.008, 0, controller);
  box(cLen, cH, cDep, ctrlMat, 0, 0, 0, controller);
  /* End cap on the cable end. */
  box(0.02, cH * 0.84, cDep * 0.88, frameDark, -cLen / 2 - 0.008, 0, 0, controller);
  /* Heat-sink fins along the top. */
  const fins = 4 + Math.floor(ctrl.phaseAmps / 100);
  for (let i = 0; i < fins; i++) {
    const fx = -cLen / 2 + (cLen * (i + 0.5)) / fins;
    box(cLen / fins * 0.42, 0.016, cDep * 0.88, ctrlTrim, fx, cH / 2 + 0.009, 0, controller);
  }
  for (const z of [-cDep / 2 - 0.004, cDep / 2 + 0.004]) {
    box(cLen * 0.78, 0.014, 0.008, ctrlTrim, 0, -0.022, z, controller);
    box(cLen * 0.78, 0.014, 0.008, ctrlTrim, 0, 0.016, z, controller);
  }
  /* Connector plugs at the cable end: battery, phase and signal. */
  for (let i = 0; i < 3; i++) {
    zCyl(0.017, 0.04, frameDark, -cLen / 2 - 0.024, 0.018 - i * 0.018, (i - 1) * 0.045, controller, 8);
  }
  box(0.045, 0.032, 0.07, frameDark, -cLen / 2 - 0.025, -0.025, 0, controller);
  /* Controller side plates. */
  for (const z of [-cDep / 2 - 0.014, cDep / 2 + 0.014]) {
    box(cLen * 0.72, 0.046, 0.016, shuntMat, 0, 0, z, controller);
  }
  box(0.03, cH * 0.76, cDep * 0.7, shuntMat, cLen / 2 + 0.018, 0, 0, controller);
  /* Signal cable from controller toward the display harness. */
  tube(
    [cCx - cLen / 2 - 0.04, cCy - 0.025, 0.02],
    [Math.max(0.1, cCx - 0.2), cCy + 0.06, 0.09],
    0.006,
    frameDark,
    root,
    5,
  );

  let disposed = false;
  let brakeValue: [number, number] = [0, 0];
  let brakeFn: UltraBeeControls["setBrake"] | null = null;
  let controls: UltraBeeControls | null = null;
  const dispose = () => {
    disposed = true;
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  /* The dirt / e-moto frame swaps to the real Ultra Bee modular assembly (see
     ultraBee.ts) once its GLB arrives. The other frames stay distinct builds. */
  let ready: Promise<void> = Promise.resolve();
  const size = frame.id === "dirt" ? FRAME_SCALE : 1;
  /* The drawn frames keep their own axles. */
  const points = frame.id === "dirt" ? chassisPoints(choices.chassisId) : { ...chassisPoints("mid"), rearX, frontX };
  let fits: { front: WheelFit; rear: WheelFit } | null = null;
  if (frame.id === "dirt") {
    /* Nobody sees the drawn stand-in while the real bike is on its way. */
    root.visible = false;
    onFrame(root);
    /* The bike sits on its wheels: small ones drop it, different ones tip it. */
    const [front, rear] = [wheelFit(plan.frontWheel ?? plan.wheel), wheelFit(plan.wheel)];
    const hub = UB_WHEEL_Y * FRAME_SCALE;
    const turn = Math.asin(clamp((front.radius - rear.radius) / ((points.frontX - points.rearX) * size), -0.3, 0.3));
    root.userData.stance = { y: rear.radius - points.rearX * size * Math.sin(turn) - Math.cos(turn) * hub, turn, flat: root.position.y };
    root.position.y = root.userData.stance.y;
    root.rotation.z = turn;
    fits = { front, rear };
    const palette = paletteOf(plan, color);
    if (opts.paint !== undefined) palette.frame = opts.paint;
    ready = startUltraBeeUpgrade({
      root,
      frontSteer,
      frontWheel,
      rearWheel,
      fairLight,
      fairMedium,
      fairHeavy,
      shuntMat,
      keep: new Set<THREE.Object3D>([frontSteer, rearWheel, fairLight, fairMedium, fairHeavy]),
      palette,
      choices,
      plan,
      quality: high ? "high" : "low",
      isDisposed: () => disposed,
      trackGeometry: (g) => geometries.push(g),
      mats,
      registerControls: (c: UltraBeeControls) => {
        brakeFn = c.setBrake;
        controls = c;
        c.setBrake(...brakeValue);
      },
    }).catch(() => {
      /* `isReal` says so, and whoever asked for the bike decides what to show */
    }).then(() => {
      root.visible = true;
    });
  }

  const stemLine = new T.Vector3(...points.forkUp, 0).normalize();
  return {
    ready,
    isReal: () => frame.id !== "dirt" || controls !== null,
    root,
    frontSteer,
    frontWheel,
    rearWheel,
    fairLight,
    fairMedium,
    fairHeavy,
    shuntMat,
    setBrake: (front, rear = front) => {
      brakeValue = [clamp(front, 0, 1), clamp(rear, 0, 1)];
      brakeFn?.(...brakeValue);
    },
    setSuspension: (front: number, rear: number) => {
      controls?.setSuspension(front, rear);
      return controls !== null;
    },
    setHeat: (front: number, rear: number) => controls?.setHeat(front, rear),
    setDisplay: (mph: number) => controls?.setDisplay(mph),
    /* The fork, wheel, bars and lamp are one piece on the steering stem, so they turn about the
       stem's own slanted line. Turning them about the axle would swing the bars off the frame. */
    setSteer: (angle: number) => {
      const [hx, hy] = controls ? [points.frontX, UB_WHEEL_Y] : [frontX, wheelY];
      const [px, py] = controls ? points.stem : [frontX - 0.33, wheelY + 0.67];
      frontSteer.quaternion.setFromAxisAngle(stemLine, angle);
      frontSteer.position.set(hx - px, hy - py, 0).applyQuaternion(frontSteer.quaternion);
      frontSteer.position.x += px;
      frontSteer.position.y += py;
    },
    setTail: (bend: number, reach: number) => controls?.setTail(bend, reach),
    setPeg: (left: number) => controls?.setPeg(left),
    setSlack: (mm: number) => controls?.setSlack(mm),
    setBars: (mm: number) => controls?.setBars(mm),
    /* Tipping onto a different front wheel carries both axles along a little. */
    stem: { at: points.stem, up: points.forkUp },
    rearAxleX: points.rearX * size * Math.cos(root.rotation.z) - (fits ? UB_WHEEL_Y * FRAME_SCALE * Math.sin(root.rotation.z) : 0),
    frontAxleX: points.frontX * size * Math.cos(root.rotation.z) - (fits ? UB_WHEEL_Y * FRAME_SCALE * Math.sin(root.rotation.z) : 0),
    wheelRadius: fits?.rear.radius ?? wheelY,
    frontRadius: fits?.front.radius ?? wheelY,
    fits,
    choices,
    frame,
    tread,
    color,
    dispose,
  };
}
