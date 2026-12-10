/**
 * The parts a hypothetical build is made from, for the build lab.
 *
 * These are *estimates*, not a catalog. Every figure here is a typical US street
 * price and a typical spec, rounded to what a person can actually tell you off a
 * listing page - which is the only honest source for a site that has never dyno'd
 * one of these. `asOf` is printed next to every dollar figure so a stale price
 * reads as stale rather than as a promise.
 *
 * A motor is priced bare and a controller is picked separately, because that is
 * the split the maths cares about: the windings set how fast the wheel can turn,
 * and the controller sets how many amps it is allowed to ask for. Bundling them,
 * the way a kit listing does, is what makes "1000W" mean five different things.
 * Mid-drives still list their own box, since that is what arrives in the carton.
 *
 * The shape of each entry mirrors `SpeedSetup` on purpose: the lab feeds these
 * straight into the same model the speed tab uses, so a part cannot have one set
 * of numbers here and a different one there.
 *
 * All of it is reachable from the editing panel (`src/data/content.ts` lists it as
 * a root), so a corrected price becomes a published leaf rather than a rebuild.
 */

import type { FrameBody } from "./types";

export type KitKind = "hub-dd" | "hub-geared" | "mid";

export interface MotorKit {
  /** Stable key: the lab stores the reader's pick under it, so it is never renamed from a browser. */
  id: string;
  brand: string;
  model: string;
  kind: KitKind;
  /** The motor's own continuous rating, which is not the same as what a controller lets it take. */
  watts: number;
  /** Motor only - the controller is its own line, and its own decision. */
  priceUsd: number;
  /** What the hub or crankset adds to the bike, in pounds. */
  addedWeightLb: number;
  kv: number;
  ratio: number;
  windingOhm: number;
  /** Series counts the windings are meant for. Outside this, the lab says so. */
  sMin: number;
  sMax: number;
  /**
   * The box that ships in the same carton, so picking the mid-drive can default the
   * controller to the one that actually fits it. Null on a bare hub.
   */
  stockControllerId: string | null;
  note: string;
}

