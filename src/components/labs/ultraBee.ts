/**
 * Modular Ultra Bee assembly from Macai140's supplied model.
 *
 * Model credit: "Electric off-road dirt bike" (https://skfb.ly/pNRnI) by Macai140,
 * licensed under Creative Commons Attribution 4.0
 * (http://creativecommons.org/licenses/by/4.0/).
 *
 * The supplied model was one fused surface. `scripts/model/rebuild_bike.py` CUTS the body
 * out of it along traced outlines (frame, seat, tank cover, tail, battery, fenders) and
 * builds the hardware as separate solids: upside-down fork, floating discs with calipers,
 * coil-over shock, swingarm, finned mid-drive motor, sprockets, laced wheels, controller.
 * It exports public/models/ultra-bee.glb (high) and ultra-bee-lite.glb (low). Every lab and
 * the ride attach the same file through `startUltraBeeUpgrade`, which replaces the simple
 * procedural bike once the file has loaded.
 *
 * Colour rules (one mesh, one material, so a colour cannot reach a neighbouring part):
 *  - frame paint (P.frame): `frame`, `fair_medium` (tank cover) only.
 *  - battery case: `battery` (the pack seen through the frame windows) is always black or
 *    carbon fiber, with the shop's name lettered on it.
 *  - lens color: the Baja-style light's lens and LEDs only.
 *  - prints: the fork plate and the seat cover only.
 *  - motor brand colour: `motor_cover` (the round cap) or the hub motor's cap only.
 *  - controller brand colour: `controller_accent` (side plates) only.
 *  - everything else keeps the finish it has on a real bike: gold fork stanchions, bare
 *    steel discs, cast alloy motor case, black castings, rubber.
 *
 * Sizes are illustrative of the visible differences between part classes; they are
 * not manufacturer dimensions.
 */
import type * as THREE from "three";
import type { BikeMatFactory, BikePalette, BikePart } from "./emotoBuild";
import type { BuildChoices, BuildPlan } from "../../lib/buildModel";
import { loadGlbParts } from "./glbParts";
import { drawVentedPlate } from "./ventedPlate";
import { batteryTexture, batteryUv, carbonTexture, plateTexture, plateUv, seatCoverOf, seatTexture, seatUv, skinTexture, skinUv, wrapUv } from "./bikeTextures";
import { PEG_AT, drawCaliper, drawPack, drawPedal, drawPeg, drawPegHanger, drawRotorGuard, drawSeatRibs, drawShock } from "./hardware";
import { drawTire, fitInside, RIM, wheelFit, type WheelFit } from "./wheels";
import {
  COSMETIC_LISTS, brakeOf, frameFinishes, rearShockOf, headlights, lensColors, resolveCosmetics, rimColors, spokeColors, wheelFinishes, type Cosmetics, type FinishOption, type PartColor,
} from "../../data/cosmetics";
import { NO_MODS } from "../../data/mods";
import { TUNE_STOCK } from "../../data/tunes";
import { addRaceKit } from "./raceKit";
import { applyChassis, pointsOf } from "./chassis";
import { DEFAULT_TREAD_ID, sprocketChoices, stockSprocket } from "../../data/builds";

/** Canonical bike space used by the shared builder. */
export const UB_FRONT_X = 0.635;
export const UB_REAR_X = -0.635;
export const UB_WHEEL_Y = 0.3175;
/**
 * The frame, forks and swingarm are drawn this much larger than the model file, on wheels that keep
 * their real size. The whole bike is scaled, the wheels are scaled back, and it is let down until the
 * tires touch again, so everything bolted to the frame stays bolted to it.
 */
export const FRAME_SCALE = 1.1;
const FRAME_DROP = UB_WHEEL_Y * (FRAME_SCALE - 1);
/** Puts something drawn in model-file coordinates on the larger frame. */
export function onFrame(o: THREE.Object3D): void {
  o.scale.setScalar(FRAME_SCALE);
  o.position.y = -FRAME_DROP;
}
/** The same for one point. */
export const framePoint = ([x, y, z]: readonly [number, number, number]): [number, number, number] => [x * FRAME_SCALE, y * FRAME_SCALE - FRAME_DROP, z * FRAME_SCALE];

