/**
 * Ride Your Setup - the small, pure model behind the ride prototype.
 *
 * Everything here comes from the build lab's own `planBuild(choices)` output: the
 * estimated top speed, the launch torque at the wheel, peak power and the parts
 * weight. The ride only turns those into a speed and an acceleration so two
 * different builds feel different from a stop and at speed. It is a simulation
 * prototype, not a prediction of real-world performance.
 */
import { PRESSURE, TUNE_STOCK, type Tune } from "../data/tunes";
import { brakeOf, rearShockOf } from "../data/cosmetics";
import { chassisOf, type ChassisRide } from "../data/chassis";
import { suspensions, treadOf, type TireTreadChoice } from "../data/builds";
import { motorName } from "../lib/partLabels";
import { planBuild, type BuildChoices, type BuildPlan } from "../lib/buildModel";

export interface RideSpec {
  /** Stable key for the current build, useful for tests and HUD keys. */
  configKey: string;
  /** Lab-estimated top speed, mph. */
  topSpeedMph: number;
  /** Same figure in metres per second. */
  topSpeedMps: number;
  /** Launch acceleration at full throttle from rest, m/s². */
  accelMps2: number;
  launchTorqueNm: number;
  peakPowerW: number;
  /** Rider + parts weight used for the acceleration figure, lb. */
  weightLb: number;
  partsWeightLb: number;
  motorLabel: string;
  controllerLabel: string;
  packLabel: string;
  /** One-line build summary for the HUD. */
  summary: string;
  suspension?: SuspensionFeel;
  /** Battery range at cruise, metres. */
  rangeM: number;
  /** Stopping force of the brakes picked in the build lab, 1 = stock. */
  brakePower?: number;
  /** What the frame picked does. Speed, brakes, lean and landings are already in the figures above. */
  frame?: ChassisRide;
  /** What the tire tread does on dry road, wet road and loose ground. */
  tread?: TireTreadChoice["grip"];
  /** Motor braking off the throttle, 0..1, and seconds from opening it to full power. */
  regen?: number;
  ramp?: number;
}

export interface RideInput {
  /** 0..1 */
  throttle: number;
  /** 0..1 */
  brake: number;
  /** -1 (left) .. 1 (right) */
  steer: number;
}

export interface RideState {
  speedMps: number;
  /** World position of the bike between its wheels, metres. */
  x: number;
  z: number;
  /** World heading, radians. Forward is (sin yaw, 0, -cos yaw). */
  yaw: number;
  /** Steering-bar angle relative to the frame, radians. */
  headingRad: number;
  /** Visual lean, radians. */
  leanRad: number;
  /** Distance ridden, metres (odometer). */
  distanceM: number;
  /** Progressive brake bite, 0 (cold) .. 1 (full bite after about 0.4 s of braking). */
  brakeBuild: number;
  /** How hot the rotors are, 0 (cold) .. 1 (as hot as they get). Hot brakes stop the bike less. */
  brakeHeat: number;
  /** The rear rotor, 0..1. `brakeHeat` is the front one. */
  rearHeat?: number;
  /** Off-throttle slowdown blend, 0..1, eased so releasing the throttle never snaps. */
  coastBlend: number;
  /** Cornering slide, signed radians (same sign as steer): the rear steps out this far
   *  from the travel direction while the tyres are over their grip. 0 = full grip. It
   *  always recovers on its own as the brake eases or the bars straighten; it never
   *  drops the bike. */
  slideRad: number;
  /** Share of full throttle let in so far, for a soft start. */
  open?: number;
}

/* ------------------------------------------------------------------ brake setups */

export type BrakeSetup = "balanced" | "front" | "rear";

export interface BrakeProfile {
  id: BrakeSetup;
  label: string;
  blurb: string;
  /** Share of brake force on the front and rear wheel (0..1, the pair sums to 1). */
  frontShare: number;
  rearShare: number;
  /** Overall brake strength multiplier on the deceleration. */
  strength: number;
  /** How readily the rear steps out under a hard, leaned brake (slide factor). */
  slide: number;
  /** How easily a hard brake lifts the rear (stoppie factor). */
  stoppie: number;
}

export const BRAKE_SETUP_ORDER: BrakeSetup[] = ["balanced", "front", "rear"];

export const BRAKE_SETUPS: Record<BrakeSetup, BrakeProfile> = {
  balanced: {
    id: "balanced",
    label: "Balanced · front + rear",
    blurb: "Front and rear share the brake force. Predictable in a straight line and in a corner.",
    frontShare: 0.62,
    rearShare: 0.38,
    strength: 1.0,
    slide: 1.0,
    stoppie: 1.0,
  },
  front: {
    id: "front",
    label: "Front-biased",
    blurb: "Strong front bite: shortest stops and easy stoppies. The light rear steps out sooner under a hard brake in a corner, but it hooks up again as you ease off.",
    frontShare: 0.85,
    rearShare: 0.15,
    strength: 1.14,
    slide: 1.25,
    stoppie: 1.25,
  },
  rear: {
    id: "rear",
    label: "Rear-biased",
    blurb: "Softer front bite: stable in corners and harder to slide, but longer stops and weak stoppies.",
    frontShare: 0.35,
    rearShare: 0.65,
    strength: 0.84,
    slide: 0.55,
    stoppie: 0.4,
  },
};

