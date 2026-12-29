import { useSyncExternalStore } from "react";
import { BADGES, BADGE_TIERS, badgeTier, expOf, playerLevel, WORN } from "../config/progress";
import { LOW_IS_BEST, NO_STATS, type RideStats } from "../config/rating";
import { circuitLap, racers, type Racer } from "../data/racers";

/** Card backgrounds. The first four are everyone's; the rest come with membership. */
export const THEMES = [
  { id: "steel", member: false },
  { id: "volt", member: false },
  { id: "ocean", member: false },
  { id: "ember", member: false },
  { id: "aurora", member: true },
  { id: "sunset", member: true },
  { id: "neon", member: true },
  { id: "gold", member: true },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

/** Ready-made profile pictures, in public/img/pfp. */
export const PICS = ["racer", "carbon", "sunny", "stunt", "rotor", "sprocket", "swingarm", "city", "circuit", "mountain", "coast", "dirt"] as const;
const OWN = "data:image/jpeg;base64,";
/** A picture this site made or the rider's own shrunk photo. Anything else falls back to their initial. */
export const picOk = (pic: unknown): pic is string => typeof pic === "string" && ((PICS as readonly string[]).includes(pic) || (pic.startsWith(OWN) && pic.length < 60000));
export const picSrc = (pic: string): string => (pic.startsWith(OWN) ? pic : `/img/pfp/${pic}.webp`);

/** Everything a profile card shows. */
export interface RiderProfile {
  name: string;
  you: boolean;
  worth: number;
  stats: RideStats;
  /** Gear score: the hardware they have collected. */
  gear: number;
  level: number;
  into: number;
  need: number;
  theme: ThemeId;
  member: boolean;
  /** Profile picture, or empty for their initial. */
  pic: string;
  /** Badges worn by the name, best first. */
  worn: { id: string; tier: number }[];
}

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

export const topBadges = (stats: RideStats): { id: string; tier: number }[] =>
  BADGES.map((b) => ({ id: b.id, tier: badgeTier(b, stats) }))
    .filter((b) => b.tier > 0)
    .sort((a, b) => b.tier - a.tier);

/** Badges the top riders can have maxed out: the ones that count up. */
const MASTERED = BADGES.filter((b) => !b.then && !LOW_IS_BEST.has(b.stat));

/** Things done over and over, which keep adding up. */
const COUNTED = new Set<keyof RideStats>(["wins", "miles", "dailies", "jobs", "parts"]);

/**
 * A made-up rider's numbers, worked out from their name, net worth and the date, so they are the same on every
 * visit and every device. None of it belongs to a real person, and every card says so.
 */
function madeUp(r: Racer, place: number, tick: number): RiderProfile {
  const n = (key: string) => hash(`${r.name}:${key}`);
  /* 0 for the bottom of the board, 1 for the top. */
  const rank = Math.min(1, Math.log10(r.worth + 10) / 6.1);
  /* The same for what takes time rather than skill, so the richest few stay well ahead there. */
  const time = Math.min(1, Math.log10(r.worth + 10) / 7.2);
  const of = (key: string, low: number, high: number, bend = 2, up = rank) => low + (high - low) * up ** bend * (0.55 + 0.45 * n(key));
  const whole = (key: string, low: number, high: number, bend = 2, up = rank) => Math.round(of(key, low, high, bend, up));
  const races = whole("races", 2, 900, 3, time);
  const stats: RideStats = {
    ...NO_STATS,
    topMph: Math.round(of("mph", 24, 178) * 10) / 10,
    wheelieFt: whole("wheelie", 40, 15000, 4),
    stoppieFt: whole("stoppie", 8, 520),
    pegS: Math.round(of("peg", 0.4, 12, 3) * 10) / 10,
    scrapeFt: whole("scrape", 10, 7000, 4),
    airS: Math.round(of("air", 0.6, 4.9, 1.5) * 10) / 10,
    lapS: r.time,
    circuitS: circuitLap(r),
    serpentS: circuitLap(r, "serpent"),
    needleS: circuitLap(r, "needle"),
    dragS: Math.round((34 - of("drag", 0, 24.2, 1.5)) * 100) / 100,
    climbPct: Math.min(100, whole("climb", 4, 118, 1.5)),
    miles: whole("miles", 3, 3400, 4, time),
    races,
    wins: Math.round(races * (0.08 + 0.4 * rank * n("wins"))),
    dailies: whole("daily", 0, 190, 3, time),
    jobs: whole("jobs", 1, 1300, 4, time),
    parts: whole("parts", 1, 1200, 4, time),
    gear: whole("gear", 200, 5300, 2, time),
  };
  /* The first forty have each taken a few things as far as they go. Lap times are left alone: those boards have their own order. */
  if (place < 40) {
    const many = place < 5 ? 5 : place < 15 ? 3 + Math.floor(n("many") * 2) : Math.floor(n("many") * 4);
    for (const b of [...MASTERED].sort((a, c) => n(`best:${a.id}`) - n(`best:${c.id}`)).slice(0, many)) {
      const v = b.steps[BADGE_TIERS - 1] * (1 + 0.06 * n(`over:${b.id}`));
      stats[b.stat] = Math.max(stats[b.stat], b.stat === "pegS" || b.stat === "airS" || b.stat === "topMph" ? Math.ceil(v * 10) / 10 : Math.ceil(v));
    }
    stats.races = Math.max(stats.races, Math.round(stats.wins * 1.5));
  }
  /* What they have done since START: each rides at their own pace and gains more at some things than others. */
  const rode = Math.floor(tick * (0.1 + 0.9 * n("pace")) + n("phase"));
  const k = 1 - Math.exp(-rode / 700);
  for (const b of MASTERED) {
    const gain = k * n(`gain:${b.id}`);
    const v = stats[b.stat];
    if (COUNTED.has(b.stat)) stats[b.stat] = Math.round(v * (1 + 1.5 * gain));
    else {
      const to = v + Math.max(0, b.steps[BADGE_TIERS - 1] * 0.97 - v) * 0.6 * gain;
      stats[b.stat] = b.stat === "pegS" || b.stat === "airS" || b.stat === "topMph" ? Math.round(to * 10) / 10 : Math.round(to);
    }
  }
  stats.races = Math.max(Math.round(stats.races * (1 + 1.5 * k * n("gain:races"))), stats.wins);
  stats.dragS = Math.round((stats.dragS - Math.max(0, stats.dragS - 9.8) * 0.3 * k * n("gain:strip")) * 100) / 100;
  stats.climbPct = Math.round(stats.climbPct + (100 - stats.climbPct) * k * n("gain:climb"));
  const worth = Math.round(r.worth * (1 + 2.2 * k * n("gain:worth")));
  if (stats.climbPct === 100) stats.climbS = Math.round((1080 - 330 * n("climbS")) * 100) / 100;
  /* Their unlocks are not listed one by one, so the part of their worth that would be gear counts. */
  const exp = expOf(stats, []) + Math.min(30000, worth * 0.6) * 0.5;
  const member = n("member") < 0.28 + rank * 0.3;
  const themes = THEMES.filter((t) => t.member === member);
  return { name: r.name, you: false, worth, stats, gear: stats.gear, ...playerLevel(exp), theme: themes[Math.floor(n("theme") * themes.length)].id, member, pic: n("pic") < 0.8 ? PICS[Math.floor(n("which") * PICS.length)] : "", worn: topBadges(stats).slice(0, WORN) };
}
/** Six hours is one tick. The boards move by the date alone, so every device shows the same places. */
const START = Date.UTC(2026, 11, 29);
const tickNow = (): number => Math.max(0, Math.floor((Date.now() - START) / 21_600_000));
let made: { tick: number; list: RiderProfile[] } | null = null;
/** Highest net worth first. */
export function madeUpRiders(tick = 0): RiderProfile[] {
  if (made?.tick !== tick) made = { tick, list: racers.map((r, i) => madeUp(r, i, tick)).sort((a, b) => b.worth - a.worth) };
  return made.list;
}
/** The riders as they are now. The page is built ahead of time, so its first paint uses tick 0. */
export const useRiders = (): RiderProfile[] => madeUpRiders(useSyncExternalStore(() => () => {}, tickNow, () => 0));

/** Where one number stands among everyone on that board, this rider included, or null without one yet. */
export function useStanding(stat: keyof RideStats, stats: RideStats): { place: number; of: number } | null {
  const riders = useRiders();
  const v = stats[stat];
  if (!v) return null;
  const low = LOW_IS_BEST.has(stat);
  const better = riders.filter((p) => p.stats[stat] && (low ? p.stats[stat] < v : p.stats[stat] > v)).length;
  return { place: better + 1, of: riders.length + 1 };
}

/** Where a net worth stands among everyone on the board, and how many that is. */
export function usePlace(worth: number): { place: number; of: number } {
  const riders = useRiders();
  return { place: 1 + riders.filter((r) => r.worth > worth).length, of: riders.length + 1 };
}
