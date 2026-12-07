/**
 * The tuning lab's planner: it chooses inputs, then asks `speedModel` what they do.
 *
 * This file contains no physics. Every speed, every newton and every watt-hour here comes out
 * of the same `simulate` and `cruiseDraw` the speed lab and the build lab already use, because a
 * second model would let two tabs disagree about one bike - which is the failure this site has
 * been built to avoid. What is *not* in `speedModel.ts` stays out here too: no traction limit,
 * no thermal derating, no field weakening. A reader who wants those gets the paragraph that says
 * why they are missing, not a number pretending they are included.
 *
 * What this file adds is the parts list applied in order, a per-step ledger so a change's cost is
 * visible next to its gain, and the warning cards. The order matters and is the reader's: tunes
 * compound through the sag coupling, so a taller gear bought after a bigger pack is not the same
 * deal as one bought before it. The ledger is honest about that by re-running the whole model
 * after each tune rather than adding up a table of expected gains.
 *
 * The base bike is `planBuild(TUNE_STOCK)` - the same BBS02 the build lab would quote, down to
 * the pack's internal resistance and the watt-hours the range figure divides by. One bike, two
 * questions asked of it.
 */
import { buildEstimates } from "../data/builds";
import { TUNES, TUNE_LIMITS, TUNE_STOCK, type Tune } from "../data/tunes";
import type { BuildChoices } from "./buildModel";
import { planBuild } from "./buildModel";
import { cruiseDraw, simulate, type SpeedSetup } from "./speedModel";

/** The stock bike, checked against the build lab's own shape so a typo fails the build. */
const STOCK: BuildChoices = TUNE_STOCK;

export type TuneIssueKind =
  | "overvolt"
  | "wound"
  | "clearance"
  | "harsh"
  | "nochange"
  | "rating"
  | "class"
  | "speedo";

/**
 * Same contract as the build lab's `BuildIssue`: a kind and its numbers, never a sentence.
 * The wording lives in `copy.labs.tuning.panel.issues` so it stays editable from a phone.
 */
export interface TuneIssue {
  kind: TuneIssueKind;
  numbers: number[];
}

/** One question the lab asks the model, at every stage of a build-up. */
export interface TuneFigures {
  /** Top speed with the limiter as it currently stands. */
  mph: number;
  /** Top speed with it switched off, which is the ceiling the mechanical tunes move. */
  freeMph: number;
  /** Newton-metres at the axle from a stop. */
  launchNm: number;
  /** Newtons of drive left at the model's fixed mid-range speed. */
  pullN: number;
  /** Miles at the stock cruise speed on the stock pack's usable watt-hours. */
  rangeMiles: number;
  whPerMile: number;
  /** Peak acceleration in g, straight from the run. */
  peakG: number;
  /** Pack current at the cruise speed, amps. */
  amps: number;
  /** Full-charge pack volts, which is what a controller's rating is tested against. */
  fullVolts: number;
}

/** A ledger row: the bike after this tune, and what this tune alone changed. */
export interface TuneStep extends TuneFigures {
  id: string;
  dMph: number;
  dFree: number;
  dLaunch: number;
  dPull: number;
  dRange: number;
}

export interface TunePlan {
  /** The setup every figure below was computed from, after every tune in `ids`. */
  setup: SpeedSetup;
  base: TuneFigures;
  now: TuneFigures;
  steps: TuneStep[];
  issues: TuneIssue[];
  targetMph: number;
  reached: boolean;
  /** How much the tuned bike still cannot get to, mph. */
  shortMph: number;
  /** What the limiter alone is holding the bike back by, mph. */
  headroomMph: number;
}

const round = (n: number, places = 1) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/**
 * The tune applied to a copy of the setup.
 *
 * Multipliers first, then absolutes, which is the only order that lets a tune say "run the same
 * pack at 14S" without depending on what the previous chip happened to do to it.
 */
function applyTune(setup: SpeedSetup, tune: Tune): SpeedSetup {
  const next = { ...setup };
  for (const [axis, by] of Object.entries(tune.mult ?? {})) next[axis as keyof SpeedSetup] *= by;
  for (const [axis, to] of Object.entries(tune.set ?? {})) next[axis as keyof SpeedSetup] = to;
  return next;
}

/**
 * Everything the ledger shows for one setup.
 *
 * Nothing here is rounded: the ledger's per-tune deltas have to add up to the difference between
 * the first and last row, and a figure trimmed to two decimals in nine rows drifts a tenth of a
 * mile. Rounding belongs to the card that prints a number, and to `toFixed` in the component.
 *
 * The cruise speed and the usable watt-hours are held at the stock bike's figures on purpose:
 * range is only comparable between rows if the same amount of energy and the same riding speed
 * are being asked about. A real series conversion changes the cell count, and the pack card says
 * that out loud instead of inventing a watt-hour figure for it.
 */
function figures(setup: SpeedSetup, usableWh: number, cruiseMph: number, share: number): TuneFigures {
  const top = simulate(setup);
  const mph = Math.min(cruiseMph, Math.max(5, top.topMph * 0.99));
  const d = cruiseDraw(setup, mph, share);
  const whPerMile = d.packW / Math.max(1, mph);
  return {
    mph: top.topMph,
    freeMph: top.unlimitedTopMph,
    launchNm: top.launchTorqueNm,
    pullN: top.pullN,
    rangeMiles: whPerMile > 0 ? usableWh / whPerMile : 0,
    whPerMile,
    peakG: top.peakAccelG,
    amps: d.amps,
    fullVolts: setup.cellsSeries * buildEstimates.cellFullVolts,
  };
}

