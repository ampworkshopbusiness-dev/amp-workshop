/**
 * What the Lab's bench and monitors show, worked out from one set of settings.
 *
 * One battery feeds all three tabs, so the pack on the table, the speed graph and the current
 * limits always describe the same bike. Speed comes from `speedModel.ts`; the pack figures are
 * label arithmetic. It is a teaching model: nothing here sizes a fuse, a wire or a pack.
 */
import { packResistance } from "./buildModel";
import { simulate, type SpeedResult } from "./speedModel";

/**
 * Typical windows for each kind of cell, not one maker's datasheet. `rest` is the voltage at
 * full, mid-ride and low. Sizes are the ones the cell is named after, in meters.
 */
export const CELLS = [
  { id: "liion", nom: 3.6, full: 4.2, low: 2.8, rest: [4.2, 3.9, 3.6], ah: [1.1, 3.6, 3], s: 13, sMax: 32, p: 4, r: 0.009, h: 0.065, wrap: 0x2458a6, cutoff: 3.1 },
  { id: "liion21", nom: 3.6, full: 4.2, low: 2.8, rest: [4.2, 3.9, 3.6], ah: [3, 5.5, 5], s: 13, sMax: 32, p: 3, r: 0.0105, h: 0.07, wrap: 0x1c7a5c, cutoff: 3.1 },
  { id: "lifepo4", nom: 3.2, full: 3.65, low: 2.5, rest: [3.4, 3.3, 3.2], ah: [1.5, 3.2, 2.5], s: 15, sMax: 37, p: 4, r: 0.013, h: 0.065, wrap: 0x6a4bc4, cutoff: 2.7 },
  { id: "sla", nom: 12, full: 13.8, low: 10.5, rest: [12.9, 12.5, 12], ah: [4, 30, 12], s: 4, sMax: 10, p: 1, r: 0, h: 0.095, wrap: 0x2b3038, cutoff: 10.8 },
] as const;
export type CellId = (typeof CELLS)[number]["id"];
export const cellOf = (id: string) => CELLS.find((c) => c.id === id) ?? CELLS[0];

export const CHARGES = ["full", "mid", "low"] as const;
/** How many times a healthy pack's resistance: worn cells, or a corroded plug. */
export const HEALTH = { healthy: 1, worn: 3, damaged: 8 } as const;
export type Health = keyof typeof HEALTH;
/** In watts, because a hill does not know your voltage. */
export const LOADS = { flat: 600, hill: 1250, grade: 1900, moto: 5000, hyper: 9000 } as const;
export type LoadId = keyof typeof LOADS;

export interface LabSettings {
  chemId: string;
  series: number;
  parallel: number;
  cellAh: number;
  packs: number;
  charge: string;
  packId: string;
  draw: number;
  charger: number;
  batteryAmps: number;
  phaseAmps: number;
  limiterMph: number;
  kv: number;
  ratio: number;
  windingOhm: number;
  tireDiameterIn: number;
  crr: number;
  weightLb: number;
  cda: number;
  grade: number;
  cutoffPerCell: number;
  loadId: string;
}

/** A 48V hub build that reaches 30 mph, so every figure has a value on first load. */
export const LAB_DEFAULTS: LabSettings = {
  chemId: "liion", series: 13, parallel: 4, cellAh: 3, packs: 1, charge: "full", packId: "healthy", draw: 350, charger: 4,
  batteryAmps: 30, phaseAmps: 60, limiterMph: 0, kv: 9, ratio: 1, windingOhm: 0.3,
  tireDiameterIn: 26.5, crr: 0.01, weightLb: 210, cda: 0.6, grade: 0,
  cutoffPerCell: 3.1, loadId: "hill",
};