/** Peak brake deceleration at full bite, m/s² (before the setup strength factor). */
export const BRAKE_PEAK_MPS2 = 10.5;
/** Force lost with the rotors as hot as they get. They glow first, which is the warning, and fade later. */
export const BRAKE_FADE = 0.62;
export const BRAKE_GLOW = 0.45;
export const BRAKE_FADES = 0.62;
/**
 * Speed scrubbed off, in m²/s², that takes stock brakes most of the way to red hot. A stop costs
 * half its speed squared, so this has to suit a 100 mph build: ordinary riding only ever warms them.
 */
const BRAKE_SOAK = 3000;
/** Share of the heat shed each second: standing still, and extra for each m/s of moving air. */
const BRAKE_COOL = { still: 0.013, air: 0.0004 };
/** How much of its usual stop the bike gets from the rear brake with the front wheel in the air. */
const REAR_ALONE = 1.7;
/** Heat a second of burnout puts in the rear brake, which is what holds the bike. */
export const BURNOUT_HEAT = 0.11;
export const burnHeat = (heat: number, dt: number): number => heat + (1 - heat) * BURNOUT_HEAT * dt;
/** Stopping force left at this heat, 1 = all of it. */
export const brakeFade = (heat: number, most = BRAKE_FADE): number => {
  /* They start going soft as they glow, and most of the bite is gone well before the top of the gauge. */
  const k = clamp((heat - BRAKE_GLOW) / (0.85 - BRAKE_GLOW), 0, 1);
  return 1 - most * k * k * (3 - 2 * k);
};
/** A game figure for the gauge, scaled so steel starts to glow about where it really does. */
export const brakeTempF = (heat: number): number => Math.round((70 + heat * 1700) / 10) * 10;

/** Immediate share of the brake force before the bite builds up (progressive pedal/lever). */
export const BRAKE_INITIAL_SHARE = 0.28;

/* Cornering slide: the tyres hold this much "lean load" (lean times brake/throttle load)
   before the rear starts to step out. Load is lean angle in radians scaled by load factors,
   so a straight-line stop (lean 0) or a gentle unbraked turn never slides. */
export const SLIDE_GRIP = 0.42;
/** Load of a tire leaned as far as its tread goes. */
const LEAN_LOAD = 0.56;
export const SLIDE_MAX_RAD = 0.5;
/** Slide build-up and recovery rates, 1/s. It steps out progressively and hooks up faster. */
export const SLIDE_BUILD_RATE = 1.8;
export const SLIDE_RECOVER_RATE = 2.4;
/** How far a locked rear wheel can swing round, radians, and how fast it goes, 1/s. */
export const LOCK_MAX_RAD = 1.05;
export const LOCK_SWING_RATE = 2.6;
/** Share of the slide angle that turns into a new direction when the tyre grips again. */
export const SLIDE_HOOK = 0.55;
/** How fast a braked slide turns the bike's path, in 1/s per radian of slide. */
const SLIDE_TURN = 1.5;
const SLIDE_TURN_LOOSE = 2.0;
/** Extra deceleration from a sliding rear tyre, m/s² per radian of slide. No speed gain. */
export const SLIDE_SCRUB_MPS2 = 2.2;

export const LB_TO_KG = 0.45359237;
export const IN_TO_M = 0.0254;
export const MPH_TO_MPS = 0.44704;
/** Half the road width the bike may use, metres. */
export const ROAD_HALF_WIDTH_M = 4.2;
/**
 * How far the bike may drift from the centre line, metres. The paved road is
 * 4.8 m either side and the sidewalk runs to 7 m; beyond that the wheel is on
 * the verge and the buildings start at ~8.2 m, which is where a crash lives.
 */
export const LANE_LIMIT_M = 8.6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * What the fork, shock and suspension tune do in the ride. A game setting, not a measured figure:
 * more travel and a better setup forgive harder landings, keep more speed over them and hold
 * a tighter line on dirt. The 80 mm stock fork is the baseline.
 */
export interface SuspensionFeel {
  /** Visible travel front and rear, metres. */
  front: number;
  rear: number;
  /** Multiplies the hardest landing the bike survives. */
  landing: number;
  /** Share of a landing's speed loss that is soaked up, 0..1. */
  soak: number;
  /** Multiplies how fast the bike turns on dirt. */
  hold: number;
  /** Spring rate and damping of the visible movement. */
  spring: number;
  damping: number;
}

export function suspensionFeel(choices: BuildChoices): SuspensionFeel {
  const fork = suspensions.find((q) => q.id === choices.suspId) ?? suspensions[1];
  /* Clicks either side of the middle, -1..1. */
  const t = choices.tune ?? TUNE_STOCK;
  const [preload, comp, rebound] = [t.preload, t.compression, t.rebound].map((n) => (n - 10) / 10);
  const shock = rearShockOf(choices.rearShockId);
  const frame = chassisOf(choices.chassisId).ride;
  const travel = fork.travelMm / 200;
  const both = fork.rearMm > 0 ? 0.08 : 0;
  return {
    /* Drawn a little longer than the real travel, so a squeeze reads from the chase camera. */
    front: fork.travelMm > 0 ? Math.min(0.19, 0.11 + fork.travelMm / 2200) : 0,
    /* The model always has a rear shock, so it always moves a little. */
    rear: (fork.rearMm > 0 ? 0.16 : fork.travelMm > 0 ? 0.11 : 0.05) * shock.travel,
    landing: (0.88 + travel * 0.3 + both + preload * 0.1 + Math.max(0, rebound) * 0.05 + shock.landing) * frame.landing,
    soak: clamp(0.1 + travel * 0.45 + both - comp * 0.16 - preload * 0.06 + rebound * 0.05 + shock.soak + frame.soak, 0, 0.95),
    hold: 1 + (travel - 0.4) * 0.1 + both * 0.4 + comp * 0.07 + shock.hold,
    spring: 150 * 0.62 * (1 + preload * 0.3 + comp * 0.3),
    damping: 13 * 0.8 * (1 + rebound * 0.5 + comp * 0.2),
  };
}