/** Brake lever control returned once the real assembly is attached. */
export interface UltraBeeControls {
  /** Brake input 0..1: pulls the levers in and closes the pads. One value works both brakes. */
  setBrake(front: number, rear?: number): void;
  /** Rotor heat 0..1 at each end: past about half way the steel glows red. */
  setHeat(front: number, rear: number): void;
  /** Suspension used at each end, in metres: the wheels rise into the bike by this much. */
  setSuspension(front: number, rear: number): void;
  /** Speed on the handlebar display. */
  setDisplay(mph: number): void;
  /** Bends the rear fender down by this many radians. Negative is pushed up by the road. `reach` 0..1 draws it out to the road. */
  setTail(bend: number, reach: number): void;
  /** Chain slack, millimetres of play in the middle. */
  setSlack(mm: number): void;
  /** Handlebar height against stock, millimetres. */
  setBars(mm: number): void;
  /** Turns the cranks half way round, 0..1, so the left pedal is the low one. */
  setPeg(left: number): void;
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

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const URL_HIGH = "/models/ultra-bee.glb";
export const URL_LOW = "/models/ultra-bee-lite.glb";
/** Headlights and fork plates (scripts/model/build_addons.py). */
const URL_ADDONS = "/models/bike-addons.glb";

type Finish = { part: BikePart; hex: number; metal: number; rough: number; extra?: Record<string, unknown> };
type Spot = "root" | "steer" | "front" | "rear" | "fairLight" | "fairMedium" | "fairHeavy";

/* Finishes that never change with a brand or paint choice. */
const BLACK_PLASTIC = { hex: 0x15181c, metal: 0.05, rough: 0.6 };
const BLACK_ANODISED = { hex: 0x22272e, metal: 0.75, rough: 0.4 };
const CAST_ALLOY = { hex: 0x9aa2ac, metal: 0.85, rough: 0.42 };
const BARE_STEEL = { hex: 0xcdd3da, metal: 0.95, rough: 0.28 };
const GOLD = { hex: 0xd6a951, metal: 0.95, rough: 0.2 };
/** The silver and gold on the color lists. */
const [SILVER, GOLD_PAINT] = [0xcdd3da, 0xd6a02c];
const RUBBER = { hex: 0x15171a, metal: 0, rough: 0.94 };

/**
 * Where every part of the model goes and what it is made of. Colour-bearing parts are
 * added in the function below because their colour depends on the build.
 */
const FIXED_PARTS: Record<string, { at: Spot } & Finish> = {
  seat: { at: "root", part: "frame", hex: 0x15181d, metal: 0.02, rough: 0.9 },
  trim: { at: "root", part: "frame", ...BLACK_PLASTIC },
  subframe: { at: "root", part: "frame", ...BLACK_ANODISED },
  brackets: { at: "root", part: "frame", ...BLACK_ANODISED },
  mudguard: { at: "root", part: "frame", ...BLACK_PLASTIC },
  swingarm: { at: "root", part: "suspension", hex: 0x343a43, metal: 0.8, rough: 0.42 },
  swingarm_bolts: { at: "root", part: "suspension", hex: 0xb9c0c8, metal: 0.9, rough: 0.25 },
  chain_guide: { at: "root", part: "wheels", ...RUBBER },
  axle_r: { at: "root", part: "wheels", ...BARE_STEEL },
  gearcase: { at: "root", part: "motor", ...BLACK_ANODISED },
  shock_body: { at: "root", part: "suspension", ...CAST_ALLOY },
  shock_collar: { at: "root", part: "suspension", ...BLACK_ANODISED },
  shock_shaft: { at: "root", part: "suspension", ...BARE_STEEL },
  shock_spring: { at: "root", part: "suspension", hex: 0xe2a51d, metal: 0.25, rough: 0.38 },
  shock_eye: { at: "root", part: "suspension", ...CAST_ALLOY },
  caliper_r: { at: "root", part: "wheels", ...BLACK_ANODISED },
  caliper_r_bolts: { at: "root", part: "wheels", ...BARE_STEEL },
  caliper_r_pads: { at: "root", part: "wheels", hex: 0x8a5a33, metal: 0.4, rough: 0.7 },
  brake_line_r: { at: "root", part: "wheels", ...RUBBER },
  fork_outer: { at: "steer", part: "suspension", hex: 0x1b1f25, metal: 0.65, rough: 0.34 },
  fork_stanchion: { at: "steer", part: "suspension", ...GOLD },
  fork_cap: { at: "steer", part: "suspension", ...GOLD },
  fork_foot: { at: "steer", part: "suspension", hex: 0x343a43, metal: 0.8, rough: 0.42 },
  fork_clamp: { at: "steer", part: "suspension", ...BLACK_ANODISED },
  fork_guard: { at: "steer", part: "suspension", ...BLACK_PLASTIC },
  axle_f: { at: "steer", part: "wheels", ...BARE_STEEL },
  caliper_f: { at: "steer", part: "wheels", ...BLACK_ANODISED },
  caliper_f_bolts: { at: "steer", part: "wheels", ...BARE_STEEL },
  caliper_f_pads: { at: "steer", part: "wheels", hex: 0x8a5a33, metal: 0.4, rough: 0.7 },
  brake_line_f: { at: "steer", part: "wheels", ...RUBBER },
  front_fender: { at: "steer", part: "frame", ...BLACK_PLASTIC },
  headlight: { at: "steer", part: "frame", ...BLACK_PLASTIC },
  bar: { at: "steer", part: "frame", hex: 0x1a1e23, metal: 0.7, rough: 0.36 },
  grip: { at: "steer", part: "frame", ...RUBBER },
  throttle: { at: "steer", part: "frame", ...BLACK_PLASTIC },
  display: { at: "steer", part: "frame", ...BLACK_PLASTIC },
  rim_f: { at: "front", part: "wheels", hex: 0x1c1f24, metal: 0.8, rough: 0.34 },
  hub_f: { at: "front", part: "wheels", ...CAST_ALLOY },
  spokes_f: { at: "front", part: "wheels", ...BARE_STEEL },
  disc_f: { at: "front", part: "wheels", ...BARE_STEEL },
  disc_f_carrier: { at: "front", part: "wheels", ...BLACK_ANODISED },
  rim_r: { at: "rear", part: "wheels", hex: 0x1c1f24, metal: 0.8, rough: 0.34 },
  hub_r: { at: "rear", part: "wheels", ...CAST_ALLOY },
  spokes_r: { at: "rear", part: "wheels", ...BARE_STEEL },
  disc_r: { at: "rear", part: "wheels", ...BARE_STEEL },
  disc_r_carrier: { at: "rear", part: "wheels", ...BLACK_ANODISED },
  sprocket_r: { at: "rear", part: "wheels", ...CAST_ALLOY },
};
const REQUIRED = [
  ...Object.keys(FIXED_PARTS),
  "frame", "fair_medium", "fair_heavy", "battery", "motor", "motor_cover", "motor_bolts", "hub_motor", "hub_motor_cap",
  "sprocket_drive", "controller", "controller_accent", "controller_connectors",
  "headlight_lens", "headlight_bulb", "display_screen",
];

/* Centres of the real mountings (metres). Scaling a swapped part about its own centre
   keeps it seated in the frame. */
const MOTOR_C = [-0.058, 0.393] as const;
/** A mid-drive's output shaft comes out of the middle of its chain side. */
const MOTOR_OUT = { x: MOTOR_C[0], y: MOTOR_C[1], r: 0.035 };
/** The motor stops here on the chain side, which leaves room for its gearcase and sprocket. */
const MOTOR_FACE = 0.054;
const CONTROLLER_C = [-0.112, 0.762] as const;
const CHAIN_Z = 0.079;
/** The rotors run on the rider's left, the other side from the chain. */
const ROTOR_Z = { f: -0.052, r: -0.074 };
/** From here up a motor is drawn as a high-power unit. */
const STRONG_WATTS = 5000;
/** The stock lamp sits this much closer to the fork than the source model drew it. */
const LAMP_BACK = -0.06;
/** Swingarm pivot, and the parts that move with each wheel. */
const SWING_PIVOT = [-0.165, 0.44] as const;
const FORK_LOW = /^(fork_stanchion|fork_foot|fork_guard|axle_f|caliper_f)/;
const SWING_PARTS = /^(swingarm|chain_guide|axle_r|caliper_r)/;
/** Unit vector up the fork, and the top and direction of the shock. */
export const FORK_UP = [-0.425, 0.905] as const;
/** A point on the steering stem, just behind the fork at the head of the frame. */
export const STEM = [0.306, 0.985] as const;
const SHOCK_TOP = [-0.07, 0.705] as const;
const SHOCK_TILT = Math.atan2(0.21, 0.125);
/** The chain path runs drive -> rear along the bottom, and rolling forward is a negative turn. */
const CHAIN_DIR = -1;

/**
 * Swap the procedural dirt-frame visual for the real modular assembly. Safe to call on
 * any build: exits without changes when the GLB is unavailable, a part is missing, or
 * the bike was disposed before loading finished.
 */
/* A phone screen cannot show the difference, and the lighter file is half the download. */
const onPhone = () => window.matchMedia("(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 480px)").matches;
export async function startUltraBeeUpgrade(target: UltraBeeTarget): Promise<void> {
  const [geos, addons] = await Promise.all([
    loadGlbParts(target.quality === "low" || onPhone() ? URL_LOW : URL_HIGH),
    loadGlbParts(URL_ADDONS),
  ]);
  if (!geos || target.isDisposed()) return;
  if (!REQUIRED.every((k) => !!geos[k])) return;

  const T = (await import("three")) as unknown as Three;
  if (target.isDisposed()) return;

  const { root, frontSteer, frontWheel, rearWheel, fairLight, fairMedium, fairHeavy, palette: P } = target;
  const { choices, plan, mats, quality } = target;
  const high = quality === "high";
  /** Where the axles, pivot and stem sit on the frame picked. */
  const spot = chassisPoints(choices.chassisId);
  const pivotY = SWING_PIVOT[1] + spot.up;

  /* Materials are created through the caller's factory so highlight, accent and colour
     systems keep tracking every part (partMats in EMoto3D, gameMats in the ride). Body cuts
     are open shells, so they draw both faces. */
  /** The sky and ground that polished metal mirrors, painted once. */
  let mirror: THREE.CanvasTexture | undefined;
  const reflected = () => {
    if (!mirror) target.trackGeometry((mirror = mirrorTexture(T)));
    return mirror;
  };
  /* Small metal parts get a mirror with a pale ground: a flat sprocket or rotor sees mostly ground, and a dark one turns it black. */
  let bright: THREE.CanvasTexture | undefined;
  const brightMirror = () => {
    if (!bright) target.trackGeometry((bright = mirrorTexture(T, true)));
    return bright;
  };
  /* Bare silver and gold metal are polished like chrome. Dark metal, paint and the battery case are not. */
  const polished = (f: Finish) => {
    if (f.part === "battery") return false;
    if (f.hex === SILVER || f.hex === GOLD_PAINT) return f.metal >= 0.79 || (f.part === "wheels" && f.rough <= 0.35);
    return f.metal >= 0.84 && !f.extra?.envMap;
  };
  const finish = (f: Finish, twoSided = false) =>
    mats.solid(f.part, f.hex, {
      metalness: f.metal,
      roughness: f.rough,
      ...(twoSided ? { side: T.DoubleSide } : null),
      ...f.extra,
      ...(polished(f) ? { metalness: 1, roughness: Math.min(f.rough, 0.1), envMap: brightMirror(), envMapIntensity: 1 } : null),
    });
  const mSteel = finish({ part: "frame", ...BARE_STEEL });
  const mHardware = finish({ part: "frame", ...BLACK_ANODISED });
  const mWire = finish({ part: "controller", ...RUBBER, rough: 0.6 });
  const mPower = finish({ part: "controller", hex: 0xb8322a, metal: 0.05, rough: 0.5 });
  /* Big motors come in a black case with three fat orange high-voltage leads; small ones are
     bare silver with the usual yellow, green and blue. */
  const watts = plan.kit.watts;
  const strong = watts >= STRONG_WATTS;
  /** 0 for the smallest motor to 1 for the biggest, by power on a log scale. */
  const big = clamp(Math.log(watts / 500) / Math.log(20000 / 500), 0, 1);
  const motorSize = 0.8 + big * 0.3;
  const mPhases = (strong ? [0xff6a13, 0xff6a13, 0xff6a13] : [0xe8b420, 0x3fa65c, 0x2f73d0]).map((hex) => finish({ part: "controller", hex, metal: 0.05, rough: 0.5 }));
  const mTire = finish({ part: "wheels", ...RUBBER });
  const mTread = finish({ part: "wheels", hex: 0x1d2024, metal: 0, rough: 0.95 });
  const mPlastic = finish({ part: "battery", ...BLACK_PLASTIC });
  const mAlloy = finish({ part: "wheels", ...CAST_ALLOY });

  const looks = resolveCosmetics(choices);
  /* Frame, rim and spoke finishes. Shiny ones carry their own reflection, because the ride
     has no studio around the bike for them to mirror. */
  const frameFinish = frameFinishes.find((f) => f.id === looks.frameFinishId) ?? frameFinishes[0];
  const wheelFinish = wheelFinishes.find((f) => f.id === looks.wheelFinishId) ?? wheelFinishes[0];
  const mShaft = finish({ part: "wheels", hex: 0x8d939b, metal: 0.9, rough: 0.35 });
  const coat = (part: BikePart, f: FinishOption, hex: number, twoSided: boolean) => {
    return finish({ part, hex: f.color ?? hex, metal: f.metal, rough: f.rough, extra: f.shine ? { envMap: reflected(), envMapIntensity: f.shine } : undefined }, twoSided);
  };
  const colorOf = (list: { id: string; color: number }[], id: string) => (list.find((c) => c.id === id) ?? list[0]).color;
  /** The color picked for one part, or null when it is left as it comes. */
  const own = (key: keyof Cosmetics) => (COSMETIC_LISTS[key].find((c) => c.id === looks[key]) as PartColor | undefined)?.color ?? null;
  const PAINTED: Partial<Record<string, keyof Cosmetics>> = {
    sprocket_r: "sprocketColorId", bar: "barColorId", grip: "gripColorId", front_fender: "frontFenderColorId", mudguard: "rearFenderColorId", fork_guard: "panelColorId",
  };
  /** A picked color on a part: anodized on metal, satin on plastic and rubber. */
  const recolor = (key: string, spec: Finish): Finish | null => {
    const pick = PAINTED[key];
    const hex = pick ? own(pick) : null;
    if (hex === null) return null;
    return key === "sprocket_r" || key === "bar" ? { ...spec, hex, metal: 0.8, rough: 0.32 } : { ...spec, hex, metal: 0.05, rough: key === "grip" ? 0.75 : 0.42 };
  };
  /** Woven carbon for the fenders and panels, one material shared by all of them. */
  let weave: THREE.Material | null = null;
  const inCarbon = (key: string) => PAINTED[key] !== undefined && looks[PAINTED[key]!] === "carbon";
  const carbonSkin = (): THREE.Material => {
    if (weave) return weave;
    const map = carbonTexture(T);
    target.trackGeometry(map);
    weave = finish({ part: "frame", hex: 0xffffff, metal: 0.35, rough: 0.24, extra: { map, envMap: reflected(), envMapIntensity: 0.55 } }, true);
    weave.userData.fixedColor = true;
    return weave;
  };
  const wrapped = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
    const out = wrapUv(T, geo);
    target.trackGeometry(out);
    return out;
  };
  /* A full blackout also covers the bare metal around the frame and wheels. */
  const dark = looks.frameFinishId === "blackout" && looks.wheelFinishId === "blackout";
  const DARKENED = /^(swingarm|fork_|shock_|hub_|axle_|bar$|sprocket_r|caliper_._bolts|disc_._carrier)/;
  const meshOf = (key: string, material: THREE.Material, parent: THREE.Object3D, part: BikePart, geo = geos[key]) => {
    const mesh = new T.Mesh(geo, material);
    mesh.name = "ub_" + key;
    mesh.userData.part = part;
    parent.add(mesh);
    return mesh;
  };

  /** For drawn hardware, which makes its own shapes. */
  const put = (part: BikePart) => (geo: THREE.BufferGeometry, m: THREE.Material, name: string, to: THREE.Object3D) => {
    target.trackGeometry(geo);
    return meshOf(name, m, to, part, geo);
  };
  const shockLook = rearShockOf(looks.rearShockId).look;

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
  frontSteer.position.set(spot.frontX, UB_WHEEL_Y, 0);
  /* The garage takes wheels and the shock off whole, so they need names. */
  frontWheel.name = "ub_wheel_front";
  rearWheel.name = "ub_wheel_rear";
  const shockUnit = new T.Group();
  shockUnit.name = "ub_shock_unit";
  frontWheel.position.set(0, 0, 0);
  rearWheel.position.set(spot.rearX, UB_WHEEL_Y, 0);
  const steerRoot = new T.Group();
  steerRoot.name = "ub_steer_root";
  steerRoot.position.set(-spot.frontX, -UB_WHEEL_Y, 0);
  frontSteer.add(steerRoot);
  /* Everything that moves with a wheel. The fork legs slide along the fork; the swingarm
     turns about its pivot, so the group sits there and its parts are shifted back. */
  const forkLow = new T.Group();
  steerRoot.add(forkLow);
  const swing = new T.Group();
  const slack = { sink: 0, kick: 0, x: spot.rearX, y: UB_WHEEL_Y, rest: chainHang((choices.tune ?? TUNE_STOCK).slackMm) };
  swing.position.set(SWING_PIVOT[0], pivotY, 0);
  root.add(swing, shockUnit);
  const swingParts = new T.Group();
  swingParts.position.set(-SWING_PIVOT[0], -pivotY, 0);
  swing.add(swingParts);
  const coils: THREE.Mesh[] = [];

