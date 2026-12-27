/**
 * What a rider starts with, and how the bigger parts are earned.
 *
 * Parts that change how a bike rides are never sold for money and never part of membership: they
 * are won at the junkyard, won in a race or earned by riding. Mythic parts are the one kind that
 * is built, from blueprints earned by riding plus a few coins picked up in the ride. The coin number
 * is what a part adds to net worth.
 *
 * Shared by the page and the server so they cannot disagree. Numbers and ids only. An unlock
 * covers a size, not one product: "b-20" is every 72 V battery. Motor sizes that come both ways
 * have one unlock for each: "m-5000-hub" and "m-5000-mid".
 */
export const STARTER = { watts: 1000, series: 13, batteryAmps: 45 };

/** Sizes sold both as a hub motor and as a mid drive. `check_progress.ts` holds this to the motor list. */
export const TWO_KINDS = [3000, 5000, 10000];
export const motorPart = (m: { watts: number; kind: string }) => `m-${m.watts}${TWO_KINDS.includes(m.watts) ? (m.kind === "mid" ? "-mid" : "-hub") : ""}`;
/** Whether an unlock is in the list. A plain "m-5000" is from before the split, when it meant both kinds, and still does. */
export const holds = (owned: string[], part: string) => owned.includes(part) || (/-(hub|mid)$/.test(part) && owned.includes(part.slice(0, -4)));
export const controllerPart = (c: { batteryAmps: number; phaseAmps: number }) => `c-${c.batteryAmps}-${c.phaseAmps}`;
export const batteryPart = (series: number) => `b-${series}`;

/** [up to this size, coins]. The last row covers everything bigger. */
const MOTOR: [number, number][] = [[STARTER.watts, 0], [2000, 250], [3000, 400], [5000, 700], [8000, 1000], [12500, 1500], [16000, 2000], [Infinity, 2600]];
const CONTROLLER: [number, number][] = [[STARTER.batteryAmps, 0], [100, 300], [160, 500], [250, 800], [Infinity, 1200]];
const BATTERY: [number, number][] = [[STARTER.series, 0], [16, 400], [20, 700], [24, 1000], [Infinity, 1400]];
const tier = (table: [number, number][], size: number) => table.find(([max]) => size <= max)![1];

/** Parts built from blueprints, and what each is worth in coins. That sets how many blueprints it takes. */
export const MYTHIC: Record<string, number> = {
  "c-350-1000": 2500,
  "b-32": 2500,
  "m-40000": 3000,
  "c-420-1500": 3500,
  "b-40": 3500,
  "m-50000": 4000,
  "c-500-2000": 5000,
  "b-50": 5000,
  "m-60000": 5500,
  "b-66": 8000,
  "c-600-3000": 8000,
  "m-80000": 9000,
};
export const isMythic = (id: string) => Object.hasOwn(MYTHIC, id);

/** City goals finished (jobs, junkyard parts, daily challenges) before a part is yours to ride. */
export const partGoal = (id: string): number => (isMythic(id) ? Infinity : Math.ceil((partPrice(id) ?? 0) / 100));

/** Coin value of a part id, 0 when it is a starter part, undefined when it is not a part. */
export function partPrice(id: string): number | undefined {
  if (isMythic(id)) return MYTHIC[id];
  const kind = /^m-(\d{1,5})-(?:hub|mid)$/.exec(id);
  if (kind) return TWO_KINDS.includes(Number(kind[1])) ? tier(MOTOR, Number(kind[1])) : undefined;
  const m = /^([mcb])-(\d{1,5})(?:-(\d{1,4}))?$/.exec(id);
  if (!m || (m[1] === "c") !== (m[3] !== undefined)) return undefined;
  return tier(m[1] === "m" ? MOTOR : m[1] === "c" ? CONTROLLER : BATTERY, Number(m[2]));
}

/** Coins to fill an empty battery in the ride. Members charge free. */
export const RECHARGE_COINS = 25;