export interface Controller {
  id: string;
  brand: string;
  model: string;
  priceUsd: number;
  addedWeightLb: number;
  /** The most the pack may be asked for - the ceiling on total power. */
  batteryAmps: number;
  /** The most the windings may carry - the ceiling on how hard it pulls. */
  phaseAmps: number;
  /** The highest charge voltage the unit is rated for, in volts. */
  voltMax: number;
  /** Whether the limits are editable from a phone app, which is what the limits lab is about. */
  app: boolean;
  /** A hard speed cut wired into the map; 0 means none is set. */
  limiterMph: number;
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
    model: "48V 500W rear",
    kind: "hub-dd",
    watts: 500,
    priceUsd: 120,
    addedWeightLb: 10.5,
    kv: 9,
    ratio: 1,
    windingOhm: 0.45,
    sMin: 13,
    sMax: 13,
    stockControllerId: "generic-48-30",
    note: "The most common first build. Wire and connector ratings are the gamble here, not the motor.",
  },
  {
    id: "qiwang-500",
    brand: "QiWang",
    model: "48V 500W direct drive",
    kind: "hub-dd",
    watts: 500,
    priceUsd: 150,
    addedWeightLb: 11,
    kv: 9,
    ratio: 1,
    windingOhm: 0.4,
    sMin: 13,
    sMax: 14,
    stockControllerId: "generic-48-30",
    note: "Sits under a lot of budget ebikes' rear wheels. Runs cooler than the same-size no-name units.",
  },
  {
    id: "cunchi-1000",
    brand: "Cunchi",
    model: "48V 1000W geared",
    kind: "hub-geared",
    watts: 1000,
    priceUsd: 175,
    addedWeightLb: 7,
    kv: 32,
    ratio: 5,
    windingOhm: 0.2,
    sMin: 13,
    sMax: 14,
    stockControllerId: "generic-48-30",
    note: "Geared, so it climbs and spins up fast. The planetary stage is the part that wears.",
  },
  {
    id: "qiwang-1000",
    brand: "QiWang",
    model: "48V 1000W direct drive",
    kind: "hub-dd",
    watts: 1000,
    priceUsd: 205,
    addedWeightLb: 14,
    kv: 8,
    ratio: 1,
    windingOhm: 0.3,
    sMin: 13,
    sMax: 16,
    stockControllerId: "votol-em100",
    note: "Heavy, quiet, and hard to kill. Needs a real torque arm once the amps go up.",
  },
  {
    id: "tongsheng",
    brand: "Tongsheng",
    model: "TSDZ2 mid-drive",
    kind: "mid",
    watts: 750,
    priceUsd: 190,
    addedWeightLb: 4,
    kv: 95,
    ratio: 13,
    windingOhm: 0.16,
    sMin: 10,
    sMax: 13,
    stockControllerId: "tsdz2-stock",
    note: "Torque-sensing, so assist follows your pedaling. The gearbox output is the weak point.",
  },
  {
    id: "fardriver-1000",
    brand: "Fardriver",
    model: "52V 1000W direct drive",
    kind: "hub-dd",
    watts: 1000,
    priceUsd: 300,
    addedWeightLb: 15,
    kv: 7,
    ratio: 1,
    windingOhm: 0.2,
    sMin: 13,
    sMax: 16,
    stockControllerId: "votol-em100",
    note: "The hub the current-limits lab is usually run against: same motor, four different answers.",
  },
  {
    id: "bafang-bbs02",
    brand: "Bafang",
    model: "BBS02B mid-drive",
    kind: "mid",
    watts: 800,
    priceUsd: 250,
    addedWeightLb: 5.5,
    kv: 89,
    ratio: 12,
    windingOhm: 0.12,
    sMin: 10,
    sMax: 13,
    stockControllerId: "bbs02-stock",
    note: "Sits on the bottom bracket, so the bike still pedals like a bike. Display and sensors are extra.",
  },
  {
    id: "bafang-bbshd",
    brand: "Bafang",
    model: "BBSHD mid-drive",
    kind: "mid",
    watts: 1200,
    priceUsd: 300,
    addedWeightLb: 7,
    kv: 80,
    ratio: 12.8,
    windingOhm: 0.1,
    sMin: 11,
    sMax: 14,
    stockControllerId: "bbs02-stock",
    note: "Strong and serviceable, and the chainline is the usual complaint.",
  },
  {
    id: "qs200-70h",
    brand: "QS Motor",
    model: "QS200 70H V3",
    kind: "hub-dd",
    watts: 3000,
    priceUsd: 480,
    addedWeightLb: 17,
    kv: 9.5,
    ratio: 1,
    windingOhm: 0.03,
    sMin: 18,
    sMax: 24,
    stockControllerId: "sabvoton-svmc72150",
    note: "The 70 mm-wide hub the 3000W crowd builds on. Cable, fuse and connectors are the parts people undersize.",
  },
  {
    id: "fardriver-3000",
    brand: "Fardriver",
    model: "72V 3000W direct drive",
    kind: "hub-dd",
    watts: 3000,
    priceUsd: 620,
    addedWeightLb: 18,
    kv: 6,
    ratio: 1,
    windingOhm: 0.07,
    sMin: 18,
    sMax: 24,
    stockControllerId: "fardriver-nd72195",
    note: "Wants a 72V pack and the wiring that goes with 100A. Not a commuter build.",
  },
  {
    id: "qs200-90h",
    brand: "QS Motor",
    model: "QS200 90H V3",
    kind: "hub-dd",
    watts: 5000,
    priceUsd: 640,
    addedWeightLb: 20,
    kv: 8,
    ratio: 1,
    windingOhm: 0.022,
    sMin: 20,
    sMax: 26,
    stockControllerId: "fardriver-nd72195",
    note: "90 mm of winding, so it holds a long climb at 5000W where a narrower hub starts to cook.",
  },
  {
    id: "qs260-110h",
    brand: "QS Motor",
    model: "QS260 110H",
    kind: "hub-dd",
    watts: 8000,
    priceUsd: 980,
    addedWeightLb: 26,
    kv: 10,
    ratio: 1,
    windingOhm: 0.014,
    sMin: 22,
    sMax: 26,
    stockControllerId: "fardriver-nd96260",
    note: "Twelve kilos of hub. Spokes, axle and dropouts fail before the motor does.",
  },
  {
    id: "golden-axi-5000",
    brand: "Golden Motor",
    model: "AXI 5000",
    kind: "hub-dd",
    watts: 5000,
    priceUsd: 1200,
    addedWeightLb: 21,
    kv: 9,
    ratio: 1,
    windingOhm: 0.02,
    sMin: 20,
    sMax: 26,
    stockControllerId: "votol-mt2010",
    note: "Australian-made, sold with a warranty and an import charge. The price here is the motor line only.",
  },
  {
    id: "lucid-guide-8000",
    brand: "Lucid Motors",
    model: "Guide 8kW",
    kind: "hub-dd",
    watts: 8000,
    priceUsd: 1550,
    addedWeightLb: 24,
    kv: 10,
    ratio: 1,
    windingOhm: 0.012,
    sMin: 22,
    sMax: 26,
    stockControllerId: "fardriver-nd96260",
    note: "Sold as a system with its own controller and display, so a bare-hub price is already generous.",
  },
  {
    id: "qs260-110h-10kw",
    brand: "QS Motor",
    model: "QS260 110H 10KW",
    kind: "hub-dd",
    watts: 10000,
    priceUsd: 1250,
    addedWeightLb: 28,
    kv: 12,
    ratio: 1,
    windingOhm: 0.01,
    sMin: 22,
    sMax: 28,
    stockControllerId: "fardriver-nd96530",
    note: "The 10KW version of the 110H. Wants 96V and 200A+ without argument.",
  },
  {
    id: "fardriver-10kw",
    brand: "Fardriver",
    model: "10KW direct drive system",
    kind: "hub-dd",
    watts: 10000,
    priceUsd: 1450,
    addedWeightLb: 30,
    kv: 12,
    ratio: 1,
    windingOhm: 0.009,
    sMin: 24,
    sMax: 30,
    stockControllerId: "fardriver-nd96530",
    note: "System match with the ND96530. At this point the build is a motorcycle, not a bicycle.",
  },
  // E-MOTO MID-DRIVE MOTORS
  {
    id: "ebmx-xlb60-core",
    brand: "EBMX",
    model: "XLB-60 Core V2",
    kind: "mid",
    watts: 15000,
    priceUsd: 1000,
    addedWeightLb: 12,
    kv: 45,
    ratio: 5.5,
    windingOhm: 0.008,
    sMin: 13,
    sMax: 26,
    stockControllerId: "ebmx-x9000",
    note: "The Sur-Ron Light Bee upgrade motor. 35kW peak, fits the stock harness.",
  },
  {
    id: "ebmx-xlb60-race",
    brand: "EBMX",
    model: "XLB-60 Race",
    kind: "mid",
    watts: 20000,
    priceUsd: 1400,
    addedWeightLb: 13,
    kv: 48,
    ratio: 5.5,
    windingOhm: 0.007,
    sMin: 13,
    sMax: 26,
    stockControllerId: "ebmx-x9000",
    note: "Race-spec version of the XLB-60. Higher peak power, same fitment.",
  },
  {
    id: "ebmx-xub80",
    brand: "EBMX",
    model: "XUB-80 Ultra Bee",
    kind: "mid",
    watts: 24000,
    priceUsd: 1800,
    addedWeightLb: 15,
    kv: 42,
    ratio: 5.5,
    windingOhm: 0.006,
    sMin: 18,
    sMax: 28,
    stockControllerId: "ebmx-x9000",
    note: "Ultra Bee platform motor. 50kW+ peak, 72V-104V operation.",
  },
  {
    id: "torp-tm25",
    brand: "TORP",
    model: "TM25",
    kind: "mid",
    watts: 10000,
    priceUsd: 617,
    addedWeightLb: 10,
    kv: 50,
    ratio: 5.5,
    windingOhm: 0.01,
    sMin: 13,
    sMax: 22,
    stockControllerId: "torp-tc500",
    note: "Entry-level TORP mid-drive for Light Bee. 25kW peak.",
  },
  {
    id: "torp-tm40-pro",
    brand: "TORP",
    model: "TM40 Pro",
    kind: "mid",
    watts: 15000,
    priceUsd: 1260,
    addedWeightLb: 12,
    kv: 46,
    ratio: 5.5,
    windingOhm: 0.008,
    sMin: 15,
    sMax: 24,
    stockControllerId: "torp-tc500",
    note: "Mid-range TORP. 40kW peak, fits Light Bee and Talaria.",
  },
  {
    id: "torp-tm50-pro",
    brand: "TORP",
    model: "TM50 Pro",
    kind: "mid",
    watts: 24000,
    priceUsd: 1325,
    addedWeightLb: 14,
    kv: 44,
    ratio: 5.5,
    windingOhm: 0.007,
    sMin: 18,
    sMax: 26,
    stockControllerId: "torp-tc1000",
    note: "Ultra Bee fitment. 58kW peak, 10000+ RPM.",
  },
  {
    id: "sotion-fw01",
    brand: "Sotion",
    model: "FW01",
    kind: "mid",
    watts: 12000,
    priceUsd: 650,
    addedWeightLb: 11,
    kv: 48,
    ratio: 5.5,
    windingOhm: 0.009,
    sMin: 15,
    sMax: 22,
    stockControllerId: "fardriver-nd72330",
    note: "IPM mid-drive for Talaria. 24kW peak, 72V platform.",
  },
  {
    id: "sotion-fw02",
    brand: "Sotion",
    model: "FW02",
    kind: "mid",
    watts: 12000,
    priceUsd: 692,
    addedWeightLb: 11,
    kv: 48,
    ratio: 5.5,
    windingOhm: 0.009,
    sMin: 15,
    sMax: 22,
    stockControllerId: "fardriver-nd72330",
    note: "Updated FW01. 35kW peak, 5200 RPM, waterproof.",
  },
  {
    id: "komoto-rs",
    brand: "KO Moto",
    model: "RS Spec",
    kind: "mid",
    watts: 15000,
    priceUsd: 1599,
    addedWeightLb: 13,
    kv: 45,
    ratio: 5.5,
    windingOhm: 0.008,
    sMin: 13,
    sMax: 26,
    stockControllerId: "komoto-nano",
    note: "35kW peak, 128km/h+ capability. Sur-Ron fitment.",
  },
  {
    id: "komoto-factory",
    brand: "KO Moto",
    model: "Factory Spec",
    kind: "mid",
    watts: 12000,
    priceUsd: 1089,
    addedWeightLb: 12,
    kv: 46,
    ratio: 5.5,
    windingOhm: 0.009,
    sMin: 13,
    sMax: 24,
    stockControllerId: "komoto-nano",
    note: "Talaria upgrade motor. Various colors available.",
  },
  {
    id: "qs138-70h",
    brand: "QS Motor",
    model: "QS138 70H V3",
    kind: "mid",
    watts: 3000,
    priceUsd: 407,
    addedWeightLb: 9,
    kv: 55,
    ratio: 5.5,
    windingOhm: 0.015,
    sMin: 13,
    sMax: 20,
    stockControllerId: "fardriver-nd72195",
    note: "Budget mid-drive. 6kW peak, belt or chain adapter included.",
  },
  {
    id: "qs165-35h",
    brand: "QS Motor",
    model: "QS165 35H V3",
    kind: "mid",
    watts: 5000,
    priceUsd: 509,
    addedWeightLb: 11,
    kv: 50,
    ratio: 5.5,
    windingOhm: 0.012,
    sMin: 15,
    sMax: 22,
    stockControllerId: "fardriver-nd72330",
    note: "Mid-range QS mid-drive. 9.6kW peak, 72V platform.",
  },
  {
    id: "qs205-50h",
    brand: "QS Motor",
    model: "QS205 50H V3",
    kind: "hub-dd",
    watts: 5000,
    priceUsd: 429,
    addedWeightLb: 18,
    kv: 9,
    ratio: 1,
    windingOhm: 0.02,
    sMin: 13,
    sMax: 26,
    stockControllerId: "fardriver-nd72195",
    note: "Hub motor. 10kW peak, 950 RPM no-load. Common on fat-tire builds.",
  },
  {
    id: "qs273-40h",
    brand: "QS Motor",
    model: "QS273 40H V3",
    kind: "hub-dd",
    watts: 8000,
    priceUsd: 980,
    addedWeightLb: 22,
    kv: 11,
    ratio: 1,
    windingOhm: 0.014,
    sMin: 18,
    sMax: 28,
    stockControllerId: "fardriver-nd72530",
    note: "Large hub motor. 23kW peak, 1400 RPM. 20x4 wheel variant available.",
  },
  {
    id: "electro-one",
    brand: "Electro & Co",
    model: 'The "ONE"',
    kind: "mid",
    watts: 4000,
    priceUsd: 349,
    addedWeightLb: 8,
    kv: 60,
    ratio: 5.5,
    windingOhm: 0.02,
    sMin: 10,
    sMax: 20,
    stockControllerId: "electro-trumoto",
    note: "Pit-bike motor. 14kW peak, part of the TruMoto powertrain kit.",
  },
  {
    id: "surron-lbx-stock",
    brand: "Sur-Ron",
    model: "Light Bee X stock",
    kind: "mid",
    watts: 6000,
    priceUsd: 450,
    addedWeightLb: 10,
    kv: 52,
    ratio: 5.5,
    windingOhm: 0.012,
    sMin: 13,
    sMax: 17,
    stockControllerId: "surron-lbx-stock",
    note: "OEM Light Bee X motor. 6kW rated, 10kW peak. 60V platform.",
  },
  {
    id: "surron-ub-stock",
    brand: "Sur-Ron",
    model: "Ultra Bee stock",
    kind: "mid",
    watts: 12500,
    priceUsd: 800,
    addedWeightLb: 13,
    kv: 46,
    ratio: 5.5,
    windingOhm: 0.009,
    sMin: 18,
    sMax: 22,
    stockControllerId: "surron-ub-stock",
    note: "OEM Ultra Bee motor. 12.5kW rated, 21kW peak. 72V platform.",
  },
  {
    id: "mxus-3k-turbo",
    brand: "MXUS",
    model: "3K-Turbo",
    kind: "hub-dd",
    watts: 3000,
    priceUsd: 237,
    addedWeightLb: 16,
    kv: 9,
    ratio: 1,
    windingOhm: 0.025,
    sMin: 13,
    sMax: 20,
    stockControllerId: "generic-72-60",
    note: "Budget hub motor. 6kW peak, 48-72V. Common on conversion kits.",
  },
  {
    id: "mxus-5k-turbo",
    brand: "MXUS",
    model: "5K-Turbo",
    kind: "hub-dd",
    watts: 5000,
    priceUsd: 380,
    addedWeightLb: 19,
    kv: 10,
    ratio: 1,
    windingOhm: 0.018,
    sMin: 15,
    sMax: 22,
    stockControllerId: "generic-72-80",
    note: "Larger MXUS hub. 10kW peak, 72V. 150mm dropout.",
  },
  {
    id: "nbpower-5kw",
    brand: "NBPOWER",
    model: "5000W fat/moto hub",
    kind: "hub-dd",
    watts: 5000,
    priceUsd: 399,
    addedWeightLb: 20,
    kv: 10,
    ratio: 1,
    windingOhm: 0.018,
    sMin: 15,
    sMax: 22,
    stockControllerId: "generic-72-80",
    note: "Fat-tire hub motor. 10kW peak, 800-1000 RPM. Wheel variants available.",
  },
];

