/**
 * The tuning bench's planner: a visitor's ask, a parameter sheet, and the route through it.
 *
 * There is no physics here. Every figure comes from `simulate` and `cruiseDraw`, the same two
 * functions the speed and build labs use; this file only chooses inputs, ranks the changes that
 * move them, and reports the warnings those choices earn.
 *
 * The potential is a search, not a promised number. It pushes each control to the end of its
 * drag that helps the chosen objective, keeps only rating-clean combinations, and repeats until
 * no move improves the figure. Settings are exhausted before parts, so the page can show what a
 * free reprogram is worth before it asks anyone to buy a motor. The one-step hints are a separate,
 * smaller search: they name the next useful move rather than the final fantasy.
 */
import {
  batteryPacks,
  buildEstimates,
  controllers,
  frames,
  motorKits,
  wheelChoices,
} from "../data/builds";
import {
  TUNE_CONTROL_LIST,
  TUNE_LIMITS,
  TUNE_OBJECTIVES,
  TUNE_POSTURES,
  TUNE_SERIES,
  TUNE_STOCK,
  TUNE_TEXTURES,
  type TuneControl,
  type TuneObjectiveId,
  type TuneTier,
} from "../data/tunes";
import { allControllers, allMotors, allPacks, planBuild, stockControllerOf, type BuildChoices } from "./buildModel";
import { cruiseDraw, SETUP_LIMITS, simulate, type SpeedSetup } from "./speedModel";

const HP_W = 745.7;
const LB = 0.45359237;
const MPH = 0.44704;
const G = 9.80665;
const RHO_AIR = 1.225;

export type TuneConfig = BuildChoices & {
  batteryAmps: number;
  phaseAmps: number;
  limiterMph: number;
  ratioMult: number;
  pressurePsi: number;
  postureId: string;
  textureId: string;
};

const stockController = controllers.find((c) => c.id === TUNE_STOCK.controllerId) ?? controllers[0];

export const TUNE_DEFAULTS: TuneConfig = {
  ...TUNE_STOCK,
  batteryAmps: stockController.batteryAmps,
  phaseAmps: stockController.phaseAmps,
  limiterMph: stockController.limiterMph,
};

export type TuneIssueKind =
  | "overvolt"
  | "wound"
  | "harsh"
  | "rating"
  | "class"
  | "speedo"
  | "nochange"
  | "cruise"
  | "wall";

export interface TuneIssue {
  kind: TuneIssueKind;
  numbers: number[];
}

export interface TuneFigures {
  mph: number;
  freeMph: number;
  launchNm: number;
  pullN: number;
  rangeMiles: number;
  rangeMph: number;
  rangeHeld: boolean;
  whPerMile: number;
  peakHp: number;
  peakPowerMph: number;
  amps: number;
  fullVolts: number;
}

export interface TuneCoupledChange {
  controlId: string;
  from: number | string;
  to: number | string;
}

export interface TuneStep {
  controlId: string;
  from: number | string;
  to: number | string;
  tier: TuneTier;
  /** Controls that moved with this one: a motor can carry a box and pack, a wheel a frame. */
  coupled: TuneCoupledChange[];
  now: TuneFigures;
  gain: number;
}

export interface TuneHint {
  controlId: string;
  to: number | string;
  coupled: TuneCoupledChange[];
  gain: number;
}

export interface TuneChange {
  controlId: string;
  from: number | string;
  to: number | string;
  delta: { mph: number; launchNm: number; peakHp: number; rangeMiles: number };
}

export interface TuneClimb {
  cfg: TuneConfig;
  now: TuneFigures;
  steps: TuneStep[];
}

export interface TunePlan {
  objective: TuneObjectiveId;
  target: number;
  cfg: TuneConfig;
  now: TuneFigures;
  bench: TuneClimb;
  parts: TuneClimb;
  potential: TuneFigures | null;
  hints: TuneHint[];
  changes: TuneChange[];
  issues: TuneIssue[];
  reached: boolean;
  potentialReached: boolean;
  short: number;
  headroomMph: number;
  demandHp: number;
  wall: number;
}

