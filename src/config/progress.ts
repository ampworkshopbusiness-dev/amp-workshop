import { itemValue } from "./coins";
import { MYTHIC_COLOR, TIERS } from "./junkyard";
import { LOW_IS_BEST, type RideStats } from "./rating";

/**
 * Levels, badges and what they are worth. Numbers and ids only: names are in `src/data/copy.ts`.
 *
 * EXP is never stored. It is added up from things that only ever grow (what has been unlocked, the
 * best gear score, goals, races, badges), so it can't be lost, spent or handed out twice.
 */
/**
 * One ladder of seven colors for everything a rider can climb: the five rarities, red for extremely
 * hard, and black with a rainbow for as far as it goes. A band is a place on it, 0 to 6.
 */
export const BAND_COLORS: string[] = [...TIERS.map((t) => t.color), MYTHIC_COLOR, "#e8ecf5"];
const bandOf = (froms: readonly number[], n: number): number => froms.reduce((at, from, i) => (n >= from ? i : at), 0);

export const BADGE_TIERS = 7;
export interface BadgeRule {
  id: string;
  stat: keyof RideStats;
  /** What each tier takes. Times count down. */
  steps: number[];
  /** Where a stat runs out before the tiers do, the last ones are measured on another. */
  then?: { stat: keyof RideStats; steps: number[] };
}
/* The last tier is as far as the game goes, or close to it: scripts/ride/check_progress.ts and
   check_course.ts work out what the best builds can do. */
export const BADGES: BadgeRule[] = [
  { id: "wheelie", stat: "wheelieFt", steps: [150, 400, 1000, 2500, 6000, 10000, 20000] },
  { id: "stoppie", stat: "stoppieFt", steps: [30, 80, 160, 300, 420, 560, 700] },
  { id: "sparks", stat: "scrapeFt", steps: [50, 150, 400, 1000, 2500, 5000, 10000] },
  { id: "peg", stat: "pegS", steps: [1, 2, 3.5, 5, 7.5, 10, 15] },
  { id: "air", stat: "airS", steps: [1, 1.6, 2.3, 3, 3.8, 4.5, 5.2] },
  { id: "speed", stat: "topMph", steps: [35, 60, 90, 120, 150, 180, 220] },
  { id: "dirt", stat: "lapS", steps: [150, 110, 85, 65, 54, 50, 48.2] },
  { id: "circuit", stat: "circuitS", steps: [150, 110, 88, 78, 71, 66, 62.3] },
  { id: "strip", stat: "dragS", steps: [32, 22, 16, 13, 11.5, 10.2, 9.6] },
  { id: "climb", stat: "climbPct", steps: [10, 25, 50, 75, 100], then: { stat: "climbS", steps: [900, 760] } },
  { id: "wins", stat: "wins", steps: [1, 5, 15, 40, 100, 250, 500] },
  { id: "miles", stat: "miles", steps: [5, 25, 100, 300, 1000, 2500, 5000] },
  { id: "daily", stat: "dailies", steps: [3, 10, 30, 75, 150, 300, 500] },
  { id: "courier", stat: "jobs", steps: [3, 15, 50, 150, 400, 1000, 2000] },
  { id: "scrap", stat: "parts", steps: [3, 15, 50, 150, 400, 1000, 2000] },
  { id: "gear", stat: "gear", steps: [400, 900, 1600, 2600, 3300, 4000, 5000] },
];
/** Every tier of a badge, with the stat it is measured on. */
export const badgeSteps = (b: BadgeRule): { stat: keyof RideStats; v: number }[] => [...b.steps.map((v) => ({ stat: b.stat, v })), ...(b.then?.steps ?? []).map((v) => ({ stat: b.then!.stat, v }))];
/** Tier reached, 0 for none yet and 7 for the last. */
export function badgeTier(b: BadgeRule, stats: RideStats): number {
  const miss = badgeSteps(b).findIndex(({ stat, v }) => !stats[stat] || (LOW_IS_BEST.has(stat) ? stats[stat] > v : stats[stat] < v));
  return miss < 0 ? BADGE_TIERS : miss;
}
/** Where each color starts: gear score, level, and place on the board. */
export const GEAR_BANDS = [0, 400, 900, 1600, 2600, 4000, 5000];
export const gearBand = (score: number): number => bandOf(GEAR_BANDS, score);
export const LEVEL_BANDS = [1, 10, 20, 35, 50, 70, 90];
export const levelBand = (level: number): number => bandOf(LEVEL_BANDS, level);
/** The podium has its own metals, on every board. */
export const METALS: Record<string, string> = { gold: "#ffcf4a", silver: "#d6dee9", bronze: "#e0935a" };
export type Band = number | "gold" | "silver" | "bronze";
/** The color of a place on a board: a metal for the first three, then by the share of riders it is ahead of. */
export function placeBand(place: number, of: number): Band {
  if (place <= 3) return (["gold", "silver", "bronze"] as const)[place - 1];
  return [75, 50, 25, 10, 5].filter((top) => topShare(place, of) <= top).length;
}
/** Places that show as a number. Below them it is a "top this many percent". */
export const TOP_PLACES = 5;
/** "Top this many percent", 1 at best. */
export const topShare = (place: number, of: number): number => Math.max(1, Math.ceil((place / of) * 100));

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
/** How hard the computer racers push, 1 = their normal pace. More hardware collected, by gear score, gets a quicker field, but
 * never one on better bikes than the player's own: that would punish a high gear score. */
export const racerPace = (gear: number): number => 0.93 + 0.07 * Math.min(1, Math.max(0, gear - 200) / 2800);
/** The drag opponent's gear score: the quicker its bike (100 to 170 mph), the higher. */
export const foeGear = (topMph: number): number => Math.max(200, Math.round(1700 + ((topMph - 100) / 70) * 3300));
/** How many badges a rider can wear by their name. */
export const WORN = 3;