/**
 * The controllers, as their own list.
 *
 * This is the part of a build that decides what the other parts can do: the same
 * 10000W hub behind a 30A box collapses on a hill, and behind a 140A box it does not.
 * `voltMax` is the charge voltage the unit is rated to survive, which is why a 48V
 * controller on an 84V pack is a smoke story rather than a slower ride.
 */
export const controllers: Controller[] = [
  {
    id: "generic-48-30",
    brand: "No-name",
    model: "Sine wave 48V 30A",
    priceUsd: 45,
    addedWeightLb: 2.5,
    batteryAmps: 30,
    phaseAmps: 45,
    voltMax: 55,
    app: false,
    limiterMph: 0,
    note: "The box that comes in the bag. Readings are close enough; the capacitors and the heat are the lottery.",
  },
  {
    id: "tsdz2-stock",
    brand: "Tongsheng",
    model: "TSDZ2 stock unit",
    priceUsd: 60,
    addedWeightLb: 1.6,
    batteryAmps: 20,
    phaseAmps: 35,
    voltMax: 55,
    app: false,
    limiterMph: 25,
    note: "Torque-sensing map, and the 25 mph cut lives in here. Swap it and the sensor wiring moves too.",
  },
  {
    id: "bbs02-stock",
    brand: "Bafang",
    model: "BBS02/BBSHD stock unit",
    priceUsd: 80,
    addedWeightLb: 1.8,
    batteryAmps: 30,
    phaseAmps: 45,
    voltMax: 55,
    app: false,
    limiterMph: 25,
    note: "Cadence-sensing, so assist arrives whether or not you are pedaling. Programmable with a cable and a laptop.",
  },
  {
    id: "votol-em100",
    brand: "Votol",
    model: "EM-100",
    priceUsd: 130,
    addedWeightLb: 2.6,
    batteryAmps: 45,
    phaseAmps: 100,
    voltMax: 92,
    app: true,
    limiterMph: 0,
    note: "The app-programmable budget default. Set a profile and read it back before you trust the label.",
  },
  {
    id: "kelly-kls7230s",
    brand: "Kelly Controls",
    model: "KLS7230S",
    priceUsd: 185,
    addedWeightLb: 3.2,
    batteryAmps: 30,
    phaseAmps: 60,
    voltMax: 84,
    app: false,
    limiterMph: 0,
    note: "Sold on a number rather than a tune, and it is honest at exactly that number.",
  },
  {
    id: "fardriver-nd72195",
    brand: "Fardriver",
    model: "ND72195",
    priceUsd: 280,
    addedWeightLb: 3.5,
    batteryAmps: 100,
    phaseAmps: 195,
    voltMax: 105,
    app: true,
    limiterMph: 0,
    note: "The one that turns a 3000W hub into a different vehicle, provided the pack and the connectors agree.",
  },
  {
    id: "sabvoton-svmc72150",
    brand: "Sabvoton",
    model: "SVMC72150",
    priceUsd: 330,
    addedWeightLb: 4.4,
    batteryAmps: 90,
    phaseAmps: 250,
    voltMax: 92,
    app: true,
    limiterMph: 0,
    note: "Sinewave, quiet, and the usual upgrade when a stock box is running hot. Needs a case and a heat path.",
  },
  {
    id: "votol-mt2010",
    brand: "Votol",
    model: "MT-class 2010",
    priceUsd: 350,
    addedWeightLb: 4,
    batteryAmps: 120,
    phaseAmps: 220,
    voltMax: 105,
    app: true,
    limiterMph: 0,
    note: "Built for the 96V crowd. Every amp it gives is a watt the motor and the pack have to survive.",
  },
  {
    id: "fardriver-nd96260",
    brand: "Fardriver",
    model: "ND96260",
    priceUsd: 480,
    addedWeightLb: 4.6,
    batteryAmps: 140,
    phaseAmps: 260,
    voltMax: 120,
    app: true,
    limiterMph: 0,
    note: "The ceiling of this list. At this point the build is an e-moto with pedals, and the lab says so.",
  },
  {
    id: "fardriver-nd72360",
    brand: "Fardriver",
    model: "ND72360",
    priceUsd: 380,
    addedWeightLb: 4.2,
    batteryAmps: 120,
    phaseAmps: 360,
    voltMax: 105,
    app: true,
    limiterMph: 0,
    note: "The 72V workhorse for big hubs. Phase current that would melt a stock connector.",
  },
  {
    id: "fardriver-nd96360",
    brand: "Fardriver",
    model: "ND96360",
    priceUsd: 520,
    addedWeightLb: 5,
    batteryAmps: 160,
    phaseAmps: 360,
    voltMax: 120,
    app: true,
    limiterMph: 0,
    note: "96V and 360A phase. The pack, the motor and the connectors all have to agree.",
  },
  {
    id: "fardriver-nd96530",
    brand: "Fardriver",
    model: "ND96530",
    priceUsd: 680,
    addedWeightLb: 5.8,
    batteryAmps: 200,
    phaseAmps: 530,
    voltMax: 120,
    app: true,
    limiterMph: 0,
    note: "The big one. At these numbers the bike is a motorcycle with pedals, and the lab says so.",
  },
  // E-MOTO CONTROLLERS
  {
    id: "ebmx-x9000",
    brand: "EBMX",
    model: "X-9000 V3",
    priceUsd: 1047,
    addedWeightLb: 4.5,
    batteryAmps: 350,
    phaseAmps: 1000,
    voltMax: 120,
    app: true,
    limiterMph: 0,
    note: "1600A burst, 50kW capable. The controller for the XLB-60 and XUB-80 motors.",
  },
  {
    id: "ventus-aetos-pro",
    brand: "Ventus",
    model: "Aetos Pro 72V Gen 2",
    priceUsd: 1099,
    addedWeightLb: 4.8,
    batteryAmps: 400,
    phaseAmps: 1200,
    voltMax: 100,
    app: true,
    limiterMph: 0,
    note: "76kW peak, 1600A tested. The 72V race controller.",
  },
  {
    id: "ventus-aetos-max",
    brand: "Ventus",
    model: "Aetos Max 96V",
    priceUsd: 1199,
    addedWeightLb: 5.2,
    batteryAmps: 450,
    phaseAmps: 1000,
    voltMax: 130,
    app: true,
    limiterMph: 0,
    note: "72kW peak, 1300A tested. 96V-120V operation.",
  },
  {
    id: "ventus-aetos-ultra",
    brand: "Ventus",
    model: "Aetos Ultra 150V",
    priceUsd: 1399,
    addedWeightLb: 5.5,
    batteryAmps: 380,
    phaseAmps: 760,
    voltMax: 170,
    app: true,
    limiterMph: 0,
    note: "High-voltage race tier. 1000A tested, 118V-150V operation.",
  },
  {
    id: "torp-tc500",
    brand: "TORP",
    model: "TC500 2.0",
    priceUsd: 450,
    addedWeightLb: 3.8,
    batteryAmps: 200,
    phaseAmps: 500,
    voltMax: 92,
    app: true,
    limiterMph: 0,
    note: "30kW capable, 60V-80V. Pairs with the TM25 and TM40.",
  },
  {
    id: "torp-tc1000",
    brand: "TORP",
    model: "TC1000 2.0",
    priceUsd: 650,
    addedWeightLb: 4.5,
    batteryAmps: 350,
    phaseAmps: 1000,
    voltMax: 92,
    app: true,
    limiterMph: 0,
    note: "50kW capable, 60V-80V. Pairs with the TM50.",
  },
  {
    id: "komoto-nano",
    brand: "KO Moto",
    model: "Nano",
    priceUsd: 550,
    addedWeightLb: 3.5,
    batteryAmps: 250,
    phaseAmps: 800,
    voltMax: 100,
    app: true,
    limiterMph: 0,
    note: "35kW capable, 48V-100V. Pairs with RS and Factory Spec motors.",
  },
  {
    id: "komoto-fspec",
    brand: "KO Moto",
    model: "F-Spec",
    priceUsd: 750,
    addedWeightLb: 4,
    batteryAmps: 350,
    phaseAmps: 1200,
    voltMax: 100,
    app: true,
    limiterMph: 0,
    note: "60kW capable, 48V-100V. The step up from the Nano.",
  },
  {
    id: "komoto-rush",
    brand: "KO Moto",
    model: "Rush",
    priceUsd: 1194,
    addedWeightLb: 4.8,
    batteryAmps: 450,
    phaseAmps: 1800,
    voltMax: 100,
    app: true,
    limiterMph: 0,
    note: "The top KO controller. 60kW+, 1800A peak.",
  },
  {
    id: "nucular-12f",
    brand: "Nucular",
    model: "12F",
    priceUsd: 450,
    addedWeightLb: 3.2,
    batteryAmps: 150,
    phaseAmps: 250,
    voltMax: 92,
    app: true,
    limiterMph: 0,
    note: "12kW capable, 30V-92V. The compact Nucular.",
  },
  {
    id: "nucular-p24f",
    brand: "Nucular",
    model: "P24F",
    priceUsd: 610,
    addedWeightLb: 4,
    batteryAmps: 250,
    phaseAmps: 500,
    voltMax: 92,
    app: true,
    limiterMph: 0,
    note: "27kW capable, 48V-78V. IP67, compound-filled.",
  },
  {
    id: "asi-bac4000",
    brand: "ASI",
    model: "BAC4000",
    priceUsd: 850,
    addedWeightLb: 4.2,
    batteryAmps: 200,
    phaseAmps: 430,
    voltMax: 86,
    app: true,
    limiterMph: 0,
    note: "20kW+ capable, 36V-72V. Popular in tuner kits.",
  },
  {
    id: "asi-bac8000",
    brand: "ASI",
    model: "BAC8000",
    priceUsd: 1100,
    addedWeightLb: 5,
    batteryAmps: 350,
    phaseAmps: 840,
    voltMax: 86,
    app: true,
    limiterMph: 0,
    note: "The big ASI. 730A DC, 840A phase peak.",
  },
  {
    id: "fardriver-nd72530",
    brand: "Fardriver",
    model: "ND72530",
    priceUsd: 420,
    addedWeightLb: 4.5,
    batteryAmps: 220,
    phaseAmps: 530,
    voltMax: 90,
    app: true,
    limiterMph: 0,
    note: "The 72V step up from the ND72360. 530A phase.",
  },
  {
    id: "fardriver-nd72330",
    brand: "Fardriver",
    model: "ND72330",
    priceUsd: 340,
    addedWeightLb: 4,
    batteryAmps: 180,
    phaseAmps: 330,
    voltMax: 90,
    app: true,
    limiterMph: 0,
    note: "Mid-range 72V Fardriver. 330A phase, pairs with Sotion and QS165.",
  },
  {
    id: "fardriver-nd72680",
    brand: "Fardriver",
    model: "ND72680",
    priceUsd: 520,
    addedWeightLb: 5,
    batteryAmps: 280,
    phaseAmps: 680,
    voltMax: 90,
    app: true,
    limiterMph: 0,
    note: "The top 72V Fardriver. 680A phase, Bluetooth option.",
  },
  {
    id: "votol-em150",
    brand: "Votol",
    model: "EM150-2",
    priceUsd: 234,
    addedWeightLb: 3,
    batteryAmps: 150,
    phaseAmps: 390,
    voltMax: 96,
    app: true,
    limiterMph: 0,
    note: "9-10kW capable, 48V-72V. Budget app-programmable.",
  },
  {
    id: "votol-em260",
    brand: "Votol",
    model: "EM260",
    priceUsd: 291,
    addedWeightLb: 3.5,
    batteryAmps: 200,
    phaseAmps: 600,
    voltMax: 96,
    app: true,
    limiterMph: 0,
    note: "The bigger Votol. 260A rated, 600A phase peak.",
  },
  {
    id: "electro-trumoto",
    brand: "Electro & Co",
    model: "TruMoto Noisy Cricket",
    priceUsd: 599,
    addedWeightLb: 2.8,
    batteryAmps: 120,
    phaseAmps: 300,
    voltMax: 76,
    app: true,
    limiterMph: 0,
    note: "Pit-bike controller. Pairs with The ONE motor.",
  },
  {
    id: "surron-lbx-stock",
    brand: "Sur-Ron",
    model: "Light Bee X stock",
    priceUsd: 200,
    addedWeightLb: 2.5,
    batteryAmps: 100,
    phaseAmps: 200,
    voltMax: 75,
    app: false,
    limiterMph: 28,
    note: "OEM Light Bee X controller. 6kW, 28mph limited.",
  },
  {
    id: "surron-ub-stock",
    brand: "Sur-Ron",
    model: "Ultra Bee stock",
    priceUsd: 350,
    addedWeightLb: 3.2,
    batteryAmps: 180,
    phaseAmps: 350,
    voltMax: 90,
    app: false,
    limiterMph: 0,
    note: "OEM Ultra Bee controller. 12.5kW rated.",
  },
  {
    id: "generic-72-60",
    brand: "No-name",
    model: "Sine wave 72V 60A",
    priceUsd: 85,
    addedWeightLb: 3,
    batteryAmps: 60,
    phaseAmps: 120,
    voltMax: 84,
    app: false,
    limiterMph: 0,
    note: "The 72V budget box. Readings are approximate.",
  },
  {
    id: "generic-72-80",
    brand: "No-name",
    model: "Sine wave 72V 80A",
    priceUsd: 120,
    addedWeightLb: 3.5,
    batteryAmps: 80,
    phaseAmps: 160,
    voltMax: 84,
    app: false,
    limiterMph: 0,
    note: "The 72V step up. Still a budget box.",
  },
];

