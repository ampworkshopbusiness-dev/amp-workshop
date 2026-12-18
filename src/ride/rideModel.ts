/**
 * Ride Your Setup - the small, pure model behind the ride prototype.
 *
 * Everything here comes from the build lab's own `planBuild(choices)` output: the
 * estimated top speed, the launch torque at the wheel, peak power and the parts
 * weight. The ride only turns those into a speed and an acceleration so two
 * different builds feel different from a stop and at speed. It is a simulation
 * prototype, not a prediction of real-world performance.
 */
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
  /** Lateral offset from the road centre, metres. */
  lateralM: number;
  /** Heading relative to the road, radians. */
  headingRad: number;
  /** Visual lean, radians. */
  leanRad: number;
  /** Distance ridden, metres. */
  distanceM: number;
}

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

export function createRideState(): RideState {
  return { speedMps: 0, lateralM: 0, headingRad: 0, leanRad: 0, distanceM: 0 };
}

/**
 * One physics step. Pure, so the same inputs always give the same ride and the
 * model can be checked without a browser.
 */
export function stepRide(state: RideState, input: RideInput, spec: RideSpec, dtRaw: number): RideState {
  const dt = clamp(dtRaw, 0, 0.05);
  if (dt === 0) return state;
  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const steer = clamp(input.steer, -1, 1);

  const v = state.speedMps;
  const ratio = clamp(v / spec.topSpeedMps, 0, 1);

  /* Drive tapers to zero at the lab's top speed; coasting drag is small. */
  let accel = throttle * spec.accelMps2 * (1 - Math.pow(ratio, 4)) - 0.12 - 0.0018 * v * v;
  if (brake > 0) accel -= brake * 7.5;
  let speed = Math.max(0, v + accel * dt);
  if (speed > spec.topSpeedMps) speed = spec.topSpeedMps;

  /* Steering is speed-sensitive: no turning at a standstill, full authority
     above ~5 m/s. The heading eases back to straight when the bar is released. */
  const authority = clamp(speed / 5, 0, 1);
  const targetHeading = steer * 0.34 * authority;
  const heading = state.headingRad + (targetHeading - state.headingRad) * Math.min(1, dt * 7);
  const lateral = clamp(
    state.lateralM + Math.sin(heading) * speed * dt,
    -LANE_LIMIT_M,
    LANE_LIMIT_M,
  );
  const leanTarget = -steer * authority * 0.38;
  const lean = state.leanRad + (leanTarget - state.leanRad) * Math.min(1, dt * 8);

  return {
    speedMps: speed,
    lateralM: lateral,
    headingRad: heading,
    leanRad: lean,
    distanceM: state.distanceM + speed * dt,
  };
}

export function mphOf(speedMps: number): number {
  return speedMps / MPH_TO_MPS;
}