  /* 3. Every part with a fixed finish. Wheel parts are stored at the axle position, so they
     are shifted back to spin about the wheel's own centre. */
  const spots: Record<Spot, THREE.Object3D> = {
    root, steer: steerRoot, front: frontWheel, rear: rearWheel, fairLight, fairMedium, fairHeavy,
  };
  /** Rims, spokes and tires are drawn at the size picked. What is bolted to them shrinks to fit. */
  const fits: [WheelFit, WheelFit] = [wheelFit(plan.frontWheel ?? plan.wheel), wheelFit(plan.wheel)];
  const onWheel = (mesh: THREE.Mesh, rear: boolean, size = 1) => {
    const fit = fits[rear ? 1 : 0];
    if (/^ub_(rim|spoke)/.test(mesh.name)) mesh.scale.set(fit.rim / RIM.outer, fit.rim / RIM.outer, fit.rimHalf / RIM.half).multiplyScalar(1 / FRAME_SCALE);
    else mesh.scale.set(size, size, size);
    mesh.position.set((rear ? -UB_REAR_X : -UB_FRONT_X) * mesh.scale.x, -UB_WHEEL_Y * mesh.scale.y, 0);
    return mesh;
  };
  /* Bigger rotors keep the caliper on their rim, so both move out from the axle together. */
  const brakes = brakeOf(looks.brakeId);
  /** A small rim takes a smaller rotor, whatever was picked. */
  const growOf = (front: boolean) => (brakes.rotorMm / 203) * fitInside(fits[front ? 0 : 1], (brakes.rotorMm / 203) * (front ? 0.12 : 0.11) * FRAME_SCALE);
  const drawn = brakes.id !== brakeOf(undefined).id;
  const fitBrake = (key: string, mesh: THREE.Mesh) => {
    const front = key.startsWith("caliper_f") || key.startsWith("disc_f");
    const grow = growOf(front);
    if (key.startsWith("disc_")) mesh.scale.set(grow, grow, 1), (mesh.position.x *= grow), (mesh.position.y *= grow);
    if (!key.startsWith("caliper_")) return;
    const [ax, ay] = front ? [UB_FRONT_X, UB_WHEEL_Y] : [UB_REAR_X, UB_WHEEL_Y];
    const c = front ? [0.537, 0.358] : [-0.564, 0.376];
    mesh.position.set((c[0] - ax) * (grow - 1), (c[1] - ay) * (grow - 1), 0);
  };
  const OPEN_SHELLS = new Set(["trim", "seat", "subframe", "mudguard", "front_fender"]);
  const lamp = addons ? (headlights.find((l) => l.id === looks.lightId) ?? headlights[0]).id : "stock";
  for (const [key, spec] of Object.entries(FIXED_PARTS)) {
    if (key === "headlight" && lamp !== "stock") continue;
    /* Painted with the frame, further down. */
    if (key === "swingarm") continue;
    if (drawn && key.startsWith("caliper_")) continue;
    /* That casting only held a separate drive sprocket. A mid-drive carries its own. */
    if (key === "gearcase" && plan.kit.kind === "mid") continue;
    if (key.startsWith("shock_") && shockLook.kind === "air" && (key === "shock_spring" || key === "shock_collar")) continue;
    if (key === "seat") {
      const map = seatTexture(T, looks.seatId);
      if (map) {
        const geo = seatUv(T, geos.seat);
        target.trackGeometry(map);
        target.trackGeometry(geo);
        const cover = finish({ ...spec, hex: 0xffffff, extra: { map } }, true);
        cover.userData.fixedColor = true;
        meshOf("seat", cover, root, "frame", geo);
        const ribs = finish({ part: "frame", hex: seatCoverOf(looks.seatId).rib, metal: 0, rough: 0.8 }, true);
        ribs.userData.fixedColor = true;
        /* Same name as the cover, so a swap lifts both off together. */
        const ribbing = new T.Group();
        ribbing.name = "ub_seat";
        root.add(ribbing);
        drawSeatRibs(T, geos.seat, ribs, put("frame"), ribbing);
        continue;
      }
    }
    if (inCarbon(key)) {
      meshOf(key, carbonSkin(), spots[spec.at], spec.part, wrapped(geos[key]));
      continue;
    }
    const laced = key.startsWith("rim_") ? colorOf(rimColors, looks.rimColorId) : key.startsWith("spokes_") ? colorOf(spokeColors, looks.spokeColorId) : null;
    const tinted = recolor(key, spec);
    const mat = tinted ? finish(tinted, OPEN_SHELLS.has(key)) : laced !== null ? coat("wheels", wheelFinish, laced, false) : dark && DARKENED.test(key) ? finish({ ...spec, hex: 0x0e0f12, metal: 0.1, rough: 0.85 }) : finish(key === "shock_spring" && shockLook.spring !== undefined ? { ...spec, hex: shockLook.spring } : spec, OPEN_SHELLS.has(key));
    if (key === "trim" && plan.kit.kind === "mid") {
      /* The lower cover is open on the chain side, so the motor face and the chain show. */
      const r = 0.101 * motorSize + 0.009;
      const hole: [number, number][] = [[-0.26, 0.405], [-0.26, 0.285]];
      for (let a = -100; a <= 100; a += 10) hole.push([MOTOR_C[0] + Math.cos((a * Math.PI) / 180) * r, MOTOR_C[1] + Math.sin((a * Math.PI) / 180) * r]);
      const cut = cutOpening(T, geos.trim, hole, 0.02);
      target.trackGeometry(cut);
      meshOf("trim", mat, spots[spec.at], spec.part, cut);
      continue;
    }
    /* The seat never takes a highlight or accent colour - its sides stay dark vinyl. */
    if (key === "seat") mat.userData.fixedColor = true;
    if (key === "axle_f" || key === "axle_r") {
      const front = key === "axle_f";
      const [pin, nut, rest] = splitAxle(T, geos[key], front ? UB_FRONT_X : UB_REAR_X);
      const home = front ? forkLow : swingParts;
      for (const [name, geo] of [[front ? "axle_f" : "axle_r_pin", pin], [`${key}_nut`, nut], [front ? "axle_f_rest" : "axle_r", rest]] as const) {
        target.trackGeometry(geo);
        meshOf(name, mat, home, spec.part, geo);
      }
      continue;
    }
    const mesh = meshOf(key, mat, FORK_LOW.test(key) ? forkLow : SWING_PARTS.test(key) ? swingParts : key.startsWith("shock_") ? shockUnit : spots[spec.at], spec.part);
    if (key === "headlight") mesh.position.x = LAMP_BACK;
    if (key === "shock_spring" || key === "shock_shaft") coils.push(mesh);
    if (spec.at === "front" || spec.at === "rear") onWheel(mesh, spec.at === "rear", key.startsWith("hub_") || key === "sprocket_r" ? fitInside(fits[spec.at === "rear" ? 1 : 0], 0.13) : 1);
    fitBrake(key, mesh);
    /* The fork guards turn with the bars, so they cannot live in the fairing group; they
       follow its visibility instead (weight reduction takes them off). */
    if (key === "fork_guard") fairLight.userData.follows = [mesh];
  }
  /* Every caliper but the stock one is drawn, so its piston count is the one on the label. */
  if (drawn) {
    const guardMetal = finish({ part: "wheels", hex: 0xd3d8de, metal: 0.92, rough: 0.24 });
    const kit = {
      body: finish({ part: "wheels", hex: brakes.caliper ?? BLACK_ANODISED.hex, metal: 0.55, rough: 0.38 }),
      cap: finish({ part: "wheels", ...BARE_STEEL }),
      pad: finish({ part: "wheels", hex: 0x8a5a33, metal: 0.4, rough: 0.7 }),
    };
    for (const front of [true, false]) {
      /* The rotor has a wavy edge, so this is the middle of the wave. */
      const rotorR = (front ? 0.11 : 0.101) * growOf(front);
      drawCaliper(T, {
        pistons: brakes.pistons, moto: !!brakes.moto, rotorR,
        angle: front ? 2.75 : 0.69,
        at: front ? [UB_FRONT_X, UB_WHEEL_Y, ROTOR_Z.f] : [UB_REAR_X, UB_WHEEL_Y, ROTOR_Z.r],
        name: front ? "f" : "r",
      }, kit, put("wheels"), front ? forkLow : swingParts);
      if (!brakes.moto) continue;
      /* Moto rotors hang low, so each gets a guard: ahead of and under the front one, and under the
         rear one, between it and the arm. */
      drawRotorGuard(T, {
        rotorR: (front ? 0.12 : 0.11) * growOf(front),
        from: front ? 0.1 : -0.34, to: front ? -1.98 : -2.3,
        at: front ? [UB_FRONT_X, UB_WHEEL_Y, -0.0667] : [UB_REAR_X, UB_WHEEL_Y, -0.0862],
        thick: front ? 0.005 : 0.0045,
        name: front ? "f" : "r",
      }, high, { plate: dark ? mHardware : guardMetal, bolt: mHardware }, put("wheels"), front ? forkLow : swingParts);
    }
  }
  /* The shock's own axis, from its top mount down, for the parts the model does not have. */
  const shockAxis = new T.Group();
  shockAxis.position.set(SHOCK_TOP[0], SHOCK_TOP[1], 0);
  shockAxis.rotation.z = SHOCK_TILT;
  shockUnit.add(shockAxis);
  drawShock(T, shockLook, {
    can: finish({ part: "suspension", hex: 0x171a20, metal: 0.6, rough: 0.3 }),
    trim: finish({ part: "suspension", hex: shockLook.trim ?? 0xcdd3da, metal: 0.9, rough: 0.28 }),
    hose: finish({ part: "suspension", ...RUBBER }),
  }, put("suspension"), shockAxis, shockUnit);
  /* 3b. Headlight and fork plate. The lens tint is on the lens and LEDs only, and it is the
     same color the ride uses for the beam. */
  const tint = lensColors.find((l) => l.id === looks.lensId) ?? lensColors[0];
  const lensMat = (hex: number, opacity: number, glow = 0) =>
    mats.solid("frame", hex, { metalness: 0.1, roughness: 0.05, transparent: true, opacity, depthWrite: false, emissive: hex, emissiveIntensity: glow });
  const glowMat = (hex: number) =>
    mats.solid("frame", hex, { metalness: 0.2, roughness: 0.3, emissive: hex, emissiveIntensity: 1.5 });
  if (lamp === "stock" || !addons) {
    meshOf("headlight_lens", lensMat(0xcfeaff, 0.3), steerRoot, "frame").position.x = LAMP_BACK;
    meshOf("headlight_bulb", glowMat(0xfff0c0), steerRoot, "frame").position.x = LAMP_BACK;
  } else if (lamp !== "none") {
    const add = (key: string, m: THREE.Material) => {
      if (addons[key]) meshOf(key, m, steerRoot, "frame", addons[key]);
    };
    add(`${lamp}_body`, finish({ part: "frame", hex: 0x1a1d22, metal: 0.6, rough: 0.5 }));
    add(`${lamp}_bezel`, finish({ part: "frame", ...BLACK_ANODISED }));
    add(`${lamp}_optic`, finish({ part: "frame", hex: 0xf4f7fa, metal: 0.35, rough: 0.16 }, true));
    if (lamp === "baja") add("baja_bolts", finish({ part: "frame", ...BARE_STEEL }));
    add(`${lamp}_led`, glowMat(tint.beam));
    add(`${lamp}_lens`, lensMat(tint.lens, tint.id === "clear" ? 0.14 : 0.62, tint.id === "clear" ? 0 : 0.35));
  }
  const windowed = lamp === "stock";
  const plateSrc = addons?.[`plate_${looks.plateId}${windowed ? "_window" : ""}`];
  if (addons && looks.plateId === "vented") {
    /* Bare polished metal whatever the bike's color. */
    const metal = (hex: number, map?: THREE.Texture | null) => {
      const m = finish({ part: "frame", hex, metal: 0.95, rough: 0.1, extra: map ? { map } : undefined });
      m.userData.fixedColor = true;
      return m;
    };
    const map = drawVentedPlate(
      T,
      { design: looks.plateDesignId, windowed, high },
      { face: (print) => metal(0xe3e7ec, print), wire: metal(0xaab0b8), clamp: metal(0xd9dee4), strap: mHardware, bolt: metal(0x1668e8), socket: metal(0xc9752e) },
      (geo, m, name) => void put("frame")(geo, m, name, steerRoot),
    );
    if (map) target.trackGeometry(map);
  } else if (addons && plateSrc) {
    const map = plateTexture(T, looks.plateDesignId, windowed);
    const carbon = looks.plateDesignId === "carbon";
    const mPlate = finish({ part: "frame", hex: map ? 0xffffff : 0x17191d, metal: carbon ? 0.35 : 0.1, rough: carbon ? 0.3 : 0.2, extra: map ? { map } : undefined }, true);
    mPlate.userData.fixedColor = true;
    if (map) target.trackGeometry(map);
    const geo = map ? plateUv(T, plateSrc) : plateSrc;
    if (map) target.trackGeometry(geo);
    meshOf("plate", mPlate, steerRoot, "frame", geo);
    meshOf("plate_mount", finish({ part: "frame", ...RUBBER }), steerRoot, "frame", addons.plate_mount);
  }
  const screenMesh = meshOf("display_screen", mats.solid("frame", 0x0a2230, { metalness: 0.25, roughness: 0.12, emissive: 0x1e88b8, emissiveIntensity: 0.3 }), steerRoot, "frame");
  const setDisplay = speedScreen(T, target, steerRoot, screenMesh);

