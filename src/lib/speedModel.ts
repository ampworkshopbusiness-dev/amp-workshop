/**
 * Hypothetical speed model - a teaching tool, not a dyno sheet.
 *
 * The point is the *relationships*, and they are the ones a rider gets wrong:
 * top speed is set by pack voltage and the motor's winding, not by the current
 * limits; the current limits set how hard the bike pulls and how quickly it gets
 * there; tires, weight and air set what has to be pushed in the first place.
 *
 * Left out on purpose: cell chemistry curves, temperature, controller strategy,
 * field weakening, thermal derating, wheel and motor inertia, wind, and the
 * rider's legs. Real bikes will differ, and the difference is usually the parts
 * this model ignores. Nothing here is a reason to raise a limit - sizing comes
 * from the manufacturer's ratings, as it does everywhere else on this site.
 *
 * KV is treated the way a motor spec sheet states it: no-load motor rpm per volt
 * of pack voltage. The torque constant is derived from that same number, so the
 * two can never disagree with each other.
 */

const G = 9.80665;
const RHO_AIR = 1.225;
const MPH = 0.44704;
const LB = 0.45359237;
const INCH = 0.0254;

/** Controller, motor and gearing lumped into one figure. Real drivetrains vary with load. */
const DRIVE_EFF = 0.85;
/** The controller eases assist off over this much speed rather than cutting it dead. */
const TAPER_MPH = 1;
/**
 * The speed `pullN` is measured at, and it is a fixed number on purpose.
 *
 * "How hard does it pull" only means something if every setup is asked at the same place on
 * the speedometer - sampling at a fraction of each bike's own top speed would make a taller
 * gear look like more pull purely because it moved the ruler. 20 mph sits under every limiter
 * on this site and above the speed a hill drops a commuter to, so a tuned bike and a stock one
 * are both asked a speed they are actually holding.
 *
 * Exported because the tuning lab prints the ruler alongside the measurement - a figure a reader
 * is told "at a fixed speed" about has to be the same number the maths used.
 */
export const PULL_REF_MPH = 20;
const STEP = 0.02;
const HORIZON = 90;

export interface SpeedSetup {
  /** Controller: the most the pack may be asked for. */
  batteryAmps: number;
  /** Controller: the most the windings may carry. */
  phaseAmps: number;
  /** Controller speed limit in mph; 0 means none is set. */
  limiterMph: number;
  /** Motor speed constant - no-load motor rpm per volt. */
  kv: number;
  /** Motor turns per wheel turn. 1 is a direct-drive hub. */
  ratio: number;
  /** Winding resistance per phase, ohms. */
  windingOhm: number;
  cellsSeries: number;
  /** Volts per cell at rest: 4.2 full, 3.9 mid-ride, 3.6 low. */
  cellVolts: number;
  /** Pack internal resistance, ohms. */
  packOhm: number;
  /** Inflated tire outer diameter, inches - not the wheel's marketing size. */
  tireDiameterIn: number;
  /** Rolling resistance coefficient. */
  crr: number;
  /** Bike, rider and gear together, pounds. */
  weightLb: number;
  /** Drag area, square metres. */
  cda: number;
  /** Road grade, percent. */
  grade: number;
  /** Motors driving, each with its own controller on the same pack: 1.5 is a second one half the size. */
  motors?: number;
  /** Drivetrain efficiency against the usual one. 1 is stock. */
  gain?: number;
}

export type LimitReason = "limiter" | "voltage" | "power" | "torque" | "stalled";

export interface ForcePoint {
  mph: number;
  /** Newtons the phase limit alone would allow. */
  phase: number;
  /** Newtons the battery current limit alone would allow. */
  power: number;
  /** Newtons left once back-EMF has eaten the voltage headroom. */
  voltage: number;
  /** Newtons the air, the tires and the hill push back with. */
  resist: number;
  /** The smallest of the three ceilings, after the limiter's taper. */
  drive: number;
}

export interface SpeedResult {
  topMph: number;
  /** False when it was still accelerating at the end of the run. */
  settled: boolean;
  /** True when the bike cannot move at all on this grade. */
  stalled: boolean;
  speedAt5sMph: number;
  /** Seconds to 30 mph, or null when this setup never gets there. */
  zeroTo30s: number | null;
  limiterMph: number;
  /** What the same setup would reach with the limiter switched off. */
  unlimitedTopMph: number;
  limitReason: LimitReason;
  peakAccelG: number;
  /**
   * Newton-metres at the axle from a dead stop, which is the only torque number a rider can
   * feel without a dyno. Not a claim about the motor's own shaft torque - that figure depends
   * on the gearing ratio, and the wheel is where it lands.
   */
  launchTorqueNm: number;
  /**
   * Newtons of drive still available at {@link PULL_REF_MPH}: the mid-range shove, which is
   * what a raised current limit changes and a taller gear does not.
   */
  pullN: number;
  /** Mechanical power being spent at the top-speed point. */
  mechWattsAtTop: number;
  /**
   * The most drive this setup can deliver at *any* speed, in watts, and the speed it appears at.
   *
   * `mechWattsAtTop` is what the bike happens to be spending where it settles, which for a
   * commuter build is a few hundred watts and tells a tuner nothing about the machine. This is
   * the ceiling the three current limits allow, taken at the speed where their product peaks, and
   * it is deliberately measured before the limiter's taper: a setting that refuses 40 mph does
   * not shrink the horsepower of the box behind it, and a tuner needs to know the difference.
   */
  peakPowerW: number;
  peakPowerMph: number;
  packSagAtTopV: number;
  packVolts: number;
  /** No-load speed: where back-EMF exactly equals the pack voltage. */
  unladenMph: number;
  curve: { t: number; mph: number }[];
  forces: ForcePoint[];
  launch: { drive: number; resist: number };
}

