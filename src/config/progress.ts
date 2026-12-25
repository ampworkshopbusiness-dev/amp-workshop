import { itemValue } from "./coins";
import type { Rank, Tier } from "./junkyard";
import { LOW_IS_BEST, type RideStats } from "./rating";

/**
 * Levels, badges and what they are worth. Numbers and ids only: names are in `src/data/copy.ts`.
 *
 * EXP is never stored. It is added up from things that only ever grow (what has been unlocked, the
 * best gear score, goals, races, badges), so it can't be lost, spent or handed out twice.
 */
export const BADGE_TIERS = 5;
/** What each badge tier is colored: the same five rarities as everything else. */
export const TIER_OF: Tier[] = ["common", "uncommon", "rare", "epic", "legendary"];

export interface BadgeRule {
  id: string;
  stat: keyof RideStats;
  /** What each of the five tiers takes. Times count down. */
  steps: [number, number, number, number, number];
}
export const BADGES: BadgeRule[] = [
  { id: "wheelie", stat: "wheelieFt", steps: [150, 400, 1000, 2500, 6000] },
  { id: "stoppie", stat: "stoppieFt", steps: [30, 80, 160, 300, 500] },
  { id: "sparks", stat: "scrapeFt", steps: [50, 150, 400, 1000, 2500] },
  { id: "air", stat: "airS", steps: [1, 1.6, 2.3, 3.2, 4.5] },
  { id: "speed", stat: "topMph", steps: [35, 60, 90, 130, 180] },
  { id: "dirt", stat: "lapS", steps: [150, 110, 85, 65, 52] },
  { id: "circuit", stat: "circuitS", steps: [150, 110, 85, 72, 62] },
  { id: "strip", stat: "dragS", steps: [32, 22, 16, 11, 8] },
  { id: "climb", stat: "climbPct", steps: [10, 25, 50, 75, 100] },
  { id: "wins", stat: "wins", steps: [1, 5, 15, 40, 100] },
  { id: "miles", stat: "miles", steps: [5, 25, 100, 300, 1000] },
  { id: "daily", stat: "dailies", steps: [3, 10, 30, 75, 150] },
  { id: "courier", stat: "jobs", steps: [3, 15, 50, 150, 400] },
  { id: "scrap", stat: "parts", steps: [3, 15, 50, 150, 400] },
  { id: "gear", stat: "gear", steps: [500, 900, 1400, 2100, 3000] },
];
/** Tier reached, 0 for none yet and 5 for the last. */
export function badgeTier(b: BadgeRule, stats: RideStats): number {
  const now = stats[b.stat];
  if (!now) return 0;
  return b.steps.filter((s) => (LOW_IS_BEST.has(b.stat) ? now <= s : now >= s)).length;
}

/** Gear score bands: the number takes on the next rarity color each time it passes one. */
export const GEAR_BANDS: { from: number; rank: Rank }[] = [
  { from: 0, rank: "common" },
  { from: 500, rank: "uncommon" },
  { from: 1000, rank: "rare" },
  { from: 1600, rank: "epic" },
  { from: 2300, rank: "legendary" },
  { from: 3000, rank: "mythic" },
];
export const gearBand = (score: number): number => GEAR_BANDS.reduce((at, b, i) => (score >= b.from ? i : at), 0);

/** EXP for each thing that gives it. */
export const EXP = {
  /** Per coin of value of everything unlocked. */
  item: 0.5,
  gear: 1,
  jobs: 40,
  parts: 25,
  dailies: 60,
  races: 40,
  wins: 60,
  miles: 10,
  /** Each badge tier, times the tier. */
  badge: 60,
};
export function expOf(stats: RideStats, unlocked: readonly string[]): number {
  const items = [...new Set(unlocked)].reduce((n, id) => n + itemValue(id), 0) * EXP.item;
  const badges = BADGES.reduce((n, b) => {
    const t = badgeTier(b, stats);
    return n + ((t * (t + 1)) / 2) * EXP.badge;
  }, 0);
  return Math.floor(items + stats.gear * EXP.gear + stats.jobs * EXP.jobs + stats.parts * EXP.parts + stats.dailies * EXP.dailies + stats.races * EXP.races + stats.wins * EXP.wins + stats.miles * EXP.miles + badges);
}

export const MAX_LEVEL = 100;
/** EXP a level starts at. */
export const expFor = (level: number): number => Math.round(120 * (Math.max(1, level) - 1) ** 1.55);
export function playerLevel(exp: number): { level: number; into: number; need: number } {
  let level = 1;
  while (level < MAX_LEVEL && exp >= expFor(level + 1)) level++;
  const from = expFor(level);
  const need = level >= MAX_LEVEL ? 0 : expFor(level + 1) - from;
  return { level, into: exp - from, need };
}

/** Percent chance that a loot roll comes with a second one. One percent a level, half at most. */
export const extraRollChance = (level: number): number => Math.min(50, Math.max(0, level - 1));
/** How hard the computer racers push, 1 = their normal pace. A better bike, by gear score, gets a quicker field. */
export const racerPace = (gear: number): number => 0.93 + 0.12 * Math.min(1, Math.max(0, gear - 300) / 2000);
/** How many badges a rider can wear by their name. */
export const WORN = 3;
