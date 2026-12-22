/**
 * Ride Your Setup - the small, pure model behind the ride prototype.
 *
 * Everything here comes from the build lab's own `planBuild(choices)` output: the
 * estimated top speed, the launch torque at the wheel, peak power and the parts
 * weight. The ride only turns those into a speed and an acceleration so two
 * different builds feel different from a stop and at speed. It is a simulation
 * prototype, not a prediction of real-world performance.
 */
import { brakeOf } from "../data/cosmetics";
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
  /** Stopping force of the brakes picked in the build lab, 1 = stock. */
  brakePower?: number;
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
  /** Off-throttle slowdown blend, 0..1, eased so releasing the throttle never snaps. */
  coastBlend: number;
  /** Cornering slide, signed radians (same sign as steer): the rear steps out this far
   *  from the travel direction while the tyres are over their grip. 0 = full grip. It
   *  always recovers on its own as the brake eases or the bars straighten; it never
   *  drops the bike. */
  slideRad: number;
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
/** Immediate share of the brake force before the bite builds up (progressive pedal/lever). */
export const BRAKE_INITIAL_SHARE = 0.28;

/* Cornering slide: the tyres hold this much "lean load" (lean times brake/throttle load)
   before the rear starts to step out. Load is lean angle in radians scaled by load factors,
   so a straight-line stop (lean 0) or a gentle unbraked turn never slides. */
export const SLIDE_GRIP = 0.42;
export const SLIDE_MAX_RAD = 0.5;
/** Slide build-up and recovery rates, 1/s. It steps out progressively and hooks up faster. */
export const SLIDE_BUILD_RATE = 1.8;
export const SLIDE_RECOVER_RATE = 2.4;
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

