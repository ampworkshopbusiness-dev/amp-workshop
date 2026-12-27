/**
 * How the bike is set up: the tune and the mods from the garage, and what they do to the figures.
 *
 * No physics here. It only changes the inputs `speedModel` reads, so Build, the garage bike and
 * the ride all see the same machine.
 */
import { MOD_LIST, NO_MODS, modLevel, type ModLevel, type Mods } from "../data/mods";
import { LUBES, PRESSURE, SUSPENSION_PRESETS, TUNE_DIALS, TUNE_STOCK, type Tune, type TuneNumber } from "../data/tunes";
import type { SpeedSetup } from "./speedModel";

type LabRecord = Record<string, string | number | boolean> | undefined;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The tune saved on this device. `valving` is the old suspension setup picker, which presets replaced. */
export function tuneFromRecord(raw: LabRecord, valving?: unknown): Tune {
  const start = valving === "plush" ? SUSPENSION_PRESETS[1] : valving === "race" ? SUSPENSION_PRESETS[3] : SUSPENSION_PRESETS[0];
  const out: Tune = { ...TUNE_STOCK, preload: start.preload, compression: start.compression, rebound: start.rebound };
  for (const key of Object.keys(TUNE_DIALS) as TuneNumber[]) {
    const v = raw?.[key];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    out[key] = key === "limitMph" && v < 0 ? -1 : clamp(v, TUNE_DIALS[key].min, TUNE_DIALS[key].max);
  }
  const lube = LUBES.find((l) => l.id === raw?.lube);
  if (lube) out.lube = lube.id;
  return out;
}

export function modsFromRecord(raw: LabRecord): Mods {
  const out = { ...NO_MODS };
  for (const m of MOD_LIST) {
    const v = raw?.[m.id];
    if (typeof v === "number" && Number.isInteger(v) && m.levels[v]) out[m.id] = v;
  }
  return out;
}

/** Share of the motor's power the chain eats. */
const chainLoss = (t: Tune): number => {
  const off = (t.slackMm - 30) / 30;
  return off * off * (off < 0 ? 0.08 : 0.04) + t.alignMm * 0.005 + (LUBES.find((l) => l.id === t.lube) ?? LUBES[1]).loss;
};
/** What the chain passes on, against the bike as it arrives. 1 is stock. */
export const chainGain = (t: Tune): number => (1 - chainLoss(t)) / (1 - chainLoss(TUNE_STOCK));

/** Rolling drag at this pressure against the 30 psi the wheel table was read at. */
export const pressureDrag = (psi: number): number =>
  1 - ((psi - PRESSURE.refPsi) / (PRESSURE.testPsi - PRESSURE.refPsi)) * (1 - PRESSURE.testFactor);

/** What a cold or hot pack does to its resistance. 1 at 75 F. */
const packHeat = (f: number): number => (f < 75 ? 1 + (75 - f) * 0.017 : f <= 95 ? 1 - (f - 75) * 0.006 : 0.88 + (f - 95) * 0.01);
/** Share of the pack between where it is charged to and where it stops. */
const packShare = (t: Tune): number => {
  const left = 1 + 10 * ((t.cutoffV - 3) / 0.5) ** 1.5 + t.balanceMv * 0.05;
  const warm = t.packF < 75 ? 1 - (75 - t.packF) * 0.005 : 1 + Math.min(15, t.packF - 75) * 0.001;
  return Math.min(98, (t.chargePct - left) * warm);
};
/** Range the battery settings add or take, against the pack as it arrives. 1 is stock. */
export const packGain = (t: Tune = TUNE_STOCK): number => packShare(t) / packShare(TUNE_STOCK);

/** Pounds the mods add or take off. */
export const modWeight = (mods: Mods | undefined): number => MOD_LIST.reduce((n, m) => n + (modLevel(m.id, mods).lb ?? 0), 0);

/** The same bike with its tune and mods on. `chain` is false on a hub motor, which has none. */
export function applySetup(s: SpeedSetup, chain: boolean, tune: Tune = TUNE_STOCK, mods: Mods = NO_MODS): SpeedSetup {
  const fitted = MOD_LIST.map((m) => modLevel(m.id, mods));
  /** What is left after every mod has taken its share. */
  const left = (key: "air" | "pack" | "wire" | "roll") => fitted.reduce((n, l: ModLevel) => n * (1 - (l[key] ?? 0)), 1);
  const wound = 1 + (modLevel("winding", mods).kv ?? 0);
  return {
    ...s,
    limiterMph: tune.limitMph < 0 ? s.limiterMph : tune.limitMph,
    phaseAmps: (s.phaseAmps * tune.launch) / 100,
    batteryAmps: (s.batteryAmps * tune.power) / 100,
    /* A fuller pack sits a little higher in volts for the whole ride. */
    cellVolts: s.cellVolts + (tune.chargePct - TUNE_STOCK.chargePct) * 0.004,
    /* Fewer turns: faster per volt, and less copper to push through. */
    kv: s.kv * wound * (1 + tune.field / 100),
    windingOhm: ((s.windingOhm * left("wire")) / (wound * wound)) * (1 + tune.field / 50),
    packOhm: s.packOhm * left("pack") * packHeat(tune.packF),
    crr: s.crr * pressureDrag(tune.psi) * left("roll"),
    /* Sitting up catches more wind. */
    cda: s.cda * left("air") * (1 + tune.barMm * 0.0012),
    weightLb: Math.max(100, s.weightLb + modWeight(mods)),
    motors: 1 + (modLevel("second", mods).motor ?? 0),
    gain: chain ? chainGain(tune) : 1,
  };
}

/** Mods the ride leaves off until the rider has the gear score for them. */
export function rideableMods(mods: Mods | undefined, gear: number): Mods {
  const out = { ...NO_MODS, ...mods };
  for (const m of MOD_LIST) while (out[m.id] > 0 && (modLevel(m.id, out).gear ?? 0) > gear) out[m.id] -= 1;
  return out;
}
export const isStockTune = (t: Tune): boolean => (Object.keys(TUNE_STOCK) as (keyof Tune)[]).every((k) => t[k] === TUNE_STOCK[k]);
export const modCount = (m: Mods): number => MOD_LIST.filter((x) => m[x.id] > 0).length;
