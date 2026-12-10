/**
 * The build lab's arithmetic: a parts list in, range and cost out.
 *
 * Deliberately thin. The physics lives in `speedModel.ts` - this only decides which
 * numbers to feed it and how to turn a watt bill into miles - because the failure
 * mode of a second model is that the two labs disagree about the same bike. The speed
 * tab answers "how fast would this go"; this one answers "how far, how long, and what
 * would I pay for it", using the same answers to the same questions.
 *
 * The current limits come from the *controller*, not the motor. That is the whole
 * teaching point of the lab: a 8000W hub behind a 30A box behaves like a 30A build,
 * and the reader gets to watch the range and the hill-climb collapse without the
 * model pretending the motor had a say.
 *
 * What it cannot know is the rider's route. A hilly commute is a different number from
 * a flat one, wind is not in here at all, and a cold pack gives up capacity the model
 * treats as available. Every figure this returns is an estimate to reason with.
 */
import {
  buildEstimates,
  controllers,
  effortChoices,
  frames,
  motorKits,
  sprocketChoices,
  stockSprocket,
  stockSprocketId,
  suspensions,
  wheelChoices,
  type Controller,
  type EffortChoice,
  type FrameChoice,
  type MotorKit,
  type SprocketChoice,
  type SuspensionChoice,
  type WheelChoice,
} from "../data/builds";
import { packOf } from "../data/packs";
import { cruiseDraw, simulate, type SpeedResult, type SpeedSetup } from "./speedModel";

export interface BuildChoices {
  motorId: string;
  controllerId: string;
  wheelId: string;
  frontWheelId: string | null;
  frameId: string;
  suspId: string;
  /** The rear sprocket, or null to leave the kit's own gearing alone. */
  sprocketId: string | null;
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
  controllerId: "generic-48-30",
  wheelId: "w26",
  frontWheelId: null,
  frameId: "fat-tire",
  sprocketId: null,
  suspId: "f80",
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
  /** Full-charge volts, which is what a controller's voltage rating is actually tested against. */
  maxVolts: number;
  weightLb: number;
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
  /**
   * The speed was refused specifically by the controller's current limit, rather than by
   * running out of volts. Worth separating: one refusal means a bigger battery, the other
   * means a different motor.
   */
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
  kind:
    | "voltage"
    | "overvoltage"
    | "light"
    | "rough"
    | "starved"
    | "clamped"
    | "effort";
  numbers: number[];
}

export interface BuildPlan {
  setup: SpeedSetup;
  kit: MotorKit;
  ctrl: Controller;
  wheel: WheelChoice;
  frontWheel: WheelChoice | null;
  frame: FrameChoice;
  susp: SuspensionChoice;
  /** The rear sprocket, or null when the drive has no chain to re-size. */
  sprocket: SprocketChoice | null;
  /** How far the picked sprocket moves the kit's own reduction. 1 is stock. */
  gearMult: number;
  effort: EffortChoice;
  pack: PackSpec;
  cruise: CruiseSpec;
  top: SpeedResult;
  /** What the picked parts weigh before a rider, a route or a backpack stands on them. */
  partsWeightLb: number;
  cost: { lines: CostLine[]; totalUsd: number; budgetUsd: number; overUsd: number };
  /** Things the combination gets wrong, in the order a builder would care about them. */
  issues: BuildIssue[];
}

