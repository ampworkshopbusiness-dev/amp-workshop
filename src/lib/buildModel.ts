/**
 * The build lab's arithmetic: a parts list in, range and cost out.
 *
 * Deliberately thin. The physics lives in `speedModel.ts` - this only decides which
 * numbers to feed it and how to turn a watt bill into miles - because the failure
 * mode of a second model is that the two labs disagree about the same bike. The speed
 * tab answers "how fast would this go"; this one answers "how far, how long, and what
 * would I pay for it", using the same answers to the same questions.
 *
 * What it cannot know is the rider's route. A hilly commute is a different number from
 * a flat one, wind is not in here at all, and a cold pack gives up capacity the model
 * treats as available. Every figure this returns is an estimate to reason with.
 */
import {
  buildEstimates,
  effortChoices,
  motorKits,
  wheelChoices,
  type EffortChoice,
  type MotorKit,
  type WheelChoice,
} from "../data/builds";
import { packOf } from "../data/packs";
import { cruiseDraw, simulate, type SpeedResult, type SpeedSetup } from "./speedModel";

export interface BuildChoices {
  motorId: string;
  wheelId: string;
  effortId: string;
  series: number;
  ampHours: number;
  cruiseMph: number;
  weightLb: number;
  budgetUsd: number;
}

/** A mid-kit commuter on a 48V pack: the build most people are actually asking about. */
export const BUILD_DEFAULTS: BuildChoices = {
  motorId: "qiwang-500",
  wheelId: "w26",
  effortId: "mid",
  series: 13,
  ampHours: 12.8,
  cruiseMph: 20,
  weightLb: 205,
  budgetUsd: 1800,
};

export interface PackSpec {
  series: number;
  /** The name a pack is sold under, from `packs.ts` - 48V, 52V, 72V. */
  volts: number;
  ampHours: number;
  wattHours: number;
  usableWh: number;
  priceUsd: number;
}

export interface CruiseSpec {
  /** The speed being cruised at, after the model clamps it to what the bike can reach. */
  mph: number;
  clamped: boolean;
  whPerMile: number;
  rangeMiles: number;
  hours: number;
  packW: number;
  amps: number;
  sagV: number;
  riderW: number;
  /** The controller cannot supply this speed even at full assist. */
  starved: boolean;
}

export interface CostLine {
  label: string;
  usd: number;
  note: string;
}

/**
 * One thing the combination gets wrong.
 *
 * Carries numbers, never sentences: the wording lives in `copy.ts` so it stays editable
 * from the editing panel, and a figure the owner can see is easier to trust than one
 * buried in prose.
 */
export interface BuildIssue {
  kind: "voltage" | "starved" | "clamped" | "effort";
  numbers: number[];
}

export interface BuildPlan {
  setup: SpeedSetup;
  kit: MotorKit;
  wheel: WheelChoice;
  effort: EffortChoice;
  pack: PackSpec;
  cruise: CruiseSpec;
  top: SpeedResult;
  cost: { lines: CostLine[]; totalUsd: number; budgetUsd: number; overUsd: number };
  /** Things the combination gets wrong, in the order a builder would care about them. */
  issues: BuildIssue[];
}

const kitOf = (id: string): MotorKit => motorKits.find((k) => k.id === id) ?? motorKits[0];
const wheelOf = (id: string): WheelChoice => wheelChoices.find((w) => w.id === id) ?? wheelChoices[3];

/**
 * The same bike ridden four ways, so the biggest lever in a range figure is visible at
 * once instead of buried in a dropdown. Same pack, same speed, same physics.
 */
export function effortRanges(setup: SpeedSetup, mph: number, usableWh: number) {
  return effortChoices.map((e) => {
    const d = cruiseDraw(setup, mph, e.share);
    return { id: e.id, miles: d.packW > 0 ? usableWh / (d.packW / Math.max(1, mph)) : 0 };
  });
}

/**
 * Bigger packs have more rows of cells in parallel, and parallel rows are what makes a
 * pack's internal resistance small. So it is derived from amp-hours rather than set per
 * kit: a 6Ah pouch sags at 30A where a 24Ah ladder barely notices it, which is the
 * difference between "the bike slows down on the hill" and "the bike is fine".
 */
