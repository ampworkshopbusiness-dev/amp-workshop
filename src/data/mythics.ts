import type { BatteryPack, Controller, MotorKit } from "./builds";

/**
 * Mythic parts. They exist only in the game: no maker sells one, so there is no measured figure
 * behind any number here. They are built from blueprints (`src/lib/blueprints.ts`) and nowhere else.
 * What each is worth in coins is in `src/config/parts.ts`.
 *
 * `priceUsd` is an estimate of what a real part of that size lists for, so a build adds up to
 * something believable. Asking prices seen on 2026-12-24, before the usual range is applied:
 * - Motors: Motenergy ME1616, 55 kW peak, $1,280 (Electric Motorsport) and $1,900 (Voltsport).
 *   EMRAX 228, 124 kW peak, $4,600 new (eBay) and about $2,000 to $3,300 surplus. 60 kW is set between them.
 * - Controllers: Fardriver ND721000 $1,150, Sevcon Gen4 Size 8 $2,334 (Voltsport), Cascadia
 *   PM100DX $6,240 (EV West). Nothing sells as 2,000 A, so that one is set between the last two.
 * - Packs: $600 per kWh. A 72 V 5.5 kWh pack asks $2,150 to $3,200, a 144 V 14.4 kWh one $8,000 to $10,000.
 */
const motor = (watts: number, priceUsd: number, kv: number, ratio: number, windingOhm: number, addedWeightLb: number, sMin: number): MotorKit => ({
  id: `mythic-m${watts / 1000}`,
  brand: "",
  model: `${watts / 1000} kW`,
  kind: "mid",
  watts,
  priceUsd,
  addedWeightLb,
  kv,
  ratio,
  windingOhm,
  sMin,
  sMax: 66,
  stockControllerId: null,
  note: "Mythic part. It only exists in the game.",
});
export const mythicMotors: MotorKit[] = [
  motor(40000, 1280, 50, 4.6, 0.006, 26, 20),
  motor(50000, 1900, 48, 4.4, 0.005, 30, 20),
  motor(60000, 3300, 46, 4.2, 0.004, 35, 24),
  motor(80000, 4600, 44, 4, 0.003, 44, 32),
];

const controller = (phaseAmps: number, priceUsd: number, batteryAmps: number, addedWeightLb: number): Controller => ({
  id: `mythic-c${phaseAmps}`,
  brand: "",
  model: `${phaseAmps} A`,
  priceUsd,
  addedWeightLb,
  batteryAmps,
  phaseAmps,
  voltMax: 300,
  app: true,
  limiterMph: 0,
  note: "Mythic part. It only exists in the game.",
});
export const mythicControllers: Controller[] = [controller(1000, 1150, 350, 5), controller(1500, 2334, 420, 6.5), controller(2000, 4200, 500, 8), controller(3000, 6240, 600, 11)];

const PACK_USD_PER_WH = 0.6;
/** Cell counts the shop's own pack ladder stops short of, named the same way it names them. */
const pack = (series: number, volts: number, ampHours: number): BatteryPack => ({
  id: `mythic-b${volts}`,
  brand: "",
  model: `${volts} V`,
  series,
  voltsLabel: `${volts} V`,
  ampHours,
  priceUsd: Math.round((series * 3.6 * ampHours * PACK_USD_PER_WH) / 100) * 100,
  note: "Mythic part. It only exists in the game.",
});
export const mythicPacks: BatteryPack[] = [pack(32, 120, 40), pack(40, 144, 42), pack(50, 180, 45), pack(66, 240, 50)];

export const isMythicId = (id: string | null | undefined): boolean => !!id && id.startsWith("mythic-");
