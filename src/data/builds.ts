/**
 * The parts a hypothetical build is made from, for the build lab.
 *
 * These are *estimates*, not a catalog. Every figure here is a typical US street
 * price and a typical spec, rounded to what a person can actually tell you off a
 * listing page - which is the only honest source for a site that has never dyno'd
 * one of these. `asOf` is printed next to every dollar figure so a stale price
 * reads as stale rather than as a promise.
 *
 * The shape of each motor entry mirrors `SpeedSetup` on purpose: the lab feeds
 * these straight into the same model the speed tab uses, so a kit cannot have one
 * set of numbers here and a different one there.
 *
 * All of it is reachable from the editing panel (`src/data/content.ts` lists it as
 * a root), so a corrected price becomes a published leaf rather than a rebuild.
 */

export type KitKind = "hub-dd" | "hub-geared" | "mid";

export interface MotorKit {
  /** Stable key: the lab stores the reader's pick under it, so it is never renamed from a browser. */
  id: string;
  brand: string;
  model: string;
  kind: KitKind;
  /** Motor plus the controller it is normally bundled with. */
  priceUsd: number;
  /** The two limits the bundled controller is usually set to. */
  batteryAmps: number;
  phaseAmps: number;
  /** What the kit's own speed limit is set to out of the box; 0 is unset. */
  limiterMph: number;
  kv: number;
  ratio: number;
  windingOhm: number;
  /** Series counts the windings are meant for. Outside this, the lab says so. */
  sMin: number;
  sMax: number;
  note: string;
}

/**
 * Ordered cheap to expensive, because that is the order a first build is chosen in.
 *
 * `kv` and `ratio` come together: a direct-drive hub turns at the wheel, so it needs a
 * low KV and a 1:1 ratio, while a mid-drive spins a small motor very fast behind
 * reduction gearing. Get either one wrong and the top speed stops matching what these
 * kits are advertised to do.
 */
export const motorKits: MotorKit[] = [
  {
    id: "generic-500",
    brand: "No-name hub kit",
    model: "48V 500W rear, with controller",
    kind: "hub-dd",
    priceUsd: 165,
    batteryAmps: 25,
    phaseAmps: 40,
    limiterMph: 0,
    kv: 9,
    ratio: 1,
    windingOhm: 0.45,
    sMin: 13,
    sMax: 13,
    note: "The most common first build. Wire and connector ratings are the gamble here, not the motor.",
  },
  {
    id: "qiwang-500",
    brand: "QiWang",
    model: "48V 500W direct drive",
    kind: "hub-dd",
    priceUsd: 195,
    batteryAmps: 28,
    phaseAmps: 45,
    limiterMph: 0,
    kv: 9,
    ratio: 1,
    windingOhm: 0.4,
    sMin: 13,
    sMax: 14,
    note: "Sits under a lot of budget ebikes' rear wheels. Runs cooler than the same-size no-name units.",
  },
  {
    id: "cunchi-1000",
    brand: "Cunchi",
    model: "48V 1000W geared",
    kind: "hub-geared",
    priceUsd: 225,
    batteryAmps: 30,
    phaseAmps: 60,
    limiterMph: 0,
    kv: 32,
    ratio: 5,
    windingOhm: 0.2,
    sMin: 13,
    sMax: 14,
    note: "Geared, so it climbs and spins up fast. The planetary stage is the part that wears.",
  },
  {
    id: "qiwang-1000",
    brand: "QiWang",
    model: "48V 1000W direct drive",
    kind: "hub-dd",
    priceUsd: 265,
    batteryAmps: 35,
    phaseAmps: 60,
    limiterMph: 0,
    kv: 8,
    ratio: 1,
    windingOhm: 0.3,
    sMin: 13,
    sMax: 16,
    note: "Heavy, quiet, and hard to kill. Needs a real torque arm at 60A.",
  },
  {
    id: "tongsheng",
    brand: "Tongsheng",
    model: "TSDZ2 mid-drive",
    kind: "mid",
    priceUsd: 300,
    batteryAmps: 20,
    phaseAmps: 35,
    limiterMph: 25,
    kv: 95,
    ratio: 13,
    windingOhm: 0.16,
    sMin: 10,
    sMax: 13,
    note: "Torque-sensing, so assist follows your pedaling. The gearbox output is the weak point.",
  },
  {
    id: "bafang-bbs02",
    brand: "Bafang",
    model: "BBS02B mid-drive",
    kind: "mid",
    priceUsd: 400,
    batteryAmps: 30,
    phaseAmps: 45,
    limiterMph: 25,
    kv: 89,
    ratio: 12,
    windingOhm: 0.12,
    sMin: 10,
    sMax: 13,
    note: "Includes display and cadence sensor. Sits on the bottom bracket, so the bike still pedals like a bike.",
  },
  {
    id: "fardriver-1000",
    brand: "Fardriver",
    model: "52V 1000W direct drive",
    kind: "hub-dd",
    priceUsd: 420,
    batteryAmps: 45,
    phaseAmps: 80,
    limiterMph: 0,
    kv: 7,
    ratio: 1,
    windingOhm: 0.2,
    sMin: 13,
    sMax: 16,
    note: "Programmable from an app, so this kit is the one the current-limits lab is about.",
  },
  {
    id: "bafang-bbshd",
    brand: "Bafang",
    model: "BBSHD mid-drive",
    kind: "mid",
    priceUsd: 470,
    batteryAmps: 48,
    phaseAmps: 75,
    limiterMph: 25,
    kv: 80,
    ratio: 12.8,
    windingOhm: 0.1,
    sMin: 11,
    sMax: 14,
    note: "Strong and serviceable, and the chainline is the usual complaint.",
  },
  {
    id: "fardriver-3000",
    brand: "Fardriver",
    model: "72V 3000W with controller",
    kind: "hub-dd",
    priceUsd: 780,
    batteryAmps: 100,
    phaseAmps: 200,
    limiterMph: 0,
    kv: 6,
    ratio: 1,
    windingOhm: 0.07,
    sMin: 18,
    sMax: 24,
    note: "Wants a 72V pack and the cable, fuse and connectors that go with 100A. Not a commuter build.",
  },
];