export interface WheelChoice {
  id: string;
  label: string;
  /** The tire's section width, which is what people pick a tire by. */
  widthIn: number;
  /** Inflated tire outer diameter, which is what the maths needs - not the wheel's name. */
  tireDiameterIn: number;
  crr: number;
  /** A rim, tire and tube for the drive wheel, if it did not come laced. */
  priceUsd: number;
  addedWeightLb: number;
  note: string;
}

/**
 * Small wheels look like they are going faster and are not: a smaller wheel covers less
 * ground per turn, so the same motor rpm means a lower speed, and its sharper spoke
 * angle rolls worse over a bump. Fat tires cost the most energy of the lot.
 */
export const wheelChoices: WheelChoice[] = [
  { id: "w8", label: '8×2.0"', tireDiameterIn: 8.5, widthIn: 2.0, crr: 0.018, priceUsd: 60, addedWeightLb: 3, note: "Pocket-bike wheel. Tiny and light, but the shortest top speed of the group." },
  { id: "w10", label: '10×2.0"', tireDiameterIn: 10.5, widthIn: 2.0, crr: 0.016, priceUsd: 70, addedWeightLb: 3.5, note: "Kids' dirt-bike size. Common on small electric scooters." },
  { id: "w12", label: '12×2.25"', tireDiameterIn: 12.5, widthIn: 2.25, crr: 0.015, priceUsd: 80, addedWeightLb: 4, note: "Mid-size scooter wheel. A step up in roll-over." },
  { id: "w14", label: '14×2.5"', tireDiameterIn: 14.5, widthIn: 2.5, crr: 0.014, priceUsd: 90, addedWeightLb: 4.5, note: "Compact e-moto front wheel. Common on pit bikes." },
  { id: "w16", label: '16×2.5"', tireDiameterIn: 16.5, widthIn: 2.5, crr: 0.013, priceUsd: 100, addedWeightLb: 5, note: "Small e-moto wheel. Balances size and weight." },
  { id: "w18", label: '18×2.50"', tireDiameterIn: 18.5, widthIn: 2.5, crr: 0.012, priceUsd: 110, addedWeightLb: 5.5, note: "Standard e-moto front. Rolls well over bumps." },
  { id: "w20", label: '20×2.1"', tireDiameterIn: 20.1, widthIn: 2.1, crr: 0.013, priceUsd: 95, addedWeightLb: 5.5, note: "Folding-bike wheel. Cheap, and the smallest top speed of the group." },
  { id: "w19-moto", label: '19×2.50" moto', tireDiameterIn: 25.9, widthIn: 2.5, crr: 0.014, priceUsd: 320, addedWeightLb: 12, note: "A motorcycle rim on a bike frame. The tire is the legal and the grip decision, not the styling." },
  { id: "w20-fat", label: '20×4.0" fat', tireDiameterIn: 20.6, widthIn: 4, crr: 0.028, priceUsd: 185, addedWeightLb: 9, note: "Grippy and comfortable; the widest tire here also drinks the most." },
  { id: "w24", label: '24×2.1"', tireDiameterIn: 24.0, widthIn: 2.1, crr: 0.012, priceUsd: 110, addedWeightLb: 6, note: "The compromise size on most kids' and compact bikes." },
  { id: "w26", label: '26×2.1"', tireDiameterIn: 26.2, widthIn: 2.1, crr: 0.01, priceUsd: 120, addedWeightLb: 6.5, note: "The default hub-kit wheel, and the one most listings quote against." },
  { id: "w26-fat", label: '26×4.0" fat', tireDiameterIn: 26.4, widthIn: 4, crr: 0.024, priceUsd: 215, addedWeightLb: 9.5, note: "Fat-bike rear. Needs a frame that clears four inches at the chainstay." },
  { id: "w275", label: '27.5×2.4"', tireDiameterIn: 27.4, widthIn: 2.4, crr: 0.009, priceUsd: 140, addedWeightLb: 7, note: "Rolls over things a 26 stops at. Needs a frame made for it." },
  { id: "w29", label: '29×2.35"', tireDiameterIn: 28.9, widthIn: 2.35, crr: 0.009, priceUsd: 155, addedWeightLb: 7.2, note: "Fastest per motor rpm, and the most likely to rub a fork." },
];