/** Speed lost to one landing, metres per second. */
export const landingScrub = (impact: number, feel: SuspensionFeel | undefined): number =>
  Math.max(0, impact - 3) * 0.16 * (1 - (feel?.soak ?? 0.3));

/** One end of the bike: `x` is the share of its travel used, 0..1. */
export interface Shock {
  x: number;
  v: number;
}

/** One step of a fork or shock towards `load`, with an optional hit from the ground. */
export function stepShock(shock: Shock, load: number, hit: number, feel: SuspensionFeel, dt: number): Shock {
  let { x, v } = shock;
  v += hit;
  const n = Math.max(1, Math.ceil(dt * 240));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    v += ((load - x) * feel.spring - v * feel.damping) * h;
    x += v * h;
  }
  if (x < 0) return { x: 0, v: Math.max(0, v) };
  if (x > 1) return { x: 1, v: Math.min(0, v) };
  return { x, v };
}

/** A tread's grip on this frame: how far it leans, how quickly it turns and how well it holds. */
function onFrame(grip: TireTreadChoice["grip"], frame: ChassisRide): TireTreadChoice["grip"] {
  const on = (g: TireTreadChoice["grip"]["dry"]) => ({ ...g, lean: Math.round(g.lean * frame.lean), turn: g.turn * frame.turn, hold: g.hold * frame.steady });
  return { dry: on(grip.dry), wet: on(grip.wet), loose: on(grip.loose) };
}

/** Grip on loose and wet ground at this tire pressure, against stock. */
export const softGrip = (psi: number): number => clamp(1 - (psi - PRESSURE.refPsi) * 0.005, 0.85, 1.05);

/** What the handlebar height does to how far the bike leans and how fast it turns. 1 is stock. */
export const barLean = (mm: number): number => 1 + mm * 0.001;
export const barTurn = (mm: number): number => 1 + mm * 0.0018;

/** Softer tires grip loose and wet ground better, firm suspension turns quicker on a dry road, and
    a taller bar gives more leverage everywhere. */
function tunedGrip(grip: TireTreadChoice["grip"], tune: Tune): TireTreadChoice["grip"] {
  const soft = softGrip(tune.psi);
  const firm = 1 + (tune.compression - 10) * 0.004;
  const on = (g: TireTreadChoice["grip"]["dry"], turn: number, hold: number) => ({ ...g, lean: Math.round(g.lean * barLean(tune.barMm)), turn: g.turn * turn * barTurn(tune.barMm), hold: g.hold * hold });
  return { dry: on(grip.dry, firm, 1), wet: on(grip.wet, soft, soft), loose: on(grip.loose, soft, soft) };
}

export function rideSpecFromPlan(plan: BuildPlan, choices: BuildChoices): RideSpec {
  const frame = chassisOf(choices.chassisId).ride;
  const topSpeedMph = Math.max(5, plan.top.topMph * frame.top);
  const topSpeedMps = topSpeedMph * MPH_TO_MPS;
  const weightLb = Math.max(60, plan.setup.weightLb);
  const tune = choices.tune ?? TUNE_STOCK;
  const massKg = weightLb * LB_TO_KG;
  const wheelRadiusM = Math.max(0.18, (plan.wheel.tireDiameterIn * IN_TO_M) / 2);

  /* Force at the contact patch from the lab's launch torque, capped by what the
     motor's peak power can sustain at a low launch speed. Both figures come from
     the build lab; the 0.55 factor keeps the launch feeling like a hub motor
     rather than a dragster. */
  const torqueAccel = plan.top.launchTorqueNm / wheelRadiusM / massKg;
  const powerAccel = (plan.top.peakPowerW * 0.55) / massKg / Math.max(2.5, topSpeedMps * 0.35);
  const accelMps2 = clamp(Math.min(torqueAccel, powerAccel), 0.8, 9.5) * frame.pull;

  const motorLabel = motorName(plan.kit);
  const controllerLabel = `${plan.ctrl.batteryAmps} A controller`;
  const packLabel = `${plan.pack.volts}V ${plan.pack.ampHours.toFixed(1)}Ah pack`;

  return {
    brakePower: brakeOf(choices.brakeId).power * frame.brake,
    tread: tunedGrip(onFrame(treadOf(choices.treadId).grip, frame), tune),
    frame,
    rangeM: Math.max(800, plan.cruise.rangeMiles * 1609.34),
    suspension: suspensionFeel(choices),
    regen: tune.regen / 100,
    ramp: tune.ramp,
    configKey: [
      choices.motorId,
      choices.controllerId,
      choices.series,
      choices.ampHours,
      choices.wheelId,
      choices.weightLb,
      chassisOf(choices.chassisId).id,
      JSON.stringify([choices.tune, choices.mods]),
    ].join("|"),
    topSpeedMph,
    topSpeedMps,
    accelMps2,
    launchTorqueNm: plan.top.launchTorqueNm,
    peakPowerW: plan.top.peakPowerW,
    weightLb,
    partsWeightLb: plan.partsWeightLb,
    motorLabel,
    controllerLabel,
    packLabel,
    summary: `${motorLabel} · ${controllerLabel} · ${packLabel}`,
  };
}

