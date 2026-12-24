import { itemValue } from "./coins";

/** A rider's bests from the ride game. */
export interface RideStats {
  topMph: number;
  /** Longest wheelie, in feet. */
  wheelieFt: number;
  airS: number;
  /** Best race lap in seconds. 0 until one is finished; lower is better. */
  lapS: number;
  dailies: number;
  jobs: number;
  parts: number;
}
export const NO_STATS: RideStats = { topMph: 0, wheelieFt: 0, airS: 0, lapS: 0, dailies: 0, jobs: 0, parts: 0 };
/** The most any one line can be, so a broken or edited number can't travel. */
export const STAT_MAX: RideStats = { topMph: 500, wheelieFt: 60000, airS: 60, lapS: 3600, dailies: 9999, jobs: 9999, parts: 9999 };

export function mergeStats(a: unknown, b: unknown): RideStats {
  const out = { ...NO_STATS };
  for (const from of [a, b]) {
    const row = (from && typeof from === "object" ? from : {}) as Record<string, unknown>;
    for (const k of Object.keys(out) as (keyof RideStats)[]) {
      const n = Number(row[k]);
      if (!Number.isFinite(n) || n <= 0) continue;
      const v = Math.round(Math.min(STAT_MAX[k], n) * 100) / 100;
      out[k] = k === "lapS" ? (out.lapS ? Math.min(out.lapS, v) : v) : Math.max(out[k], v);
    }
  }
  return out;
}

/**
 * The leaderboard number: what a garage is worth in coins.
 *
 * Coins earned in the ride and not spent yet, plus the coin value of every part and skin that
 * has been unlocked. Bought coins sitting in the wallet don't count.
 */
export const worthOf = (earned: number, unlocked: readonly string[]) =>
  Math.max(0, Math.floor(earned)) + unlocked.reduce((n, id) => n + itemValue(id), 0);

/** One level per digit of net worth: under 100, then 100, 1,000, 10,000 and so on. */
export const BANDS = [
  { from: 0, color: "#aeb8c6" },
  { from: 100, color: "#3ddc84" },
  { from: 1000, color: "#5a9dff" },
  { from: 10000, color: "#b277ff" },
  { from: 100000, color: "#ffd02e" },
  { from: 1000000, color: "#ff7a45" },
] as const;
export const levelOf = (worth: number) => BANDS.filter((b) => worth >= b.from).length - 1;