const kitOf = (id: string): MotorKit => motorKits.find((k) => k.id === id) ?? motorKits[0];
const ctrlOf = (id: string): Controller => controllers.find((c) => c.id === id) ?? controllers[0];
const wheelOf = (id: string): WheelChoice => wheelChoices.find((w) => w.id === id) ?? wheelChoices[10];
const frameOf = (id: string): FrameChoice => frames.find((f) => f.id === id) ?? frames[0];
const suspOf = (id: string): SuspensionChoice => suspensions.find((s) => s.id === id) ?? suspensions[0];
const sprocketOf = (id: string): SprocketChoice =>
  sprocketChoices.find((s) => s.id === id) ?? sprocketChoices.find((s) => s.id === stockSprocketId)!;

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
  const ctrl = ctrlOf(c.controllerId);
  const wheel = wheelOf(c.wheelId);
  const frontWheel = c.frontWheelId ? wheelOf(c.frontWheelId) : null;
  const frame = frameOf(c.frameId);
  const susp = suspOf(c.suspId);
  /*
   * A chain only exists behind a mid drive. A direct-drive hub turns the wheel with the
   * motor, so there is nothing to re-size and the lab says so rather than quietly doing
   * nothing. The multiplier is measured against the stock pairing, so a kit's advertised
   * top speed stays exactly where the maker put it until the reader moves off it.
   */
  const sprocket = kit.kind === "mid" && c.sprocketId ? sprocketOf(c.sprocketId) : null;
  const gearMult = sprocket ? sprocket.teeth / stockSprocket.rear : 1;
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
    maxVolts: Math.round(c.series * e.cellFullVolts * 10) / 10,
    weightLb: (wh / 100) * e.lbPer100Wh,
  };

  const setup: SpeedSetup = {
    batteryAmps: ctrl.batteryAmps,
    phaseAmps: ctrl.phaseAmps,
    limiterMph: ctrl.limiterMph,
    kv: kit.kv,
    ratio: kit.ratio * gearMult,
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
  /* Cruise never exceeds what the bike can actually reach - at 36V a 15 kW motor tops out under 4 mph. */
  const mph = Math.min(wanted, Math.max(1, top.topMph * 0.99));
  const d = cruiseDraw(setup, mph, effort.share);
  /** The same figure measured at the speed that was *asked for*, which is what a refusal is about. */
  const wish = cruiseDraw(setup, wanted, effort.share);
  const clamped = wanted > mph + 0.4;
  /*
   * A refused cruise has a cause, and the two cards disagree about it. Past the volts there
   * is nothing to argue with; past the *current* the speed is in the bike and the controller
   * is what says no - which is the one lesson this lab exists to teach, and the reason it is
   * a separate card instead of a second sentence on the same one. A phase-limit refusal
   * stays generic, because the honest number there is winding current, not pack current.
   */
  const starved = clamped && top.limitReason === "power" && wish.amps > ctrl.batteryAmps;
  const whPerMile = d.packW / Math.max(1, mph);
  const cruise: CruiseSpec = {
    mph,
    clamped,
    whPerMile,
    rangeMiles: whPerMile > 0 ? pack.usableWh / whPerMile : 0,
    hours: d.packW > 0 ? pack.usableWh / d.packW : 0,
    packW: d.packW,
    amps: d.amps,
    sagV: d.sagV,
    riderW: d.riderW,
    starved,
  };

  const partsWeightLb =
    frame.addedWeightLb +
    kit.addedWeightLb +
    ctrl.addedWeightLb +
    wheel.addedWeightLb +
    (frontWheel ? frontWheel.addedWeightLb : 0) +
    susp.addedWeightLb +
    pack.weightLb +
    e.sundriesLb;

  const cost: CostLine[] = [
    { label: `${kit.kind === "mid" ? "Mid drive" : "Hub"} motor · ${kit.watts}W`, usd: kit.priceUsd, note: `${kit.watts.toLocaleString("en-US")}W motor, bare` },
    ...(sprocket
      ? [
          {
            label: `${sprocket.label} sprocket`,
            usd: sprocket.priceUsd,
            note:
              sprocket.teeth === stockSprocket.rear
                ? `the stock ${stockSprocket.rear}T on a ${stockSprocket.front}T countershaft`
                : `${stockSprocket.front}T front, so this is ${gearMult > 1 ? "a lower" : "a taller"} gear than stock`,
          },
        ]
      : []),
    { label: `${ctrl.brand} ${ctrl.model}`, usd: ctrl.priceUsd, note: `${ctrl.batteryAmps}A from the pack, ${ctrl.phaseAmps}A at the windings` },
    { label: `${frame.label} frame`, usd: frame.priceUsd, note: `clears up to ${frame.maxTireIn}" of tire` },
    {
      label: susp.priceUsd > 0 ? susp.label : "Rigid fork",
      usd: susp.priceUsd,
      note: "changes weight and cost, not speed or range",
    },
    /*
     * The label quotes the nominal volts the watt-hours are computed from, with the
     * marketing bucket beside it: 46.8V x 12.8Ah closes against the 599Wh printed
     * elsewhere, while "48V" next to the same figure reads like math that doesn't
     * add up. The per-watt-hour note only states the rate when the rate actually
     * sets the price - a small pack pays the floor, which is a different sentence.
     */
    {
      label: `${nomV}V ${pack.ampHours.toFixed(1)}Ah pack (${pack.volts}V-class)`,
      usd: pack.priceUsd,
      note:
        Math.round(wh * e.pricePerWh) < e.packFloorUsd
          ? `the $${e.packFloorUsd} prebuilt floor - small packs pay more per watt-hour`
          : `about $${e.pricePerWh} per watt-hour, prebuilt`,
    },
    {
      label: frontWheel ? "Rear wheel, tire and tube" : "Wheel, tire and tube",
      usd: wheel.priceUsd,
      note: "leave it out if the kit arrives laced into a rim",
    },
    ...(frontWheel
      ? [{ label: "Front wheel, tire and tube", usd: frontWheel.priceUsd, note: "the steering end - usually smaller on e-motos" }]
      : []),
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
  if (pack.maxVolts > ctrl.voltMax) {
    issues.push({ kind: "overvoltage", numbers: [ctrl.voltMax, pack.maxVolts] });
  }
  if (c.weightLb < partsWeightLb) {
    issues.push({ kind: "light", numbers: [Math.round(partsWeightLb), Math.round(c.weightLb)] });
  }
  if (cruise.starved) {
    issues.push({ kind: "starved", numbers: [wish.amps, ctrl.batteryAmps] });
  }
  if (cruise.clamped && !cruise.starved) {
    issues.push({ kind: "clamped", numbers: [wanted, mph] });
  }
  if (effort.share < 1 && cruise.riderW > 260) {
    issues.push({ kind: "effort", numbers: [cruise.riderW] });
  }
  if (mph >= e.roughMph) {
    issues.push({ kind: "rough", numbers: [mph, e.roughMph] });
  }

  return {
    setup,
    kit,
    ctrl,
    wheel,
    frontWheel,
    frame,
    susp,
    sprocket,
    gearMult,
    effort,
    pack,
    cruise,
    top,
    partsWeightLb,
    cost: { lines: cost, totalUsd, budgetUsd: c.budgetUsd, overUsd: totalUsd - c.budgetUsd },
    issues,
  };
}

/**
 * The controller a motor arrives with, so the picker can follow the part rather than
 * leaving a mismatched box selected. Null on a bare hub, where the choice is genuinely
 * the reader's.
 */
export function stockControllerOf(motorId: string): string | null {
  return kitOf(motorId).stockControllerId;
}
