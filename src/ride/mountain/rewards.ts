import { raceChances } from "../../config/junkyard";
import { spanOf, type LevelId } from "./layout";

/** Marks along a level that pay as the bike rides past them. */
export const MARKS = 10;
/** One coin for this many metres of road. */
const METERS_A_COIN = 45;

/**
 * What mark `n` pays, 1 to 10. A crash keeps every mark already passed. On the whole road each mark
 * is over a kilometre long and pays more the further in it is, so going on is always worth it.
 */
export function markPay(level: LevelId, n: number): number {
  const [from, to] = spanOf(level);
  const base = (to - from) / MARKS / METERS_A_COIN;
  return Math.max(1, Math.round(base * (level === "full" ? 0.7 + n * 0.12 : 1)));
}
/** On top of the marks, for getting to the end. Riding clean is worth up to half as much again. */
export function finishPay(level: LevelId, clean: number): number {
  return Math.round((level === "full" ? 400 : 25) * (1 + 0.5 * Math.max(0, Math.min(1, (clean - 0.5) * 2))));
}
/** The loot roll for a finish: a short level rolls like a low place, the whole road like a long race won. */
export function finishChances(level: LevelId, clean: number) {
  if (level === "full") return raceChances(1, clean >= 0.9 ? 5 : 3);
  return raceChances(clean >= 0.9 ? 4 : 5);
}
