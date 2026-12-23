import type { BatteryPack, Controller, MotorKit } from "./builds";

/**
 * Mythic parts. They exist only in the game: no maker sells one, so there is no listing, price
 * or measured figure behind any number here. They come from the auction (`src/lib/auction.ts`)
 * and nowhere else. What each is worth in coins is in `src/config/parts.ts`.
 */
const motor = (watts: number, kv: number, ratio: number, windingOhm: number, addedWeightLb: number, sMin: number): MotorKit => ({
  id: `mythic-m${watts / 1000}`,
  brand: "",
  model: `${watts / 1000} kW`,
  kind: "mid",
  watts,
  priceUsd: 0,
  addedWeightLb,
  kv,
  ratio,
  windingOhm,
  sMin,
  sMax: 66,
  stockControllerId: null,
  note: "Auction part. It only exists in the game.",
});
export const mythicMotors: MotorKit[] = [
  motor(40000, 50, 4.6, 0.006, 26, 20),
  motor(50000, 48, 4.4, 0.005, 30, 20),
  motor(60000, 46, 4.2, 0.004, 35, 24),
  motor(80000, 44, 4, 0.003, 44, 32),
];

const controller = (phaseAmps: number, batteryAmps: number, addedWeightLb: number): Controller => ({
  id: `mythic-c${phaseAmps}`,
  brand: "",
  model: `${phaseAmps} A`,
  priceUsd: 0,
  addedWeightLb,
  batteryAmps,
  phaseAmps,
  voltMax: 300,
  app: true,
  limiterMph: 0,
  note: "Auction part. It only exists in the game.",
});
export const mythicControllers: Controller[] = [controller(1000, 350, 5), controller(1500, 420, 6.5), controller(2000, 500, 8), controller(3000, 600, 11)];

/** Cell counts the shop's own pack ladder stops short of, named the same way it names them. */
const pack = (series: number, volts: number, ampHours: number): BatteryPack => ({
  id: `mythic-b${volts}`,
  brand: "",
  model: `${volts} V`,
  series,
  voltsLabel: `${volts} V`,
  ampHours,
  priceUsd: 0,
  note: "Auction part. It only exists in the game.",
});
export const mythicPacks: BatteryPack[] = [pack(32, 120, 40), pack(40, 144, 42), pack(50, 180, 45), pack(66, 240, 50)];

export const isMythicId = (id: string | null | undefined): boolean => !!id && id.startsWith("mythic-");
