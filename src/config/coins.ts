import { partPrice } from "./parts";

/**
 * Coin packs and skin prices, shared by the page and the server so the two cannot disagree
 * about what something costs. Names live in `src/data`; this file is numbers and ids only.
 */
export type CoinPackId = "c500" | "c1200" | "c3000" | "c6500";
export interface CoinPack {
  id: CoinPackId;
  coins: number;
  /** US cents. */
  cents: number;
}
export const COIN_PACKS: CoinPack[] = [
  { id: "c500", coins: 500, cents: 499 },
  { id: "c1200", coins: 1200, cents: 999 },
  { id: "c3000", coins: 3000, cents: 1999 },
  { id: "c6500", coins: 6500, cents: 3999 },
];
export const packOfCoins = (id: unknown): CoinPack | undefined => COIN_PACKS.find((p) => p.id === id);

/** Coin price per skin id. A skin that is not listed is free. */
export const COIN_SKINS: Record<string, number> = {
  pinstripe: 200,
  tiger: 350,
  splatter: 450,
  carbon: 1000,
  circuit: 600,
  sunset: 800,
  holo: 1200,
  mist: 300,
  ocean: 400,
  candy: 450,
  toxic: 500,
  lava: 700,
  aurora: 900,
  rosegold: 1000,
  galaxy: 1500,
  prism: 2000,
};

/** Coin price of anything coins can buy, which is looks only. Undefined for everything else. */
export const unlockPrice = (id: string): number | undefined => (Object.hasOwn(COIN_SKINS, id) ? COIN_SKINS[id] : undefined);

/** What an owned skin or part adds to net worth. */
export const itemValue = (id: string): number => unlockPrice(id) ?? partPrice(id) ?? 0;