/**
 * The plan for one set of tunes at one target speed.
 *
 * `targetMph` is the reader's ask, and it is only ever a *judge* here - it moves the legality and
 * tire-marking cards, never the physics. The bike does not know what you wanted.
 */
export function planTune(ids: string[], targetMph: number): TunePlan {
  const stock = planBuild(STOCK);
  const { kit, ctrl, frame, effort } = stock;
  const stockSetup = stock.setup;
  const usableWh = stock.pack.usableWh;
  const cruiseMph = Math.max(5, STOCK.cruiseMph);
  const share = effort.share;

  const base = figures(stockSetup, usableWh, cruiseMph, share);
  const steps: TuneStep[] = [];
  let setup = stockSetup;
  let now = base;

  for (const id of ids) {
    const tune = TUNES.find((t) => t.id === id);
    if (!tune) continue;
    const before = now;
    setup = applyTune(setup, tune);
    now = figures(setup, usableWh, cruiseMph, share);
    steps.push({
      id,
      ...now,
      dMph: now.mph - before.mph,
      dFree: now.freeMph - before.freeMph,
      dLaunch: now.launchNm - before.launchNm,
      dPull: now.pullN - before.pullN,
      dRange: now.rangeMiles - before.rangeMiles,
    });
  }

  /*
   * Flags and figures only, and in the order a rider would care: what could hurt the bike, then
   * what the ask itself runs into, then what the change quietly costs. `scripts/check-builds.mjs`
   * re-derives each condition from the raw tables, so one of these drifting from its sentence in
   * copy is a build failure rather than a wrong claim on a page.
   */
  const issues: TuneIssue[] = [];
  if (now.fullVolts > ctrl.voltMax) {
    issues.push({ kind: "overvolt", numbers: [round(now.fullVolts, 1), ctrl.voltMax] });
  }
  if (setup.cellsSeries < kit.sMin || setup.cellsSeries > kit.sMax) {
    issues.push({ kind: "wound", numbers: [setup.cellsSeries, kit.sMin, kit.sMax] });
  }
  if (setup.tireDiameterIn > frame.maxTireIn + 0.01) {
    issues.push({ kind: "clearance", numbers: [round(setup.tireDiameterIn, 1), frame.maxTireIn] });
  }
  if (targetMph > TUNE_LIMITS.tireRatingMph) {
    issues.push({ kind: "rating", numbers: [targetMph, TUNE_LIMITS.tireRatingMph] });
  }
  if (targetMph > TUNE_LIMITS.classTopMph) {
    issues.push({ kind: "class", numbers: [targetMph, TUNE_LIMITS.classTopMph] });
  }
  /*
   * One figure covers both causes, because they are the same mistake: the display is told what
   * the wheel does and then you change what the wheel does. A taller gear lowers the motor's rpm
   * per wheel turn, a bigger tire covers more ground per turn - both make the shown number wrong
   * in the same direction, and a rider finds that out at a speed trap or a flat battery.
   */
  const geared = Math.abs(setup.ratio / stockSetup.ratio - 1) > 0.001;
  const bigger = setup.tireDiameterIn > stockSetup.tireDiameterIn + 0.01;
  if (bigger || geared) {
    const over = (stockSetup.ratio / setup.ratio) * (setup.tireDiameterIn / stockSetup.tireDiameterIn) - 1;
    const shown = Math.round(targetMph / (1 + over));
    issues.push({ kind: "speedo", numbers: [round(over * 100, 1), shown, round(shown * (1 + over), 1)] });
  }
  if (setup.crr < stockSetup.crr - 0.0001) {
    issues.push({ kind: "harsh", numbers: [round(setup.crr, 4), round(stockSetup.crr, 4)] });
  }
  /*
   * The one card that is about the ask rather than the part: the last chip bought less than a
   * tenth of a mph, the target is still out of reach, and the limiter is still sitting on the
   * speed. That combination is the lab's whole lesson in one sentence - a taller gear and a
   * bigger pack are real, and they are worth nothing while a setting decides the top speed.
   * Once the limiter is off, `headroomMph` goes to zero and the card cannot fire again, so a
   * flat chip at that point stays in the ledger rather than getting a diagnosis it has not earned.
   */
  const last = steps[steps.length - 1];
  const headroomMph = Math.max(0, now.freeMph - now.mph);
  const shortMph = Math.max(0, targetMph - now.mph);
  if (
    last &&
    last.dMph < TUNE_LIMITS.deadMph &&
    shortMph > 0.05 &&
    headroomMph > TUNE_LIMITS.deadMph
  ) {
    issues.push({ kind: "nochange", numbers: [round(last.dMph, 1), round(headroomMph, 1)] });
  }

  return {
    setup,
    base,
    now,
    steps,
    issues,
    targetMph,
    reached: now.mph >= targetMph - 0.05,
    shortMph: round(shortMph, 1),
    headroomMph: round(headroomMph, 1),
  };
}

/** The tunes, in the order the lab prints them, so a chip list and the model cannot diverge. */
export const tuneList = TUNES;

/** The label and the explanation for one tune, for the ledger and the recipe. */
export const tuneOf = (id: string): Tune | undefined => TUNES.find((t) => t.id === id);
