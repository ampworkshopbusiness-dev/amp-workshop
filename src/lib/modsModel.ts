/**
 * The mods lab's arithmetic: a base bike in, a modified bike out.
 *
 * Every mod is a multiplier or offset applied to the base physics. The model
 * reuses `simulate()` and `cruiseDraw()` from speedModel.ts so the mods lab
 * cannot disagree with the other labs about the same bike.
 *
 * The safety warnings live in `mods.ts`. This file only computes the numbers.
 */
import { simulate, cruiseDraw, type SpeedSetup } from "./speedModel";
import { planBuild, type BuildChoices } from "./buildModel";
import { MODS_STOCK } from "../data/mods";

export interface ModsConfig {
  base: BuildChoices;
  shunt: number;
  weight: number;
  cooling: number;
  aero: number;
  field: number;
  battery: number;
  drivetrain: number;
}

export const MODS_DEFAULTS: ModsConfig = {
  base: {
    motorId: MODS_STOCK.motorId,
    controllerId: MODS_STOCK.controllerId,
    wheelId: MODS_STOCK.wheelId,
    frontWheelId: null,
    sprocketId: null,
    frameId: MODS_STOCK.frameId,
    suspId: MODS_STOCK.suspId,
    effortId: MODS_STOCK.effortId,
    series: MODS_STOCK.series,
    ampHours: MODS_STOCK.ampHours,
    cruiseMph: MODS_STOCK.cruiseMph,
    weightLb: MODS_STOCK.weightLb,
    budgetUsd: 1800,
  },
  shunt: 0,
  weight: 0,
  cooling: 0,
  aero: 0,
  field: 0,
  battery: 0,
  drivetrain: 0,
};

export interface ModsResult {
  /** Top speed with mods applied. */
  topMph: number;
  /** Top speed without mods (baseline). */
  baseTopMph: number;
  /** Sustained power before thermal cutoff (watts). */
  sustainedW: number;
  /** Sustained power without mods (baseline). */
  baseSustainedW: number;
  /** Range at cruise speed (miles). */
  rangeMiles: number;
  /** Range without mods (baseline). */
  baseRangeMiles: number;
  /** 0-20 mph time estimate (seconds, lower is better). */
  launchSec: number;
  /** 0-20 mph time without mods (baseline). */
  baseLaunchSec: number;
  /** Motor temperature rise above ambient at sustained power (°F). */
  motorTempRise: number;
  /** Motor temperature rise without mods (baseline). */
  baseMotorTempRise: number;
  /** Pack temperature rise above ambient under load (°F). */
  packTempRise: number;
  /** Pack temperature rise without mods (baseline). */
  basePackTempRise: number;
}

/**
 * Apply mods to a base config and return the modified SpeedSetup.
 *
 * Each mod adjusts one or more inputs to the physics model. The adjustments
 * are teaching models, not engineering specs: a 10% aero reduction does not
 * mean the bike's CdA is exactly 10% lower, it means the model treats it as
 * such for the sake of showing the relationship.
 */
function applyMods(base: BuildChoices, mods: Omit<ModsConfig, "base">): SpeedSetup {
  const plan = planBuild(base);
  const setup = { ...plan.setup };

  // Weight reduction: subtract from total weight
  setup.weightLb = Math.max(120, plan.setup.weightLb - mods.weight);

  // Aero: reduce drag area (CdA)
  // Base CdA is ~0.55 for upright, mods reduce it
  const baseCda = plan.setup.cda;
  setup.cda = baseCda * (1 - mods.aero / 100);

  // Shunt modding: increase battery current limit
  // This is a percentage increase over the controller's rated limit
  const shuntMult = 1 + mods.shunt / 100;
  setup.batteryAmps = plan.setup.batteryAmps * shuntMult;
  setup.phaseAmps = plan.setup.phaseAmps * shuntMult;

  // Field weakening: increase effective KV (motor spins faster per volt)
  // This reduces torque per amp but increases top speed
  const fieldMult = 1 + mods.field / 100;
  setup.kv = plan.setup.kv * fieldMult;
  // Field weakening reduces efficiency: more current for same torque
  // Model this as increased winding resistance (heat)
  setup.windingOhm = plan.setup.windingOhm * (1 + mods.field / 50);

  // Drivetrain efficiency: reduce effective rolling resistance
  // A more efficient drivetrain means less power lost between motor and wheel
  const driveEff = 1 - mods.drivetrain / 100;
  setup.crr = plan.setup.crr * driveEff;

  return setup;
}

/**
 * Estimate sustained power before thermal cutoff.
 *
 * The base motor can sustain ~75% of its rated power indefinitely. Cooling
 * fins increase this by improving heat dissipation. Shunt modding increases
 * power but also heat, so the net effect depends on cooling.
 */
