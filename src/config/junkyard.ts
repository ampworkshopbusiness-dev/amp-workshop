/**
 * The junkyard spin: what a turned-in part can become, and the chance of each. The page shows
 * exactly these numbers and the roll uses exactly these numbers. Spins are only ever earned by
 * bringing parts in; they are never sold.
 */
/** Above every tier the spin can land on: only the auction has these. */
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
export const raceChances = (place: number) => RACE_CHANCES[Math.min(5, Math.max(1, Math.round(place))) as 1 | 2 | 3 | 4 | 5];

/** Coins that turn up as prizes, by tier. */
export const COIN_PRIZES: Record<Tier, number[]> = { common: [10, 15, 25], uncommon: [40, 60], rare: [120], epic: [300], legendary: [1000] };
/** Which tier an unlock belongs to, from its coin price. */
export const tierOfPrice = (coins: number): Tier => (coins <= 300 ? "uncommon" : coins <= 500 ? "rare" : coins <= 1000 ? "epic" : "legendary");
/** Paid on the spot for every part brought in, on top of its spin. */
export const SCRAP_COINS = 10;
/** Parts a rider can carry at once. */
export const BAG = 3;
export const salvageValue = (price: number) => Math.round((price * 0.2) / 5) * 5;