const round = (n: number, places = 1) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

const kitOf = (id: string) => allMotors.find((k) => k.id === id) ?? motorKits[0];
const ctrlOf = (id: string) => allControllers.find((c) => c.id === id) ?? controllers[0];
const wheelOf = (id: string) => wheelChoices.find((w) => w.id === id) ?? wheelChoices[4];
const frameOf = (id: string) => frames.find((f) => f.id === id) ?? frames[0];
const postureOf = (id: string) => TUNE_POSTURES.find((p) => p.id === id) ?? TUNE_POSTURES[0];
const controlOf = (id: string): TuneControl | undefined => TUNE_CONTROL_LIST.find((c) => c.id === id);

/** The same casing, measured across the pressure band in `TUNE_LIMITS`. */
function pressureFactor(psi: number): number {
  const lo = TUNE_LIMITS.pressureMinPsi;
  const hi = TUNE_LIMITS.pressureMaxPsi;
  const ref = TUNE_LIMITS.pressureRefPsi;
  const p = Math.min(hi, Math.max(lo, psi));
  const t = (p - ref) / (hi - ref);
  return 1 - t * (1 - TUNE_LIMITS.pressureBestFactor);
}

/** The tread pattern's multiplier on the wheel's base rolling resistance. */
function textureFactor(textureId: string): number {
  return TUNE_TEXTURES.find((t) => t.id === textureId)?.factor ?? 1;
}

/** The parts and setup the sheet describes. `planBuild` owns the pack and resistance arithmetic. */
function bike(cfg: TuneConfig) {
  const plan = planBuild(cfg);
  const setup: SpeedSetup = {
    ...plan.setup,
    batteryAmps: cfg.batteryAmps,
    phaseAmps: cfg.phaseAmps,
    limiterMph: cfg.limiterMph,
    ratio: plan.kit.ratio * cfg.ratioMult,
    crr: plan.wheel.crr * pressureFactor(cfg.pressurePsi) * textureFactor(cfg.textureId),
    cda: postureOf(cfg.postureId).cda,
  };
  return { ...plan, setup, posture: postureOf(cfg.postureId) };
}

/**
 * One figure set. Range is asked at the reader's speed and never quietly clamped to an easier
 * ride: a bike that cannot hold that cruise has no honest distance number, so it gets zero and
 * the `cruise` card explains the empty cell.
 */
function figures(cfg: TuneConfig): TuneFigures {
  const b = bike(cfg);
  const top = simulate(b.setup);
  const rangeMph = Math.max(5, cfg.cruiseMph);
  const d = cruiseDraw(b.setup, rangeMph);
  const whPerMile = d.packW / Math.max(1, rangeMph);
  const rangeHeld = top.topMph >= rangeMph - 0.05 && d.holds && !d.starved;
  return {
    mph: top.topMph,
    freeMph: top.unlimitedTopMph,
    launchNm: top.launchTorqueNm,
    pullN: top.pullN,
    rangeMiles: rangeHeld && whPerMile > 0 ? b.pack.usableWh / whPerMile : 0,
    rangeMph,
    rangeHeld,
    whPerMile,
    peakHp: top.peakPowerW / HP_W,
    peakPowerMph: top.peakPowerMph,
    amps: d.amps,
    fullVolts: cfg.series * buildEstimates.cellFullVolts,
  };
}

/** A combination the lab is willing to call a potential: windings, controller and frame all agree. */
function clean(cfg: TuneConfig): boolean {
  const b = bike(cfg);
  return (
    cfg.series >= b.kit.sMin &&
    cfg.series <= b.kit.sMax &&
    cfg.series * buildEstimates.cellFullVolts <= b.ctrl.voltMax + 1e-9 &&
    b.wheel.tireDiameterIn <= b.frame.maxTireIn + 0.01
  );
}