export function rideSpec(choices: BuildChoices): RideSpec {
  return rideSpecFromPlan(planBuild(choices), choices);
}

export function createRideState(x = 0, z = 0, yaw = 0): RideState {
  return { speedMps: 0, x, z, yaw, headingRad: 0, leanRad: 0, distanceM: 0, brakeBuild: 0, brakeHeat: 0, rearHeat: 0, coastBlend: 0, slideRad: 0 };
}

/**
 * How far the steering is over, from a button that is only on or off. A tap is a nudge; held, the
 * bike keeps leaning further until the tire has no more to give. The faster it goes the longer that
 * takes, and letting go or steering back the other way always answers quickly.
 */
export function easeSteer(now: number, want: number, speedMps: number, dt: number): number {
  const step = (to: number, rate: number) => now + clamp(to - now, -rate * dt, rate * dt);
  if (now * want < 0) return step(0, 4.5);
  /* Let go of a small nudge and it eases off, so quick taps run together instead of twitching the bike. */
  if (want === 0) return step(0, 1.2 + 4.1 * Math.min(1, Math.abs(now) / 0.7));
  if (Math.abs(now) < STEER_NUDGE) return step(want * STEER_NUDGE, 3);
  return step(want, (1 - STEER_NUDGE) / (0.25 + 0.65 * Math.min(1, speedMps / 13)));
}
/** The share of the motor's pull that a tire with this much hold puts down. */
export const pullOf = (hold: number): number => 1 - Math.max(0, 1 - hold) * 0.55;
/** What a tap gets at once, as a share of full steering. */
const STEER_NUDGE = 0.22;

/**
 * One physics step for free roam. Pure, so the same inputs always give the same ride and
 * the model can be checked without a browser.
 *
 * Steering turns the heading at a speed-sensitive rate: no turning at a standstill and
 * full authority above ~4 m/s. The forward direction is (sin yaw, 0, -cos yaw), matching
 * three.js rotation.y = -yaw.
 */
/** What the tyres are on. `loose` is dirt, sand or grass. */
export interface Grip {
  loose?: boolean;
  /** Share of the grip lost to what is stuck to the tread, see tireGrime.ts. */
  dirty?: number;
  /** Rain on the road. Loose ground is loose either way. */
  wet?: boolean;
  grounded?: boolean;
  /** Hanging off to drag a peg, 0..1: the bike comes round a little tighter. */
  tuck?: number;
  /** Sideways grip in m/s². Leave out for easy handling with no limit. */
  sideMps2?: number;
  /** Brakes on this course: how many times quicker they heat up, and the bite lost once they fade. */
  brakes?: { heat: number; fade: number };
  /** Only one wheel is on the ground, so only that brake does anything. */
  only?: "front" | "rear";
  /** On a narrow road the back stays closer to in line under the brakes. */
  steady?: boolean;
}