/** Saved settings can be older than a limit, so everything is brought back inside its range. */
export function tidy(s: LabSettings): LabSettings {
  const c = cellOf(s.chemId);
  const hold = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    ...s,
    chemId: c.id,
    series: Math.round(hold(s.series, 1, c.sMax)),
    parallel: Math.round(hold(s.parallel, 1, 8)),
    packs: Math.round(hold(s.packs, 1, 4)),
    cellAh: hold(s.cellAh, c.ah[0], c.ah[1]),
    cutoffPerCell: hold(s.cutoffPerCell, c.low * 0.9, c.nom),
    charge: CHARGES.includes(s.charge as never) ? s.charge : "full",
    packId: s.packId in HEALTH ? s.packId : "healthy",
    loadId: s.loadId in LOADS ? s.loadId : "hill",
  };
}

/**
 * What a constant-power load draws from a pack that sags while giving it: V x I = W with
 * V = volts - I x r. Past the pack's best there is no answer, and that is reported as starved.
 */
export function currentFor(watts: number, volts: number, r: number) {
  const disc = volts * volts - 4 * watts * r;
  if (disc <= 0) return { amps: volts / (2 * r), starved: true };
  return { amps: (volts - Math.sqrt(disc)) / (2 * r), starved: false };
}

export interface LabResult {
  nom: number;
  full: number;
  floor: number;
  /** Volts now, at rest, for how full the pack is. */
  volts: number;
  ah: number;
  wh: number;
  ohm: number;
  /** At the average draw. */
  amps: number;
  perRow: number;
  hours: number;
  chargeLow: number;
  chargeHigh: number;
  speed: SpeedResult;
  /** The load on the Limits tab. */
  asked: number;
  given: number;
  under: number;
  cutoff: number;
  watts: number;
  state: "ok" | "capped" | "trips" | "starved";
}

export function runLab(s: LabSettings): LabResult {
  const c = cellOf(s.chemId);
  const nom = s.series * c.nom;
  const volts = s.series * c.rest[Math.max(0, CHARGES.indexOf(s.charge as never))];
  const ah = s.parallel * s.packs * s.cellAh;
  const wh = nom * ah;
  const ohm = packResistance(ah) * HEALTH[s.packId as Health];
  const amps = s.draw / nom;
  const speed = simulate({
    batteryAmps: s.batteryAmps, phaseAmps: s.phaseAmps, limiterMph: s.limiterMph, kv: s.kv, ratio: s.ratio, windingOhm: s.windingOhm,
    cellsSeries: s.series, cellVolts: volts / s.series, packOhm: ohm, tireDiameterIn: s.tireDiameterIn, crr: s.crr, weightLb: s.weightLb, cda: s.cda, grade: s.grade,
  });
  const want = currentFor(LOADS[s.loadId as LoadId], volts, ohm);
  const given = Math.min(want.amps, s.batteryAmps);
  const under = volts - given * ohm;
  const cutoff = s.cutoffPerCell * s.series;
  return {
    nom, full: s.series * c.full, floor: s.series * c.low, volts, ah, wh, ohm, amps,
    perRow: amps / (s.parallel * s.packs), hours: wh / s.draw,
    chargeLow: ah / s.charger, chargeHigh: (ah / s.charger) * 1.4,
    speed, asked: want.amps, given, under, cutoff, watts: LOADS[s.loadId as LoadId],
    state: under < cutoff ? "trips" : want.amps > s.batteryAmps ? "capped" : want.starved ? "starved" : "ok",
  };
}

/** What the motor and pack are doing partway through the test run. */
export function liveAt(s: LabSettings, m: LabResult, time: number) {
  const { curve, forces } = m.speed;
  const end = curve[curve.length - 1]?.t ?? 0;
  const t = end ? Math.min(end, time % (Math.min(end, 40) + 3)) : 0;
  let i = curve.findIndex((p) => p.t >= t);
  if (i < 0) i = curve.length - 1;
  const a = curve[Math.max(0, i - 1)] ?? { t: 0, mph: 0 };
  const b = curve[i] ?? a;
  const mph = b.t > a.t ? a.mph + ((b.mph - a.mph) * (t - a.t)) / (b.t - a.t) : b.mph;
  const f = forces.reduce((x, y) => (Math.abs(y.mph - mph) < Math.abs(x.mph - mph) ? y : x), forces[0]);
  /* Off the line the phase limit is what binds, whatever the nearest sample says. */
  const push = Math.min(f.drive, f.phase);
  const pack = currentFor((push * mph * 0.44704) / 0.85, m.volts, m.ohm);
  return { t, mph, phase: f.phase ? (push / f.phase) * s.phaseAmps : 0, amps: Math.min(s.batteryAmps, pack.amps) };
}