/** Search moves may model a lower limit, but never ask more of a box than its listing. */
function capCurrents(cfg: TuneConfig): TuneConfig {
  const ctrl = ctrlOf(cfg.controllerId);
  return {
    ...cfg,
    batteryAmps: Math.min(cfg.batteryAmps, ctrl.batteryAmps),
    phaseAmps: Math.min(cfg.phaseAmps, ctrl.phaseAmps),
  };
}

function withinCurrentRatings(cfg: TuneConfig): boolean {
  const ctrl = ctrlOf(cfg.controllerId);
  return cfg.batteryAmps <= ctrl.batteryAmps + 1e-9 && cfg.phaseAmps <= ctrl.phaseAmps + 1e-9;
}

const CONTROL_KEY: Record<string, keyof TuneConfig> = {
  motor: "motorId",
  controller: "controllerId",
  wheel: "wheelId",
  frame: "frameId",
  posture: "postureId",
  gear: "ratioMult",
  pressure: "pressurePsi",
  texture: "textureId",
  weight: "weightLb",
  limiter: "limiterMph",
  series: "series",
  ampHours: "ampHours",
  battery: "batteryId",
  batteryAmps: "batteryAmps",
  phaseAmps: "phaseAmps",
  cruiseMph: "cruiseMph",
};

export function controlValue(cfg: TuneConfig, id: string): number | string {
  return cfg[CONTROL_KEY[id]] as number | string;
}

/**
 * One control moved. A motor carries the controller it ships with, and a wheel carries the
 * lightest frame that clears it, because a hint that describes an impossible combination is
 * worse than no hint. Both remain ordinary controls the visitor can change again.
 */
export function withControl(cfg: TuneConfig, id: string, value: number | string): TuneConfig {
  const next = { ...cfg };
  switch (id) {
    case "motor": {
      next.motorId = String(value);
      next.ratioMult = 1;
      const kit = kitOf(next.motorId);
      const validWith = (c: (typeof controllers)[number]) =>
        TUNE_SERIES.filter((s) => s >= kit.sMin && s <= kit.sMax && s * buildEstimates.cellFullVolts <= c.voltMax + 1e-9);
      let valid = validWith(ctrlOf(next.controllerId));
      if (!valid.length) {
        const stockId = stockControllerOf(next.motorId);
        if (stockId) {
          next.controllerId = stockId;
          const c = ctrlOf(stockId);
          next.batteryAmps = c.batteryAmps;
          next.phaseAmps = c.phaseAmps;
          next.limiterMph = c.limiterMph;
          valid = validWith(c);
        }
      }
      if (valid.length && !valid.includes(next.series)) {
        next.series = valid.reduce((best, s) => (Math.abs(s - next.series) < Math.abs(best - next.series) ? s : best), valid[0]);
      }
      break;
    }
    case "controller": {
      next.controllerId = String(value);
      const c = ctrlOf(next.controllerId);
      next.batteryAmps = c.batteryAmps;
      next.phaseAmps = c.phaseAmps;
      next.limiterMph = c.limiterMph;
      break;
    }
    case "posture":
      next.postureId = String(value);
      break;
    case "wheel": {
      next.wheelId = String(value);
      const tire = wheelOf(next.wheelId).tireDiameterIn;
      if (tire > frameOf(next.frameId).maxTireIn + 0.01) {
        const fit = frames
          .filter((f) => tire <= f.maxTireIn + 0.01)
          .sort((a, b) => a.addedWeightLb - b.addedWeightLb)[0];
        if (fit) next.frameId = fit.id;
      }
      break;
    }
    case "frame":
      next.frameId = String(value);
      break;
    case "series":
      next.series = Number(value);
      break;
    case "ampHours":
      next.ampHours = Number(value);
      break;
    case "battery": {
      /*
       * Naming a pack means buying its numbers too, so both drags move with it. Picking
       * "none" leaves them where they are: the reader was already running a ladder pack, and
       * un-pinning it should not silently rewrite the bike they set up.
       */
      const pack = allPacks.find((b) => b.id === String(value)) ?? null;
      next.batteryId = pack ? pack.id : null;
      if (pack) {
        next.series = pack.series;
        next.ampHours = pack.ampHours;
      }
      break;
    }
    case "batteryAmps":
      next.batteryAmps = Number(value);
      break;
    case "phaseAmps":
      next.phaseAmps = Number(value);
      break;
    case "limiter":
      next.limiterMph = Number(value);
      break;
    case "pressure":
      next.pressurePsi = Number(value);
      break;
    case "texture":
      next.textureId = String(value);
      break;
    case "weight":
      next.weightLb = Number(value);
      break;
    case "gear":
      next.ratioMult = Number(value);
      break;
    case "cruiseMph":
      next.cruiseMph = Number(value);
      break;
  }
  return next;
}