function sustainedPower(base: BuildChoices, mods: Omit<ModsConfig, "base">): number {
  const plan = planBuild(base);
  const ratedW = plan.kit.watts;

  // Base sustained power: 75% of rated
  let sustained = ratedW * 0.75;

  // Cooling fins: increase heat dissipation, allow more sustained power
  const coolingMult = 1 + mods.cooling / 100;
  sustained *= coolingMult;

  // Shunt modding: increases power but also heat
  // Net effect: power goes up, but thermal limit may come down if cooling is insufficient
  const shuntMult = 1 + mods.shunt / 100;
  const heatMult = 1 + mods.shunt / 80; // heat rises faster than power
  const thermalLimit = sustained / heatMult;
  sustained = Math.min(sustained * shuntMult, thermalLimit * coolingMult);

  return Math.min(sustained, ratedW * 1.5); // cap at 150% of rated
}

/**
 * Estimate motor temperature rise above ambient at sustained power.
 *
 * Base rise is ~80°F at rated power. Cooling reduces this, shunt/field increase it.
 */
function motorTempRise(base: BuildChoices, mods: Omit<ModsConfig, "base">): number {
  const plan = planBuild(base);
  const ratedW = plan.kit.watts;
  const sustained = sustainedPower(base, mods);

  // Base temp rise: 80°F at rated power, scales with power
  let rise = 80 * (sustained / ratedW);

  // Cooling fins: reduce temp rise
  rise *= 1 - mods.cooling / 120; // max ~67% reduction at 80% cooling

  // Field weakening: increases heat
  rise *= 1 + mods.field / 50;

  return Math.max(20, rise); // minimum 20°F rise even at idle
}

/**
 * Estimate pack temperature rise under load.
 *
 * Base rise is ~40°F at cruise. Battery cooling reduces this.
 */
function packTempRise(base: BuildChoices, mods: Omit<ModsConfig, "base">): number {
  const plan = planBuild(base);
  const setup = plan.setup;
  const cruise = cruiseDraw(setup, base.cruiseMph, 0); // throttle only

  // Base temp rise: 40°F at typical cruise
  let rise = 40 * (cruise.packW / 500); // scale with power

  // Battery cooling: reduce temp rise
  rise *= 1 - mods.battery / 40; // max 62.5% reduction at 25°F cooling

  return Math.max(10, rise);
}

/**
 * Estimate 0-20 mph launch time.
 *
 * Simplified model: time = (mass * velocity) / (force * efficiency)
 * Force comes from torque, which comes from current and KV.
 */
function launchTime(base: BuildChoices, mods: Omit<ModsConfig, "base">): number {
  const plan = planBuild(base);
  const setup = applyMods(base, mods);

  // Base launch time: ~8 seconds for a 205lb bike on a BBS02
  const baseTime = 8;

  // Weight reduction: lighter bike accelerates faster
  const weightMult = setup.weightLb / plan.setup.weightLb;

  // Current increase (shunt): more torque, faster launch
  const currentMult = plan.setup.batteryAmps / setup.batteryAmps;

  // Field weakening: reduces torque, slower launch
  const fieldMult = 1 + mods.field / 30;

  return baseTime * weightMult * currentMult * fieldMult;
}

export function planMods(config: ModsConfig): ModsResult {
  const baseSetup = planBuild(config.base).setup;
  const modSetup = applyMods(config.base, config);

  const baseTop = simulate(baseSetup);
  const modTop = simulate(modSetup);

  const baseCruise = cruiseDraw(baseSetup, config.base.cruiseMph, 0);
  const modCruise = cruiseDraw(modSetup, config.base.cruiseMph, 0);

  const baseWhPerMile = baseCruise.packW / Math.max(1, config.base.cruiseMph);
  const modWhPerMile = modCruise.packW / Math.max(1, config.base.cruiseMph);

  const plan = planBuild(config.base);
  const usableWh = plan.pack.usableWh;

  return {
    topMph: modTop.topMph,
    baseTopMph: baseTop.topMph,
    sustainedW: sustainedPower(config.base, config),
    baseSustainedW: plan.kit.watts * 0.75,
    rangeMiles: modWhPerMile > 0 ? usableWh / modWhPerMile : 0,
    baseRangeMiles: baseWhPerMile > 0 ? usableWh / baseWhPerMile : 0,
    launchSec: launchTime(config.base, config),
    baseLaunchSec: launchTime(config.base, { shunt: 0, weight: 0, cooling: 0, aero: 0, field: 0, battery: 0, drivetrain: 0 }),
    motorTempRise: motorTempRise(config.base, config),
    baseMotorTempRise: motorTempRise(config.base, { shunt: 0, weight: 0, cooling: 0, aero: 0, field: 0, battery: 0, drivetrain: 0 }),
    packTempRise: packTempRise(config.base, config),
    basePackTempRise: packTempRise(config.base, { shunt: 0, weight: 0, cooling: 0, aero: 0, field: 0, battery: 0, drivetrain: 0 }),
  };
}