export function rideSpecFromPlan(plan: BuildPlan, choices: BuildChoices): RideSpec {
  const topSpeedMph = Math.max(5, plan.top.topMph);
  const topSpeedMps = topSpeedMph * MPH_TO_MPS;
  const weightLb = Math.max(60, choices.weightLb);
  const massKg = weightLb * LB_TO_KG;
  const wheelRadiusM = Math.max(0.18, (plan.wheel.tireDiameterIn * IN_TO_M) / 2);

  /* Force at the contact patch from the lab's launch torque, capped by what the
     motor's peak power can sustain at a low launch speed. Both figures come from
     the build lab; the 0.55 factor keeps the launch feeling like a hub motor
     rather than a dragster. */
  const torqueAccel = plan.top.launchTorqueNm / wheelRadiusM / massKg;
  const powerAccel = (plan.top.peakPowerW * 0.55) / massKg / Math.max(2.5, topSpeedMps * 0.35);
  const accelMps2 = clamp(Math.min(torqueAccel, powerAccel), 0.8, 9.5);

  const motorLabel = `${plan.kit.brand} ${plan.kit.model}`;
  const controllerLabel = `${plan.ctrl.brand} ${plan.ctrl.model}`;
  const packLabel = plan.pack.name ?? `${plan.pack.volts}V ${plan.pack.ampHours.toFixed(1)}Ah`;

  return {
    brakePower: brakeOf(choices.brakeId).power,
    configKey: [
      choices.motorId,
      choices.controllerId,
      choices.series,
      choices.ampHours,
      choices.wheelId,
      choices.weightLb,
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
  return { speedMps: 0, x, z, yaw, headingRad: 0, leanRad: 0, distanceM: 0, brakeBuild: 0, coastBlend: 0, slideRad: 0 };
}

/**
 * One physics step for free roam. Pure, so the same inputs always give the same ride and
 * the model can be checked without a browser.
 *
 * Steering turns the heading at a speed-sensitive rate: no turning at a standstill and
 * full authority above ~4 m/s. The forward direction is (sin yaw, 0, -cos yaw), matching
 * three.js rotation.y = -yaw.
 */
export function stepRide(
  state: RideState,
  input: RideInput,
  spec: RideSpec,
  dtRaw: number,
  brakeSetup: BrakeSetup = "balanced",
): RideState {
  const dt = clamp(dtRaw, 0, 0.05);
  if (dt === 0) return state;
  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const steer = clamp(input.steer, -1, 1);
  const profile = BRAKE_SETUPS[brakeSetup] ?? BRAKE_SETUPS.balanced;

  const v = state.speedMps;
  const ratio = clamp(v / spec.topSpeedMps, 0, 1);

  /* Progressive brake: the first touch gives a light bite, full force arrives after
     about 0.4 s of holding the brake, and it fades quickly when released. */
  const holding = brake > 0.02;
  const brakeBuild = holding
    ? Math.min(1, (state.brakeBuild ?? 0) + dt * 2.6)
    : Math.max(0, (state.brakeBuild ?? 0) - dt * 5);
  const bite = brake * (BRAKE_INITIAL_SHARE + (1 - BRAKE_INITIAL_SHARE) * brakeBuild) * profile.strength * (spec.brakePower ?? 1);

  /* Off-throttle slowdown: stronger than plain drag, distinct from braking (no brake
     light, much softer than the brakes), eased in so a throttle release never snaps. */
  const coastTarget = throttle < 0.05 && brake <= 0.02 ? 1 : 0;
  const coastBlend = (state.coastBlend ?? 0) + (coastTarget - (state.coastBlend ?? 0)) * Math.min(1, dt * 6);
  const coastDecel = coastBlend * (1.1 + 0.055 * v);

  /* Drive tapers to zero at the top speed. The drag term is added back into full
     throttle so the bike actually reaches the set top speed (including a sandbox
     override up to 200 mph), while coasting still slows down by drag. */
  const drag = 0.12 + 0.0018 * v * v;
  let accel = throttle * (spec.accelMps2 * (1 - Math.pow(ratio, 4)) + drag) - drag - coastDecel;
  if (bite > 0) accel -= bite * BRAKE_PEAK_MPS2;
  let speed = Math.max(0, v + accel * dt);
  if (speed > spec.topSpeedMps) speed = spec.topSpeedMps;

  const authority = clamp(speed / 4, 0, 1);
  /* Turn rate eases in with speed and tightens slightly at low speed, like a real bike. */
  const turnRate = 2.1 / (1 + speed * 0.035);
  const yaw = state.yaw + steer * turnRate * authority * dt;
  const fx = Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const x = state.x + fx * speed * dt;
  const z = state.z + fz * speed * dt;
  const leanTarget = -steer * authority * 0.38;
  const lean = state.leanRad + (leanTarget - state.leanRad) * Math.min(1, dt * 8);

  /* Cornering slide: the rear steps out when the tyres are loaded past their grip in a
     lean. Brake input loads the front (more for a front-biased setup), throttle loads
     the rear, and speed brings the load in. The slide grows progressively, caps at
     SLIDE_MAX_RAD, scrubs a little speed (never adds any) and recovers on its own as
     soon as the load drops. It never crashes the bike. */
  const speedLoad = clamp((speed - 2) / 6, 0, 1);
  const gripLoad = brake * (0.45 + 0.5 * profile.frontShare) + throttle * 0.3 * (1 - brake);
  const leanLoad = Math.abs(lean) * (1 + gripLoad) * speedLoad;
  const over = leanLoad - SLIDE_GRIP;
  const slideTarget =
    over > 0 ? -Math.sign(lean || -steer) * Math.min(SLIDE_MAX_RAD, over * 1.6 * profile.slide) : 0;
  const prevSlide = state.slideRad ?? 0;
  const slideRate = Math.abs(slideTarget) > Math.abs(prevSlide) ? SLIDE_BUILD_RATE : SLIDE_RECOVER_RATE;
  const slideRad = prevSlide + (slideTarget - prevSlide) * Math.min(1, dt * slideRate);
  /* A sliding rear tyre scrubs speed: it is a way to take a corner, not a boost. */
  const scrub = Math.abs(slideRad) * SLIDE_SCRUB_MPS2;
  speed = Math.max(0, speed - scrub * dt);
  /* The bike points further into the turn while the rear is out (the travel direction
     yaw above is unchanged), so the player sees the tail step out and come back. */
  const heading = state.headingRad + (steer * 0.34 * authority + slideRad * 1.15 - state.headingRad) * Math.min(1, dt * 7);

  return {
    speedMps: speed,
    x,
    z,
    yaw,
    headingRad: heading,
    leanRad: lean,
    distanceM: state.distanceM + speed * dt,
    brakeBuild,
    coastBlend,
    slideRad,
  };
}

export function mphOf(speedMps: number): number {
  return speedMps / MPH_TO_MPS;
}

/* ------------------------------------------------------------------ vertical / terrain */

/**
 * Vertical state for riding over dirt mounds and sidewalks. The ride sets `y` from
 * `world.heightAt(x, z)` and uses this step so the bike follows the visible mound
 * surface, catches a little air over a crest at speed, and reports a landing impact for
 * the audio/effects layer. Pure and frame-rate independent (dt capped at 50 ms).
 */
export interface VerticalState {
  y: number;
  /** Implied vertical speed while grounded, or true vertical speed while airborne. */
  vy: number;
  grounded: boolean;
}

export function createVerticalState(y = 0): VerticalState {
  return { y, vy: 0, grounded: true };
}

const GRAVITY = 18;
const LANDING_MIN_IMPACT = 1.2;

/**
 * One vertical step. `groundY` is the terrain height under the bike at its new x/z.
 * Returns `landing`: 0 when there is no touchdown, otherwise the impact speed in m/s
 * (above the small threshold so curb steps stay silent).
 */
export function stepVertical(
  state: VerticalState,
  groundY: number,
  dtRaw: number,
  speedMps = 0,
): { state: VerticalState; landing: number } {
  const dt = clamp(dtRaw, 0, 0.05);
  if (dt === 0) return { state, landing: 0 };

  if (state.grounded) {
    const climbVy = (groundY - state.y) / dt;
    const drop = state.y - groundY;
    /* Launch from a real upward slope or ramp lip: while climbing, the stored vertical
       speed is the slope's own climb speed (height change per second). When the ground
       then falls away faster than the arc, carry that speed into the air. No kick is
       invented from speed alone, so flat ground and gentle mounds never launch. Small
       curb steps fail the climb test and steep walls are clamped below. */
    const slopeVy = clamp(climbVy, -12, 12);
    if (
      drop > 0.05 &&
      drop > state.vy * dt * 2.5 &&
      state.vy > 0.6 &&
      state.vy <= 12 &&
      speedMps > 2
    ) {
      const vy = Math.min(12, state.vy);
      return { state: { y: state.y + vy * dt, vy, grounded: false }, landing: 0 };
    }
    /* Steep drops the bike cannot follow are clamped instead of launching sideways. */
    if (drop > 0.35) {
      return { state: { y: groundY, vy: 0, grounded: true }, landing: 0 };
    }
    return { state: { y: groundY, vy: slopeVy, grounded: true }, landing: 0 };
  }

  const vy = state.vy - GRAVITY * dt;
  const y = state.y + vy * dt;
  if (y <= groundY) {
    const impact = Math.abs(vy);
    return {
      state: { y: groundY, vy: 0, grounded: true },
      landing: impact > LANDING_MIN_IMPACT ? impact : 0,
    };
  }
  return { state: { y, vy, grounded: false }, landing: 0 };
}