export function stepRide(
  state: RideState,
  input: RideInput,
  specIn: RideSpec,
  dtRaw: number,
  brakeSetup: BrakeSetup = "balanced",
  grip: Grip = {},
): RideState {
  const dt = clamp(dtRaw, 0, 0.05);
  if (dt === 0) return state;
  const off = grip.loose ? (specIn.frame?.dirt ?? 1) : 1;
  const spec = off === 1 ? specIn : { ...specIn, topSpeedMps: specIn.topSpeedMps * off, accelMps2: specIn.accelMps2 * off };
  const asked = clamp(input.throttle, 0, 1);
  /* A soft start lets the power in over a moment. */
  const ramp = spec.ramp ?? 0;
  const throttle = ramp > 0 ? Math.min(asked, (state.open ?? 0) + dt / ramp) : asked;
  const brake = clamp(input.brake, 0, 1);
  const steer = clamp(input.steer, -1, 1);
  const profile = BRAKE_SETUPS[brakeSetup] ?? BRAKE_SETUPS.balanced;

  const rubber = spec.tread?.[grip.loose ? "loose" : grip.wet ? "wet" : "dry"] ?? { lean: 30, turn: 1, hold: 1 };
  /* Dirt, mud or water stuck to the tread takes some of all three. */
  const clean = 1 - clamp(grip.dirty ?? 0, 0, 0.5);
  const tire = clean < 1 ? { lean: rubber.lean * (1 - (1 - clean) * 0.6), turn: rubber.turn * (1 - (1 - clean) * 0.5), hold: rubber.hold * clean } : rubber;

  const v = state.speedMps;
  const ratio = clamp(v / spec.topSpeedMps, 0, 1);

  /* Progressive brake: the first touch gives a light bite, full force arrives after
     about 0.4 s of holding the brake, and it fades quickly when released. */
  const holding = brake > 0.02;
  const brakeBuild = holding
    ? Math.min(1, (state.brakeBuild ?? 0) + dt * 2.6)
    : Math.max(0, (state.brakeBuild ?? 0) - dt * 5);
  const squeeze = brake * (BRAKE_INITIAL_SHARE + (1 - BRAKE_INITIAL_SHARE) * brakeBuild) * profile.strength * (spec.brakePower ?? 1);
  /* Each end does its share, and loses its own bite as it gets hot. The rear alone stops the bike less. */
  const share = grip.only === "front" ? 1 : grip.only === "rear" ? 0 : profile.frontShare;
  const hotF = state.brakeHeat ?? 0;
  const hotR = state.rearHeat ?? 0;
  const biteF = squeeze * share * brakeFade(hotF, grip.brakes?.fade);
  const biteR = squeeze * (1 - share) * brakeFade(hotR, grip.brakes?.fade) * (grip.only === "rear" ? REAR_ALONE : 1);
  const bite = biteF + biteR;

  /* Off-throttle slowdown: stronger than plain drag, distinct from braking (no brake
     light, much softer than the brakes), eased in so a throttle release never snaps. */
  const coastTarget = asked < 0.05 && brake <= 0.02 ? 1 : 0;
  const coastBlend = (state.coastBlend ?? 0) + (coastTarget - (state.coastBlend ?? 0)) * Math.min(1, dt * 6);
  const coastDecel = coastBlend * (1.1 + 0.055 * v) * (1 + (spec.regen ?? 0) * 1.4);

  /* Drive tapers to zero at the top speed. The drag term is added back into full
     throttle so the bike actually reaches the set top speed (including a sandbox
     override up to 200 mph), while coasting still slows down by drag. */
  const drag = 0.12 + 0.0018 * v * v;
  /* A tire that cannot hold the ground wastes some of the pull. */
  const drive = pullOf(Math.min(Math.max(1, tire.hold), tire.hold + ramp * 0.12));
  let accel = throttle * (spec.accelMps2 * drive * (1 - Math.pow(ratio, 4)) + drag) - drag - coastDecel;
  /* A tyre sliding sideways, and any tyre on sand, stops the bike less than one that grips. */
  const skate = (1 - Math.min(0.38, Math.abs(state.slideRad ?? 0) * 0.5) - (grip.loose ? 0.18 : 0)) * tire.hold;
  if (bite > 0) accel -= bite * BRAKE_PEAK_MPS2 * skate;
  /* Every bit of speed the brakes take off turns into heat. Bigger brakes soak up more of it,
     moving air carries it away, and the hotter they are the faster they shed it. */
  const soak = (BRAKE_SOAK / (grip.brakes?.heat ?? 1)) * (spec.brakePower ?? 1);
  const warm = (hot: number, part: number, size: number) => {
    const work = grip.grounded === false ? 0 : Math.min(part * BRAKE_PEAK_MPS2 * skate * dt, v) * v;
    return clamp(hot + (1 - hot) * (1 - Math.exp(-work / (soak * size))) - hot * (BRAKE_COOL.still + BRAKE_COOL.air * v) * dt, 0, 1);
  };
  /* The rotors are sized for an even bike: ask one end for more than its share and it heats up quicker. */
  const brakeHeat = warm(hotF, biteF, BRAKE_SETUPS.balanced.frontShare);
  const rearHeat = warm(hotR, biteR, BRAKE_SETUPS.balanced.rearShare);
  let speed = Math.max(0, v + accel * dt);
  /* Riding off the pavement onto slower ground eases the speed down instead of cutting it. */
  if (speed > spec.topSpeedMps) speed = off < 1 ? Math.max(spec.topSpeedMps, Math.min(speed, v - 2 * dt)) : spec.topSpeedMps;

  const authority = clamp(speed / 4, 0, 1);
  /* Turn rate eases in with speed and tightens slightly at low speed, like a real bike. */
  const easy = (2.1 / (1 + speed * 0.035)) * (grip.loose ? (spec.suspension?.hold ?? 1) : 1) * tire.turn * (1 + 0.15 * (grip.tuck ?? 0));
  /* Where the tyres' real limit counts, a corner taken too fast runs wide. */
  const turnRate = grip.sideMps2 ? Math.min(easy, (grip.sideMps2 * tire.turn) / Math.max(1, speed)) : easy;
  /* Brake with the back stepped out and the bike goes where it is pointing, not where it was
     going: the further round it is, the harder it turns, and dirt lets it come round faster. */
  const swinging = grip.grounded !== false && brake > 0.3 && Math.abs(state.slideRad ?? 0) > 0.08 && speed > 2;
  const bend = swinging ? (state.slideRad ?? 0) * (grip.loose ? SLIDE_TURN_LOOSE : SLIDE_TURN) * brake / (1 + speed * 0.035) : 0;
  const yaw = state.yaw + (steer * turnRate * authority + bend) * dt;
  const fx = Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const x = state.x + fx * speed * dt;
  const z = state.z + fz * speed * dt;
  /* Lean comes from speed: a small tip at a jog, a proper lean at road speed. */
  const fullLean = (tire.lean * Math.PI) / 180;
  const leanTarget = -steer * authority * (0.43 + 0.57 * Math.min(1, speed / 12)) * fullLean;
  const lean = state.leanRad + (leanTarget - state.leanRad) * Math.min(1, dt * 8);

  /* Locked rear wheel: a hard brake stops the rear tyre turning, so it has no side grip left.
     Steer and the back swings round while the bike keeps sliding the way it was going. */
  const locked = grip.grounded !== false && brake > 0.6 && throttle < 0.5 && speed > 3;
  const loose = (grip.loose ? 1 : 0.72) * (grip.steady ? 0.4 : 1) * clamp(2 - tire.hold, 0.8, 1.35);

  /* Cornering slide: the rear steps out when the tyres are loaded past their grip in a
     lean. Brake input loads the front (more for a front-biased setup), throttle loads
     the rear, and speed brings the load in. The slide grows progressively, caps at
     SLIDE_MAX_RAD, scrubs a little speed (never adds any) and recovers on its own as
     soon as the load drops. It never crashes the bike. */
  const speedLoad = clamp((speed - 2) / 6, 0, 1);
  const gripLoad = brake * (0.45 + 0.5 * profile.frontShare) + throttle * 0.3 * (1 - brake);
  const leanLoad = (Math.abs(lean) / fullLean) * LEAN_LOAD * (1 + gripLoad) * speedLoad;
  /* The extra lean a smoother tread allows is not what makes it slide. Poor grip is. */
  const over = leanLoad - SLIDE_GRIP * tire.hold;
  const prevSlide = state.slideRad ?? 0;
  const leaned = over > 0 ? -Math.sign(lean || -steer) * Math.min(SLIDE_MAX_RAD, over * 1.6 * profile.slide) * (grip.steady ? 0.4 : 1) : 0;
  /* With the wheel locked a slide only comes back by countersteering or letting go. */
  const slideTarget = locked
    ? steer !== 0
      ? steer * LOCK_MAX_RAD * loose * (0.7 + 0.3 * profile.slide)
      : prevSlide * 0.9
    : leaned;
  const slideRate = locked ? LOCK_SWING_RATE : Math.abs(slideTarget) > Math.abs(prevSlide) ? SLIDE_BUILD_RATE : SLIDE_RECOVER_RATE;
  const slideRad = prevSlide + (slideTarget - prevSlide) * Math.min(1, dt * slideRate);
  /* A sliding rear tyre scrubs speed: it is a way to take a corner, not a boost. */
  const scrub = Math.abs(slideRad) * SLIDE_SCRUB_MPS2;
  /* As the tyre hooks up again the bike drives off the way it is pointing: that is how a
     brake slide squares off a corner. */
  const hook = !locked && Math.abs(slideRad) < Math.abs(prevSlide) ? (prevSlide - slideRad) * SLIDE_HOOK : 0;
  speed = Math.max(0, speed - scrub * dt);
  /* The bike points further into the turn while the rear is out (the travel direction
     yaw above is unchanged), so the player sees the tail step out and come back. */
  const heading = state.headingRad + (steer * 0.34 * authority + slideRad * 1.15 - state.headingRad) * Math.min(1, dt * 7);

  return {
    speedMps: speed,
    x,
    z,
    yaw: yaw + hook,
    headingRad: heading,
    leanRad: lean,
    distanceM: state.distanceM + speed * dt,
    brakeBuild,
    brakeHeat,
    rearHeat,
    coastBlend,
    slideRad,
    open: throttle,
  };
}