  /* 4. Paint: frame, swingarm and tank cover. A skin is a print laid over the same parts. */
  const carbonFrame = choices.skinId === "carbon" || (frameFinish.id === "carbon" && !choices.skinId);
  const skinMap = carbonFrame ? carbonTexture(T) : skinTexture(T, choices.skinId ?? "");
  if (skinMap) target.trackGeometry(skinMap);
  const mPaint = carbonFrame ? finish({ part: "frame", hex: 0xffffff, metal: 0.35, rough: 0.24, extra: { map: skinMap, envMap: reflected(), envMapIntensity: 0.55 } }, true) : skinMap ? finish({ part: "frame", hex: 0xffffff, metal: 0.18, rough: 0.34, extra: { map: skinMap } }, true) : coat("frame", frameFinish, P.frame, true);
  const painted = (key: string) => {
    if (!skinMap) return geos[key];
    const geo = skinUv(T, geos[key]);
    target.trackGeometry(geo);
    return geo;
  };
  meshOf("frame", mPaint, root, "frame", painted("frame"));
  meshOf("swingarm", mPaint, swingParts, "frame", painted("swingarm"));
  const panel = own("panelColorId");
  const panelPaint = looks.panelColorId === "carbon" ? carbonSkin() : panel === null ? mPaint : coat("frame", frameFinish.id === "powder" ? frameFinish : frameFinishes[0], panel, true);
  meshOf("fair_medium", panelPaint, fairMedium, "frame", looks.panelColorId === "carbon" ? wrapped(geos.fair_medium) : panel === null ? painted("fair_medium") : geos.fair_medium);
  const tail = rearFender(T, target, fairHeavy, geos.fair_heavy, inCarbon("mudguard") ? carbonSkin() : finish(recolor("mudguard", { part: "frame", ...BLACK_PLASTIC }) ?? { part: "frame", ...BLACK_PLASTIC }, true), inCarbon("mudguard") ? wrapped : undefined);

  /* 5. Battery: a bigger pack fills more of the space between the frame spars. It only grows
     sideways, so it can never push through the frame. */
  const carbonCase = looks.caseId === "carbon";
  const caseMap = batteryTexture(T, carbonCase, "Amp Workshop", `${choices.series}S ${choices.ampHours.toFixed(1)}Ah`);
  const caseGeo = batteryUv(T, geos.battery);
  target.trackGeometry(caseMap);
  target.trackGeometry(caseGeo);
  const mCaseSkin = finish({ part: "battery", hex: 0xffffff, metal: carbonCase ? 0.35 : 0.15, rough: carbonCase ? 0.3 : 0.5, extra: { map: caseMap } }, true);
  const battery = new T.Group();
  battery.name = "ub_battery";
  battery.userData.part = "battery";
  root.add(battery);
  meshOf("battery_case", mCaseSkin, battery, "battery", caseGeo);
  drawPack(T, geos.battery, {
    box: finish({ part: "battery", hex: 0x101317, metal: 0.2, rough: 0.6 }),
    lid: mPlastic,
    metal: finish({ part: "battery", hex: 0xaab2bc, metal: 0.9, rough: 0.35 }),
    plug: finish({ part: "battery", hex: 0xe8a21c, metal: 0, rough: 0.55 }),
    wire: finish({ part: "battery", hex: 0xc4302a, metal: 0, rough: 0.6 }),
  }, put("battery"), battery);
  battery.scale.z = clamp(0.95 + ((choices.series * choices.ampHours - 480) / 1200) * 0.2, 0.93, 1.14);

  /* 6. Motor. A mid-drive sits in the frame; a hub build moves it into the rear wheel and
     the frame carries a crank set instead. The brand colour is on the round cap only. */
  const kit = plan.kit;
  const isHub = kit.kind !== "mid";
  const mCase = finish({ part: "motor", ...(strong ? { hex: 0x15171b, metal: 0.7, rough: 0.38 } : { hex: 0xb9c0c9, metal: 0.9, rough: 0.34 }) });
  const mBrand = finish({ part: "motor", ...(strong ? { hex: 0x24272d, metal: 0.75, rough: 0.3 } : { hex: 0xd3d8de, metal: 0.9, rough: 0.25 }) });
  if (isHub) {
    /* The spokes fix a hub's diameter, so a stronger one is wider instead. */
    for (const [key, m] of [["hub_motor", mCase], ["hub_motor_cap", mBrand]] as const) onWheel(meshOf(key, m, rearWheel, "motor"), true, fitInside(fits[1], 0.124 * FRAME_SCALE)).scale.z = 0.72 + big * 0.4;
  } else {
    const k = motorSize;
    const deep = 0.8 + big * 0.26;
    /* Flush on the chain side; a stronger motor grows out of the other. */
    const wide = (0.134 * deep + MOTOR_FACE) / 0.268;
    const side = (MOTOR_FACE - 0.134 * deep) / 2;
    for (const [key, m] of [["motor", mCase], ["motor_cover", mBrand], ["motor_bolts", finish({ part: "motor", ...BARE_STEEL })]] as const) {
      const mesh = meshOf(key, m, root, "motor");
      mesh.scale.set(k, k, wide);
      mesh.position.set(MOTOR_C[0] * (1 - k), MOTOR_C[1] * (1 - k), side);
    }
    /* A round gear cover on the chain side, and the output shaft the small sprocket sits on. */
    const [ax, ay, ar] = [MOTOR_OUT.x, MOTOR_OUT.y, 0.062 * k];
    const caseGeo = new T.CylinderGeometry(ar - 0.003, ar, 0.016, high ? 40 : 18).rotateX(Math.PI / 2).translate(0, 0, 0.008);
    const shaftGeo = new T.CylinderGeometry(0.011, 0.011, 0.036, high ? 20 : 10).rotateX(Math.PI / 2);
    const nutGeo = new T.CylinderGeometry(0.0165, 0.0165, 0.007, 6).rotateX(Math.PI / 2);
    const boltGeo = new T.CylinderGeometry(0.0042, 0.0042, 0.006, 6).rotateX(Math.PI / 2);
    for (const g of [caseGeo, shaftGeo, nutGeo, boltGeo]) target.trackGeometry(g);
    meshOf("motor_gearcase", mCase, root, "motor", caseGeo).position.set(ax, ay, MOTOR_FACE - 0.003);
    meshOf("motor_shaft", mShaft, root, "motor", shaftGeo).position.set(ax, ay, MOTOR_FACE + 0.02);
    meshOf("motor_nut", mHardware, root, "motor", nutGeo).position.set(ax, ay, CHAIN_Z + 0.0065);
    for (let q = 0; q < 6; q++) {
      const a = (q / 6) * Math.PI * 2 + 0.3;
      meshOf("motor_casebolt", mHardware, root, "motor", boltGeo).position.set(ax + Math.cos(a) * (ar - 0.008), ay + Math.sin(a) * (ar - 0.008), MOTOR_FACE + 0.014);
    }
    if (strong) {
      /* Cooling fins round the case, and an orange terminal block where the leads land. */
      const fin = new T.TorusGeometry(0.099 * k, 0.0035, 6, high ? 48 : 28);
      const block = new T.BoxGeometry(0.056, 0.026, 0.05);
      target.trackGeometry(fin);
      target.trackGeometry(block);
      for (const z of [-0.075, -0.045, 0.02, 0.045]) meshOf("motor_fin", mCase, root, "motor", fin).position.set(MOTOR_C[0], MOTOR_C[1], z * wide + side);
      meshOf("motor_terminal", mPhases[0], root, "motor", block).position.set(-0.112, 0.468 + (k - 1) * 0.08, 0.02);
    }
  }