/** Apply a searched move as the exact set of control values it recorded. */
export function applyTuneChanges(
  cfg: TuneConfig,
  changes: { controlId: string; to: number | string }[],
): TuneConfig {
  const next = { ...cfg };
  for (const change of changes) {
    const key = CONTROL_KEY[change.controlId];
    if (key) Object.assign(next, { [key]: change.to });
  }
  return next;
}

const AH_LADDER = [4, 6, 8, 10, 12.8, 15, 17, 20, 24, 30, 40, 60];

/** The largest listed pack both the windings and the controller are rated for. */
function maxSeries(cfg: TuneConfig): number {
  const b = bike(cfg);
  const cap = Math.min(b.kit.sMax, Math.floor((b.ctrl.voltMax + 1e-9) / buildEstimates.cellFullVolts));
  return TUNE_SERIES.filter((s) => s <= cap).pop() ?? cfg.series;
}

function nextIn(ladder: number[], value: number, direction: 1 | -1): number {
  return direction === 1
    ? (ladder.find((n) => n > value + 1e-6) ?? ladder[ladder.length - 1])
    : ([...ladder].reverse().find((n) => n < value - 1e-6) ?? ladder[0]);
}

function pickValues(current: string, ids: string[]): string[] {
  return ids.filter((id) => id !== current);
}

/** The end of each drag that can help this objective, not a guessed performance table. */
function extremeValues(cfg: TuneConfig, id: string, objective: TuneObjectiveId): (number | string)[] {
  switch (id) {
    case "series": {
      const max = maxSeries(cfg);
      return max > cfg.series ? [max] : [];
    }
    case "ampHours":
      return cfg.ampHours < buildEstimates.packAhMax ? [buildEstimates.packAhMax] : [];
    case "batteryAmps":
      return cfg.batteryAmps < ctrlOf(cfg.controllerId).batteryAmps ? [ctrlOf(cfg.controllerId).batteryAmps] : [];
    case "phaseAmps":
      return cfg.phaseAmps < ctrlOf(cfg.controllerId).phaseAmps ? [ctrlOf(cfg.controllerId).phaseAmps] : [];
    case "limiter":
      return cfg.limiterMph > 0 ? [0] : [];
    case "pressure":
      return cfg.pressurePsi < TUNE_LIMITS.pressureMaxPsi ? [TUNE_LIMITS.pressureMaxPsi] : [];
    case "texture":
      return objective === "torque" ? [] : pickValues(cfg.textureId, TUNE_TEXTURES.map((t) => t.id));
    case "weight":
      return cfg.weightLb > SETUP_LIMITS.weightLb[0] ? [SETUP_LIMITS.weightLb[0]] : [];
    case "gear": {
      if (kitOf(cfg.motorId).ratio <= 1) return [];
      const lo = TUNE_LIMITS.gearMinMult;
      const hi = TUNE_LIMITS.gearMaxMult;
      return objective === "torque" ? (cfg.ratioMult < hi ? [hi] : []) : [lo, hi].filter((n) => Math.abs(n - cfg.ratioMult) > 0.001);
    }
    case "posture":
      return pickValues(cfg.postureId, TUNE_POSTURES.map((p) => p.id));
    case "motor":
      return pickValues(cfg.motorId, motorKits.map((m) => m.id));
    case "controller":
      return pickValues(cfg.controllerId, controllers.map((c) => c.id));
    /*
     * Only packs the windings and the board are rated for. A hint that reaches past the
     * controller's voltage ceiling would be the lab recommending a blown box, so the ceiling
     * is applied here rather than left for the red warning to catch.
     */
    case "battery":
      return pickValues(cfg.batteryId ?? "", batteryPacks.filter((b) => b.series <= maxSeries(cfg)).map((b) => b.id));
    case "wheel":
      return pickValues(cfg.wheelId, wheelChoices.map((w) => w.id));
    default:
      return [];
  }
}