export interface SprocketChoice {
  id: string;
  label: string;
  /** Rear sprocket teeth. The countershaft sprocket stays where the maker put it. */
  teeth: number;
  priceUsd: number;
  note: string;
}

/**
 * What a mid-drive e-moto ships with: 14 teeth on the countershaft, 44 on the rear.
 *
 * Sur-Ron sells the 14T as the Light Bee's secondary drive sprocket and lists 44T as the
 * stock rear, and the aftermarket makes rears from 40 to 64 on the same chain, so the
 * picker spans that range instead of inventing one.
 */
export const stockSprocket = { front: 14, rear: 44 };

/**
 * The rear sprocket, which is the end people actually change: it is the cheaper part, it
 * is the one that can rub the tire, and a tooth off the front is worth roughly three off
 * the back.
 *
 * The price does not move with the tooth count because the listings do not either - Warp 9
 * sells 40 to 64 teeth from $35, one casting in ten sizes, as of December 2025. What moves
 * is the gearing, and the speed maths is what says so. The stock size is free because it is
 * already bolted on: picking it has to land the build back where it started, not cost $35.
 */
export const sprocketChoices: SprocketChoice[] = [
  { id: "t40", label: "40T rear", teeth: 40, priceUsd: 35, note: "Tallest gear here. More of the motor's revs go into speed, none into pull." },
  { id: "t42", label: "42T rear", teeth: 42, priceUsd: 35, note: "A small step up the range, for a bike that only ever runs flat road." },
  { id: "t44", label: "44T rear - stock", teeth: 44, priceUsd: 0, note: "The pairing the maker advertises the top speed against, already on the bike - so nothing to buy and nothing changes." },
  { id: "t46", label: "46T rear", teeth: 46, priceUsd: 35, note: "The first size that starts to buy back acceleration." },
  { id: "t48", label: "48T rear", teeth: 48, priceUsd: 35, note: "Where the Light Bee X and most 72V builds land." },
  { id: "t50", label: "50T rear", teeth: 50, priceUsd: 35, note: "Hill country. The speedometer reads lower and the motor reads cooler." },
  { id: "t52", label: "52T rear", teeth: 52, priceUsd: 35, note: "Heavy rider, steep grade, or a bike that was geared too tall at the factory." },
  { id: "t54", label: "54T rear", teeth: 54, priceUsd: 35, note: "Top speed gives up a lot here to buy a little pull." },
  { id: "t56", label: "56T rear", teeth: 56, priceUsd: 35, note: "Trailing gear. Check the tire clears the sprocket before you buy it." },
  { id: "t58", label: "58T rear", teeth: 58, priceUsd: 35, note: "The biggest the aftermarket makes. A long chain and a low top speed." },
];