export function mphOf(speedMps: number): number {
  return speedMps / MPH_TO_MPS;
}

/* ------------------------------------------------------------------ vertical / terrain */

/** Height above the ground and vertical speed. Pure and frame-rate independent. */
export interface VerticalState {
  y: number;
  /** Climb speed of the ground while rolling, or true vertical speed while airborne. */
  vy: number;
  grounded: boolean;
}

export function createVerticalState(y = 0): VerticalState {
  return { y, vy: 0, grounded: true };
}

const GRAVITY = 14;
const LANDING_MIN_IMPACT = 1.6;
/** A fall this hard ends the ride, whatever the angle. */
export const LANDING_CRASH_MPS = 14.5;
/** Rise over WALL_REACH that no tyre can roll up: a wall, not a slope. */
const WALL_REACH = 0.45;
const WALL_RISE = 0.5;

export type HeightAt = (x: number, z: number) => number;

/**
 * One vertical step onto ground at `groundY`, whose own climb speed is `groundVy`.
 *
 * The bike leaves the ground whenever the ground falls away faster than a free fall would:
 * over a ramp lip, but also over the crown of a rounded bump taken fast enough.
 */
export function stepVertical(
  state: VerticalState,
  groundY: number,
  dt: number,
  speedMps = 0,
  groundVy = 0,
  /** Suspension keeps the tyres down until the ground drops away faster than this, m/s. */
  hug = 0,
): { state: VerticalState; landing: number } {
  if (dt <= 0) return { state, landing: 0 };
  if (state.grounded) {
    const fallY = state.y + state.vy * dt - 0.5 * GRAVITY * dt * dt;
    const drop = state.y - groundY;
    /* Curbs and seams are steps, not launches: with no climb speed, small drops just roll. */
    const rolls = (state.vy < 0.3 && drop < 0.22) || (hug > 0 && state.vy - groundVy < hug);
    if (groundY < fallY - 1e-4 && !rolls && speedMps > 2) {
      return { state: { y: fallY, vy: state.vy - GRAVITY * dt, grounded: false }, landing: 0 };
    }
    /* Never faster than the bike could climb a one-in-one slope, so a curb adds no kick. */
    const cap = Math.max(0, speedMps);
    const vy = Math.abs(groundVy) > cap ? 0 : groundVy;
    return { state: { y: groundY, vy, grounded: true }, landing: 0 };
  }
  const vy = state.vy - GRAVITY * dt;
  const y = state.y + vy * dt;
  if (y > groundY) return { state: { y, vy, grounded: false }, landing: 0 };
  /* Coming down onto a down slope is a soft landing; onto the flat it is a hard one. */
  const slopeVy = Math.abs(groundVy) > speedMps ? 0 : groundVy;
  const impact = slopeVy - vy;
  return {
    state: { y: groundY, vy: slopeVy, grounded: true },
    landing: impact > LANDING_MIN_IMPACT ? impact : 0,
  };
}

/** On a raised road the suspension follows the crest of a ramp, so getting on at speed never throws the bike. */
export const deckHug = (speedMps: number): number => Math.max(2.2, speedMps * 0.09);

/**
 * Carry the bike along the ground from one point to the next. Walked in short slices so a lip
 * throws the bike the same at 30 and 60 frames a second.
 */