interface At {
  phase: number;
  power: number;
  voltage: number;
  resist: number;
  drive: number;
  vTerm: number;
  iBatt: number;
}

/**
 * Everything the model knows at one speed.
 *
 * Two passes, because the current drawn decides the sag and the sag decides how
 * much current is left to draw - the same coupling the limits lab teaches, only
 * here it lands on speed instead of on a cutoff.
 */
function at(s: SpeedSetup, v: number, mass: number, radius: number, packVolts: number): At {
  const kt = 9.5493 / s.kv;
  const eff = DRIVE_EFF * (s.gain ?? 1);
  const motors = s.motors ?? 1;
  const phase = (motors * kt * s.phaseAmps * s.ratio * eff) / radius;
  const gradeRad = Math.atan(s.grade / 100);
  const resist =
    s.crr * mass * G * Math.cos(gradeRad) + mass * G * Math.sin(gradeRad) + 0.5 * RHO_AIR * s.cda * v * v;

  let vTerm = packVolts;
  let power = Infinity;
  let voltage = 0;
  let drive = 0;
  let iBatt = 0;

  for (let pass = 0; pass < 2; pass++) {
    const bemf = (v / radius) * s.ratio * kt;
    const fromVolts = Math.max(0, (vTerm - bemf) / s.windingOhm);
    voltage = (motors * kt * fromVolts * s.ratio * eff) / radius;
    power = v > 0.2 ? (motors * vTerm * s.batteryAmps * eff) / v : Infinity;
    const raw = Math.min(phase, power, voltage);
    iBatt = (raw * v) / (eff * vTerm);
    vTerm = packVolts - iBatt * s.packOhm;
    const limit = s.limiterMph > 0 ? s.limiterMph * MPH : Infinity;
    const taper = limit === Infinity ? 1 : Math.min(1, Math.max(0, (limit - v) / (TAPER_MPH * MPH)));
    drive = raw * taper;
  }

  return { phase, power, voltage, resist, drive, vTerm, iBatt };
}

interface Run {
  v: number;
  t: number;
  curve: { t: number; mph: number }[];
  speedAt5s: number;
  t30: number | null;
  peakA: number;
  peakPowerW: number;
  peakPowerV: number;
  settled: boolean;
  stalled: boolean;
  last: At;
}

function run(s: SpeedSetup, mass: number, radius: number, packVolts: number): Run {
  const curve: { t: number; mph: number }[] = [];
  let v = 0;
  let t = 0;
  let speedAt5s = 0;
  let got5 = false;
  let t30: number | null = null;
  let peakA = 0;
  let peakPowerW = 0;
  let peakPowerV = 0;
  let settled = false;
  let stalled = false;
  let nextSample = 0;
  let last = at(s, 0, mass, radius, packVolts);

  while (t <= HORIZON) {
    last = at(s, v, mass, radius, packVolts);
    const a = (last.drive - last.resist) / mass;
    if (a > peakA) peakA = a;
    /*
     * The untapered ceilings, because a limiter is a decision rather than a machine. Whichever of
     * the three binds, force times speed is what the drive could put down at this speed.
     */
    const availW = Math.min(last.phase, last.power, last.voltage) * v;
    if (availW > peakPowerW) {
      peakPowerW = availW;
      peakPowerV = v;
    }
    if (t >= nextSample) {
      curve.push({ t, mph: v / MPH });
      nextSample += 0.25;
    }
    if (!got5 && t >= 5) {
      speedAt5s = v / MPH;
      got5 = true;
    }
    if (t30 === null && v >= 30 * MPH) t30 = t;
    // Standing still with nothing left to push: the hill wins.
    if (v <= 0 && a <= 0) {
      stalled = true;
      break;
    }
    if (t > 1 && Math.abs(a) < 0.004) {
      settled = true;
      break;
    }
    v = Math.max(0, v + a * STEP);
    t += STEP;
  }

  curve.push({ t, mph: v / MPH });
  if (!got5) speedAt5s = v / MPH;
  return { v, t, curve, speedAt5s, t30, peakA, peakPowerW, peakPowerV, settled, stalled, last };
}