export interface WheelChoice {
  id: string;
  label: string;
  /** Inflated tire outer diameter, which is what the maths needs - not the wheel's name. */
  tireDiameterIn: number;
  crr: number;
  /** A rim, tire and tube for the drive wheel, if the kit did not come laced. */
  priceUsd: number;
  note: string;
}

/**
 * Small wheels look like they are going faster and are not: a smaller wheel covers less
 * ground per turn, so the same motor rpm means a lower speed, and its sharper spoke
 * angle rolls worse over a bump. Fat tires cost the most energy of the lot.
 */
export const wheelChoices: WheelChoice[] = [
  { id: "w20", label: '20"', tireDiameterIn: 20.1, crr: 0.013, priceUsd: 95, note: "Folding-bike wheel. Cheap, and the smallest top speed of the group." },
  { id: "w20-fat", label: '20" fat', tireDiameterIn: 20.6, crr: 0.028, priceUsd: 185, note: "Grippy and comfortable; the widest tire here also drinks the most." },
  { id: "w24", label: '24"', tireDiameterIn: 24.0, crr: 0.012, priceUsd: 110, note: "The compromise size on most kids' and compact bikes." },
  { id: "w26", label: '26"', tireDiameterIn: 26.2, crr: 0.01, priceUsd: 120, note: "The default hub-kit wheel, and the one most listings quote against." },
  { id: "w275", label: '27.5"', tireDiameterIn: 27.4, crr: 0.009, priceUsd: 140, note: "Rolls over things a 26 stops at. Needs a frame made for it." },
  { id: "w29", label: '29"', tireDiameterIn: 28.9, crr: 0.009, priceUsd: 155, note: "Fastest per motor rpm, and the most likely to rub a fork." },
];

export interface EffortChoice {
  id: string;
  label: string;
  /** The share of the power at the wheel that comes from the battery rather than your legs. */
  share: number;
  note: string;
}

/**
 * The single biggest swing factor in a range figure, and the one nobody puts on a
 * spec sheet. A rider supplying half the watts doubles the miles; a throttle-only
 * rider gets the number printed on nothing at all.
 */
export const effortChoices: EffortChoice[] = [
  { id: "throttle", label: "Throttle only", share: 1, note: "Legs resting. This is the worst-case range, and the one a maker's claim usually hides." },
  { id: "high", label: "High assist", share: 0.78, note: "Pedaling lightly, letting the motor do most of it." },
  { id: "mid", label: "Middle assist", share: 0.55, note: "A fair share each way. Closest to how most people actually commute." },
  { id: "low", label: "Low assist", share: 0.34, note: "You are exercising; the battery is a hill-and-headwind helper." },
];

/**
 * Pack pick, so the lab does not have to invent chemistry.
 *
 * `nom` is the 3.6 V/cell nominal used everywhere else on this site (the pack lab
 * uses it too), and the watt-hour figure a label quotes is nominal volts × amp-hours.
 */
export const buildEstimates = {
  /** Printed beside every dollar figure. A price without a date on it is a claim. */
  asOf: "December 2025",
  /** What a decent prebuilt pack costs per watt-hour, cells, case and board included. */
  pricePerWh: 0.55,
  /** Small packs cost a floor price: a case, a board and a charger are not per-watt. */
  packFloorUsd: 110,
  /** Display, throttle, pedal sensor, cabling, connectors, fuse and mounting hardware. */
  sundriesUsd: 115,
  /** How much of a full pack you can actually ride on before the board cuts you off. */
  usableShare: 0.85,
  /** Li-ion nominal per cell, matching `packs.ts` and the pack lab. */
  cellNomVolts: 3.6,
  /** Volts per cell mid-ride: 4.2 charged, 3.9 typical, 3.6 nearly empty. */
  cellRideVolts: 3.9,
  /** Drag area, square metres, for an upright commuter. */
  cda: 0.55,
};

/** The pack sizes a build is chosen from, as series counts. */
export const buildSeries = [10, 13, 14, 16, 18, 20, 21, 23] as const;