export function rideGround(
  from: { x: number; z: number },
  to: { x: number; z: number },
  vert: VerticalState,
  height: HeightAt,
  dt: number,
  speedMps: number,
  hug = 0,
): { state: VerticalState; landing: number } {
  if (dt <= 0) return { state: vert, landing: 0 };
  /* Short enough steps, in time and in distance, that a curb at speed still reads as a step and not a ramp. */
  const slices = Math.max(1, Math.round(dt * 240), Math.min(40, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.08)));
  const h = dt / slices;
  let state = vert;
  let landing = 0;
  let last = height(from.x, from.z);
  for (let i = 1; i <= slices; i++) {
    const t = i / slices;
    const ground = height(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t);
    const r = stepVertical(state, ground, h, speedMps, (ground - last) / h, hug);
    last = ground;
    state = r.state;
    landing = Math.max(landing, r.landing);
  }
  return { state, landing };
}

/**
 * The first face between two points that is too steep to ride up, as a unit normal pointing
 * back at the rider, or null when the way is clear. `y` is the bike's own height.
 */
export function wallAhead(
  from: { x: number; z: number },
  fx: number,
  fz: number,
  distance: number,
  y: number,
  height: HeightAt,
  /** Override the rise and its run: a steeper wall or a gentler one for this call only. */
  reach = WALL_REACH,
  rise = WALL_RISE,
): { nx: number; nz: number } | null {
  for (let d = 0; d <= distance + 1e-6; d += 0.2) {
    const x = from.x + fx * d;
    const z = from.z + fz * d;
    const base = Math.max(height(x, z), y);
    if (height(x + fx * reach, z + fz * reach) - base <= rise) continue;
    const mx = x + fx * reach * 0.5;
    const mz = z + fz * reach * 0.5;
    const gx = height(mx + 0.3, mz) - height(mx - 0.3, mz);
    const gz = height(mx, mz + 0.3) - height(mx, mz - 0.3);
    const l = Math.hypot(gx, gz);
    /* A normal that does not face the rider is a corner artefact: treat it as head-on. */
    if (l < 1e-3 || gx * fx + gz * fz <= 0) return { nx: -fx, nz: -fz };
    return { nx: -gx / l, nz: -gz / l };
  }
  return null;
}

/** What a long grade does to the bike: slower up, quicker down. `grade` is rise over run. */
export function gradeSpec(spec: RideSpec, grade: number): RideSpec {
  const g = Math.max(-0.12, Math.min(0.12, grade));
  const k = g > 0 ? 1 - g * 2 : 1 - g * 1.4;
  return { ...spec, topSpeedMph: spec.topSpeedMph * k, topSpeedMps: spec.topSpeedMps * k, accelMps2: spec.accelMps2 * (1 - g * 2.5) };
}

/** Slope under the wheels along the heading, radians, nose up positive. */
export function groundPitch(x: number, z: number, fx: number, fz: number, height: HeightAt): number {
  const reach = 0.6;
  const here = height(x, z);
  const front = height(x + fx * reach, z + fz * reach) - here;
  const back = here - height(x - fx * reach, z - fz * reach);
  /* At a lip one side is a sheer drop: the bike follows the face it is still on. */
  const rise = Math.abs(front) > 0.55 ? back * 2 : Math.abs(back) > 0.55 ? front * 2 : front + back;
  return clamp(Math.atan2(rise, reach * 2), -0.7, 0.7);
}

/* ------------------------------------------------------------------ tipping in the air */

export interface Tip {
  /** Nose up positive, radians. */
  angle: number;
  rate: number;
}

/**
 * Pitch in the air. Left alone the bike follows its own path, so the nose rises off the lip
 * and drops on the way down. Throttle spins the rear wheel up and lifts the nose; the brake
 * stops the wheel and drops it, as on a real dirt bike.
 */
export function stepTip(tip: Tip, throttle: number, brake: number, vy: number, speedMps: number, dt: number): Tip {
  const path = Math.atan2(vy, Math.max(5, speedMps));
  const target = path * 0.9 + clamp(throttle, 0, 1) * 0.38 - clamp(brake, 0, 1) * 0.95;
  const rate = tip.rate + ((target - tip.angle) * 11 - tip.rate * 4.2) * dt;
  return { angle: tip.angle + rate * dt, rate };
}

/** How a landing ends: the bike's angle is judged against the slope it lands on. */
export function judgeLanding(angle: number, slope: number, impact: number, forgive = 1): "ok" | "nosedive" | "loopout" | "hard" {
  if (impact <= 0) return "ok";
  if (impact > LANDING_CRASH_MPS * forgive) return "hard";
  const off = angle - slope;
  if (off < -0.68) return "nosedive";
  if (off > 0.95) return "loopout";
  return "ok";
}

/* ------------------------------------------------------------------ wheelie balance */

/** Balance point: below it the front wants to drop, above it the bike wants to go over. */
export const WHEELIE_BALANCE = 0.95;
export const WHEELIE_LOOP = 1.22;
/** From here the rear fender is on the road: the red end of the meter. */
export const WHEELIE_SCRAPE = 1.04;
/** Speed a dragging fender costs, metres per second squared. */
export const SCRAPE_DRAG = 1.6;

/**
 * One step of a wheelie. There is no angle that holds itself: full throttle carries the bike
 * past the balance point and over, so the rider has to feather the throttle to stay there.
 * Letting go drops the front quickly, even from past the balance point.
 *
 * `share` is speed over top speed. A wheelie can be held at any speed, but the faster the bike
 * goes the quicker it tips away from the balance point, and the more the wind shakes it.
 */