/**
 * What holding one steady speed costs, rather than what the bike can do at full tilt.
 *
 * `simulate` answers "how fast can this go", which is a ceiling. Range is the opposite
 * question: a fixed demand, and the bill for meeting it. The bill has to come out of the
 * pack's *terminal* watts, because the voltage the current loses to the pack's own
 * resistance is energy spent and never delivered - which is why a worn pack gets you
 * home from the same charge a healthy one leaves two bars showing.
 *
 * Every lab on this site is throttle-only, so the motor carries the whole demand. That is
 * a deliberate scope decision rather than an assumption about the reader: the owner's bikes
 * are tuned and ridden without pedal assist, and a range figure that quietly credited the
 * rider's legs would flatter every build on the page. There is no assist parameter to pass,
 * so no lab can drift back to one.
 */
export function cruiseDraw(s: SpeedSetup, mph: number) {
  const mass = s.weightLb * LB;
  const radius = (s.tireDiameterIn * INCH) / 2;
  const packVolts = s.cellsSeries * s.cellVolts;
  const v = Math.max(0.5, mph) * MPH;
  const f = at(s, v, mass, radius, packVolts);

  const mechNeededW = f.resist * v;
  const atController = mechNeededW / (DRIVE_EFF * (s.gain ?? 1));
  /** I·V = W with V falling as I rises: the same quadratic as the limits lab, one layer down. */
  const disc = packVolts * packVolts - 4 * s.packOhm * atController;
  const amps = disc <= 0 ? packVolts / (2 * s.packOhm) : (packVolts - Math.sqrt(disc)) / (2 * s.packOhm);
  const sagV = amps * s.packOhm;
  const packW = amps * (packVolts - sagV);

  return {
    mph,
    /** Newtons the air, the tires and the hill are asking for. */
    resistN: f.resist,
    mechNeededW,
    /** Watts the battery actually gives up, including what it burns inside itself. */
    packW,
    amps,
    sagV,
    packVolts,
    /** The motor on its own cannot hold this speed, so the range figure is empty. */
    holds: f.drive >= f.resist - 0.5,
    /** More current than the battery limit allows, so this cruise is not really available. */
    starved: disc <= 0 || amps > s.batteryAmps * (s.motors ?? 1),
  };
}

export function simulate(s: SpeedSetup): SpeedResult {
  const mass = s.weightLb * LB;
  const radius = (s.tireDiameterIn * INCH) / 2;
  const packVolts = s.cellsSeries * s.cellVolts;
  const kt = 9.5493 / s.kv;
  const unladenMph = ((packVolts / kt) * radius) / s.ratio / MPH;

  const main = run(s, mass, radius, packVolts);
  const free = s.limiterMph > 0 ? run({ ...s, limiterMph: 0 }, mass, radius, packVolts) : main;

  const topMph = main.v / MPH;
  let limitReason: LimitReason = "torque";
  if (main.stalled) limitReason = "stalled";
  else if (s.limiterMph > 0 && free.v > main.v + 0.5 * MPH) limitReason = "limiter";
  else if (main.last.voltage <= main.last.phase && main.last.voltage <= main.last.power) limitReason = "voltage";
  else if (main.last.power <= main.last.phase) limitReason = "power";

  const span = Math.max(topMph, free.v / MPH, unladenMph, s.limiterMph, 20) * 1.08;
  const xMax = Math.min(70, span);
  const forces: ForcePoint[] = [];
  for (let i = 0; i <= 48; i++) {
    const mph = (xMax * i) / 48;
    const f = at(s, mph * MPH, mass, radius, packVolts);
    forces.push({ mph, phase: f.phase, power: f.power, voltage: f.voltage, resist: f.resist, drive: f.drive });
  }

  const launch = at(s, 0, mass, radius, packVolts);

  return {
    topMph,
    settled: main.settled,
    stalled: main.stalled,
    speedAt5sMph: main.speedAt5s,
    zeroTo30s: main.t30,
    limiterMph: s.limiterMph,
    unlimitedTopMph: free.v / MPH,
    limitReason,
    peakAccelG: main.peakA / G,
    launchTorqueNm: launch.drive * radius,
    pullN: at(s, PULL_REF_MPH * MPH, mass, radius, packVolts).drive,
    mechWattsAtTop: main.last.drive * main.v,
    peakPowerW: main.peakPowerW,
    peakPowerMph: main.peakPowerV / MPH,
    packSagAtTopV: main.last.iBatt * s.packOhm,
    packVolts,
    unladenMph,
    curve: main.curve,
    forces,
    launch: { drive: launch.drive, resist: launch.resist },
  };
}

/**
 * The slider envelope, and it is deliberately the shop's working range rather than a
 * toy one: 36V–120V packs (10S–32S on li-ion), 200A out of the battery, 300A at the
 * phases. A model that stops at commuter numbers cannot show why a 120V e-moto behaves
 * the way it does, which is most of what this lab is for.
 */
export const SETUP_LIMITS = {
  batteryAmps: [5, 200] as const,
  phaseAmps: [10, 300] as const,
  kv: [4, 120] as const,
  ratio: [1, 16] as const,
  windingOhm: [0.05, 1] as const,
  cellsSeries: [10, 32] as const,
  packOhm: [0.01, 0.3] as const,
  tireDiameterIn: [16, 30] as const,
  weightLb: [120, 400] as const,
  grade: [-6, 15] as const,
};