/**
 * The entry that means "leave the kit's gearing alone". Found from the table rather than
 * written out, so a picker default and the stock row cannot drift apart.
 */
export const stockSprocketId =
  sprocketChoices.find((s) => s.teeth === stockSprocket.rear)?.id ?? sprocketChoices[0].id;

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
 * Frames, by what they physically accept.
 *
 * `maxTireIn` is the biggest inflated diameter that clears the stays and the fork
 * shoulders, and `rearShock` says whether a rear triangle exists at all. Both are
 * fit questions rather than speed questions, which is why the lab warns about them
 * instead of pretending they change the maths.
 */
export interface FrameChoice {
  id: string;
  label: string;
  priceUsd: number;
  /** Frame, plus the second wheel, seat, bars and drivetrain it arrives with. */
  addedWeightLb: number;
  maxTireIn: number;
  rearShock: boolean;
  /**
   * Which silhouette the build lab draws for this frame. Structural, not prose: the
   * registry in `src/components/anim/rig.tsx` is typed against it, so a new frame that
   * does not name a traced body fails the build rather than showing a bicycle.
   */
  body: FrameBody;
  note: string;
}

export const frames: FrameChoice[] = [
  {
    id: "fat-tire",
    label: "Fat tire e-bike",
    priceUsd: 560,
    addedWeightLb: 38,
    maxTireIn: 27.0,
    rearShock: false,
    body: "fat-tire",
    note: "Wide rear spacing for a four-inch tire, which is the whole reason to buy it.",
  },
  {
    id: "minibike",
    label: "Mini-bike",
    priceUsd: 980,
    addedWeightLb: 46,
    maxTireIn: 20.8,
    rearShock: true,
    body: "minibike",
    note: "Small wheels, a long body and a bench seat. Heavy, and it steers like it.",
  },
  {
    id: "dirt",
    label: "Dirt / e-moto",
    priceUsd: 1650,
    addedWeightLb: 58,
    maxTireIn: 26.2,
    rearShock: true,
    body: "moto",
    note: "Motorcycle geometry with a hub where an engine goes. No pedals to speak of, so no assist laws to hide behind.",
  },
];