/** The next useful nudge, which is what a yellow hint names. */
function stepValues(cfg: TuneConfig, id: string, objective: TuneObjectiveId): (number | string)[] {
  switch (id) {
    case "series": {
      const next = nextIn(TUNE_SERIES, cfg.series, 1);
      return next <= maxSeries(cfg) ? [next] : [];
    }
    case "ampHours":
      return [nextIn(AH_LADDER, cfg.ampHours, 1)];
    case "batteryAmps":
      return [Math.min(ctrlOf(cfg.controllerId).batteryAmps, cfg.batteryAmps + 10)];
    case "phaseAmps":
      return [Math.min(ctrlOf(cfg.controllerId).phaseAmps, cfg.phaseAmps + 20)];
    case "limiter":
      return cfg.limiterMph > 0 ? [0] : [];
    case "pressure":
      return [Math.min(TUNE_LIMITS.pressureMaxPsi, cfg.pressurePsi + 5)];
    case "weight":
      return [Math.max(SETUP_LIMITS.weightLb[0], cfg.weightLb - 10)];
    case "gear": {
      if (kitOf(cfg.motorId).ratio <= 1) return [];
      const lo = TUNE_LIMITS.gearMinMult;
      const hi = TUNE_LIMITS.gearMaxMult;
      const down = Math.max(lo, round(cfg.ratioMult - 0.06, 3));
      const up = Math.min(hi, round(cfg.ratioMult + 0.06, 3));
      return objective === "torque" ? (up > cfg.ratioMult ? [up] : []) : [down, up].filter((n) => Math.abs(n - cfg.ratioMult) > 0.001);
    }
    default:
      return extremeValues(cfg, id, objective);
  }
}

const figureOf = (f: TuneFigures, objective: TuneObjectiveId): number => f[TUNE_OBJECTIVES[objective].figure];
const epsilonFor = (f: TuneFigures, objective: TuneObjectiveId): number =>
  Math.max(0.01, Math.abs(figureOf(f, objective)) * 0.0005);

/** A motor is compared at its best gearing too, or a direct-drive hub wins a torque search by accident. */
function fairCandidates(cfg: TuneConfig, id: string, value: number | string, objective: TuneObjectiveId): TuneConfig[] {
  const next = capCurrents(withControl(cfg, id, value));
  if (id !== "motor" || kitOf(next.motorId).ratio <= 1) return [next];
  const gears = [next.ratioMult, ...extremeValues(next, "gear", objective)];
  return [...new Set(gears)].map((g) => capCurrents(withControl(next, "gear", g)));
}