  /* 7. Controller: current rating changes its length and depth. The shunt inserts reuse the
     shared shunt material so the Mods lab glow lands on the real case. */
  const ctrl = plan.ctrl;
  const cx = clamp(0.88 + ((ctrl.batteryAmps - 30) / 450) * 0.3, 0.88, 1.12);
  const cyz = clamp(0.94 + ((ctrl.phaseAmps - 60) / 500) * 0.14, 0.92, 1.08);
  const placeCtrl = (mesh: THREE.Mesh) => {
    mesh.scale.set(cx, cyz, cyz);
    mesh.position.set(CONTROLLER_C[0] * (1 - cx), CONTROLLER_C[1] * (1 - cyz), 0);
  };
  placeCtrl(meshOf("controller", finish({ part: "controller", ...BLACK_ANODISED }), root, "controller"));
  placeCtrl(meshOf("controller_accent", finish({ part: "controller", hex: P.controller, metal: 0.4, rough: 0.42 }), root, "controller"));
  placeCtrl(meshOf("controller_connectors", finish({ part: "controller", ...BARE_STEEL }), root, "controller"));
  const plateGeo = new T.BoxGeometry(0.1 * cx, 0.016 * cyz, 0.004);
  target.trackGeometry(plateGeo);
  for (const side of [-1, 1]) {
    const plate = new T.Mesh(plateGeo, target.shuntMat);
    plate.name = "ub_shunt_plate";
    plate.userData.part = "controller";
    plate.position.set(CONTROLLER_C[0], CONTROLLER_C[1], side * (0.0545 * cyz + 0.002));
    root.add(plate);
  }
  /* Controller connector positions in canonical space after scaling (three.js axes). */
  const ctrlPoint = (mx: number, my: number, mz: number): [number, number, number] => [
    CONTROLLER_C[0] + (mx - CONTROLLER_C[0]) * cx,
    CONTROLLER_C[1] + (my - CONTROLLER_C[1]) * cyz,
    mz * cyz,
  ];

  /* 8. Tires, drawn to the rim they sit on. The frame group is scaled, so they undo that. */
  [frontWheel, rearWheel].forEach((wheel, i) => {
    const tire = drawTire(T, fits[i], choices.treadId || DEFAULT_TREAD_ID, mTire, mTread, high, target.trackGeometry);
    tire.scale.setScalar(1 / FRAME_SCALE);
    wheel.add(tire);
  });

  /* 9. Chain drive. The chain and the small sprocket follow the rear wheel at the right
     ratio, so the drivetrain visibly works when the wheel turns. */
  const bb = { x: -0.10, y: 0.40 + spot.up };
  const mChain = own("chainColorId") === null ? mShaft : finish({ part: "wheels", hex: own("chainColorId")!, metal: 0.8, rough: 0.32 });
  const mDrive = own("sprocketColorId") === null ? mAlloy : finish({ part: "wheels", hex: own("sprocketColorId")!, metal: 0.8, rough: 0.32 });
  /* The rear sprocket is drawn at the size picked, against the 44-tooth original. */
  const teeth = sprocketChoices.find((q) => q.id === choices.sprocketId)?.teeth ?? stockSprocket.rear;
  const gear = isHub ? 1 : clamp(teeth / stockSprocket.rear, 0.85, 1.3);
  const drive = isHub ? { x: bb.x, y: bb.y, r: 0.084 } : { ...MOTOR_OUT, y: MOTOR_OUT.y + spot.up };
  /* Whatever the tooth count, it has to clear the road on a small wheel. */
  const ring = gear * Math.min(1, (fits[1].radius - 0.03) / (0.115 * FRAME_SCALE * gear));
  const rearR = 0.110 * ring;
  for (const o of rearWheel.children) if (o.name === "ub_sprocket_r") {
    o.scale.set(ring, ring, 1);
    o.position.set(-UB_REAR_X * ring, -UB_WHEEL_Y * ring, 0);
  }
  buildChain(T, target, drive, { x: spot.rearX, y: UB_WHEEL_Y, r: rearR }, CHAIN_Z, mChain, root, () => rearWheel.rotation.z, slack);
  let crank: THREE.Group | null = null;
  const footHex = own("pegColorId");
  const mFoot = {
    plate: footHex === null && dark ? mHardware : finish({ part: "frame", hex: footHex ?? 0xc3c8ce, metal: 0.85, rough: 0.28 }),
    pin: finish({ part: "frame", hex: 0xa8602c, metal: 0.8, rough: 0.35 }),
    tip: finish({ part: "frame", hex: 0x2f7fd6, metal: 0.8, rough: 0.28 }),
    bolt: mHardware,
  };
  /* Where the rider's feet are lowest: a pedal, or a fixed foot peg on a bike without cranks. */
  const foot = [bb.x + Math.cos(PEDAL_AT) * PEDAL_ARM, bb.y + Math.sin(PEDAL_AT) * PEDAL_ARM];
  for (const side of [1, -1]) {
    const sole = new T.Object3D();
    sole.name = side > 0 ? "ub_peg_right" : "ub_peg_left";
    if (isHub) sole.position.set(foot[0], foot[1] - 0.01, side * 0.205);
    else sole.position.set(PEG_AT[0], PEG_AT[1] + spot.up - 0.01, side * (PEG_AT[2] + 0.083));
    sole.userData.placed = true;
    root.add(sole);
    if (isHub) continue;
    const peg = new T.Group();
    peg.name = "ub_peg";
    peg.userData.whole = true;
    peg.position.set(PEG_AT[0], PEG_AT[1], side * PEG_AT[2]);
    drawPeg(T, side, high, mFoot, put("frame"), peg);
    drawPegHanger(T, side, high, { plate: mHardware, bolt: mFoot.plate }, put("frame"), root);
    root.add(peg);
  }
  if (isHub) {
    /* Polished metal, with a reflection of its own like the chrome finishes. */
    const body = footHex !== null ? finish({ part: "wheels", hex: footHex, metal: 0.8, rough: 0.3 }) : dark ? mHardware : coat("wheels", { id: "pedal", label: "", color: 0xcfccc2, metal: 1, rough: 0.16, shine: 0.9 } as FinishOption, 0xcfccc2, false);
    crank = buildCrank(T, target, bb, CHAIN_Z, mDrive, mShaft, root, (side, at) => {
      const pedal = new T.Group();
      pedal.position.set(...at);
      drawPedal(T, side, high, { body, axle: mShaft, pin: mHardware }, put("wheels"), pedal);
      return pedal;
    });
  } else {
    const spin = new T.Group();
    spin.position.set(drive.x, drive.y, 0);
    spin.userData.placed = true;
    root.add(spin);
    const small = meshOf("sprocket_drive", mDrive, spin, "motor");
    /* The model's own sprocket is drawn at (-0.235, 0.42) with a 40 mm pitch radius. */
    const fit = drive.r / 0.04;
    small.scale.set(fit, fit, 1);
    small.position.set(0.235 * fit, -0.42 * fit, 0);
    small.onBeforeRender = () => {
      spin.rotation.z = (rearWheel.rotation.z * rearR) / drive.r;
    };
  }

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
  /* Battery -> controller power leads: off the rear terminals, under the case, forward into
     the top of the pack. */
  for (const [i, m] of [mPower, mWire].entries()) {
    const p = ctrlPoint(-0.212, 0.758, -0.036 + i * 0.018);
    const z = -0.058 + i * 0.014;
    addCable(
      [p, [p[0] - 0.018, p[1] - 0.010, p[2] - 0.004], [-0.205, 0.722, z], [-0.12, 0.716, z], [-0.05, 0.724, z], [-0.01, 0.75, z]],
      0.006, m, root, "controller", `ub_cable_power_${i + 1}`,
    );
  }
  /* Controller -> motor: three phase cables down the rider's right, outside the shock. On a
     hub build they run back along the swingarm to the axle instead. */
  for (let i = 0; i < 3; i++) {
    const p = ctrlPoint(-0.212, 0.758, i * 0.018);
    const o = i * 0.013;
    const lead: [number, number, number][] = [p, [p[0] - 0.02, p[1] - 0.012, p[2] + 0.012], [-0.208 + o, 0.70, 0.060]];
    addCable(
      isHub
        ? [...lead, [-0.215 + o, 0.60, 0.068], [-0.26, 0.535 + o * 0.6, 0.064], [-0.36, 0.545 + o * 0.6, 0.092], [-0.47, 0.482 + o * 0.6, 0.096], [-0.62, 0.392 + o * 0.6, 0.096], [-0.640, 0.330, 0.108]]
        : [...lead, [-0.168 + o, 0.62, 0.064], [-0.136 + o, 0.54, 0.05], [-0.100 + o, 0.458, 0.018]],
      strong ? 0.0075 : 0.0044, mPhases[i], root, "controller", `ub_cable_phase_${i + 1}`,
    );
  }
  /* Controller -> steering head: surfaces from under the tank cover and follows the spine. */
  addCable(
    [[-0.02, 0.80, 0.03], [0.08, 0.865, 0.028], [0.18, 0.915, 0.022], [0.245, 0.957, 0.03], [0.29, 0.985, 0.045], [0.30, 1.0, 0.05]],
    0.006, mWire, root, "controller", "ub_cable_harness",
  );

  /* Steering side: harness from the head tube up to each perch and the display. These
     are children of steerRoot, so they turn with the bars. */
  addCable(
    [
      [0.30, 1.0, 0.05],
      [0.312, 1.035, 0.07],
      [0.335, 1.055, 0.125],
      [0.314, 1.068, 0.185],
      [0.3, 1.072, 0.205],
    ],
    0.0055,
    mWire,
    steerRoot,
    "frame",
    "ub_cable_bar_right",
  );
  addCable(
    [
      [0.30, 1.0, 0.04],
      [0.312, 1.035, -0.035],
      [0.335, 1.055, -0.12],
      [0.313, 1.068, -0.183],
      [0.3, 1.072, -0.205],
    ],
    0.0055,
    mWire,
    steerRoot,
    "frame",
    "ub_cable_bar_left",
  );
  addCable(
    [
      [0.305, 1.005, 0.03],
      [0.335, 1.045, 0.012],
      [0.345, 1.075, 0.006],
      [0.352, 1.092, 0.0],
    ],
    0.0045,
    mWire,
    steerRoot,
    "frame",
    "ub_cable_display",
  );

