/**
 * The junkyard spin: what a turned-in part can become, and the chance of each. The page shows
 * exactly these numbers and the roll uses exactly these numbers. Spins are only ever earned by
 * bringing parts in; they are never sold.
 */
/** Above every tier the spin can land on: these are only built from blueprints. */
export const MYTHIC_COLOR = "#ff3b6b";
export type Rank = Tier | "mythic";
export type Tier = "common" | "uncommon" | "rare" | "epic" | "legendary";
export const TIERS: { id: Tier; chance: number; color: string }[] = [
  { id: "common", chance: 55, color: "#aeb8c6" },
  { id: "uncommon", chance: 26, color: "#3ddc84" },
  { id: "rare", chance: 12, color: "#3d8bff" },
  { id: "epic", chance: 5.5, color: "#a45cff" },
  { id: "legendary", chance: 1.5, color: "#ffd02e" },
];
export const colorOfRank = (id: Rank) => (id === "mythic" ? MYTHIC_COLOR : tierOf(id).color);
export const tierOf = (id: Tier) => TIERS.find((t) => t.id === id)!;

/**
 * The roll at the end of a race. The better the finish, the better the chances. A drag race is two
 * bikes and a few seconds, so winning one rolls like fourth and losing one like last.
 */
export const RACE_CHANCES: Record<1 | 2 | 3 | 4 | 5, Record<Tier, number>> = {
  1: { common: 28, uncommon: 34, rare: 22, epic: 12, legendary: 4 },
  2: { common: 38, uncommon: 32, rare: 18, epic: 9.5, legendary: 2.5 },
  3: { common: 47, uncommon: 29, rare: 15, epic: 7.2, legendary: 1.8 },
  4: { common: 57, uncommon: 25, rare: 12, epic: 4.8, legendary: 1.2 },
  5: { common: 66, uncommon: 22, rare: 8.5, epic: 2.8, legendary: 0.7 },
};
/** How many laps a dirt race can be. */
export const LAP_CHOICES = [1, 2, 3, 5] as const;
export type Laps = (typeof LAP_CHOICES)[number];
/** Every extra lap raises the good chances by this share of the one-lap number. */
const LAP_BONUS = { rare: 0.15, epic: 0.35, legendary: 0.5 };
/** Each step harder a circuit is counts like this many extra laps. */
const HARD = 1;
/** Beating the boss counts like a track this many steps harder. */
export const BOSS_LOOT = 2;
/** The odds for a place, in percent. A longer race or a harder track has better ones, and common and uncommon give way. */
export function raceChances(place: number, laps = 1, hard = 0): Record<Tier, number> {
  const base = RACE_CHANCES[Math.min(5, Math.max(1, Math.round(place))) as 1 | 2 | 3 | 4 | 5];
  if (laps <= 1 && !hard) return base;
  const up = (id: "rare" | "epic" | "legendary") => Math.round(base[id] * (1 + LAP_BONUS[id] * (laps - 1 + hard * HARD)) * 10) / 10;
  const [epic, legendary] = [up("epic"), up("legendary")];
  /* Common and uncommon never quite run out. */
  const rare = Math.min(up("rare"), Math.round((95 - epic - legendary) * 10) / 10);
  const rest = 100 - rare - epic - legendary;
  const uncommon = Math.round(((rest * base.uncommon) / (base.common + base.uncommon)) * 10) / 10;
  return { common: Math.round((rest - uncommon) * 10) / 10, uncommon, rare, epic, legendary };
}

/** The sandbox code that opens the loot sliders, and how far they go. */
export const LUCK_CODE = "ILOVEYOU";
export const LUCK_MAX = 100;
export const DROPS_MAX = 20;
/** Rare and better come up `luck` times as often as before against the rest. The page shows these numbers, as always. */
export function luckyChances(base: Record<Tier, number> | undefined, luck: number): Record<Tier, number> | undefined {
  if (luck <= 1) return base;
  const weight = TIERS.map((t, i) => (base?.[t.id] ?? t.chance) * (i >= 2 ? luck : 1));
  const all = weight.reduce((a, b) => a + b, 0);
  return Object.fromEntries(TIERS.map((t, i) => [t.id, (weight[i] / all) * 100])) as Record<Tier, number>;
}

/** Coins that turn up as prizes, by tier. */
export const COIN_PRIZES: Record<Tier, number[]> = { common: [10, 15, 25], uncommon: [40, 60], rare: [120], epic: [300], legendary: [1000] };
/** Which tier an unlock belongs to, from its coin price. */
export const tierOfPrice = (coins: number): Tier => (coins <= 300 ? "uncommon" : coins <= 500 ? "rare" : coins <= 1000 ? "epic" : "legendary");
/** Paid on the spot for every part brought in, on top of its spin. */
export const SCRAP_COINS = 10;
/** Parts a rider can carry at once. */
export const BAG = 3;
export const salvageValue = (price: number) => Math.round((price * 0.2) / 5) * 5;