/**
 * Suspension, priced and weighed.
 *
 * It changes what a build costs and what it weighs, and it changes the drawing. It does
 * not change speed or range in this model, and the page says that out loud rather than
 * letting a moving fork imply a performance number that is not in the maths.
 */
export interface SuspensionChoice {
  id: string;
  label: string;
  travelMm: number;
  /** Front travel, plus a rear shock when the frame has one. */
  rearMm: number;
  priceUsd: number;
  addedWeightLb: number;
  note: string;
}

export const suspensions: SuspensionChoice[] = [
  { id: "rigid", label: "Rigid fork", travelMm: 0, rearMm: 0, priceUsd: 0, addedWeightLb: 3.5, note: "Lightest and cheapest. Every bump goes to your wrists and to the hub's spokes." },
  { id: "f80", label: '80 mm suspension', travelMm: 80, rearMm: 0, priceUsd: 120, addedWeightLb: 8, note: "The travel a commuter actually uses, and the one that fits most hardtails." },
  { id: "f100", label: '100 mm suspension', travelMm: 100, rearMm: 0, priceUsd: 180, addedWeightLb: 8.8, note: "Cross-country number. Fine on trails, irrelevant on a bike lane." },
  { id: "f130", label: '130 mm suspension', travelMm: 130, rearMm: 0, priceUsd: 260, addedWeightLb: 9.6, note: "Trail travel. Slackens the head angle, which is a handling change, not a spec." },
  { id: "f160", label: '160 mm suspension', travelMm: 160, rearMm: 0, priceUsd: 340, addedWeightLb: 10.4, note: "Enduro travel on a bike that is about to weigh a lot." },
  { id: "dual180", label: '180 mm dual-crown', travelMm: 180, rearMm: 0, priceUsd: 520, addedWeightLb: 13.5, note: "Two crowns, stiff at the bottom of the travel, and no room left for a bottle." },
  {
    id: "emoto200",
    label: "200 mm e-moto, front and rear",
    travelMm: 200,
    rearMm: 200,
    priceUsd: 1250,
    addedWeightLb: 19,
    note: "Motocross forks and a shock. Needs the frame to have a rear triangle to put it in.",
  },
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
  /** The same line, in pounds, for the parts-weight sum. */
  sundriesLb: 4.5,
  /** How much of a full pack you can actually ride on before the board cuts you off. */
  usableShare: 0.85,
  /** Li-ion nominal per cell, matching `packs.ts` and the pack lab. */
  cellNomVolts: 3.6,
  /** Volts per cell mid-ride: 4.2 charged, 3.9 typical, 3.6 nearly empty. */
  cellRideVolts: 3.9,
  /** Full charge per cell, which is the number a controller's voltage rating is measured against. */
  cellFullVolts: 4.2,
  /** Drag area, square metres, for an upright commuter. */
  cda: 0.55,
  /** Pounds per 100 watt-hours of a prebuilt pack: cells weigh about that much, case and board on top. */
  lbPer100Wh: 1.15,
  /** The speed above which an upright-commuter model stops being a good estimate of anything. */
  roughMph: 28,
};

/** The pack sizes a build is chosen from, as series counts. */
export const buildSeries = [10, 13, 14, 16, 18, 20, 21, 23, 24, 25, 26] as const;