export function stepWheelie(w: Tip, throttle: number, brake: number, speedMps: number, cap: number, dt: number, share = 0, gust = 0, tippy = 1): Tip {
  const fade = Math.max(0, 1 - speedMps / (12 + cap * 34));
  const fast = clamp((share - 0.35) / 0.55, 0, 1);
  const lift = clamp(throttle, 0, 1) * (0.95 + cap * 0.85) * (0.62 + 0.38 * fade) * (1 + fast * 1.6);
  const weight = 1.75 * (1 - w.angle / WHEELIE_BALANCE) * (1 + fast * 1.6) + gust * fast * 0.9;
  const engineDrag = throttle < 0.2 ? 3.4 : 0;
  /* The fender takes some of the weight, so there is a moment to catch it. It does not stop a loop-out. */
  const prop = Math.max(0, w.angle - WHEELIE_SCRAPE) * 5;
  /* A calm frame answers slower near the balance point, so there is more time to correct. */
  const calm = 1 + (tippy - 1) * clamp((w.angle - 0.35) / 0.3, 0, 1);
  const rate = w.rate + ((lift - prop - weight) * calm - engineDrag - w.rate * 1.3 - clamp(brake, 0, 1) * 7) * dt;
  return { angle: w.angle + rate * dt, rate };
}

/** How hard a double-tap throws the front up. Never nothing, however fast the bike is going. */
export function wheelieKick(cap: number, speedMps: number, share: number): number {
  const lift = Math.max(0.3, 1 - speedMps / (12 + cap * 34));
  const fast = clamp((share - 0.35) / 0.55, 0, 1);
  return (0.75 + cap * 0.55) * (0.4 + 0.6 * lift) * (1 - fast) + 1.62 * fast;
}

/** Drive hard enough to lift the front on its own, metres per second squared. */
const POWER_LIFT_FROM = 6;

/**
 * Power wheelie: how high the front floats when the motor pulls this hard, with no double-tap.
 * It fades as the bike nears its top speed, and it always stays short of the balance point, so
 * holding the throttle in a straight line never throws the rider.
 */
export function powerLift(accelMps2: number, speedMps: number, topSpeedMps: number): number {
  const share = Math.min(1, speedMps / Math.max(1, topSpeedMps));
  if (share >= WHEELIE_TOP_SHARE) return 0;
  const pull = accelMps2 * (1 - share ** 4);
  /* Settles as the bike nears the cut-off, so the front is already low when it lands. */
  const settle = clamp((WHEELIE_TOP_SHARE - share) / 0.22, 0, 1);
  return pull <= POWER_LIFT_FROM ? 0 : 0.72 * (1 - Math.exp(-(pull - POWER_LIFT_FROM) / 9)) * settle;
}

/** Share of top speed where a power wheelie runs out of pull and settles. A double-tap still lifts past it. */
export const WHEELIE_TOP_SHARE = 0.6;

/* ------------------------------------------------------------------ battery */

/** The ride drains the pack this many times faster than the lab's range, so charging matters. */
export const DRAIN_BOOST = 7;
/** An empty pack still limps along at this share of the build. */
export const FLAT_SPEED_MPS = 8 * MPH_TO_MPS;
/** A parked bike refills on its own in this many real seconds. */
export const SELF_CHARGE_S = 900;

/** Battery left after a step, 0..1. Speed and throttle cost range; coasting is nearly free. */
export function drainBattery(charge: number, spec: RideSpec, speedMps: number, throttle: number, dt: number): number {
  /* Motor braking puts a little back, never as much as getting up to speed took. */
  const effort = throttle > 0.05 ? 0.75 + 0.9 * clamp(speedMps / spec.topSpeedMps, 0, 1) ** 2 : 0.08 - 0.35 * (spec.regen ?? 0);
  const metres = Math.max(speedMps, throttle * 3) * dt;
  return clamp(charge - (metres * effort * DRAIN_BOOST) / spec.rangeM, 0, 1);
}

/**
 * How much of its full-charge voltage a pack still has. A lithium cell drops quickly from full,
 * runs nearly level through the middle, then falls away at the end.
 */
export function packVoltage(charge: number): number {
  const at = [[0, 0.72], [0.05, 0.79], [0.1, 0.82], [0.2, 0.85], [0.5, 0.89], [0.8, 0.94], [1, 1]];
  const c = clamp(charge, 0, 1);
  const i = Math.max(1, at.findIndex(([x]) => x >= c));
  const [[x0, y0], [x1, y1]] = [at[i - 1], at[i]];
  return y0 + ((y1 - y0) * (c - x0)) / (x1 - x0);
}
/** Top speed follows the voltage. Pull does too, and the controller backs off over the last fifth to protect the cells. */
export function sagSpec(spec: RideSpec, charge: number): RideSpec {
  const v = packVoltage(charge);
  const back = clamp(0.5 + charge * 2.5, 0.5, 1);
  return { ...spec, topSpeedMps: spec.topSpeedMps * v, topSpeedMph: spec.topSpeedMph * v, accelMps2: spec.accelMps2 * v * back };
}

/** What the bike can still do on an empty pack. */
export const flatSpec = (spec: RideSpec): RideSpec => ({
  ...spec,
  topSpeedMps: Math.min(spec.topSpeedMps, FLAT_SPEED_MPS),
  topSpeedMph: Math.min(spec.topSpeedMph, mphOf(FLAT_SPEED_MPS)),
  accelMps2: Math.min(1.2, spec.accelMps2),
});