/* ---- the big display ---- */
/** The load on the Limits tab comes on and goes off partway through the graph. */
export const SAG_SECONDS = 10;
export const SAG_ON = 0.12;
export const SAG_OFF = 0.76;
export const SAG_TRIP = 0.24;
export type GraphId = "ride" | "charge" | "run" | "push" | "sag";
export const POINTS = 81;
export interface Graph {
  id: GraphId;
  /** Heights from 0 to 1, evenly spaced. */
  lines: { y: number[]; tone: "blue" | "pink" | "green" | "ink" | "red"; key: string; dash?: boolean }[];
  marks: { y: number; tone: "amber" | "red"; text: string }[];
  /** Where a vertical line stands, 0 to 1. */
  post?: { x: number; text: string };
  x: [string, string];
  y: string;
  read: string;
  /** What the two axes run from and to, for the tick marks and the live reading. */
  scale: { x: Axis; y: Axis };
}
export interface Axis {
  from: number;
  to: number;
  unit: string;
  digits: number;
}

/** A cell's voltage from full to empty, as a shape from 1 to 0. Lithium iron holds the flattest line. */
const SHAPE: Record<string, (x: number) => number> = {
  lifepo4: (x) => 1 - 0.3 * (1 - Math.exp(-x * 24)) - 0.12 * x - 0.58 * x ** 14,
  sla: (x) => 1 - 0.12 * (1 - Math.exp(-x * 14)) - 0.5 * x - 0.38 * x ** 6,
};
const LITHIUM = (x: number) => 1 - 0.1 * (1 - Math.exp(-x * 12)) - 0.52 * x - 0.38 * x ** 10;