/** Repeatedly take the largest rating-clean improvement, one control at a time. */
function climb(start: TuneConfig, objective: TuneObjectiveId, tiers: TuneTier[]): TuneClimb {
  let cfg = { ...start };
  let now = figures(cfg);
  const steps: TuneStep[] = [];

  for (let pass = 0; pass < 12; pass++) {
    let best: { cfg: TuneConfig; now: TuneFigures; controlId: string; from: number | string; to: number | string; gain: number; coupled: TuneCoupledChange[] } | null = null;
    for (const control of TUNE_CONTROL_LIST) {
      if (!tiers.includes(control.tier) || control.id === "cruiseMph" || control.id === "frame") continue;
      for (const value of extremeValues(cfg, control.id, objective)) {
        for (const next of fairCandidates(cfg, control.id, value, objective)) {
          if (!clean(next) || !withinCurrentRatings(next)) continue;
          const after = figures(next);
          const gain = figureOf(after, objective) - figureOf(now, objective);
          if (gain > epsilonFor(now, objective) && (!best || gain > best.gain)) {
            best = {
              cfg: next,
              now: after,
              controlId: control.id,
              from: controlValue(cfg, control.id),
              to: value,
              gain,
              coupled: TUNE_CONTROL_LIST.filter(
                (c) => c.id !== control.id && controlValue(cfg, c.id) !== controlValue(next, c.id),
              ).map((c) => ({
                controlId: c.id,
                from: controlValue(cfg, c.id),
                to: controlValue(next, c.id),
              })),
            };
          }
        }
      }
    }
    if (!best) break;
    cfg = best.cfg;
    now = best.now;
    steps.push({ controlId: best.controlId, from: best.from, to: best.to, tier: controlOf(best.controlId)?.tier ?? "part", coupled: best.coupled, now, gain: best.gain });
  }
  return { cfg, now, steps };
}

/** Ranked next moves, small enough to actually try one at a time. */
function hintsFor(cfg: TuneConfig, objective: TuneObjectiveId): TuneHint[] {
  const now = figures(cfg);
  const out: TuneHint[] = [];
  for (const control of TUNE_CONTROL_LIST) {
    if (control.id === "cruiseMph" || control.id === "frame") continue;
    for (const value of stepValues(cfg, control.id, objective)) {
      const next = capCurrents(withControl(cfg, control.id, value));
      if (!clean(next) || !withinCurrentRatings(next)) continue;
      const gain = figureOf(figures(next), objective) - figureOf(now, objective);
      if (gain > epsilonFor(now, objective)) {
        out.push({
          controlId: control.id,
          to: value,
          coupled: TUNE_CONTROL_LIST.filter(
            (c) => c.id !== control.id && controlValue(cfg, c.id) !== controlValue(next, c.id),
          ).map((c) => ({ controlId: c.id, from: controlValue(cfg, c.id), to: controlValue(next, c.id) })),
          gain,
        });
      }
    }
  }
  return out.sort((a, b) => b.gain - a.gain).slice(0, 3);
}

/** What each off-stock control is currently worth, measured by taking that one back out. */
function changesFor(cfg: TuneConfig): TuneChange[] {
  const now = figures(cfg);
  const out: TuneChange[] = [];
  for (const control of TUNE_CONTROL_LIST) {
    const from = controlValue(TUNE_DEFAULTS, control.id);
    const to = controlValue(cfg, control.id);
    if (from === to) continue;
    const before = figures(withControl(cfg, control.id, from));
    out.push({
      controlId: control.id,
      from,
      to,
      delta: {
        mph: now.mph - before.mph,
        launchNm: now.launchNm - before.launchNm,
        peakHp: now.peakHp - before.peakHp,
        rangeMiles: now.rangeMiles - before.rangeMiles,
      },
    });
  }
  return out;
}

/** The least power any rider here needs just to push the air and tires at this speed. */
function demandHp(mph: number): number {
  const v = Math.max(1, mph) * MPH;
  const mass = SETUP_LIMITS.weightLb[0] * LB;
  const cda = Math.min(...TUNE_POSTURES.map((p) => p.cda));
  const crr = Math.min(...wheelChoices.map((w) => w.crr)) * TUNE_LIMITS.pressureBestFactor;
  const rolling = crr * mass * G * v;
  const aero = 0.5 * RHO_AIR * cda * v ** 3;
  return (rolling + aero) / HP_W;
}