function packResistance(ampHours: number): number {
  return Math.min(0.14, Math.max(0.015, 0.6 / Math.max(1, ampHours)));
}

export function planBuild(c: BuildChoices): BuildPlan {
  const kit = kitOf(c.motorId);
  const wheel = wheelOf(c.wheelId);
  const effort = effortChoices.find((e) => e.id === c.effortId) ?? effortChoices[2];
  const { size } = packOf(c.series);
  const e = buildEstimates;

  const nomV = c.series * e.cellNomVolts;
  const wh = nomV * c.ampHours;
  const pack: PackSpec = {
    series: c.series,
    volts: size.volts,
    ampHours: c.ampHours,
    wattHours: wh,
    usableWh: wh * e.usableShare,
    priceUsd: Math.max(e.packFloorUsd, Math.round(wh * e.pricePerWh)),
  };

  const setup: SpeedSetup = {
    batteryAmps: kit.batteryAmps,
    phaseAmps: kit.phaseAmps,
    limiterMph: kit.limiterMph,
    kv: kit.kv,
    ratio: kit.ratio,
    windingOhm: kit.windingOhm,
    cellsSeries: c.series,
    cellVolts: e.cellRideVolts,
    packOhm: packResistance(c.ampHours),
    tireDiameterIn: wheel.tireDiameterIn,
    crr: wheel.crr,
    weightLb: c.weightLb,
    cda: e.cda,
    grade: 0,
  };

  const top = simulate(setup);
  const wanted = Math.max(5, c.cruiseMph);
  const mph = Math.min(wanted, Math.max(5, top.topMph * 0.99));
  const d = cruiseDraw(setup, mph, effort.share);
  const whPerMile = d.packW / Math.max(1, mph);
  const cruise: CruiseSpec = {
    mph,
    clamped: wanted > mph + 0.4,
    whPerMile,
    rangeMiles: whPerMile > 0 ? pack.usableWh / whPerMile : 0,
    hours: d.packW > 0 ? pack.usableWh / d.packW : 0,
    packW: d.packW,
    amps: d.amps,
    sagV: d.sagV,
    riderW: d.riderW,
    starved: d.starved,
  };

  const cost: CostLine[] = [
    { label: `${kit.brand} ${kit.model}`, usd: kit.priceUsd, note: "motor and the controller it ships with" },
    { label: `${pack.volts}V ${pack.ampHours.toFixed(1)}Ah pack`, usd: pack.priceUsd, note: `about $${e.pricePerWh} per watt-hour, prebuilt` },
    { label: "Wheel, tire and tube", usd: wheel.priceUsd, note: "leave it out if the kit arrives laced into a rim" },
    { label: "Display, throttle, sensors, cabling", usd: e.sundriesUsd, note: "the line every budget build forgets" },
  ];
  const totalUsd = cost.reduce((n, l) => n + l.usd, 0);

  /*
   * Flags and figures only. The sentences are in `copy.labs.build`, because a warning
   * written in a library file is a warning nobody can reword from a phone.
   */
  const issues: BuildIssue[] = [];
  if (c.series < kit.sMin || c.series > kit.sMax) {
    issues.push({
      kind: "voltage",
      numbers: [packOf(kit.sMin).size.volts, packOf(kit.sMax).size.volts, pack.volts],
    });
  }
  if (cruise.starved) {
    issues.push({ kind: "starved", numbers: [cruise.amps, kit.batteryAmps] });
  }
  if (cruise.clamped && !cruise.starved) {
    issues.push({ kind: "clamped", numbers: [wanted, mph] });
  }
  if (effort.share < 1 && cruise.riderW > 260) {
    issues.push({ kind: "effort", numbers: [cruise.riderW] });
  }

  return {
    setup,
    kit,
    wheel,
    effort,
    pack,
    cruise,
    top,
    cost: { lines: cost, totalUsd, budgetUsd: c.budgetUsd, overUsd: totalUsd - c.budgetUsd },
    issues,
  };
}