export function graphOf(id: GraphId, s: LabSettings, m: LabResult): Graph {
  const at = (f: (x: number) => number) => Array.from({ length: POINTS }, (_, i) => Math.min(1.05, Math.max(-0.05, f(i / (POINTS - 1)))));
  const v = (n: number) => `${n.toFixed(1)} V`;
  const axis = (from: number, to: number, unit: string, digits: number): Axis => ({ from, to, unit, digits });
  if (id === "ride") {
    const [top, low] = [m.full * 1.02, m.floor * 0.97];
    const y = (volts: number) => (volts - low) / (top - low);
    const shape = SHAPE[s.chemId] ?? LITHIUM;
    return {
      id, x: ["0 h", `${m.hours.toFixed(1)} h`], y: v(top), read: `${Math.round(m.wh).toLocaleString("en-US")} Wh`,
      scale: { x: axis(0, m.hours, "h", 1), y: axis(low, top, "V", 1) },
      /* Under load the pack sits below its resting voltage, and further below as it runs out. */
      lines: [{ key: "volts", tone: "blue", y: at((x) => y(m.floor + (m.full - m.floor) * shape(x) - m.amps * m.ohm * (1 + 0.8 * x ** 6))) }],
      marks: [{ y: y(m.nom), tone: "amber", text: v(m.nom) }, { y: y(m.floor), tone: "red", text: v(m.floor) }],
    };
  }
  if (id === "charge") {
    const knee = m.chargeLow * 0.8;
    return {
      id, x: ["0 h", `${m.chargeHigh.toFixed(1)} h`], y: "100%", read: `${m.chargeLow.toFixed(1)}–${m.chargeHigh.toFixed(1)} h`,
      scale: { x: axis(0, m.chargeHigh, "h", 1), y: axis(0, 100, "%", 0) },
      lines: [{ key: "charge", tone: "green", y: at((x) => { const t = x * m.chargeHigh; return (t < knee ? t / m.chargeLow : 1 - 0.2 * Math.exp(-(t - knee) / (0.2 * m.chargeLow))); }) }],
      marks: [{ y: 0.8, tone: "amber", text: "80%" }],
    };
  }
  if (id === "run") {
    const { curve, topMph } = m.speed;
    const span = Math.min(60, Math.max(10, Math.ceil((curve[curve.length - 1]?.t ?? 0) + 1)));
    const top = Math.max(30, topMph) * 1.14;
    let k = 0;
    return {
      id, x: ["0 s", `${span} s`], y: `${Math.round(top)} mph`, read: `${topMph.toFixed(1)} mph`,
      scale: { x: axis(0, span, "s", 1), y: axis(0, top, "mph", 1) },
      lines: [{ key: "speed", tone: "blue", y: at((x) => { const t = x * span; while (k < curve.length - 1 && curve[k].t < t) k++; return (curve[k]?.mph ?? 0) / top; }) }],
      marks: [{ y: 30 / top, tone: "amber", text: "30 mph" }],
      post: { x: 5 / span, text: `5 s: ${m.speed.speedAt5sMph.toFixed(0)} mph` },
    };
  }
  if (id === "push") {
    const f = m.speed.forces;
    const xMax = f[f.length - 1]?.mph ?? 30;
    const top = Math.max(50, ...f.map((p) => Math.max(p.phase, p.resist))) * 1.15;
    const line = (key: "phase" | "power" | "voltage" | "resist") => at((x) => { const i = x * (f.length - 1); const [a, b] = [f[Math.floor(i)][key], f[Math.ceil(i)][key]]; const n = Number.isFinite(a) ? a + (b - a) * (i % 1) : top * 9; return n / top; });
    return {
      id, x: ["0 mph", `${Math.round(xMax)} mph`], y: `${Math.round(top)} N`, read: `${m.speed.topMph.toFixed(1)} mph`,
      scale: { x: axis(0, xMax, "mph", 0), y: axis(0, top, "N", 0) },
      lines: [{ key: "phase", tone: "pink", y: line("phase") }, { key: "power", tone: "blue", y: line("power") }, { key: "voltage", tone: "green", y: line("voltage") }, { key: "resist", tone: "ink", dash: true, y: line("resist") }],
      marks: [], post: m.speed.stalled ? undefined : { x: Math.min(1, m.speed.topMph / xMax), text: "" },
    };
  }
  const top = m.volts * 1.03;
  const low = Math.min(m.cutoff, m.under) * 0.94;
  const y = (volts: number) => (volts - low) / (top - low);
  /* Resistance drops the voltage at once, then the cells slide a little further. Let go and it
     jumps back the same way. A board that trips drops the load as soon as it sees the low voltage. */
  const [on, off] = [SAG_ON, m.state === "trips" ? SAG_TRIP : SAG_OFF];
  const drop = (x: number) => 0.8 + 0.2 * (1 - Math.exp(-(x - on) / 0.14));
  const bump = (x: number) => (x < on ? 0 : x < off ? drop(x) * Math.min(1, (x - on) / 0.012) : (drop(off) - 0.8 * Math.min(1, (x - off) / 0.012)) * Math.exp(-(x - off) / 0.07));
  return {
    id, x: ["0 s", `${SAG_SECONDS} s`], y: v(top), read: v(m.under),
    scale: { x: axis(0, SAG_SECONDS, "s", 1), y: axis(low, top, "V", 1) },
    post: { x: off, text: "" },
    lines: [{ key: "sag", tone: m.state === "trips" ? "red" : "blue", y: at((x) => y(m.volts - (m.volts - m.under) * bump(x))) }],
    marks: [{ y: y(m.cutoff), tone: "red", text: v(m.cutoff) }],
  };
}
