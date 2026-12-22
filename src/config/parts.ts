/**
 * What a rider starts with, and how the bigger parts are earned.
 *
 * Parts that change how a bike rides are never sold and never part of membership: they are won at
 * the junkyard or earned by riding. The coin number is only what a part adds to net worth.
 *
 * Shared by the page and the server so they cannot disagree. Numbers and ids only. An unlock
 * covers a size, not one product: "m-5000" is every 5,000 W motor, "b-20" every 72 V battery.
 */
export const STARTER = { watts: 1000, series: 13, batteryAmps: 45 };

export const motorPart = (m: { watts: number }) => `m-${m.watts}`;
export const controllerPart = (c: { batteryAmps: number; phaseAmps: number }) => `c-${c.batteryAmps}-${c.phaseAmps}`;
export const batteryPart = (series: number) => `b-${series}`;

/** [up to this size, coins]. The last row covers everything bigger. */
const MOTOR: [number, number][] = [[STARTER.watts, 0], [2000, 250], [3000, 400], [5000, 700], [8000, 1000], [12500, 1500], [16000, 2000], [Infinity, 2600]];
const CONTROLLER: [number, number][] = [[STARTER.batteryAmps, 0], [100, 300], [160, 500], [250, 800], [Infinity, 1200]];
const BATTERY: [number, number][] = [[STARTER.series, 0], [16, 400], [20, 700], [24, 1000], [Infinity, 1400]];
const tier = (table: [number, number][], size: number) => table.find(([max]) => size <= max)![1];

/** City goals finished (jobs, junkyard parts, daily challenges) before a part is yours to ride. */
export const partGoal = (id: string): number => Math.ceil((partPrice(id) ?? 0) / 100);

/** Coin value of a part id, 0 when it is a starter part, undefined when it is not a part. */
export function partPrice(id: string): number | undefined {
  const m = /^([mcb])-(\d{1,5})(?:-(\d{1,4}))?$/.exec(id);
  if (!m || (m[1] === "c") !== (m[3] !== undefined)) return undefined;
  return tier(m[1] === "m" ? MOTOR : m[1] === "c" ? CONTROLLER : BATTERY, Number(m[2]));
}

/** Coins to fill an empty battery in the ride. Members charge free. */
export const RECHARGE_COINS = 25;
