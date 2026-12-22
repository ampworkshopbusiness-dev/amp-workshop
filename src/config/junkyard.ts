/**
 * The junkyard spin: what a turned-in part can become, and the chance of each. The page shows
 * exactly these numbers and the roll uses exactly these numbers. Spins are only ever earned by
 * bringing parts in; they are never sold.
 */
export type Tier = "common" | "uncommon" | "rare" | "epic" | "legendary";
export const TIERS: { id: Tier; chance: number; color: string }[] = [
  { id: "common", chance: 55, color: "#aeb8c6" },
  { id: "uncommon", chance: 26, color: "#3ddc84" },
  { id: "rare", chance: 12, color: "#3d8bff" },
  { id: "epic", chance: 5.5, color: "#a45cff" },
  { id: "legendary", chance: 1.5, color: "#ffd02e" },
];
export const tierOf = (id: Tier) => TIERS.find((t) => t.id === id)!;

/** Coins that turn up as prizes, by tier. */
export const COIN_PRIZES: Record<Tier, number[]> = { common: [10, 15, 25], uncommon: [40, 60], rare: [120], epic: [300], legendary: [1000] };
/** Which tier an unlock belongs to, from its coin price. */
export const tierOfPrice = (coins: number): Tier => (coins <= 300 ? "uncommon" : coins <= 500 ? "rare" : coins <= 1000 ? "epic" : "legendary");
/** Paid on the spot for every part brought in, on top of its spin. */
export const SCRAP_COINS = 10;
/** Parts a rider can carry at once. */
export const BAG = 3;
export const salvageValue = (price: number) => Math.round((price * 0.2) / 5) * 5;