  /* 11. Silver brake levers on the bars: front on the throttle side (rider's right,
      +Z), rear on the left. Pivots live in steerRoot so they steer with the bars. */
  const buildLever = (side: 1 | -1, name: string) => {
    const pivot = new T.Group();
    pivot.name = name;
    pivot.userData.whole = true;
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
  const reach = Math.hypot(spot.rearX - SWING_PIVOT[0], UB_WHEEL_Y - pivotY);
  const rest = Math.atan2(UB_WHEEL_Y - pivotY, spot.rearX - SWING_PIVOT[0]);
  /* Spring and shaft shorten along the shock, from its top mount down. */
  const squash = new T.Matrix4();
  const tilt = new T.Matrix4().makeTranslation(SHOCK_TOP[0], SHOCK_TOP[1] + spot.up, 0).multiply(new T.Matrix4().makeRotationZ(SHOCK_TILT));
  const untilt = tilt.clone().invert();
  for (const c of coils) c.matrixAutoUpdate = false;
  /* The pads close on the rotor. A drawn caliper has two of them, the model's own are one piece. */
  const pads: { front: boolean; squeeze: (k: number) => void }[] = [];
  for (const [home, front] of [[forkLow, true], [swingParts, false]] as const)
    home.traverse((o) => {
      if (!/^ub_caliper_._pads$/.test(o.name)) return;
      const rotor = front ? ROTOR_Z.f : ROTOR_Z.r;
      const z = o.position.z;
      const own = !drawn;
      pads.push({ front, squeeze: (k) => {
        if (own) (o.scale.z = 1 - k * 0.22), (o.position.z = z + rotor * k * 0.22);
        else o.position.z = z - Math.sign(z - rotor) * k * 0.0027;
      } });
    });
  /* Bolt-on mods, in the panels' own finish. */
  const mods = choices.mods ?? NO_MODS;
  addRaceKit(T, mods, {
    root, forkLow, wheels: [frontWheel, rearWheel],
    rims: [fits[0].rimInner / FRAME_SCALE, fits[1].rimInner / FRAME_SCALE],
    paint: panelPaint, black: mHardware, metal: mAlloy,
    screen: mats.solid("frame", 0x9fc4e8, { metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false }),
    glow: lamp === "none" ? mHardware : mats.solid("frame", 0xffffff, { emissive: 0xdcefff, emissiveIntensity: 1.6, roughness: 0.4 }),
    wrap: (geo) => (looks.panelColorId === "carbon" ? wrapUv(T, geo) : panel === null && skinMap ? skinUv(T, geo) : geo),
    track: target.trackGeometry, high, scale: FRAME_SCALE,
  });
  /* Weight cut takes the bodywork off in stages: fork guards, side covers, then fenders. */
  fairLight.visible = mods.lighten < 1;
  fairMedium.visible = mods.lighten < 2;
  fairHeavy.visible = mods.lighten < 3;
  for (const name of ["ub_front_fender", "ub_mudguard"]) {
    const fender = root.getObjectByName(name);
    /* A fairing runs with no front fender: the nose sits where it was. */
    if (fender) fender.visible = mods.lighten < 3 && !(mods.fairing && name === "ub_front_fender");
  }
  for (const o of (fairLight.userData.follows as THREE.Object3D[] | undefined) ?? []) o.visible = fairLight.visible;
  /* The frame picked: everything above is drawn on the midsize one, then bent onto it. */
  applyChassis(T, choices.chassisId, root, steerRoot, swingParts, forkLow, high, {
    paint: mPaint,
    black: mHardware,
    steel: mSteel,
    wrap: (geo) => {
      if (!skinMap) return geo;
      const out = skinUv(T, geo);
      target.trackGeometry(out);
      return out;
    },
  }, target.trackGeometry);
  /* Handlebar height. The stem and the cables stretch from the clamp up, and what is bolted to the
     bar goes up with it whole. Shapes are shared between bikes, so the ones that stretch are copied. */
  let barsAt = 0;
  let barParts: { o: THREE.Object3D; y: number; from?: Float32Array }[] | null = null;
  const setBars = (mm: number) => {
    if (mm === barsAt) return;
    barsAt = mm;
    barParts ??= steerRoot.children
      .filter((o) => /^ub_(bar$|grip|throttle|display|lever|brake_line_f|cable_|baja_|bar_)/.test(o.name))
      .map((o) => {
        if (!/^ub_(bar$|throttle|brake_line_f|cable_)/.test(o.name)) return { o, y: o.position.y };
        const mesh = o as THREE.Mesh;
        mesh.geometry = mesh.geometry.clone();
        target.trackGeometry(mesh.geometry);
        const at = mesh.geometry.attributes.position;
        return { o, y: o.position.y, from: Float32Array.from({ length: at.count }, (_, i) => at.getY(i)) };
      });
    const up = mm / 1000;
    for (const { o, y, from } of barParts) {
      if (!from) {
        o.position.y = y + up;
        continue;
      }
      const at = (o as THREE.Mesh).geometry.attributes.position;
      for (let i = 0; i < from.length; i++) at.setY(i, from[i] + up * clamp((y + from[i] - 0.985 - spot.up) / 0.06, 0, 1));
      at.needsUpdate = true;
    }
  };
  setBars((choices.tune ?? TUNE_STOCK).barMm);
  /* The levers are thin, so a finger gets a bigger target than the metal. */
  const grabGeo = new T.BoxGeometry(0.15, 0.09, 0.13);
  target.trackGeometry(grabGeo);
  for (const [lever, side] of [[leverR, 1], [leverL, -1]] as const) {
    const grab = new T.Mesh(grabGeo, mSteel);
    grab.visible = false;
    grab.position.set(0.05, -0.005, side * 0.04);
    lever.add(grab);
  }
  /* Hot rotors. Each gets its own steel to light up, made the first time a brake gets hot. */
  let glows: THREE.MeshStandardMaterial[] | null = null;
  const makeGlows = () => {
    return (["f", "r"] as const).map((end) => {
      const disc = (end === "f" ? frontWheel : rearWheel).getObjectByName(`ub_disc_${end}`) as THREE.Mesh;
      const steel = (disc.material as THREE.MeshStandardMaterial).clone();
      disc.material = steel;
      target.trackGeometry(steel);
      return steel;
    });
  };
  target.registerControls?.({
    setBars,
    setSlack: (mm) => {
      slack.rest = chainHang(mm);
    },
    setHeat: (front, rear) => {
      if (!glows && Math.max(front, rear) <= 0.45) return;
      glows ??= makeGlows();
      for (const [i, g] of glows.entries()) {
        const k = clamp(((i ? rear : front) - 0.45) / 0.4, 0, 1);
        g.emissive.setRGB(1, 0.015 + k * k * 0.045, 0.005);
        g.emissiveIntensity = k * 1.5;
      }
    },
    setBrake: (front, rear = front) => {
      const [f, r] = [clamp(front, 0, 1), clamp(rear, 0, 1)];
      /* Rotation about local Y (up) at the perch pivot: the lever tip swings back
         toward the bar and its grip when squeezed, and returns to rest at 0. */
      leverR.rotation.y = -f * 0.30;
      leverL.rotation.y = r * 0.30;
      for (const p of pads) p.squeeze(p.front ? f : r);
    },
    setSuspension: (front, rear) => {
      slack.kick += rear - slack.sink;
      slack.sink = rear;
      forkLow.position.set(spot.forkUp[0] * front, spot.forkUp[1] * front, 0);
      frontWheel.position.copy(forkLow.position);
      const turn = -Math.asin(clamp(rear / reach, 0, 0.5));
      swing.rotation.z = turn;
      slack.x = SWING_PIVOT[0] + Math.cos(rest + turn) * reach;
      slack.y = pivotY + Math.sin(rest + turn) * reach;
      rearWheel.position.set(slack.x, slack.y, 0);
      squash.copy(tilt).multiply(new T.Matrix4().makeScale(1 - rear * 1.5, 1, 1)).multiply(untilt);
      for (const c of coils) c.matrix.copy(squash);
    },
    setDisplay,
    setTail: (bend, reach) => {
      tail.children[0].scale.x = 1 + (TAIL_REACH - 1) * reach;
      tail.rotation.z = bend;
    },
    setPeg: (left) => {
      if (!crank) return;
      const a = -Math.PI * left;
      crank.rotation.z = a;
      crank.position.set(bb.x - (bb.x * Math.cos(a) - bb.y * Math.sin(a)), bb.y - (bb.x * Math.sin(a) + bb.y * Math.cos(a)), 0);
    },
  });
}

/** The axle model is one mesh. This gives the rod, the nut on its far end, and what stays on the bike. */
function splitAxle(T: Three, geo: THREE.BufferGeometry, x: number): THREE.BufferGeometry[] {
  const pos = geo.getAttribute("position");
  const index = geo.index;
  const lists: number[][] = [[], [], []];
  const total = index ? index.count : pos.count;
  for (let i = 0; i < total; i += 3) {
    const tri = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
    const onAxle = tri.every((v) => Math.hypot(pos.getX(v) - x, pos.getY(v) - UB_WHEEL_Y) < 0.0175);
    const far = tri.every((v) => pos.getZ(v) < -0.1035);
    lists[onAxle ? (far ? 1 : 0) : 2].push(...tri);
  }
  return lists.map((list) => {
    const g = new T.BufferGeometry();
    for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name, a);
    g.setIndex(list);
    return g;
  });
}

/**
 * Cuts a clean opening through whatever lies at z > `from`: a triangle that crosses the outline is
 * split along it. `outline` is convex and runs counter-clockwise.
 */
function cutOpening(T: Three, geo: THREE.BufferGeometry, outline: [number, number][], from: number): THREE.BufferGeometry {
  const names = Object.keys(geo.attributes);
  const sizes = names.map((n) => geo.getAttribute(n).itemSize);
  const out: number[][] = names.map(() => []);
  type Corner = number[][];
  const corner = (v: number): Corner => names.map((n, a) => Array.from({ length: sizes[a] }, (_, i) => geo.getAttribute(n).getComponent(v, i)));
  const at = names.indexOf("position");
  const blend = (a: Corner, b: Corner, t: number): Corner => a.map((list, k) => list.map((q, i) => q + (b[k][i] - q) * t));
  const keep = (poly: Corner[]) => {
    for (let i = 1; i + 1 < poly.length; i++) for (const c of [poly[0], poly[i], poly[i + 1]]) c.forEach((list, k) => out[k].push(...list));
  };
  const total = geo.index ? geo.index.count : geo.getAttribute("position").count;
  for (let i = 0; i < total; i += 3) {
    let poly = [0, 1, 2].map((k) => corner(geo.index ? geo.index.getX(i + k) : i + k));
    if (poly.some((c) => c[at][2] < from)) {
      keep(poly);
      continue;
    }
    for (let e = 0; e < outline.length && poly.length; e++) {
      const [ax, ay] = outline[e];
      const [bx, by] = outline[(e + 1) % outline.length];
      const side = (c: Corner) => (bx - ax) * (c[at][1] - ay) - (by - ay) * (c[at][0] - ax);
      const [inner, outer]: [Corner[], Corner[]] = [[], []];
      poly.forEach((c, k) => {
        const d = poly[(k + 1) % poly.length];
        const [p, q] = [side(c), side(d)];
        (p >= 0 ? inner : outer).push(c);
        if (p >= 0 !== q >= 0) {
          const m = blend(c, d, p / (p - q));
          inner.push(m);
          outer.push(m);
        }
      });
      keep(outer);
      poly = inner;
    }
  }
  const g = new T.BufferGeometry();
  names.forEach((n, k) => g.setAttribute(n, new T.Float32BufferAttribute(out[k], sizes[k])));
  g.computeBoundingSphere();
  return g;
}