function issuesFor(cfg: TuneConfig, now: TuneFigures, objective: TuneObjectiveId, target: number, potential: TuneFigures | null): TuneIssue[] {
  const b = bike(cfg);
  const stockWheel = wheelOf(TUNE_STOCK.wheelId);
  const issues: TuneIssue[] = [];
  if (now.fullVolts > b.ctrl.voltMax + 0.05) {
    issues.push({ kind: "overvolt", numbers: [round(now.fullVolts, 1), b.ctrl.voltMax] });
  }
  if (cfg.series < b.kit.sMin || cfg.series > b.kit.sMax) {
    issues.push({ kind: "wound", numbers: [cfg.series, b.kit.sMin, b.kit.sMax] });
  }
  if (b.setup.crr < stockWheel.crr - 0.0001) {
    issues.push({ kind: "harsh", numbers: [round(b.setup.crr, 4), round(stockWheel.crr, 4)] });
  }
  const intent = objective === "speed" ? Math.max(target, now.mph) : now.mph;
  if (intent > TUNE_LIMITS.tireRatingMph) {
    issues.push({ kind: "rating", numbers: [round(intent, 1), TUNE_LIMITS.tireRatingMph] });
  }
  if (intent > TUNE_LIMITS.classTopMph) {
    issues.push({ kind: "class", numbers: [round(intent, 1), TUNE_LIMITS.classTopMph] });
  }
  const geared = Math.abs(cfg.ratioMult - 1) > 0.001;
  const bigger = b.wheel.tireDiameterIn > stockWheel.tireDiameterIn + 0.01;
  if (bigger || geared) {
    const over = (1 / cfg.ratioMult) * (b.wheel.tireDiameterIn / stockWheel.tireDiameterIn) - 1;
    const shown = Math.round(intent / (1 + over));
    issues.push({ kind: "speedo", numbers: [round(over * 100, 1), shown, round(shown * (1 + over), 1)] });
  }
  const headroomMph = Math.max(0, now.freeMph - now.mph);
  if (objective === "speed" && target > now.mph + 0.05 && headroomMph > TUNE_LIMITS.deadMph) {
    issues.push({ kind: "nochange", numbers: [round(now.mph, 1), round(headroomMph, 1)] });
  }
  if (!now.rangeHeld) {
    issues.push({ kind: "cruise", numbers: [round(now.rangeMph, 1), round(now.mph, 1)] });
  }
  const wall = TUNE_OBJECTIVES[objective].wall;
  if (potential && target > figureOf(potential, objective) + epsilonFor(potential, objective)) {
    issues.push({
      kind: "wall",
      numbers: [round(target, 1), round(figureOf(potential, objective), 1), wall, objective === "speed" ? round(demandHp(target), 0) : 0],
    });
  }
  return issues;
}

/** The plan for one sheet, one objective and one target. */
export function planTune(input: TuneConfig, objective: TuneObjectiveId, target: number): TunePlan {
  const cfg = { ...TUNE_DEFAULTS, ...input };
  const now = figures(cfg);
  const valid = clean(cfg);
  const bench = valid ? climb(cfg, objective, ["setting"]) : { cfg, now, steps: [] };
  const partClimb = valid ? climb(bench.cfg, objective, ["part"]) : { cfg, now, steps: [] };
  const parts: TuneClimb = { cfg: partClimb.cfg, now: partClimb.now, steps: [...bench.steps, ...partClimb.steps] };
  const potential = valid ? parts.now : null;
  const wall = TUNE_OBJECTIVES[objective].wall;
  const current = figureOf(now, objective);
  const ceiling = potential ? figureOf(potential, objective) : current;
  return {
    objective,
    target,
    cfg,
    now,
    bench,
    parts,
    potential,
    hints: valid ? hintsFor(cfg, objective) : [],
    changes: changesFor(cfg),
    issues: issuesFor(cfg, now, objective, target, potential),
    reached: current >= target - epsilonFor(now, objective),
    potentialReached: ceiling >= target - epsilonFor(now, objective),
    short: round(Math.max(0, target - current), 1),
    headroomMph: round(Math.max(0, now.freeMph - now.mph), 1),
    demandHp: objective === "speed" ? round(demandHp(target), 0) : 0,
    wall,
  };
}

export const tuneOf = (id: string): TuneControl | undefined => controlOf(id);