/** How far the lower run hangs for this much play, in metres. */
const chainHang = (mm: number) => 0.017 * (mm / TUNE_STOCK.slackMm);

/** A painted sky, far hills and ground for chrome to mirror. The hard dark line at the horizon is what makes metal read as chrome and not as white paint. */
const DARK_GROUND = [[0, "#16365f"], [0.2, "#3f74ab"], [0.38, "#a9cbe6"], [0.475, "#ffffff"], [0.5, "#f4f1ea"], [0.505, "#15181c"], [0.56, "#2a2724"], [0.7, "#6d6358"], [0.84, "#3a3632"], [1, "#101214"]] as const;
const PALE_GROUND = [[0, "#4d7caf"], [0.25, "#9fc3e2"], [0.42, "#eef6fc"], [0.495, "#ffffff"], [0.5, "#3c434b"], [0.515, "#6a7078"], [0.56, "#c9ccd0"], [0.68, "#f4f4f3"], [0.82, "#b9bcc0"], [1, "#7d838a"]] as const;
function mirrorTexture(T: Three, pale = false): THREE.CanvasTexture {
  const [W, H] = [1024, 512];
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (g) {
    const sky = g.createLinearGradient(0, 0, 0, H);
    for (const [at, color] of pale ? PALE_GROUND : DARK_GROUND) sky.addColorStop(at, color);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    /* Hills standing up over the horizon, the same height at both ends so the seam does not show. */
    g.fillStyle = "#1d2329";
    g.beginPath();
    g.moveTo(0, H * 0.51);
    for (let x = 0; x <= W; x += 8) {
      const a = (x / W) * Math.PI * 2;
      g.lineTo(x, H * (0.478 - 0.022 * Math.sin(a * 3 + 1) - 0.014 * Math.sin(a * 7)));
    }
    g.lineTo(W, H * 0.51);
    g.fill();
    /* Thin bright clouds give the streaks that run along a tube. */
    g.fillStyle = "#ffffff";
    for (const [x, y, w, h] of [[90, 120, 230, 12], [420, 168, 150, 8], [610, 96, 270, 14], [860, 176, 120, 7]]) {
      g.beginPath();
      g.ellipse(x + w / 2, y, w / 2, h, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  const map = new T.CanvasTexture(c);
  map.mapping = T.EquirectangularReflectionMapping;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

/** Where the rear fender leaves the seat, and its tip measured from there. */
export const TAIL_ROOT = [-0.48, 0.86] as const;
export const TAIL_TIP = [-0.25, 0.083] as const;
/** The fender is short, so it slides out this much to meet the road in a scrape. */
export const TAIL_REACH = 2.05;
/** Axles, stem and tail hinge of the frame a build is on, in model-file coordinates. */
export const chassisPoints = (id: unknown) => pointsOf(id, STEM, FORK_UP, TAIL_ROOT);
/**
 * How far up the bike is drawn for a given wheelie. Near the scrape it stands almost upright, which
 * brings a short fender down to the road. The riding physics keep the real angle.
 */
export function wheelieLook(pitch: number): number {
  const t = clamp((pitch - 0.8) / 0.25, 0, 1);
  return pitch + 0.42 * t * t * (3 - 2 * t);
}

/**
 * The bike's own rear fender, drawn out until it covers the back tire. Black plastic whatever
 * color the frame is, and hinged under the seat so it can drag on the road in a wheelie.
 */
function rearFender(T: Three, target: UltraBeeTarget, parent: THREE.Object3D, stock: THREE.BufferGeometry, mat: THREE.Material, wrap?: (geo: THREE.BufferGeometry) => THREE.BufferGeometry): THREE.Object3D {
  const geo = stock.clone();
  const pos = geo.getAttribute("position");
  geo.computeBoundingBox();
  const end = geo.boundingBox!.min.x;
  const from = TAIL_ROOT[0] - 0.03;
  const long = TAIL_ROOT[0] + TAIL_TIP[0];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const k = clamp((from - x) / (from - end), 0, 1);
    /* Stretched towards the back, a little narrower there, with the tip kept up clear of the tire. */
    pos.setXYZ(i, (k > 0 ? from + (long - from) * k : x) - TAIL_ROOT[0], pos.getY(i) - 0.012 * k * k - TAIL_ROOT[1], pos.getZ(i) * (1 - 0.18 * k));
  }
  geo.computeVertexNormals();
  /* Measured again now it has moved, or a tap on it is tested against where it used to be. */
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  target.trackGeometry(geo);
  const hinge = new T.Group();
  hinge.name = "ub_tail";
  hinge.userData.whole = true;
  hinge.position.set(TAIL_ROOT[0], TAIL_ROOT[1], 0);
  const mesh = new T.Mesh(wrap ? wrap(geo) : geo, mat);
  mesh.name = "ub_rear_fender";
  mesh.userData.part = "frame";
  mesh.userData.fixedColor = true;
  mat.userData.fixedColor = true;
  hinge.add(mesh);
  parent.add(hinge);
  return hinge;
}

/**
 * How far the rear fender has to bend for its tip to rest on the road, with the front wheel up
 * by `pitch`. `ground` is the road's height in the bike's own frame.
 */
export function tailBend(pitch: number, ground: number, axle = UB_WHEEL_Y, chassis?: string): number {
  const spot = chassisPoints(chassis);
  const [px, py] = [spot.tail[0] - spot.rearX, spot.tail[1] - UB_WHEEL_Y];
  const root = axle + FRAME_SCALE * (px * Math.sin(pitch) + py * Math.cos(pitch));
  const long = TAIL_TIP[0] * TAIL_REACH;
  const down = clamp((root - ground) / (FRAME_SCALE * Math.hypot(long, TAIL_TIP[1])), 0, 1);
  const rest = Math.atan2(-TAIL_TIP[1], -long);
  return clamp(Math.asin(down) - rest - pitch, -0.9, 0.75);
}

/** The live speed on the handlebar display. Returns the function that changes the number. */
function speedScreen(T: Three, target: UltraBeeTarget, parent: THREE.Object3D, glass: THREE.Mesh): (mph: number) => void {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 144;
  /* Kept in ordinary memory: it is sent over at every new speed, and fetching it back off the graphics card is slow. */
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!g) return () => {};
  const map = new T.CanvasTexture(cv);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const mat = new T.MeshBasicMaterial({ map, toneMapped: false });
  const geo = new T.PlaneGeometry(0.088, 0.05);
  for (const o of [map, mat, geo]) target.trackGeometry(o);
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "ub_display_speed";
  mesh.userData.part = "frame";
  /* The screen leans back towards the rider: its right is the bike's +Z. */
  const up = new T.Vector3(0.885, 0.466, 0);
  const right = new T.Vector3(0, 0, 1);
  const out = new T.Vector3().crossVectors(right, up);
  mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, out));
  /* Just above the highest point of the glass, measured, so the glass can never cover it. */
  const at = glass.geometry.attributes.position;
  const p = new T.Vector3();
  let top = -Infinity;
  for (let i = 0; i < at.count; i++) top = Math.max(top, p.fromBufferAttribute(at, i).add(glass.position).dot(out));
  mesh.position.set(0.3385, 1.123, 0);
  mesh.position.addScaledVector(out, top + 0.0015 - mesh.position.dot(out));
  parent.add(mesh);
  let shown = -1;
  const show = (mph: number) => {
    const n = Math.max(0, Math.round(mph));
    if (n === shown) return;
    shown = n;
    g.fillStyle = "#06141c";
    g.fillRect(0, 0, 256, 144);
    g.fillStyle = "#e8fbff";
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.font = "700 104px system-ui, sans-serif";
    g.fillText(String(n), 128, 96);
    g.font = "600 30px system-ui, sans-serif";
    g.fillStyle = "#5fd0f2";
    g.fillText("mph", 128, 132);
    map.needsUpdate = true;
  };
  show(0);
  return show;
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
 * Chain loop around the drive sprocket and the rear sprocket, one instance per link. Canonical
 * plane: x forward, y up, sprockets on the +z side.
 *
 * A swap sets `userData.hang` (0 on the sprockets, 1 off) and `userData.off` (the end that was
 * let go). The chain keeps its length and relaxes into a loose loop, heavier at the bottom and
 * never quite even, hanging where the two ends were, then swings to rest.
 */
type Sprocket = { x: number; y: number; r: number };
type Path = { pts: [number, number][]; seg: number[]; total: number; lower: number; upper: number };
const FLOOR = 0.036;
const RESTS: Record<"front" | "rear", Sprocket> = {
  rear: { x: -0.6, y: 0.368, r: 0.02 },
  front: { x: -0.215, y: 0.462, r: 0.02 },
};
/** Two straight runs and two wraps, each wrap going round the outside of its own sprocket. */
function chainPath(a: Sprocket, b: Sprocket): Path {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const phi = Math.atan2(b.y - a.y, b.x - a.x);
  const alpha = Math.acos(clamp((a.r - b.r) / d, -1, 1));
  const on = (ang: number, c: Sprocket): [number, number] => [c.x + Math.cos(ang) * c.r, c.y + Math.sin(ang) * c.r];
  const n = 14;
  const [from, to] = [phi + alpha, phi - alpha];
  const pts: [number, number][] = [on(from, a), on(from, b)];
  /* The outside of the far sprocket faces away from the near one, which is straight along phi. */
  for (let i = 1; i < n; i++) pts.push(on(from - (2 * alpha * i) / n, b));
  pts.push(on(to, b), on(to, a));
  for (let i = 1; i < n; i++) pts.push(on(to - ((2 * Math.PI - 2 * alpha) * i) / n, a));
  const mid = (i: number) => pts[i][1] + pts[(i + 1) % pts.length][1];
  const [lower, upper] = mid(0) < mid(n + 1) ? [0, n + 1] : [n + 1, 0];
  const seg = pts.map((p, i) => Math.hypot(pts[(i + 1) % pts.length][0] - p[0], pts[(i + 1) % pts.length][1] - p[1]));
  return { pts, seg, total: seg.reduce((x, y) => x + y, 0), lower, upper };
}

/**
 * A loose chain: a round loop as long as the chain, lined up with the fitted loop so links never cross
 * over. The weight gathers low and toward one side, and each link sits a little off its neighbor.
 */
function chainOval(a: Sprocket, b: Sprocket, fitted: Path): Path {
  const turn = Math.atan2(a.y - b.y, a.x - b.x);
  const wide = (Math.hypot(a.x - b.x, a.y - b.y) + a.r + b.r) / 2;
  const round = (tall: number) => Math.PI * (3 * (wide + tall) - Math.sqrt((3 * wide + tall) * (wide + 3 * tall)));
  let [lo, hi] = [0.01, wide];
  for (let i = 0; i < 24; i++) {
    const tall = (lo + hi) / 2;
    if (round(tall) < fitted.total) lo = tall;
    else hi = tall;
  }
  /* It hangs, so it sits a little below the line between the two ends. */
  const k = (a.r - b.r) / 2;
  const cx = (a.x + b.x) / 2 + Math.cos(turn) * k;
  const cy = (a.y + b.y) / 2 + Math.sin(turn) * k - lo * 0.3;
  let area = 0;
  fitted.pts.forEach((p, i) => {
    const q = fitted.pts[(i + 1) % fitted.pts.length];
    area += p[0] * q[1] - q[0] * p[1];
  });
  const way = area > 0 ? 1 : -1;
  const [dx, dy] = [fitted.pts[0][0] - cx, fitted.pts[0][1] - cy];
  const from = Math.atan2((-dx * Math.sin(turn) + dy * Math.cos(turn)) / lo, (dx * Math.cos(turn) + dy * Math.sin(turn)) / wide);
  const n = 120;
  const pts = Array.from({ length: n }, (_, i): [number, number] => {
    const t = from + (way * i * 2 * Math.PI) / n;
    const low = Math.max(0, -Math.sin(t));
    /* The top hangs flatter than the bottom, which bellies out toward the front. Slow waves are
       stiff spots in the chain, the quick ones single links that have not settled. */
    const wave = Math.sin(t * 3 + 0.7) * 0.06 + Math.sin(t * 5 + 2.1) * 0.035 + Math.sin(t * 9 + 0.4) * 0.018;
    const kink = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const u = Math.cos(t) * wide * (1 - low * 0.05) + low * lo * 0.32;
    const v = Math.sin(t) * lo * (low ? 1.16 : 0.84) + wave * lo + kink * 0.0012;
    return [cx + u * Math.cos(turn) - v * Math.sin(turn), cy + u * Math.sin(turn) + v * Math.cos(turn)];
  });
  const seg = pts.map((p, i) => Math.hypot(pts[(i + 1) % n][0] - p[0], pts[(i + 1) % n][1] - p[1]));
  return { pts, seg, total: seg.reduce((x, y) => x + y, 0), lower: -1, upper: -1 };
}

function buildChain(
  T: Three,
  target: UltraBeeTarget,
  a: Sprocket,
  rear: Sprocket,
  z: number,
  m: THREE.Material,
  root: THREE.Object3D,
  wheelAngle: () => number,
  /** What the suspension is doing, where it has carried the rear axle, and how much the chain hangs. */
  slack: { sink: number; kick: number; x: number; y: number; rest: number },
): void {
  /* The motor stays put while the rear sprocket swings up with the wheel, so the loop is laid
     out again between the two each time the axle moves. */
  let b = rear;
  let path = chainPath(a, b);
  let { total, lower, upper } = path;
  /** The same length of chain with one end let go, worked out the first time it is needed. */
  let loose: Partial<Record<"front" | "rear", Path>> = {};
  const looseEnd = (end: "front" | "rear"): Path => (loose[end] ??= end === "rear" ? chainOval(a, RESTS.rear, path) : chainOval(RESTS.front, b, path));
  /* 520 chain: 15.9 mm pitch, wide outer links alternating with narrow inner ones. */
  const count = 2 * Math.max(8, Math.round(total / 0.0159 / 2));
  const geo = new T.CylinderGeometry(0.0062, 0.0062, 0.013, 8);
  geo.rotateX(Math.PI / 2);
  geo.scale(1.45, 0.95, 1);
  target.trackGeometry(geo);
  const mesh = new T.InstancedMesh(geo, m, count);
  mesh.userData.part = "wheels";
  mesh.name = "ub_chain";
  mesh.frustumCulled = false;
  const mat4 = new T.Matrix4();
  const quat = new T.Quaternion();
  const euler = new T.Euler();
  const pos = new T.Vector3();
  const wide = new T.Vector3(1, 1, 1);
  const narrow = new T.Vector3(1, 0.8, 0.62);
  let sag = slack.rest;
  let rested = slack.rest;
  let whip = 0;
  /** Where every link sits along a path. `runs` adds the small moving sag of the two long runs. */
  const lay = (p: Path, shift: number, runs: boolean): [number, number, number][] => {
    const out: [number, number, number][] = [];
    let si = 0;
    let acc = 0;
    for (let i = 0; i < count; i++) {
      const s = ((i * p.total) / count + shift) % p.total;
      if (s < acc) si = acc = 0;
      while (si < p.seg.length - 1 && s > acc + p.seg[si]) acc += p.seg[si++];
      const from = p.pts[si];
      const to = p.pts[(si + 1) % p.pts.length];
      const f = p.seg[si] > 0 ? (s - acc) / p.seg[si] : 0;
      /* Only the two long runs hang. The upper one is under pull, so it moves less and later. */
      const hang = !runs ? 0 : si === lower ? sag : si === upper ? sag * 0.35 - whip * 0.9 : 0;
      out.push([
        from[0] + (to[0] - from[0]) * f,
        from[1] + (to[1] - from[1]) * f - hang * 4 * f * (1 - f),
        Math.atan2(to[1] - from[1] - hang * 4 * (1 - 2 * f), to[0] - from[0]),
      ]);
    }
    return out;
  };
  /** Where the loop hangs from, which is what it rocks about while it settles. */
  const [px, py] = [(a.x + rear.x) / 2, Math.max(a.y, rear.y) + 0.05];
  const place = (travel: number, off: number, rock = 0) => {
    const [rc, rs] = [Math.cos(rock), Math.sin(rock)];
    /* Moving by whole link pairs changes nothing visible, so wrap there and keep each
       instance a fixed inner or outer link. */
    const step = total / count;
    const shift = ((travel % (2 * step)) + 2 * step) % (2 * step);
    const spots = lay(path, shift, true);
    const free = off > 0 ? lay(looseEnd(mesh.userData.off === "front" ? "front" : "rear"), shift, false) : null;
    spots.forEach(([x, y, turn], i) => {
      if (free) {
        const [fx, fy, ft] = free[i];
        x += (fx - x) * off;
        /* What is too long to hang lies on the floor. */
        y += (Math.max(FLOOR, fy) - y) * off;
        turn += Math.atan2(Math.sin(ft - turn), Math.cos(ft - turn)) * off + rock;
        [x, y] = [px + (x - px) * rc - (y - py) * rs, py + (x - px) * rs + (y - py) * rc];
      }
      mat4.compose(pos.set(x, y, z), quat.setFromEuler(euler.set(0, 0, turn)), i % 2 ? narrow : wide);
      mesh.setMatrixAt(i, mat4);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  let shown = wheelAngle();
  let sunk = 0;
  let whipV = 0;
  let clock = 0;
  /** How loose the chain is. It follows the job on a soft spring, so it eases out and swings to rest. */
  const drop = { at: 0, v: 0, rock: 0, rockV: 0, shown: 0 };
  place(CHAIN_DIR * shown * b.r, 0);
  mesh.onBeforeRender = () => {
    const now = wheelAngle();
    const goal = (mesh.userData.hang as number | undefined) ?? 0;
    const t = performance.now() / 1000;
    const dt = Math.min(0.04, t - clock);
    clock = t;
    /* A moving axle flings the loose run, and it rings for a moment afterwards. */
    whipV += slack.kick * 7 - (whip * 900 + whipV * 7) * dt;
    slack.kick = 0;
    whip = clamp(whip + whipV * dt, -0.03, 0.03);
    if (Math.abs(whip) < 0.0002 && Math.abs(whipV) < 0.01) whip = whipV = 0;
    /* A chain that arrives already loose, or a view that was paused, starts where it should be. */
    if (Math.abs(goal - drop.at) > 0.6 && !drop.v) drop.at = goal;
    for (let k = 0; k < 4; k++) {
      const h = dt / 4;
      drop.v += ((goal - drop.at) * 130 - drop.v * 13) * h;
      drop.at += drop.v * h;
      drop.rockV += (drop.v * 1.1 - drop.rock * 60 - drop.rockV * 3.2) * h;
      drop.rock += drop.rockV * h;
    }
    if (Math.abs(goal - drop.at) + Math.abs(drop.v) + Math.abs(drop.rock) + Math.abs(drop.rockV) < 0.004) (drop.at = goal), (drop.v = drop.rock = drop.rockV = 0);
    const off = Math.max(0, drop.at);
    const key = off + drop.rock * 3;
    if (now === shown && slack.sink === sunk && whip === 0 && sag === slack.rest && rested === slack.rest && key === drop.shown) return;
    rested = slack.rest;
    /* The chain hangs loosest with the wheel at rest and pulls tight as the suspension sinks. */
    const spin = Math.min(1, Math.abs(now - shown) * 3);
    if (slack.x !== b.x || slack.y !== b.y) {
      b = { x: slack.x, y: slack.y, r: rear.r };
      path = chainPath(a, b);
      ({ total, lower, upper } = path);
      loose = {};
    }
    sunk = slack.sink;
    sag = slack.rest - Math.min(slack.rest * 0.75, sunk * 0.14) + whip + spin * 0.0025 * Math.sin(t * 46);
    shown = now;
    drop.shown = key;
    place(CHAIN_DIR * now * b.r, off, drop.rock * Math.min(1, off * 2));
  };
  root.add(mesh);
}

/** The right pedal rests forward and down, on a 165 mm arm. */
const PEDAL_AT = -0.75;
const PEDAL_ARM = 0.165;

/** Crank set for a hub-motor build: chainring, spindle, two arms and pedals. */
function buildCrank(
  T: Three,
  target: UltraBeeTarget,
  bb: { x: number; y: number },
  z: number,
  mRing: THREE.Material,
  mArm: THREE.Material,
  root: THREE.Object3D,
  pedalAt: (side: number, at: [number, number, number]) => THREE.Object3D,
): THREE.Group {
  const g = new T.Group();
  g.name = "ub_crank";
  g.userData.placed = true;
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
    const ang = side > 0 ? PEDAL_AT : Math.PI + PEDAL_AT;
    const zc = side * 0.125;
    const arm = rbox(T, target, g, 0.165, 0.028, 0.016, mArm, bb.x + Math.cos(ang) * 0.0825, bb.y + Math.sin(ang) * 0.0825, zc);
    arm.rotation.z = ang;
    const pedX = bb.x + Math.cos(ang) * 0.165;
    const pedY = bb.y + Math.sin(ang) * 0.165;
    g.add(pedalAt(side, [pedX, pedY, zc + side * 0.028]));
  }
  root.add(g);
  return g;
}
